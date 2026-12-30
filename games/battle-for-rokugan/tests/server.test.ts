import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { io as clientIo, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, type ServerHandle } from '../src/server/index';
import { AtomicPersistence } from '../src/server/persistence';
import { PROVINCES } from '../src/shared/constants';
import type { ClientView, HostView } from '../src/shared/types';

let srv: ServerHandle | null = null;
let tmpDir = '';
const clients: Socket[] = [];

function trackClient(sock: Socket): Socket {
  clients.push(sock);
  return sock;
}

afterEach(async () => {
  for (const c of clients) {
    c.disconnect();
  }
  clients.length = 0;
  if (srv) {
    await srv.close();
    srv = null;
  }
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true });
    tmpDir = '';
  }
});

describe('Hardened LAN server & PIN reclaim', () => {
  it('serves /api/health, rejects spoofed Host with 403, deduplicates actionId, persists state, and rotates PIN/token on reclaim', async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rokugan-srv-test-'));
    srv = await startServer({
      port: 0,
      baseDir: tmpDir,
      disableAutoTimers: true,
      syncOnWrite: false,
    });
    const baseUrl = `http://127.0.0.1:${srv.port}`;

    // Health check 200
    const hRes = await fetch(`${baseUrl}/api/health`);
    expect(hRes.status).toBe(200);
    const hJson = (await hRes.json()) as { ok: boolean };
    expect(hJson.ok).toBe(true);

    // DNS-rebinding protection: spoofed Host -> 403
    const badStatus = await new Promise<number>((resolve, reject) => {
      const req = http.request(
        { hostname: '127.0.0.1', port: srv!.port, path: '/api/health', headers: { Host: 'evil.example:3000' } },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        }
      );
      req.on('error', reject);
      req.end();
    });
    expect(badStatus).toBe(403);

    // Connect host + phone client
    const hostSock = trackClient(clientIo(baseUrl, { auth: { role: 'host' } }));
    const phone1 = trackClient(clientIo(baseUrl, { auth: { role: 'client' } }));

    const hostView1 = await new Promise<HostView>((resolve) => {
      hostSock.once('state:host', resolve);
    });
    expect(hostView1.phase).toBe('LOBBY');

    // Join seat 0
    const joinRes = await new Promise<{ ok: boolean; token: string; seatId: number }>((resolve) => {
      phone1.emit('seat:join', { seatId: 0, name: 'たろう' }, resolve);
    });
    expect(joinRes.ok).toBe(true);
    const oldToken = joinRes.token;

    // Wait for host view with PIN
    const pinView = await new Promise<HostView>((resolve) => {
      const handler = (v: HostView) => {
        if (v.players[0]?.joined && v.reclaimPins[0]) {
          hostSock.off('state:host', handler);
          resolve(v);
        }
      };
      hostSock.on('state:host', handler);
      hostSock.emit('sync:request');
    });
    const oldPin = pinView.reclaimPins[0]!;
    expect(oldPin).toMatch(/^\d{4}$/);

    // Action idempotency
    const a1 = await new Promise<{ ok: boolean }>((resolve) => {
      hostSock.emit('action:submit', { type: 'ADD_BOT', actionId: 'dup_bot_1' }, resolve);
    });
    expect(a1.ok).toBe(true);
    const a2 = await new Promise<{ ok: boolean; deduplicated?: boolean }>((resolve) => {
      hostSock.emit('action:submit', { type: 'ADD_BOT', actionId: 'dup_bot_1' }, resolve);
    });
    expect(a2.ok).toBe(true);
    expect(a2.deduplicated).toBe(true);
    expect(srv.roomManager.getState().players[1]?.joined).toBe(true);
    expect(srv.roomManager.getState().players[2]?.joined).toBe(false);

    // Reclaim seat 0 from a second phone using PIN -> rotates both token and PIN
    const phone2 = trackClient(clientIo(baseUrl, { auth: { role: 'client' } }));
    const badReclaim = await new Promise<{ ok: boolean }>((resolve) => {
      phone2.emit('seat:reclaim', { seatId: 0, pin: '0000' === oldPin ? '9999' : '0000' }, resolve);
    });
    expect(badReclaim.ok).toBe(false);

    const goodReclaim = await new Promise<{ ok: boolean; token: string; view: ClientView }>((resolve) => {
      phone2.emit('seat:reclaim', { seatId: 0, pin: oldPin }, resolve);
    });
    expect(goodReclaim.ok).toBe(true);
    expect(goodReclaim.token).not.toBe(oldToken);

    const afterPin = srv.roomManager.getHostView().reclaimPins[0]!;
    expect(afterPin).not.toBe(oldPin);
    expect(srv.roomManager.verifySeatToken(oldToken)).toBeNull();
    expect(srv.roomManager.verifySeatToken(goodReclaim.token)).toBe(0);

    // Confirm atomic persistence hydrates saved state and rotated PIN cleanly
    await srv.roomManager.flush();
    const hydrated = await new AtomicPersistence(tmpDir, { syncOnWrite: false }).load();
    expect(hydrated).not.toBeNull();
    expect(hydrated?.state.players[0]?.name).toBe('たろう');
    expect(hydrated?.reclaimPins[0]).toBe(afterPin);
  });

  it('schedules TURN_ORDER_ROLL presentation after REMATCH and advances to SETUP_CHOICE', async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rokugan-rematch-test-'));
    srv = await startServer({
      port: 0,
      baseDir: tmpDir,
      presentationDurationMs: 35,
      botDelayMs: 25,
      syncOnWrite: false,
    });

    const rm = srv.roomManager;
    expect(rm.handleAction(null, { type: 'ADD_BOT', actionId: 'rb_0', clanId: 'lion' }).ok).toBe(true);
    expect(rm.handleAction(null, { type: 'ADD_BOT', actionId: 'rb_1', clanId: 'crane' }).ok).toBe(true);
    expect(rm.handleAction(null, { type: 'START_MATCH', actionId: 'rs_1' }).ok).toBe(true);

    // Wait for initial roll -> SETUP_CHOICE
    await new Promise((r) => setTimeout(r, 80));
    expect(rm.getState().phase).toBe('SETUP_CHOICE');

    // Trigger REMATCH and verify TURN_ORDER_ROLL presentation is active immediately
    const rematchRes = rm.handleAction(null, { type: 'REMATCH', actionId: 'rr_1' });
    expect(rematchRes.ok).toBe(true);
    expect(rm.getState().phase).toBe('TURN_ORDER_ROLL');
    expect(rm.getHostView().activePresentation?.kind).toBe('TURN_ORDER_ROLL');

    // Wait for presentation timer to transition into SETUP_CHOICE and bots to begin acting
    await new Promise((r) => setTimeout(r, 120));
    expect(rm.getHostView().activePresentation).toBeNull();
    expect(rm.getState().phase).toBe('SETUP_CHOICE');
    const anyBotProgressed = rm.getState().activeSeats.some((s) => {
      const p = rm.getState().players[s]!;
      return p.secretObjective !== null || p.setupPicksRemaining < 2;
    });
    expect(anyBotProgressed).toBe(true);
  });

  it('schedules fallback when active human disconnects and cancels it on reconnect', async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rokugan-dc-test-'));
    srv = await startServer({
      port: 0,
      baseDir: tmpDir,
      presentationDurationMs: 20,
      turnTimeoutMs: 70,
      botDelayMs: 20,
      syncOnWrite: false,
    });

    const baseUrl = `http://127.0.0.1:${srv.port}`;
    const rm = srv.roomManager;
    const phone0 = trackClient(clientIo(baseUrl, { auth: { role: 'client' } }));
    const phone1 = trackClient(clientIo(baseUrl, { auth: { role: 'client' } }));

    const join = (sock: Socket, seatId: 0 | 1, name: string, clanId: 'lion' | 'crane') =>
      new Promise<{ ok: boolean; token: string }>((resolve) => {
        sock.emit('seat:join', { seatId, name, clanId }, resolve);
      });

    const j0 = await join(phone0, 0, '壱', 'lion');
    const j1 = await join(phone1, 1, '弐', 'crane');
    expect(j0.ok && j1.ok).toBe(true);

    expect(rm.handleAction(null, { type: 'START_MATCH', actionId: 'dc_start' }).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 60));
    expect(rm.getState().phase).toBe('SETUP_CHOICE');

    // Complete setup for both humans so we enter PLACEMENT deterministically
    for (const s of rm.getState().turnOrder) {
      const objId = rm.getState().players[s]!.secretObjectiveOptions[0]!.id;
      expect(rm.handleAction(s, { type: 'CHOOSE_SECRET_OBJECTIVE', actionId: `dc_obj_${s}`, objectiveId: objId }).ok).toBe(true);
    }
    for (const s of rm.getState().turnOrder) {
      const avail = PROVINCES.filter((p) => rm.getState().provinces[p.id]!.ownerSeat === null).slice(0, 2);
      for (const pr of avail) {
        expect(rm.handleAction(s, { type: 'PICK_SETUP_PROVINCE', actionId: `dc_pk_${s}_${pr.id}`, provinceId: pr.id }).ok).toBe(true);
      }
    }

    expect(rm.getState().phase).toBe('PLACEMENT');
    const activeSeat = rm.getState().currentTurnSeat!;
    const activeSock = activeSeat === 0 ? phone0 : phone1;
    const activeToken = activeSeat === 0 ? j0.token : j1.token;
    const initialTurns = rm.getState().placementTurnsTakenBySeat[activeSeat] ?? 0;

    // 1) Disconnect and reconnect BEFORE timeout -> fallback must be cancelled
    activeSock.disconnect();
    await new Promise((r) => setTimeout(r, 25));
    expect(rm.getState().players[activeSeat]?.connected).toBe(false);

    const reconnectedSock = trackClient(clientIo(baseUrl, { auth: { role: 'client', token: activeToken } }));
    await new Promise<void>((resolve) => {
      reconnectedSock.once('state:client', () => resolve());
    });
    expect(rm.getState().players[activeSeat]?.connected).toBe(true);

    await new Promise((r) => setTimeout(r, 110));
    expect(rm.getState().currentTurnSeat).toBe(activeSeat);
    expect(rm.getState().placementTurnsTakenBySeat[activeSeat] ?? 0).toBe(initialTurns);

    // 2) Disconnect and stay disconnected -> fallback fires and advances turn
    reconnectedSock.disconnect();
    await new Promise((r) => setTimeout(r, 140));
    expect(rm.getState().placementTurnsTakenBySeat[activeSeat] ?? 0).toBe(initialTurns + 1);
    expect(rm.getState().currentTurnSeat).not.toBe(activeSeat);
  });
});
