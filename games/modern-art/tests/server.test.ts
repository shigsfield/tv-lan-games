import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { io as ioClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { createAndStartServer, type RunningGameServer } from '../src/server/index';
import type { ClientGameView, HostGameView } from '../src/shared/types';

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 2500): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (data: T) => {
      clearTimeout(t);
      resolve(data);
    });
  });
}

function httpGetWithHost(
  port: number,
  reqPath: string,
  hostHeader: string
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path: reqPath, method: 'GET', headers: { Host: hostHeader } },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

describe('Hardened Modern Art LAN server & Socket.io contracts', () => {
  let server: RunningGameServer | null = null;
  const clients: Socket[] = [];

  afterEach(async () => {
    for (const c of clients) c.disconnect();
    clients.length = 0;
    if (server) {
      await server.close();
      server = null;
    }
  });

  it('rejects DNS-rebinding Host headers with 403 and accepts localhost /api/health', async () => {
    server = await createAndStartServer({ port: 0, disablePersistence: true, botDelayMs: 40, silent: true });
    const bad = await httpGetWithHost(server.port, '/api/health', 'evil.attacker.com');
    expect(bad.status).toBe(403);

    const ok = await httpGetWithHost(server.port, '/api/health', `127.0.0.1:${server.port}`);
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body).ok).toBe(true);
  });

  it('enforces first-come seats, zod validation, secret state filtering, actionId dedup, and PIN rotation', async () => {
    server = await createAndStartServer({ port: 0, disablePersistence: true, botDelayMs: 40, silent: true });
    const url = `http://127.0.0.1:${server.port}`;

    const tv = ioClient(url, { auth: { role: 'tv' }, transports: ['websocket'] });
    const p1 = ioClient(url, { auth: { role: 'play' }, transports: ['websocket'] });
    const p2 = ioClient(url, { auth: { role: 'play' }, transports: ['websocket'] });
    clients.push(tv, p1, p2);

    const tvInit = waitForEvent<HostGameView>(tv, 'tv:state');
    await Promise.all([waitForEvent(tv, 'connect'), waitForEvent(p1, 'connect'), waitForEvent(p2, 'connect')]);
    await tvInit;

    const claim1 = await new Promise<{ ok: boolean; seatToken?: string }>((resolve) =>
      p1.emit('seat:claim', { seatIndex: 0, displayName: 'たろう' }, resolve)
    );
    expect(claim1.ok).toBe(true);
    expect(claim1.seatToken).toBeTruthy();

    const dup = await new Promise<{ ok: boolean }>((resolve) =>
      p2.emit('seat:claim', { seatIndex: 0, displayName: 'じろう' }, resolve)
    );
    expect(dup.ok).toBe(false);

    const badZod = await new Promise<{ ok: boolean }>((resolve) =>
      p2.emit('seat:claim', { seatIndex: 99, displayName: '' }, resolve)
    );
    expect(badZod.ok).toBe(false);

    // Fill bots to reach 3+ players
    const botRes = await new Promise<{ ok: boolean }>((resolve) =>
      tv.emit('lobby:fillBots', { targetCount: 3 }, resolve)
    );
    expect(botRes.ok).toBe(true);

    const origPin = server.room.getReclaimPinForTests(0)!;
    expect(origPin).toMatch(/^\d{4}$/);

    // Start match and confirm TV view strips secret deck/cash/hands
    const tvRollPromise = waitForEvent<HostGameView>(tv, 'tv:state');
    const started = await new Promise<{ ok: boolean }>((resolve) =>
      tv.emit('lobby:startMatch', { skipBriefing: true }, resolve)
    );
    expect(started.ok).toBe(true);
    const tvRoll = await tvRollPromise;
    expect(tvRoll.phase).toBe('TURN_ORDER_ROLL');
    expect((tvRoll as unknown as { deck?: unknown }).deck).toBeUndefined();
    expect((tvRoll.players[0] as unknown as { cash?: unknown }).cash).toBeUndefined();
    expect((tvRoll.players[0] as unknown as { hand?: unknown }).hand).toBeUndefined();

    // Finish TV presentation gate -> PATRON_SELECT
    const p1PatronPromise = new Promise<ClientGameView>((resolve) => {
      const handler = (v: ClientGameView) => {
        if (v.phase === 'PATRON_SELECT' && !v.waitingForTv) {
          p1.off('play:state', handler);
          resolve(v);
        }
      };
      p1.on('play:state', handler);
    });
    if (tvRoll.activePresentation) {
      tv.emit('tv:presentationDone', { eventId: tvRoll.activePresentation.id });
    }
    const patronView = await p1PatronPromise;
    expect(patronView.myPatronCandidates.length).toBe(2);

    // actionId idempotent deduplication
    const chosenId = patronView.myPatronCandidates[0]!;
    const a1 = await new Promise<{ ok: boolean }>((resolve) =>
      p1.emit('game:action', { actionId: 'dedup-1', action: { type: 'CHOOSE_PATRON', patronId: chosenId } }, resolve)
    );
    expect(a1.ok).toBe(true);
    const a2 = await new Promise<{ ok: boolean; deduplicated?: boolean }>((resolve) =>
      p1.emit('game:action', { actionId: 'dedup-1', action: { type: 'CHOOSE_PATRON', patronId: chosenId } }, resolve)
    );
    expect(a2.ok).toBe(true);
    expect(a2.deduplicated).toBe(true);

    // Cross-device PIN reclaim rotates PIN & token immediately and evicts old socket
    const evictedPromise = waitForEvent<{ reason: string }>(p1, 'seat:evicted');
    const badPin = await new Promise<{ ok: boolean }>((resolve) =>
      p2.emit('seat:reclaimPin', { seatIndex: 0, pin: '0000' === origPin ? '9999' : '0000' }, resolve)
    );
    expect(badPin.ok).toBe(false);

    const reclaim = await new Promise<{ ok: boolean; seatToken?: string }>((resolve) =>
      p2.emit('seat:reclaimPin', { seatIndex: 0, pin: origPin }, resolve)
    );
    expect(reclaim.ok).toBe(true);
    expect(reclaim.seatToken).not.toBe(claim1.seatToken);
    expect(server.room.getReclaimPinForTests(0)).not.toBe(origPin);
    await evictedPromise;
  });

  it('resumes a persisted TURN_ORDER_ROLL match into PATRON_SELECT on hydration', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'modern-art-hydrate-'));
    try {
      server = await createAndStartServer({
        port: 0,
        persistenceDir: tmpDir,
        botDelayMs: 5000,
        silent: true,
      });
      const url = `http://127.0.0.1:${server.port}`;
      const tv = ioClient(url, { auth: { role: 'tv' }, transports: ['websocket'] });
      clients.push(tv);

      const tvInit = waitForEvent<HostGameView>(tv, 'tv:state');
      await waitForEvent(tv, 'connect');
      await tvInit;

      await new Promise<{ ok: boolean }>((resolve) =>
        tv.emit('lobby:fillBots', { targetCount: 3 }, resolve)
      );

      const tvRollPromise = waitForEvent<HostGameView>(tv, 'tv:state');
      const started = await new Promise<{ ok: boolean }>((resolve) =>
        tv.emit('lobby:startMatch', { skipBriefing: true }, resolve)
      );
      expect(started.ok).toBe(true);
      const tvRoll = await tvRollPromise;
      expect(tvRoll.phase).toBe('TURN_ORDER_ROLL');

      // Wait briefly so async atomic save flushes TURN_ORDER_ROLL to disk before abrupt stop
      const savePath = path.join(tmpDir, 'save', 'latest.json');
      for (let i = 0; i < 40 && !fs.existsSync(savePath); i++) {
        await new Promise((r) => setTimeout(r, 25));
      }
      await new Promise((r) => setTimeout(r, 80));
      const savedRaw = JSON.parse(fs.readFileSync(savePath, 'utf8')) as { state: { phase: string } };
      expect(savedRaw.state.phase).toBe('TURN_ORDER_ROLL');

      tv.disconnect();
      clients.length = 0;
      await server.close();
      server = null;

      // Restart server from persisted TURN_ORDER_ROLL snapshot
      server = await createAndStartServer({
        port: 0,
        persistenceDir: tmpDir,
        botDelayMs: 5000,
        silent: true,
      });
      expect(server.room.getPhase()).toBe('PATRON_SELECT');
    } finally {
      if (server) {
        await server.close();
        server = null;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
