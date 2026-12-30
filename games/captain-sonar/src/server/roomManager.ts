import crypto from 'node:crypto';
import { chooseBotAction } from '../bot/botPlayer';
import {
  applyAction,
  createInitialState,
  seatJoinLobby,
  seatLeaveLobby,
  toClientView,
  toHostView,
  transitionFromTurnOrderRoll,
} from '../engine/reducer';
import { ALL_SEATS } from '../shared/constants';
import type {
  ActionPayload,
  ClientView,
  EngineEvent,
  GameState,
  HostView,
  PresentationState,
  SeatId,
} from '../shared/types';
import {
  AtomicPersistence,
  createInitialCredentials,
  generateReclaimPin,
  generateSeatToken,
  verifyTokenConstantTime,
} from './persistence';

export interface BroadcastHooks {
  onHostUpdate: (view: HostView) => void;
  onClientUpdate: (seatId: SeatId, view: ClientView) => void;
  onPersonalNotice: (seatId: SeatId, notice: { kind: string; title: string; subtitle?: string }) => void;
  onDisconnectSeat: (seatId: SeatId, reason: string) => void;
}

const PRESENTATION_DURATIONS_MS: Record<PresentationState['kind'], number> = {
  TURN_ORDER_ROLL: 2400,
  NAVIGATION_REVEAL: 2400,
  TORPEDO_STRIKE: 3400,
  SONAR_SCAN: 2000,
  MINEFIELD_SHRINK: 2800,
};

export class RoomManager {
  private state: GameState;
  private seatTokens: Record<number, string>;
  private reclaimPins: Record<number, string>;
  private activePresentation: PresentationState | null = null;
  private presentationTimer: ReturnType<typeof setTimeout> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private turnFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private seenActionIds: string[] = [];
  private seenActionSet = new Set<string>();
  private readonly persistence: AtomicPersistence;
  private lanUrls: string[];
  private readonly hooks: BroadcastHooks;
  private readonly botDelayMs: number;
  private readonly turnTimeoutMs: number;
  private readonly presentationDurationMs?: number;
  private readonly disableAutoTimers: boolean;
  private readonly pinCooldownMs: number;
  private readonly pinFailures = new Map<string, { count: number; cooldownUntil: number }>();

  constructor(
    baseDir: string,
    lanUrls: string[],
    hooks: BroadcastHooks,
    opts?: {
      botDelayMs?: number;
      turnTimeoutMs?: number;
      presentationDurationMs?: number;
      pinCooldownMs?: number;
      seed?: number;
      disableAutoTimers?: boolean;
      syncOnWrite?: boolean;
      disablePersistence?: boolean;
    }
  ) {
    this.persistence = new AtomicPersistence(baseDir, {
      ...(opts?.syncOnWrite !== undefined ? { syncOnWrite: opts.syncOnWrite } : {}),
      ...(opts?.disablePersistence !== undefined ? { disabled: opts.disablePersistence } : {}),
    });
    this.lanUrls = lanUrls;
    this.hooks = hooks;
    this.botDelayMs = opts?.botDelayMs ?? 800;
    this.turnTimeoutMs = opts?.turnTimeoutMs ?? 75_000;
    this.pinCooldownMs = opts?.pinCooldownMs ?? 30_000;
    if (opts?.presentationDurationMs !== undefined) {
      this.presentationDurationMs = opts.presentationDurationMs;
    }
    const creds = createInitialCredentials();
    this.seatTokens = creds.seatTokens;
    this.reclaimPins = creds.reclaimPins;
    const seed = opts?.seed ?? this.randomSeed();
    this.state = createInitialState(seed);
    this.disableAutoTimers = Boolean(opts?.disableAutoTimers);
  }

