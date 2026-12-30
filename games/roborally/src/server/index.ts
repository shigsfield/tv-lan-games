import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import {
  AddBotPayloadSchema,
  ClaimSeatPayloadSchema,
  FillBotsPayloadSchema,
  GameActionEnvelopeSchema,
  LobbyConfigurePayloadSchema,
  ReclaimPinPayloadSchema,
  ReleaseSeatPayloadSchema,
  RemoveBotPayloadSchema,
  SelectLanIpPayloadSchema,
  SetDemoStepPayloadSchema,
  StartMatchPayloadSchema,
  TvPresentationDonePayloadSchema,
} from '../shared/protocol';
import {
  buildHostAllowlist,
  detectLanIpv4Addresses,
  generateLanCandidates,
  isAllowedHostHeader,
  isAllowedOriginHeader,
} from './network';
import { AtomicPersistence } from './persistence';
import { RoomManager } from './roomManager';

function resolveAppRoot(): string {
  const dir =
    typeof __dirname !== 'undefined'
      ? __dirname
      : path.dirname(fileURLToPath(import.meta.url));
  const baseName = path.basename(dir);
  if (baseName === 'dist') {
    return path.resolve(dir, '..');
  }
  return path.resolve(dir, '../..');
}

function createRateLimiter(maxPerSecond: number) {
  const buckets = new Map<string, number[]>();
  return (socketId: string): boolean => {
    const now = Date.now();
    const list = (buckets.get(socketId) ?? []).filter((t) => now - t < 1000);
    if (list.length >= maxPerSecond) {
      buckets.set(socketId, list);
      return false;
    }
    list.push(now);
    buckets.set(socketId, list);
    return true;
  };
}

function openBrowserSafely(url: string): void {
  const platform = process.platform;
  if (platform === 'darwin') {
    execFile('open', [url], () => {});
  } else if (platform === 'win32') {
    execFile('cmd.exe', ['/c', 'start', '', url], () => {});
  } else {
    execFile('xdg-open', [url], () => {});
  }
}

export interface RunningGameServer {
  httpServer: http.Server;
  io: SocketIOServer;
  room: RoomManager;
  port: number;
  close: () => Promise<void>;
}

