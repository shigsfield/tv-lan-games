import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import {
  actionPayloadSchema,
  joinSeatSchema,
  reclaimPinSchema,
  revealPinSchema,
  socketAuthSchema,
} from '../shared/protocol';
import type { SeatId } from '../shared/types';
import {
  buildAllowedHosts,
  buildLanUrls,
  generateQrDataUrl,
  isHostAllowed,
  isOriginAllowed,
} from './network';
import { RoomManager } from './roomManager';

const isProd = process.env.NODE_ENV === 'production';

function resolveBaseDir(): string {
  const cjsDir = typeof __dirname === 'string' ? __dirname : '';
  if (cjsDir && path.basename(cjsDir) === 'dist') {
    return path.resolve(cjsDir, '..');
  }
  return process.cwd();
}

function openBrowser(url: string): void {
  const plat = process.platform;
  if (plat === 'darwin') {
    execFile('open', [url], () => undefined);
  } else if (plat === 'win32') {
    execFile('cmd', ['/c', 'start', '', url], () => undefined);
  } else {
    execFile('xdg-open', [url], () => undefined);
  }
}

export interface ServerHandle {
  port: number;
  close: () => Promise<void>;
  roomManager: RoomManager;
}

export async function startServer(opts?: {
  port?: number;
  baseDir?: string;
  botDelayMs?: number;
  turnTimeoutMs?: number;
  presentationDurationMs?: number;
  pinCooldownMs?: number;
  disableAutoTimers?: boolean;
  syncOnWrite?: boolean;
  disablePersistence?: boolean;
}): Promise<ServerHandle> {
  const baseDir = opts?.baseDir ?? resolveBaseDir();
  const explicitPort = opts?.port ?? (process.env.PORT ? Number(process.env.PORT) : undefined);

  const app = express();
  const server = http.createServer(app);
  let activePort = explicitPort ?? 3000;
  let allowedHosts = buildAllowedHosts(activePort);

  // Offline-strict security headers + DNS-rebinding Host allowlist
  app.use((req, res, next) => {
    if (!isHostAllowed(req.headers.host, allowedHosts)) {
      res.status(403).json({ ok: false, error: 'Forbidden host' });
      return;
    }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ws: http:; object-src 'none'; frame-ancestors 'none'"
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use(express.json({ limit: '64kb' }));

  const seatSockets = new Map<SeatId, Set<Socket>>();
  const socketBoundSeat = new Map<string, SeatId | null>();
  const hostSockets = new Set<Socket>();

  const roomManager = new RoomManager(
    baseDir,
    buildLanUrls(activePort),
    {
      onHostUpdate: (view) => {
        for (const s of hostSockets) s.emit('state:host', view);
      },
      onClientUpdate: (seatId, view) => {
        const set = seatSockets.get(seatId);
        if (!set) return;
        for (const s of set) s.emit('state:client', view);
      },
      onPersonalNotice: (seatId, notice) => {
        const set = seatSockets.get(seatId);
        if (!set) return;
        for (const s of set) s.emit('notice:personal', notice);
      },
      onDisconnectSeat: (seatId, reason) => {
        const set = seatSockets.get(seatId);
        if (!set) return;
        for (const s of set) {
          socketBoundSeat.set(s.id, null);
          s.emit('session:revoked', { reason });
          s.disconnect(true);
        }
        set.clear();
      },
    },
    {
      ...(opts?.botDelayMs !== undefined ? { botDelayMs: opts.botDelayMs } : {}),
      ...(opts?.turnTimeoutMs !== undefined ? { turnTimeoutMs: opts.turnTimeoutMs } : {}),
      ...(opts?.presentationDurationMs !== undefined ? { presentationDurationMs: opts.presentationDurationMs } : {}),
      ...(opts?.pinCooldownMs !== undefined ? { pinCooldownMs: opts.pinCooldownMs } : {}),
      ...(opts?.disableAutoTimers !== undefined ? { disableAutoTimers: opts.disableAutoTimers } : {}),
      ...(opts?.syncOnWrite !== undefined ? { syncOnWrite: opts.syncOnWrite } : {}),
      ...(opts?.disablePersistence !== undefined ? { disablePersistence: opts.disablePersistence } : {}),
    }
  );

  await roomManager.hydrate();

  // REST API endpoints
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'captain-sonar',
      port: activePort,
      phase: roomManager.getState().phase,
      lanUrls: buildLanUrls(activePort),
    });
  });

  app.get('/api/qr', async (req, res) => {
    const urls = buildLanUrls(activePort);
    const requested = typeof req.query.url === 'string' ? req.query.url : undefined;
    const targetUrl = requested && urls.includes(requested) ? requested : urls[0]!;
    try {
      const dataUrl = await generateQrDataUrl(targetUrl);
      res.json({ ok: true, url: targetUrl, dataUrl, lanUrls: urls });
    } catch {
      res.status(500).json({ ok: false, error: 'QR生成に失敗しました' });
    }
  });

  // Static audio assets served directly from disk
  const audioDir = path.join(baseDir, 'assets', 'audio');
  if (fs.existsSync(audioDir)) {
    app.use('/audio', express.static(audioDir, { dotfiles: 'deny' }));
  }

  // Socket.io with strict allowRequest, 64KB cap, recovery
  const io = new SocketIOServer(server, {
    maxHttpBufferSize: 64_000,
    connectionStateRecovery: {
      maxDisconnectionDuration: 120_000,
      skipMiddlewares: false,
    },
    allowRequest: (req, callback) => {
      const hostOk = isHostAllowed(req.headers.host, allowedHosts);
      const originOk = isOriginAllowed(req.headers.origin, allowedHosts);
      callback(null, hostOk && originOk);
    },
  });

  const attachRateLimit = (): (() => boolean) => {
    let timestamps: number[] = [];
    return () => {
      const now = Date.now();
      timestamps = timestamps.filter((t) => now - t < 1000);
      if (timestamps.length >= 25) return false;
      timestamps.push(now);
      return true;
    };
  };

  const trackSeatSocket = (seatId: SeatId, socket: Socket) => {
    let set = seatSockets.get(seatId);
    if (!set) {
      set = new Set();
      seatSockets.set(seatId, set);
    }
    set.add(socket);
  };

  const untrackSeatSocket = (seatId: SeatId, socket: Socket) => {
    const set = seatSockets.get(seatId);
    if (!set) return;
    set.delete(socket);
    if (set.size === 0) {
      roomManager.setConnected(seatId, false);
    }
  };

  io.on('connection', (socket) => {
    const checkRate = attachRateLimit();
    const parsedAuth = socketAuthSchema.safeParse(socket.handshake.auth);
    const role = parsedAuth.success ? parsedAuth.data.role : 'client';
    const sourceKey = (socket.handshake.address || 'unknown').trim().toLowerCase();
    socketBoundSeat.set(socket.id, null);

    const getBoundSeat = (): SeatId | null => socketBoundSeat.get(socket.id) ?? null;
    const setBoundSeat = (seat: SeatId | null): void => {
      socketBoundSeat.set(socket.id, seat);
    };

    if (role === 'host') {
      hostSockets.add(socket);
      socket.emit('state:host', roomManager.getHostView());
    } else {
      const maybeSeat = roomManager.verifySeatToken(parsedAuth.success ? parsedAuth.data.token : undefined);
      if (maybeSeat !== null) {
        setBoundSeat(maybeSeat);
        trackSeatSocket(maybeSeat, socket);
        roomManager.setConnected(maybeSeat, true);
      }
      socket.emit('state:client', roomManager.getClientView(getBoundSeat()));
    }

    socket.on('host:revealPin', (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRate() || role !== 'host') {
        ack?.({ ok: false, error: 'PIN表示はTV画面からのみ利用できます' });
        return;
      }
      const p = revealPinSchema.safeParse(payload);
      if (!p.success) {
        ack?.({ ok: false, error: '座席の指定が正しくありません' });
        return;
      }
      const res = roomManager.getSeatReclaimPin(p.data.seatId);
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      ack?.({ ok: true, seatId: res.seatId, pin: res.pin, expiresInMs: 12_000 });
    });

    socket.on('seat:join', (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRate()) {
        ack?.({ ok: false, error: '操作が多すぎます' });
        return;
      }
      const p = joinSeatSchema.safeParse(payload);
      if (!p.success) {
        ack?.({ ok: false, error: '入力内容が正しくありません' });
        return;
      }
      const prev = getBoundSeat();
      if (prev !== null) {
        untrackSeatSocket(prev, socket);
        setBoundSeat(null);
      }
      const res = roomManager.joinSeat(p.data.seatId, p.data.name);
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      setBoundSeat(res.seatId);
      trackSeatSocket(res.seatId, socket);
      ack?.({ ok: true, seatId: res.seatId, token: res.token, view: res.view });
    });

    socket.on('seat:leave', (ack?: (res: unknown) => void) => {
      const prev = getBoundSeat();
      if (!checkRate() || prev === null) {
        ack?.({ ok: false, error: '退席できません' });
        return;
      }
      untrackSeatSocket(prev, socket);
      setBoundSeat(null);
      const res = roomManager.leaveSeat(prev);
      socket.emit('state:client', roomManager.getClientView(null));
      ack?.(res);
    });

    socket.on('seat:reclaim', (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRate()) {
        ack?.({ ok: false, error: '操作が多すぎます' });
        return;
      }
      const p = reclaimPinSchema.safeParse(payload);
      if (!p.success) {
        ack?.({ ok: false, error: '4桁の数字を入力してください' });
        return;
      }
      const prev = getBoundSeat();
      if (prev !== null) {
        untrackSeatSocket(prev, socket);
        setBoundSeat(null);
      }
      const res = roomManager.reclaimWithPin(p.data.seatId, p.data.pin, sourceKey);
      if (!res.ok) {
        ack?.({ ok: false, error: res.error });
        return;
      }
      setBoundSeat(res.seatId);
      trackSeatSocket(res.seatId, socket);
      ack?.({ ok: true, seatId: res.seatId, token: res.token, view: res.view });
    });

    socket.on('action:submit', (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRate()) {
        ack?.({ ok: false, error: '操作が多すぎます' });
        return;
      }
      const p = actionPayloadSchema.safeParse(payload);
      if (!p.success) {
        ack?.({ ok: false, error: '不正な操作リクエストです' });
        return;
      }
      const res = roomManager.handleAction(role === 'host' ? null : getBoundSeat(), p.data);
      ack?.(res);
    });

    socket.on('presentation:skip', (ack?: (res: unknown) => void) => {
      if (!checkRate() || role !== 'host') {
        ack?.({ ok: false });
        return;
      }
      roomManager.skipPresentationNow();
      ack?.({ ok: true });
    });

    socket.on('sync:request', () => {
      if (!checkRate()) return;
      if (role === 'host') {
        socket.emit('state:host', roomManager.getHostView());
      } else {
        socket.emit('state:client', roomManager.getClientView(getBoundSeat()));
      }
    });

    socket.on('disconnect', () => {
      const bound = getBoundSeat();
      socketBoundSeat.delete(socket.id);
      if (role === 'host') {
        hostSockets.delete(socket);
      } else if (bound !== null) {
        untrackSeatSocket(bound, socket);
      }
    });
  });

  // Dev Vite middleware or production static SPA
  if (!isProd && opts?.port === undefined) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: baseDir,
      server: { middlewareMode: true, hmr: { server, path: '/__vite_hmr' } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distClient = path.join(baseDir, 'dist', 'client');
    if (fs.existsSync(distClient)) {
      app.use(express.static(distClient, { dotfiles: 'deny' }));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distClient, 'index.html'));
      });
    } else {
      app.get('*', (_req, res) => {
        res.status(503).send('dist/client が見つかりません。');
      });
    }
  }

  const portsToTry =
    explicitPort !== undefined ? [explicitPort] : [3000, 3001, 3002, 3003, 3004, 3005, 3006, 3007, 3008, 3009, 3010];
  let bound = false;
  for (const port of portsToTry) {
    try {
      await new Promise<void>((resolve, reject) => {
        const onErr = (err: NodeJS.ErrnoException) => {
          server.off('listening', onListen);
          reject(err);
        };
        const onListen = () => {
          server.off('error', onErr);
          resolve();
        };
        server.once('error', onErr);
        server.once('listening', onListen);
        server.listen(port, '0.0.0.0');
      });
      const addr = server.address();
      activePort = typeof addr === 'object' && addr ? addr.port : port;
      allowedHosts = buildAllowedHosts(activePort);
      roomManager.setLanUrls(buildLanUrls(activePort));
      bound = true;
      break;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'EADDRINUSE' && explicitPort === undefined) {
        continue;
      }
      throw err;
    }
  }

  if (!bound) {
    throw new Error('利用可能なポート（3000〜3010）が見つかりませんでした');
  }

  const close = async () => {
    await roomManager.flush();
    io.disconnectSockets(true);
    await new Promise<void>((resolve) => io.close(() => resolve()));
    server.closeAllConnections?.();
    if (server.listening) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };

  return { port: activePort, close, roomManager };
}

const isDirectEntry =
  process.argv[1] &&
  (process.argv[1].endsWith('server.cjs') ||
    process.argv[1].endsWith('src/server/index.ts') ||
    process.argv[1].endsWith('src\\server\\index.ts'));

if (isDirectEntry) {
  startServer()
    .then(({ port, close }) => {
      const urls = buildLanUrls(port);
      console.log(`キャプテン・ソナー：深海四つ巴戦 起動完了`);
      console.log(`  TV画面:   http://localhost:${port}/tv`);
      console.log(`  スマホ参加: ${urls.join(', ')}`);
      if (process.env.AUTO_OPEN_BROWSER === '1') {
        openBrowser(`http://localhost:${port}/tv`);
      }
      const shutdown = async () => {
        await close();
        process.exit(0);
      };
      process.once('SIGINT', () => void shutdown());
      process.once('SIGTERM', () => void shutdown());
    })
    .catch((err) => {
      console.error('サーバー起動エラー:', err);
      process.exit(1);
    });
}
