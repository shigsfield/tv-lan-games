import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { createAndStartServer, type RunningGameServer } from '../src/server/index';
import { AtomicPersistence, SAVE_SCHEMA_VERSION } from '../src/server/persistence';
import { applyAction, createInitialState } from '../src/engine/reducer';
import type { ClientGameView } from '../src/shared/types';

const servers: RunningGameServer[] = [];
const clients: ClientSocket[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  while (clients.length > 0) {
    clients.pop()?.disconnect();
  }
  while (servers.length > 0) {
    await servers.pop()?.close();
  }
  while (tempDirs.length > 0) {
    const d = tempDirs.pop()!;
    await fs.rm(d, { recursive: true, force: true });
  }
});

function connectPlay(url: string, getToken: () => string | undefined): ClientSocket {
  const sock = ioClient(url, {
    transports: ['websocket'],
    auth: (cb) => cb({ role: 'play', seatToken: getToken() }),
  });
  clients.push(sock);
  return sock;
}

function waitForEvent<T>(sock: ClientSocket, event: string): Promise<T> {
  return new Promise((resolve) => {
    sock.once(event, (data: T) => resolve(data));
  });
}

describe('LAN Server, Security, Reconnect & Persistence', () => {
  it('serves /api/health with roborally-tv-lan app id and rejects invalid Host header', async () => {
    const srv = await createAndStartServer({ port: 0, disablePersistence: true, silent: true });
    servers.push(srv);
    const res = await fetch(`http://127.0.0.1:${srv.port}/api/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; app: string };
    expect(body.ok).toBe(true);
    expect(body.app).toBe('roborally-tv-lan');

    // Reject spoofed Host header via raw Node http
    const http = await import('node:http');
    const badStatus = await new Promise<number>((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port: srv.port,
          path: '/api/health',
          headers: { Host: 'evil.example.com' },
        },
        (r) => {
          r.resume();
          resolve(r.statusCode ?? 0);
        }
      );
      req.on('error', reject);
      req.end();
    });
    expect(badStatus).toBe(403);
  });

  it('supports seat claim, dynamic reconnect, and 4-digit PIN reclaim with token/PIN rotation', async () => {
    const srv = await createAndStartServer({
      port: 0,
      disablePersistence: true,
      botDelayMs: 60,
      silent: true,
    });
    servers.push(srv);
    const url = `http://127.0.0.1:${srv.port}`;

    let token1: string | undefined;
    const phone1 = connectPlay(url, () => token1);
    await waitForEvent<ClientGameView>(phone1, 'play:state');

    const claimAck = await new Promise<{ ok: boolean; seatToken?: string }>((resolve) => {
      phone1.emit('seat:claim', { seatIndex: 0, displayName: 'たろう' }, resolve);
    });
    expect(claimAck.ok).toBe(true);
    token1 = claimAck.seatToken;
    expect(token1).toBeTruthy();

    const oldPin = srv.room.getReclaimPinForTests(0)!;
    expect(oldPin).toMatch(/^\d{4}$/);

    // Fill with 1 bot and start match directly
    srv.room.addBot(1);
    srv.room.startMatch(true);

    // Reclaim seat 0 from a second phone using the 4-digit PIN
    let token2: string | undefined;
    const phone2 = connectPlay(url, () => token2);
    await waitForEvent<ClientGameView>(phone2, 'play:state');

    const evictedPromise = waitForEvent<{ reason: string }>(phone1, 'seat:evicted');
    const reclaimAck = await new Promise<{ ok: boolean; seatToken?: string }>((resolve) => {
      phone2.emit('seat:reclaimPin', { seatIndex: 0, pin: oldPin }, resolve);
    });
    expect(reclaimAck.ok).toBe(true);
    expect(reclaimAck.seatToken).not.toBe(token1);
    token2 = reclaimAck.seatToken;
    await evictedPromise;

    const newPin = srv.room.getReclaimPinForTests(0)!;
    expect(newPin).toMatch(/^\d{4}$/);

    // Old token must fail on reconnect; new token must succeed
    const stalePhone = connectPlay(url, () => token1);
    const staleView = await waitForEvent<ClientGameView>(stalePhone, 'play:state');
    expect(staleView.seatIndex).toBeNull();

    const goodPhone = connectPlay(url, () => token2);
    const goodView = await waitForEvent<ClientGameView>(goodPhone, 'play:state');
    expect(goodView.seatIndex).toBe(0);
  });

  it('recovers a persisted match stopped during TURN_ORDER_ROLL', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rr-hydrate-'));
    tempDirs.push(tmpDir);

    let s = createInitialState(77);
    s = applyAction(s, { type: 'CLAIM_SEAT', seatIndex: 0, displayName: 'たろう' }).state;
    s = applyAction(s, { type: 'ADD_BOT', seatIndex: 1 }).state;
    s = applyAction(s, { type: 'START_MATCH', skipBriefing: true }).state;
    expect(s.phase).toBe('TURN_ORDER_ROLL');

    await fs.mkdir(path.join(tmpDir, 'save'), { recursive: true });
    await fs.writeFile(
      path.join(tmpDir, 'save', 'latest.json'),
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: new Date().toISOString(),
        state: s,
        seatTokens: { 0: 'tok-0' },
        reclaimPins: { 0: '2468' },
      }),
      'utf8'
    );

    const srv = await createAndStartServer({
      port: 0,
      persistenceDir: tmpDir,
      botDelayMs: 50,
      silent: true,
    });
    servers.push(srv);
    expect(srv.room.getPhase()).toBe('DIRECTIVE_SELECT');
  });

  it('schedules TURN_ORDER_ROLL presentation after REMATCH and handles disconnect fallback', async () => {
    const srv = await createAndStartServer({
      port: 0,
      disablePersistence: true,
      botDelayMs: 40,
      disconnectFallbackMs: 120,
      silent: true,
    });
    servers.push(srv);
    const url = `http://127.0.0.1:${srv.port}`;

    let token: string | undefined;
    const phone = connectPlay(url, () => token);
    await waitForEvent<ClientGameView>(phone, 'play:state');

    const claimAck = await new Promise<{ ok: boolean; seatToken?: string }>((resolve) => {
      phone.emit('seat:claim', { seatIndex: 0, displayName: 'プレイヤー' }, resolve);
    });
    token = claimAck.seatToken;
    srv.room.configure('standard', 6, 0); // turnTimerSeconds = 0 (unlimited)
    srv.room.addBot(1);

    const rematchRes = srv.room.rematch();
    expect(rematchRes.ok).toBe(true);
    expect(srv.room.getActivePresentationForTests()?.kind).toBe('TURN_ORDER_ROLL');

    // Disconnect human; verify fallback advances out of DIRECTIVE_SELECT even with timer=0
    phone.disconnect();
    await new Promise((r) => setTimeout(r, 900));
    expect(srv.room.getPhase()).toBe('PROGRAMMING');
  });

  it('catches background persistence write failures without causing unhandled rejections', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rr-persist-fail-'));
    tempDirs.push(tmpDir);

    // Block save directory creation by placing a regular file at <tmpDir>/save
    await fs.writeFile(path.join(tmpDir, 'save'), 'not-a-directory', 'utf8');

    const errors: unknown[] = [];
    const unhandled: unknown[] = [];
    const onUnhandled = (err: unknown) => unhandled.push(err);
    process.on('unhandledRejection', onUnhandled);

    try {
      const persistence = new AtomicPersistence(tmpDir, {
        onError: (err) => errors.push(err),
      });
      persistence.save({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: new Date().toISOString(),
        state: createInitialState(55),
        seatTokens: {},
        reclaimPins: {},
      });
      await new Promise((r) => setTimeout(r, 150));
      expect(errors.length).toBeGreaterThanOrEqual(1);
      expect(unhandled).toHaveLength(0);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});
