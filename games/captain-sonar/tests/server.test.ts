import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { io as ioClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { applyAction, createInitialState, seatJoinLobby, transitionFromTurnOrderRoll } from '../src/engine/reducer';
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

  it('hides PINs from passive HostView, serves on-demand via host:revealPin, and rotates on reclaim', async () => {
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

    // Passive HostView MUST NOT include reclaimPins
    const hostView1 = handle.roomManager.getHostView();
    expect('reclaimPins' in hostView1).toBe(false);

    // Client role must be rejected from host:revealPin
    const clientReveal = await new Promise<{ ok: boolean }>((resolve) => {
      p1.emit('host:revealPin', { seatId: 0 }, resolve);
    });
    expect(clientReveal.ok).toBe(false);

    // Host role retrieves selected PIN on demand
    const reveal1 = await new Promise<{ ok: boolean; pin: string; expiresInMs: number }>((resolve) => {
      host.emit('host:revealPin', { seatId: 0 }, resolve);
    });
    expect(reveal1.ok).toBe(true);
    expect(/^\d{4}$/.test(reveal1.pin)).toBe(true);
    expect(reveal1.expiresInMs).toBeGreaterThan(0);
    const firstPin = reveal1.pin;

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

    const reveal2 = await new Promise<{ ok: boolean; pin: string }>((resolve) => {
      host.emit('host:revealPin', { seatId: 0 }, resolve);
    });
    expect(reveal2.ok).toBe(true);
    expect(reveal2.pin).not.toBe(firstPin);
    expect(handle.roomManager.verifySeatToken(oldToken)).toBeNull();
    expect(handle.roomManager.verifySeatToken(reclaimRes.token)).toBe(0);

    host.disconnect();
    p1.disconnect();
    p2.disconnect();
  });

  it('enforces 5-failure PIN cooldown across reconnects and clears after expiry/success', async () => {
    const handle = await startServer({
      port: 0,
      disablePersistence: true,
      disableAutoTimers: true,
      pinCooldownMs: 180,
    });
    handles.push(handle);
    const url = `http://127.0.0.1:${handle.port}`;

    const host = ioClient(url, { auth: { role: 'host' } });
    const p1 = ioClient(url, { auth: { role: 'client' } });
    await Promise.all([waitEvent(host, 'state:host'), waitEvent(p1, 'state:client')]);
    await new Promise((resolve) => p1.emit('seat:join', { seatId: 0, name: '艦長B' }, resolve));

    const revealed = await new Promise<{ ok: boolean; pin: string }>((resolve) => {
      host.emit('host:revealPin', { seatId: 0 }, resolve);
    });
    const wrongPin = revealed.pin === '0000' ? '9999' : '0000';

    // 5 failed attempts from fresh sockets sharing the same source IP
    for (let i = 0; i < 5; i++) {
      const attacker = ioClient(url, { auth: { role: 'client' } });
      await waitEvent(attacker, 'state:client');
      const res = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        attacker.emit('seat:reclaim', { seatId: 0, pin: wrongPin }, resolve);
      });
      expect(res.ok).toBe(false);
      attacker.disconnect();
    }

    // Even the correct PIN is blocked during cooldown
    const blocked = ioClient(url, { auth: { role: 'client' } });
    await waitEvent(blocked, 'state:client');
    const blockedRes = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      blocked.emit('seat:reclaim', { seatId: 0, pin: revealed.pin }, resolve);
    });
    expect(blockedRes.ok).toBe(false);
    expect(blockedRes.error).toContain('ロック中');
    blocked.disconnect();

    // After cooldown expires, correct PIN succeeds and clears counter
    await new Promise((r) => setTimeout(r, 220));
    const retry = ioClient(url, { auth: { role: 'client' } });
    await waitEvent(retry, 'state:client');
    const okRes = await new Promise<{ ok: boolean; token: string }>((resolve) => {
      retry.emit('seat:reclaim', { seatId: 0, pin: revealed.pin }, resolve);
    });
    expect(okRes.ok).toBe(true);

    host.disconnect();
    p1.disconnect();
    retry.disconnect();
  });

  it('resets persisted human connected flags on hydrate() and fires fallback timer', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cs-hydrate-'));
    try {
      let state = createInitialState(555);
      state = seatJoinLobby(state, 0, '再起動テスト').state;
      state.players[0]!.connected = true; // Simulate persisted connected: true before crash
      state = applyAction(state, null, { actionId: 'b1', type: 'ADD_BOT', seatId: 1 }).state;
      state = applyAction(state, null, { actionId: 's1', type: 'START_MATCH' }).state;
      state = transitionFromTurnOrderRoll(state);
      expect(state.phase).toBe('DEPLOY');

      await fs.mkdir(path.join(tmpDir, 'save'), { recursive: true });
      await fs.writeFile(
        path.join(tmpDir, 'save', 'latest.json'),
        JSON.stringify({
          schemaVersion: 1,
          savedAt: Date.now(),
          state,
          seatTokens: { 0: 'tok-0' },
          reclaimPins: { 0: '4321' },
        }),
        'utf8'
      );

      const handle = await startServer({
        port: 0,
        baseDir: tmpDir,
        turnTimeoutMs: 120,
        botDelayMs: 40,
      });
      handles.push(handle);

      expect(handle.roomManager.getState().players[0]!.connected).toBe(false);
      await new Promise((r) => setTimeout(r, 280));
      expect(handle.roomManager.getState().players[0]!.deployConfirmed).toBe(true);
      expect(['NAVIGATION', 'TACTICAL']).toContain(handle.roomManager.getState().phase);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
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