export async function createAndStartServer(options?: {
  port?: number;
  disablePersistence?: boolean;
  persistenceDir?: string;
  botDelayMs?: number;
  disconnectFallbackMs?: number;
  silent?: boolean;
}): Promise<RunningGameServer> {
  const appRoot = resolveAppRoot();
  const isProd = process.env.NODE_ENV === 'production';
  const distClientDir = path.join(appRoot, 'dist', 'client');
  const assetsDir = path.join(appRoot, 'assets');

  const forcedPort =
    options?.port ?? (process.env.PORT !== undefined ? Number(process.env.PORT) : undefined);
  const candidatePorts =
    forcedPort !== undefined ? [forcedPort] : Array.from({ length: 11 }, (_, i) => 3000 + i);

  const app = express();
  app.disable('x-powered-by');
  const httpServer = http.createServer(app);

  let boundPort = candidatePorts[0]!;
  let listened = false;
  for (const p of candidatePorts) {
    try {
      await new Promise<void>((resolve, reject) => {
        const onErr = (err: NodeJS.ErrnoException) => {
          httpServer.off('listening', onOk);
          reject(err);
        };
        const onOk = () => {
          httpServer.off('error', onErr);
          resolve();
        };
        httpServer.once('error', onErr);
        httpServer.once('listening', onOk);
        httpServer.listen(p, '0.0.0.0');
      });
      const addr = httpServer.address();
      boundPort = typeof addr === 'object' && addr ? addr.port : p;
      listened = true;
      break;
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'EADDRINUSE' && forcedPort === undefined) {
        continue;
      }
      throw err;
    }
  }
  if (!listened) {
    throw new Error('利用可能なポート（3000〜3010）が見つかりませんでした');
  }

  const lanIps = detectLanIpv4Addresses();
  const allowlist = buildHostAllowlist(boundPort, lanIps);
  const lanCandidates = await generateLanCandidates(boundPort, lanIps);

  const persistence = options?.disablePersistence
    ? null
    : new AtomicPersistence(options?.persistenceDir ?? appRoot);
  const room = new RoomManager({
    persistence,
    port: boundPort,
    lanCandidates,
    botDelayMs: options?.botDelayMs,
    disconnectFallbackMs: options?.disconnectFallbackMs,
  });
  await room.hydrate();

  // Strict DNS-rebinding & offline CSP middleware
  app.use((req, res, next) => {
    if (!isAllowedHostHeader(req.headers.host, allowlist)) {
      res.status(403).type('text/plain').send('Forbidden Host');
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (isProd) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ws: http:; object-src 'none'; frame-ancestors 'none'"
      );
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'roborally-tv-lan',
      port: boundPort,
      phase: room.getPhase(),
      lanUrls: lanCandidates.map((c) => c.playUrl),
    });
  });

  if (fs.existsSync(assetsDir)) {
    app.use(
      '/audio',
      express.static(path.join(assetsDir, 'audio'), { dotfiles: 'deny', fallthrough: false })
    );
  }

  const io = new SocketIOServer(httpServer, {
    maxHttpBufferSize: 64_000,
    connectionStateRecovery: {
      maxDisconnectionDuration: 120_000,
      skipMiddlewares: false,
    },
    allowRequest: (req, callback) => {
      const hostOk = isAllowedHostHeader(req.headers.host, allowlist);
      const originOk = isAllowedOriginHeader(req.headers.origin, allowlist);
      if (!hostOk || !originOk) {
        callback('Forbidden origin or host', false);
        return;
      }
      callback(null, true);
    },
  });

  const allowEvent = createRateLimiter(25);
  room.attachServer(io);

  io.on('connection', (socket) => {
    room.registerSocket(socket);

    const guard = (ack: unknown, fn: () => unknown) => {
      const reply = typeof ack === 'function' ? (ack as (v: unknown) => void) : null;
      if (!allowEvent(socket.id)) {
        reply?.({ ok: false, error: '操作が速すぎます。少し待ってください' });
        return;
      }
      try {
        const result = fn();
        if (result !== undefined) reply?.(result);
      } catch {
        reply?.({ ok: false, error: '入力内容を処理できませんでした' });
      }
    };

    socket.on('seat:claim', (raw, ack) =>
      guard(ack, () => {
        const parsed = ClaimSeatPayloadSchema.safeParse(raw);
        if (!parsed.success) return { ok: false, error: '名前は1〜12文字で入力してください' };
        return room.claimSeat(socket, parsed.data.seatIndex, parsed.data.displayName);
      })
    );

    socket.on('seat:release', (raw, ack) =>
      guard(ack, () => {
        const parsed = ReleaseSeatPayloadSchema.safeParse(raw ?? {});
        if (!parsed.success) return { ok: false, error: 'リクエスト形式が不正です' };
        return room.releaseSeat(socket);
      })
    );

    socket.on('seat:reclaimPin', (raw, ack) =>
      guard(ack, () => {
        const parsed = ReclaimPinPayloadSchema.safeParse(raw);
        if (!parsed.success) return { ok: false, error: '4桁の数字PINを入力してください' };
        return room.reclaimSeatByPin(socket, parsed.data.seatIndex, parsed.data.pin);
      })
    );

    socket.on('lobby:addBot', (raw, ack) =>
      guard(ack, () => {
        const parsed = AddBotPayloadSchema.safeParse(raw ?? {});
        if (!parsed.success) return { ok: false, error: 'AI設定が不正です' };
        return room.addBot(parsed.data.seatIndex, parsed.data.persona);
      })
    );

    socket.on('lobby:removeBot', (raw, ack) =>
      guard(ack, () => {
        const parsed = RemoveBotPayloadSchema.safeParse(raw);
        if (!parsed.success) return { ok: false, error: 'AI削除の指定が不正です' };
        return room.removeBot(parsed.data.seatIndex);
      })
    );

    socket.on('lobby:fillBots', (raw, ack) =>
      guard(ack, () => {
        const parsed = FillBotsPayloadSchema.safeParse(raw ?? {});
        if (!parsed.success) return { ok: false, error: 'AI補充の指定が不正です' };
        return room.fillBots(parsed.data.targetCount);
      })
    );

    socket.on('lobby:configure', (raw, ack) =>
      guard(ack, () => {
        const parsed = LobbyConfigurePayloadSchema.safeParse(raw ?? {});
        if (!parsed.success) return { ok: false, error: '設定値が範囲外です' };
        return room.configure(
          parsed.data.courseId,
          parsed.data.maxRounds,
          parsed.data.turnTimerSeconds
        );
      })
    );

    socket.on('lobby:openBriefing', (_raw, ack) => guard(ack, () => room.openBriefing()));

    socket.on('lobby:setDemoStep', (raw, ack) =>
      guard(ack, () => {
        const parsed = SetDemoStepPayloadSchema.safeParse(raw);
        if (!parsed.success) return { ok: false, error: 'デモステップが不正です' };
        return room.setDemoStep(parsed.data.step);
      })
    );

    socket.on('lobby:finishBriefing', (_raw, ack) => guard(ack, () => room.finishBriefing()));

    socket.on('lobby:startMatch', (raw, ack) =>
      guard(ack, () => {
        const parsed = StartMatchPayloadSchema.safeParse(raw ?? {});
        if (!parsed.success) return { ok: false, error: '開始設定が不正です' };
        return room.startMatch(Boolean(parsed.data.skipBriefing));
      })
    );

    socket.on('host:selectLanIp', (raw, ack) =>
      guard(ack, () => {
        const parsed = SelectLanIpPayloadSchema.safeParse(raw);
        if (!parsed.success) return { ok: false, error: 'IP指定が不正です' };
        return room.selectLanIp(parsed.data.ip);
      })
    );

    socket.on('game:action', (raw, ack) =>
      guard(ack, () => {
        const parsed = GameActionEnvelopeSchema.safeParse(raw);
        if (!parsed.success) return { ok: false, error: '無効な操作データです' };
        return room.handleClientAction(socket, parsed.data.actionId, parsed.data.action);
      })
    );

    socket.on('tv:presentationDone', (raw) => {
      if (!allowEvent(socket.id)) return;
      const parsed = TvPresentationDonePayloadSchema.safeParse(raw);
      if (parsed.success) {
        room.handleTvPresentationDone(parsed.data.eventId);
      }
    });

    socket.on('game:returnHome', (_raw, ack) => guard(ack, () => room.returnHome()));
    socket.on('game:rematch', (_raw, ack) => guard(ack, () => room.rematch()));

    socket.on('disconnect', () => {
      room.unregisterSocket(socket);
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: appRoot,
      appType: 'spa',
      server: {
        middlewareMode: true,
        hmr: { server: httpServer, path: '/__vite_hmr' },
      },
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distClientDir, { dotfiles: 'deny' }));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ ok: false, error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distClientDir, 'index.html'));
    });
  }

  const onExitFlush = () => persistence?.flushSyncOnExit();
  process.once('SIGINT', () => {
    onExitFlush();
    process.exit(0);
  });
  process.once('SIGTERM', () => {
    onExitFlush();
    process.exit(0);
  });

  if (!options?.silent) {
    const tvUrl = `http://localhost:${boundPort}/tv`;
    console.log(`ロボラリー LANサーバー起動: ${tvUrl}`);
    for (const c of lanCandidates) {
      console.log(`  スマホ参加URL: ${c.playUrl}`);
    }
    if (process.env.AUTO_OPEN_BROWSER === '1') {
      openBrowserSafely(tvUrl);
    }
  }

  return {
    httpServer,
    io,
    room,
    port: boundPort,
    close: async () => {
      room.dispose();
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith('server.cjs') || process.argv[1].endsWith('src/server/index.ts'));

if (isDirectEntry) {
  createAndStartServer().catch((err) => {
    console.error('サーバー起動エラー:', err);
    process.exit(1);
  });
}
