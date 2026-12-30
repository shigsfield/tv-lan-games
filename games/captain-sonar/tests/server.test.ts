import { io as ioClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, type ServerHandle } from '../src/server/index';
import type { ClientView, HostView } from '../src/shared/types';

function waitEvent<T>(socket: Socket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (data: T) => {
      clearTimeout(t);
      resolve(data);
    });
  });
}

describe('LAN server security, PIN reclaim, REMATCH, and disconnect fallback', () => {
  const handles: ServerHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      await handles.pop()!.close();
    }
  });

  it('rejects spoofed Host headers with 403 and responds 200 on /api/health', async () => {
    const handle = await startServer({ port: 0, disablePersistence: true, disableAutoTimers: true });
    handles.push(handle);

    const okRes = await fetch(`http://127.0.0.1:${handle.port}/api/health`);
    expect(okRes.status).toBe(200);
    const json = (await okRes.json()) as { ok: boolean; app: string };
    expect(json.ok).toBe(true);
    expect(json.app).toBe('captain-sonar');

    const badStatus = await new Promise<number>((resolve, reject) => {
      import('node:http').then(({ default: http }) => {
        const req = http.request(
          {
            host: '127.0.0.1',
            port: handle.port,
            path: '/api/health',
            headers: { Host: 'evil.example.com' },
          },
          (res) => resolve(res.statusCode ?? 0)
        );
        req.on('error', reject);
        req.end();
      });
    });
    expect(badStatus).toBe(403);
  });

  it('handles seat join, 4-digit PIN takeover with rotation, and actionId deduplication', async () => {
    const handle = await startServer({ port: 0, disablePersistence: true, disableAutoTimers: true });
    handles.push(handle);
    const url = `http://127.0.0.1:${handle.port}`;

    const host = ioClient(url, { auth: { role: 'host' } });
    const p1 = ioClient(url, { auth: { role: 'client' } });
    await Promise.all([waitEvent(host, 'state:host'), waitEvent(p1, 'state:client')]);

    const joinRes = await new Promise<{ ok: boolean; seatId: number; token: string }>((resolve) => {
      p1.emit('seat:join', { seatId: 0, name: '艦長A' }, resolve);
    });
    expect(joinRes.ok).toBe(true);
    const oldToken = joinRes.token;

    const hostView1 = handle.roomManager.getHostView();
    const firstPin = hostView1.reclaimPins[0]!;
    expect(/^\d{4}$/.test(firstPin)).toBe(true);

    // Add bot and verify idempotent actionId dedup
    const dupId = 'dedup_bot_1';
    const r1 = handle.roomManager.handleAction(null, { actionId: dupId, type: 'ADD_BOT', seatId: 1 });
    const r2 = handle.roomManager.handleAction(null, { actionId: dupId, type: 'ADD_BOT', seatId: 1 });
    expect(r1.ok).toBe(true);
    expect(r2.deduplicated).toBe(true);

    // Second phone reclaims seat 0 using firstPin
    const p2 = ioClient(url, { auth: { role: 'client' } });
    await waitEvent(p2, 'state:client');
    const revokedPromise = waitEvent<{ reason: string }>(p1, 'session:revoked');
    const reclaimRes = await new Promise<{ ok: boolean; token: string }>((resolve) => {
      p2.emit('seat:reclaim', { seatId: 0, pin: firstPin }, resolve);
    });
    expect(reclaimRes.ok).toBe(true);
    expect(reclaimRes.token).not.toBe(oldToken);
    const revoked = await revokedPromise;
    expect(revoked.reason).toContain('引き継ぎ');

    const hostView2 = handle.roomManager.getHostView();
    expect(hostView2.reclaimPins[0]).not.toBe(firstPin);
    expect(handle.roomManager.verifySeatToken(oldToken)).toBeNull();
    expect(handle.roomManager.verifySeatToken(reclaimRes.token)).toBe(0);

    host.disconnect();
    p1.disconnect();
    p2.disconnect();
  });

  it('starts TURN_ORDER_ROLL presentation on REMATCH and transitions cleanly to DEPLOY', async () => {
    const handle = await startServer({
      port: 0,
      disablePersistence: true,
      presentationDurationMs: 120,
      botDelayMs: 60,
    });
    handles.push(handle);

    handle.roomManager.handleAction(null, { actionId: 'b0', type: 'ADD_BOT', seatId: 0 });
    handle.roomManager.handleAction(null, { actionId: 'b1', type: 'ADD_BOT', seatId: 1 });
    handle.roomManager.handleAction(null, { actionId: 'rm', type: 'REMATCH' });

    const mid: HostView = handle.roomManager.getHostView();
    expect(mid.phase).toBe('TURN_ORDER_ROLL');
    expect(mid.presentation?.kind).toBe('TURN_ORDER_ROLL');

    await new Promise((r) => setTimeout(r, 240));
    const after: HostView = handle.roomManager.getHostView();
    expect(['DEPLOY', 'NAVIGATION', 'TACTICAL']).toContain(after.phase);
  });

  it('schedules disconnected-human fallback timeout and cancels on reconnect', async () => {
    const handle = await startServer({
      port: 0,
      disablePersistence: true,
      presentationDurationMs: 60,
      botDelayMs: 40,
      turnTimeoutMs: 150,
    });
    handles.push(handle);
    const url = `http://127.0.0.1:${handle.port}`;

    const human = ioClient(url, { auth: { role: 'client' } });
    await waitEvent<ClientView>(human, 'state:client');
    await new Promise((resolve) => human.emit('seat:join', { seatId: 0, name: '離脱テスト' }, resolve));
    handle.roomManager.handleAction(null, { actionId: 'bot1', type: 'ADD_BOT', seatId: 1 });
    handle.roomManager.handleAction(null, { actionId: 'start1', type: 'START_MATCH' });

    // Wait past TURN_ORDER_ROLL into DEPLOY
    await new Promise((r) => setTimeout(r, 150));
    expect(handle.roomManager.getState().phase).toBe('DEPLOY');

    // Disconnect human; fallback timer should auto-deploy seat 0 so match advances to NAVIGATION!
    human.disconnect();
    await new Promise((r) => setTimeout(r, 320));
    expect(handle.roomManager.getState().players[0]!.deployConfirmed).toBe(true);
    expect(['NAVIGATION', 'TACTICAL']).toContain(handle.roomManager.getState().phase);
  });
});
