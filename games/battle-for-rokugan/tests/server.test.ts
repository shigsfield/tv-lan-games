import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { io as clientIo } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, type ServerHandle } from '../src/server/index';
import type { ClientView, HostView } from '../src/shared/types';

let srv: ServerHandle | null = null;
let tmpDir = '';

afterEach(async () => {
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
  it('serves /api/health, rejects spoofed Host with 403, deduplicates actionId, and rotates PIN/token on reclaim', async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rokugan-srv-test-'));
    srv = await startServer({ port: 0, baseDir: tmpDir, disableAutoTimers: true });
    const baseUrl = `http://127.0.0.1:${srv.port}`;

    // Health check 200
    const hRes = await fetch(`${baseUrl}/api/health`);
    expect(hRes.status).toBe(200);
    const hJson = (await hRes.json()) as { ok: boolean };
    expect(hJson.ok).toBe(true);

    // DNS-rebinding protection: spoofed Host -> 403
    const badStatus = await new Promise<number>((resolve, reject) => {
      import('node:http').then(({ request }) => {
        const req = request(
          { hostname: '127.0.0.1', port: srv!.port, path: '/api/health', headers: { Host: 'evil.example:3000' } },
          (res) => {
            res.resume();
            resolve(res.statusCode ?? 0);
          }
        );
        req.on('error', reject);
        req.end();
      });
    });
    expect(badStatus).toBe(403);

    // Connect host + phone client
    const hostSock = clientIo(baseUrl, { auth: { role: 'host' } });
    const phone1 = clientIo(baseUrl, { auth: { role: 'client' } });

    const hostViewPromise = new Promise<HostView>((resolve) => {
      hostSock.once('state:host', resolve);
    });
    const hostView1 = await hostViewPromise;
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
    const phone2 = clientIo(baseUrl, { auth: { role: 'client' } });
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

    hostSock.disconnect();
    phone1.disconnect();
    phone2.disconnect();
  });
});
