import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { createAndStartServer, type RunningGameServer } from '../src/server/index';
import { AtomicPersistence, SAVE_SCHEMA_VERSION } from '../src/server/persistence';
import { RoomManager } from '../src/server/roomManager';
import { addSeatToLobby, applyAction, createLobbyState } from '../src/engine/reducer';
import type { ClientGameView, HostGameView } from '../src/shared/types';

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 2000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (data: T) => {
      clearTimeout(t);
      resolve(data);
    });
  });
}

function httpGetWithHost(port: number, path: string, hostHeader: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path, method: 'GET', headers: { Host: hostHeader } },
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

describe('Hardened LAN server & Socket.io contracts', () => {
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
    server = await createAndStartServer({ port: 0, disablePersistence: true, botDelayMs: 50, silent: true });
    const bad = await httpGetWithHost(server.port, '/api/health', 'evil.attacker.com');
    expect(bad.status).toBe(403);

    const ok = await httpGetWithHost(server.port, '/api/health', `127.0.0.1:${server.port}`);
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body).ok).toBe(true);
  });

  it('handles seat claiming, secret filtering, zod validation, actionId dedup, and PIN rotation', async () => {
    server = await createAndStartServer({ port: 0, disablePersistence: true, botDelayMs: 50, silent: true });
    const url = `http://127.0.0.1:${server.port}`;

    const tv = ioClient(url, { auth: { role: 'tv' }, transports: ['websocket'] });
    const p1 = ioClient(url, { auth: { role: 'play' }, transports: ['websocket'] });
    const p2 = ioClient(url, { auth: { role: 'play' }, transports: ['websocket'] });
    clients.push(tv, p1, p2);

    const tvInit = waitForEvent<HostGameView>(tv, 'tv:state');
    await Promise.all([
      waitForEvent(tv, 'connect'),
      waitForEvent(p1, 'connect'),
      waitForEvent(p2, 'connect'),
    ]);
    await tvInit;

    // Claim seat 0 (first come)
    const claim1 = await new Promise<{ ok: boolean; seatToken?: string }>((resolve) =>
      p1.emit('seat:claim', { seatIndex: 0, displayName: 'たろう' }, resolve)
    );
    expect(claim1.ok).toBe(true);
    expect(claim1.seatToken).toBeTruthy();

    // Duplicate seat 0 rejected
    const claimDup = await new Promise<{ ok: boolean; error?: string }>((resolve) =>
      p2.emit('seat:claim', { seatIndex: 0, displayName: 'じろう' }, resolve)
    );
    expect(claimDup.ok).toBe(false);

    // Invalid zod payload rejected
    const badClaim = await new Promise<{ ok: boolean }>((resolve) =>
      p2.emit('seat:claim', { seatIndex: 99, displayName: '' }, resolve)
    );
    expect(badClaim.ok).toBe(false);

    // Claim seat 1
    const claim2 = await new Promise<{ ok: boolean }>((resolve) =>
      p2.emit('seat:claim', { seatIndex: 1, displayName: 'はなこ' }, resolve)
    );
    expect(claim2.ok).toBe(true);

    const origPin = server.room.getReclaimPinForTests(0)!;
    expect(origPin).toMatch(/^\d{4}$/);

    // Start match and finish TV roll presentation
    const tvStateRollPromise = waitForEvent<HostGameView>(tv, 'tv:state');
    const started = await new Promise<{ ok: boolean }>((resolve) =>
      tv.emit('lobby:startMatch', { skipBriefing: true }, resolve)
    );
    expect(started.ok).toBe(true);

    const tvStateRoll = await tvStateRollPromise;
    expect(tvStateRoll.phase).toBe('TURN_ORDER_ROLL');
    // TV view must NOT leak hands or tileBag
    expect((tvStateRoll as unknown as { tileBag?: unknown }).tileBag).toBeUndefined();

    // Complete TV-first presentation gate
    const p1GoalViewPromise = waitForEvent<ClientGameView>(p1, 'play:state');
    if (tvStateRoll.activePresentation) {
      tv.emit('tv:presentationDone', { eventId: tvStateRoll.activePresentation.id });
    }
    const p1GoalView = await p1GoalViewPromise;
    // Wait until phase becomes GOAL_SELECT
    const goalState = p1GoalView.phase === 'GOAL_SELECT' ? p1GoalView : await waitForEvent<ClientGameView>(p1, 'play:state');
    expect(goalState.myGoalCandidates.length).toBe(2);
    // Client view strips other player's hand / secrets
    expect((goalState.players[0] as unknown as { hand?: unknown }).hand).toBeUndefined();

    // Reclaim seat 0 from a brand new phone via 4-digit PIN and verify token+PIN rotation
    const phoneNew = ioClient(url, { auth: { role: 'play' }, transports: ['websocket'] });
    clients.push(phoneNew);
    await waitForEvent(phoneNew, 'connect');

    const badPin = await new Promise<{ ok: boolean }>((resolve) =>
      phoneNew.emit('seat:reclaimPin', { seatIndex: 0, pin: '0000' }, resolve)
    );
    if (origPin !== '0000') expect(badPin.ok).toBe(false);

    const reclaimed = await new Promise<{ ok: boolean; seatToken?: string }>((resolve) =>
      phoneNew.emit('seat:reclaimPin', { seatIndex: 0, pin: origPin }, resolve)
    );
    expect(reclaimed.ok).toBe(true);
    expect(reclaimed.seatToken).not.toBe(claim1.seatToken);
    const rotatedPin = server.room.getReclaimPinForTests(0)!;
    expect(rotatedPin).toMatch(/^\d{4}$/);

    // Verify actionId deduplication
    const chosenGoal = goalState.myGoalCandidates[0]!;
    const a1 = await new Promise<{ ok: boolean; deduplicated?: boolean }>((resolve) =>
      phoneNew.emit('game:action', { actionId: 'dedup-test-0001', action: { type: 'SELECT_GOAL', goalId: chosenGoal } }, resolve)
    );
    expect(a1.ok).toBe(true);
    const a2 = await new Promise<{ ok: boolean; deduplicated?: boolean }>((resolve) =>
      phoneNew.emit('game:action', { actionId: 'dedup-test-0001', action: { type: 'SELECT_GOAL', goalId: chosenGoal } }, resolve)
    );
    expect(a2.ok).toBe(true);
    expect(a2.deduplicated).toBe(true);
  });

  it('refreshes dynamic auth callback token on reconnect after seat claim', async () => {
    server = await createAndStartServer({ port: 0, disablePersistence: true, botDelayMs: 50, silent: true });
    const url = `http://127.0.0.1:${server.port}`;
    let storedToken = '';

    const p1 = ioClient(url, {
      auth: (cb) => cb({ role: 'play', seatToken: storedToken }),
      transports: ['websocket'],
      reconnection: false,
    });
    clients.push(p1);
    await waitForEvent(p1, 'connect');

    const claim = await new Promise<{ ok: boolean; seatToken?: string }>((resolve) =>
      p1.emit('seat:claim', { seatIndex: 0, displayName: 'たろう' }, resolve)
    );
    expect(claim.ok).toBe(true);
    expect(claim.seatToken).toBeTruthy();
    storedToken = claim.seatToken!;

    // Simulate disconnect and reconnect reading latest token via auth callback
    p1.disconnect();
    const restoredPromise = waitForEvent<{ seatIndex: number; seatToken?: string }>(p1, 'seat:restored');
    const playStatePromise = waitForEvent<ClientGameView>(p1, 'play:state');
    p1.connect();

    const restored = await restoredPromise;
    expect(restored.seatIndex).toBe(0);
    expect(restored.seatToken).toBe(storedToken);

    const state = await playStatePromise;
    expect(state.mySeatIndex).toBe(0);
  });

  it('resumes TURN_ORDER_ROLL into GOAL_SELECT when hydrating a saved match', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'acquire-hydrate-'));
    const httpSrv = http.createServer();
    const ioSrv = new SocketIOServer(httpSrv);
    let room: RoomManager | null = null;
    try {
      const persistence = new AtomicPersistence(tmpDir);
      let state = createLobbyState(1234, 60);
      state = addSeatToLobby(state, 0, 'BotA', true, 'balanced');
      state = addSeatToLobby(state, 1, 'BotB', true, 'balanced');
      const started = applyAction(state, { type: 'START_MATCH', skipBriefing: true });
      expect(started.state.phase).toBe('TURN_ORDER_ROLL');

      // Write persisted snapshot directly in TURN_ORDER_ROLL
      await fsp.mkdir(path.join(tmpDir, 'save'), { recursive: true });
      await fsp.writeFile(
        path.join(tmpDir, 'save', 'latest.json'),
        JSON.stringify({
          schemaVersion: SAVE_SCHEMA_VERSION,
          savedAt: new Date().toISOString(),
          state: started.state,
          seatTokens: {},
          reclaimPins: {},
        }),
        'utf8'
      );

      room = new RoomManager({
        persistence,
        port: 0,
        lanCandidates: [{ ip: '127.0.0.1', playUrl: 'http://127.0.0.1:0/play', qrDataUrl: '' }],
        botDelayMs: 25,
      });
      await room.hydrate();
      expect(room.getPhase()).toBe('GOAL_SELECT');

      room.attachServer(ioSrv);
      // Wait for bots to auto-select secret goals and advance into active play
      await new Promise((r) => setTimeout(r, 250));
      expect(['PLACE_TILE', 'CHOOSE_FOUND_CHAIN', 'BUY_STOCKS', 'MERGER_CHOOSE_SURVIVOR', 'MERGER_DISPOSE_SHARES']).toContain(
        room.getPhase()
      );
    } finally {
      room?.dispose();
      await new Promise<void>((resolve) => ioSrv.close(() => resolve()));
      await new Promise((r) => setTimeout(r, 40));
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