  private randomSeed(): number {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0]! >>> 0;
  }

  setLanUrls(urls: string[]): void {
    this.lanUrls = urls;
    this.broadcastAll();
  }

  async hydrate(): Promise<void> {
    const loaded = await this.persistence.load();
    if (!loaded) return;
    this.state = loaded.state;
    this.seatTokens = loaded.seatTokens;
    this.reclaimPins = loaded.reclaimPins;
    // Reset persisted human connection flags because no sockets exist after server restart
    for (const s of ALL_SEATS) {
      const p = this.state.players[s];
      if (p && p.joined && !p.isBot) {
        p.connected = false;
      }
    }
    // Recover cleanly if server restarted during TURN_ORDER_ROLL
    if (this.state.phase === 'TURN_ORDER_ROLL') {
      this.state = transitionFromTurnOrderRoll(this.state);
    }
    this.scheduleNextAutoStep();
  }

  async flush(): Promise<void> {
    this.clearTimers();
    await this.persistence.flush();
  }

  private clearTimers(): void {
    if (this.presentationTimer) {
      clearTimeout(this.presentationTimer);
      this.presentationTimer = null;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.turnFallbackTimer) {
      clearTimeout(this.turnFallbackTimer);
      this.turnFallbackTimer = null;
    }
  }

  getState(): GameState {
    return this.state;
  }

  getHostView(): HostView {
    return toHostView(this.state, this.lanUrls, this.activePresentation);
  }

  getClientView(seatId: SeatId | null): ClientView {
    return toClientView(this.state, seatId, this.activePresentation);
  }

  getSeatReclaimPin(
    seatId: SeatId
  ): { ok: true; seatId: SeatId; pin: string } | { ok: false; error: string } {
    const p = this.state.players[seatId];
    if (!p || !p.joined || p.isBot) {
      return { ok: false, error: 'その席には再参加PINがありません' };
    }
    const pin = this.reclaimPins[seatId];
    if (!pin) {
      return { ok: false, error: '再参加PINが見つかりません' };
    }
    return { ok: true, seatId, pin };
  }

  verifySeatToken(token: string | undefined): SeatId | null {
    if (!token) return null;
    for (const s of ALL_SEATS) {
      if (this.state.players[s]?.joined && !this.state.players[s]?.isBot) {
        if (verifyTokenConstantTime(token, this.seatTokens[s])) {
          return s;
        }
      }
    }
    return null;
  }

  setConnected(seatId: SeatId, connected: boolean): void {
    const p = this.state.players[seatId];
    if (!p || !p.joined || p.isBot) return;
    if (p.connected !== connected) {
      p.connected = connected;
      this.persist();
      this.broadcastAll();
      this.scheduleNextAutoStep();
    }
  }

  joinSeat(
    seatId: SeatId,
    name: string
  ): { ok: true; seatId: SeatId; token: string; view: ClientView } | { ok: false; error: string } {
    const res = seatJoinLobby(this.state, seatId, name);
    if (res.error) return { ok: false, error: res.error };
    this.state = res.state;
    const newToken = generateSeatToken();
    const newPin = generateReclaimPin();
    this.seatTokens[seatId] = newToken;
    this.reclaimPins[seatId] = newPin;
    this.clearPinFailuresForSeat(seatId);
    this.persist();
    this.broadcastAll();
    return { ok: true, seatId, token: newToken, view: this.getClientView(seatId) };
  }

  leaveSeat(seatId: SeatId): { ok: boolean; error?: string } {
    const res = seatLeaveLobby(this.state, seatId);
    if (res.error) return { ok: false, error: res.error };
    this.state = res.state;
    this.seatTokens[seatId] = generateSeatToken();
    this.reclaimPins[seatId] = generateReclaimPin();
    this.clearPinFailuresForSeat(seatId);
    this.persist();
    this.broadcastAll();
    return { ok: true };
  }

  private clearPinFailuresForSeat(seatId: SeatId): void {
    const prefix = `${seatId}:`;
    for (const k of [...this.pinFailures.keys()]) {
      if (k.startsWith(prefix)) this.pinFailures.delete(k);
    }
  }

  reclaimWithPin(
    seatId: SeatId,
    pin: string,
    sourceKey = 'unknown'
  ): { ok: true; seatId: SeatId; token: string; view: ClientView } | { ok: false; error: string } {
    const p = this.state.players[seatId];
    if (!p || !p.joined || p.isBot) {
      return { ok: false, error: 'その席は引き継ぎ対象ではありません' };
    }
    const failKey = `${seatId}:${sourceKey}`;
    const now = Date.now();
    const entry = this.pinFailures.get(failKey);
    if (entry && entry.cooldownUntil > now) {
      const waitSec = Math.max(1, Math.ceil((entry.cooldownUntil - now) / 1000));
      return { ok: false, error: `PIN入力失敗が続いたためロック中です（あと約${waitSec}秒）` };
    }

    if (!verifyTokenConstantTime(pin, this.reclaimPins[seatId])) {
      const prevCount = entry && entry.cooldownUntil <= now && entry.cooldownUntil > 0 ? 0 : entry?.count ?? 0;
      const nextCount = prevCount + 1;
      if (nextCount >= 5) {
        this.pinFailures.set(failKey, { count: nextCount, cooldownUntil: now + this.pinCooldownMs });
        return { ok: false, error: 'PIN入力失敗が5回続いたため、しばらくロックします' };
      }
      this.pinFailures.set(failKey, { count: nextCount, cooldownUntil: 0 });
      return { ok: false, error: `4桁PINが一致しません（残り${5 - nextCount}回で一時ロック）` };
    }

    this.pinFailures.delete(failKey);
    this.clearPinFailuresForSeat(seatId);
    this.hooks.onDisconnectSeat(seatId, '別の端末がこの席を引き継ぎました');
    const newToken = generateSeatToken();
    const newPin = generateReclaimPin();
    this.seatTokens[seatId] = newToken;
    this.reclaimPins[seatId] = newPin;
    p.connected = true;
    this.persist();
    this.broadcastAll();
    this.scheduleNextAutoStep();
    return { ok: true, seatId, token: newToken, view: this.getClientView(seatId) };
  }

  handleAction(
    actorSeat: SeatId | null,
    action: ActionPayload
  ): { ok: boolean; error?: string; deduplicated?: boolean } {
    const isAdminOverride =
      action.type === 'RETURN_TO_LOBBY' || action.type === 'REMATCH' || action.type === 'ADVANCE_FINALE';

    if (this.seenActionSet.has(action.actionId)) {
      return { ok: true, deduplicated: true };
    }

    if (this.activePresentation && !isAdminOverride) {
      return { ok: false, error: 'TV画面の演出が終わるまでお待ちください' };
    }

    const res = applyAction(this.state, actorSeat, action);
    if (res.error) {
      return { ok: false, error: res.error };
    }

    this.recordActionId(action.actionId);
    this.state = res.state;

    // Emit personal intel notifications strictly to owning seats
    for (const ev of res.events) {
      if (ev.kind === 'PERSONAL_INTEL' && ev.seatId !== undefined) {
        this.hooks.onPersonalNotice(ev.seatId, {
          kind: 'PERSONAL_INTEL',
          title: ev.title,
          ...(ev.subtitle ? { subtitle: ev.subtitle } : {}),
        });
      }
    }

    if (action.type === 'RETURN_TO_LOBBY') {
      this.clearPresentation();
    } else {
      if (action.type === 'REMATCH') {
        this.clearPresentation();
      }
      this.maybeStartPresentation(res.events);
    }

    this.persist();
    this.broadcastAll();
    this.scheduleNextAutoStep();
    return { ok: true };
  }

  private recordActionId(id: string): void {
    this.seenActionSet.add(id);
    this.seenActionIds.push(id);
    if (this.seenActionIds.length > 250) {
      const oldest = this.seenActionIds.shift();
      if (oldest) this.seenActionSet.delete(oldest);
    }
  }

  private clearPresentation(): void {
    if (this.presentationTimer) {
      clearTimeout(this.presentationTimer);
      this.presentationTimer = null;
    }
    this.activePresentation = null;
  }

  private maybeStartPresentation(events: EngineEvent[]): void {
    if (this.disableAutoTimers) return;
    const priority =
      events.find((e) => e.kind === 'TURN_ORDER_ROLL') ??
      events.find((e) => e.kind === 'MINEFIELD_SHRINK') ??
      events.find((e) => e.kind === 'TORPEDO_STRIKE') ??
      events.find((e) => e.kind === 'SONAR_SCAN') ??
      events.find((e) => e.kind === 'NAVIGATION_REVEAL');

    if (!priority || priority.kind === 'PERSONAL_INTEL') return;
    const kind = priority.kind;
    const durationMs = this.presentationDurationMs ?? PRESENTATION_DURATIONS_MS[kind];

    this.clearPresentation();
    this.activePresentation = {
      id: `pres_${Date.now()}_${this.state.version}`,
      kind,
      title: priority.title,
      subtitle: priority.subtitle ?? '',
      durationMs,
      startedAt: Date.now(),
      ...(priority.turnOrder ? { turnOrder: priority.turnOrder } : {}),
      ...(priority.blastTarget ? { blastTarget: priority.blastTarget } : {}),
      ...(priority.blastHits ? { blastHits: priority.blastHits } : {}),
      ...(priority.highlightSector ? { highlightSector: priority.highlightSector } : {}),
      ...(priority.highlightCore !== undefined ? { highlightCore: priority.highlightCore } : {}),
      ...(priority.newMineRing !== undefined ? { newMineRing: priority.newMineRing } : {}),
      ...(priority.moveSummary ? { moveSummary: priority.moveSummary } : {}),
    };

    this.presentationTimer = setTimeout(() => {
      this.activePresentation = null;
      this.presentationTimer = null;
      if (this.state.phase === 'TURN_ORDER_ROLL') {
        this.state = transitionFromTurnOrderRoll(this.state);
        this.persist();
      }
      this.broadcastAll();
      this.scheduleNextAutoStep();
    }, durationMs);
  }

  skipPresentationNow(): void {
    if (!this.activePresentation) return;
    this.clearPresentation();
    if (this.state.phase === 'TURN_ORDER_ROLL') {
      this.state = transitionFromTurnOrderRoll(this.state);
      this.persist();
    }
    this.broadcastAll();
    this.scheduleNextAutoStep();
  }

  private scheduleNextAutoStep(): void {
    if (this.disableAutoTimers) return;
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.turnFallbackTimer) {
      clearTimeout(this.turnFallbackTimer);
      this.turnFallbackTimer = null;
    }
    if (this.activePresentation) return;

    // 1. Check bots needing action
    const botSeat = this.findPendingBotSeat();
    if (botSeat !== null) {
      this.botTimer = setTimeout(() => {
        this.botTimer = null;
        if (this.activePresentation) return;
        const act = chooseBotAction(this.state, botSeat);
        if (act) {
          this.handleAction(botSeat, act);
        }
      }, this.botDelayMs);
      return;
    }

    // 2. Disconnected human timeout safeguard so match never stalls
    if (this.state.phase === 'DEPLOY') {
      const seat = this.state.activeSeats.find((s) => {
        const p = this.state.players[s]!;
        return !p.isBot && !p.connected && !p.deployConfirmed;
      });
      if (seat !== undefined) {
        this.turnFallbackTimer = setTimeout(() => {
          this.turnFallbackTimer = null;
          const p = this.state.players[seat];
          if (this.state.phase === 'DEPLOY' && p && !p.isBot && !p.connected && !p.deployConfirmed) {
            const act = chooseBotAction(this.state, seat);
            if (act) this.handleAction(seat, act);
          }
        }, this.turnTimeoutMs);
      }
      return;
    }

    if (this.state.phase === 'NAVIGATION') {
      const seat = this.state.activeSeats.find((s) => {
        const p = this.state.players[s]!;
        return !p.isBot && !p.connected && !p.moveConfirmed;
      });
      if (seat !== undefined) {
        this.turnFallbackTimer = setTimeout(() => {
          this.turnFallbackTimer = null;
          const p = this.state.players[seat];
          if (this.state.phase === 'NAVIGATION' && p && !p.isBot && !p.connected && !p.moveConfirmed) {
            const act = chooseBotAction(this.state, seat);
            if (act) this.handleAction(seat, act);
          }
        }, this.turnTimeoutMs);
      }
      return;
    }

    if (this.state.phase === 'TACTICAL') {
      const seat = this.state.currentTurnSeat;
      if (seat !== null && !this.state.players[seat]?.isBot && !this.state.players[seat]?.connected) {
        this.turnFallbackTimer = setTimeout(() => {
          this.turnFallbackTimer = null;
          if (this.state.phase === 'TACTICAL' && this.state.currentTurnSeat === seat && !this.state.players[seat]?.connected) {
            const act = chooseBotAction(this.state, seat);
            if (act) this.handleAction(seat, act);
          }
        }, this.turnTimeoutMs);
      }
    }
  }

  private findPendingBotSeat(): SeatId | null {
    if (this.state.phase === 'DEPLOY') {
      for (const s of this.state.activeSeats) {
        const p = this.state.players[s]!;
        if (p.isBot && !p.deployConfirmed) return s;
      }
      return null;
    }
    if (this.state.phase === 'NAVIGATION') {
      for (const s of this.state.activeSeats) {
        const p = this.state.players[s]!;
        if (p.isBot && !p.moveConfirmed) return s;
      }
      return null;
    }
    if (this.state.phase === 'TACTICAL') {
      const s = this.state.currentTurnSeat;
      if (s !== null && this.state.players[s]?.isBot) return s;
    }
    return null;
  }

  private persist(): void {
    this.persistence.scheduleSave({
      schemaVersion: 1,
      savedAt: Date.now(),
      state: this.state,
      seatTokens: this.seatTokens,
      reclaimPins: this.reclaimPins,
    });
  }

  broadcastAll(): void {
    this.hooks.onHostUpdate(this.getHostView());
    for (const s of ALL_SEATS) {
      if (this.state.players[s]?.joined && !this.state.players[s]?.isBot) {
        this.hooks.onClientUpdate(s, this.getClientView(s));
      }
    }
  }
}
