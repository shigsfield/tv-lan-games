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
import type {
  ActionPayload,
  ClanId,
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
  INITIATIVE_REVEAL: 1800,
  CARD_EFFECT: 1600,
  ROUND_RESOLUTION: 4000,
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

  constructor(
    baseDir: string,
    lanUrls: string[],
    hooks: BroadcastHooks,
    opts?: {
      botDelayMs?: number;
      turnTimeoutMs?: number;
      presentationDurationMs?: number;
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

  private readonly disableAutoTimers: boolean;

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
    return toHostView(this.state, this.reclaimPins, this.lanUrls, this.activePresentation);
  }

  getClientView(seatId: SeatId | null): ClientView {
    return toClientView(this.state, seatId, this.activePresentation);
  }

  verifySeatToken(token: string | undefined): SeatId | null {
    if (!token) return null;
    for (const s of [0, 1, 2, 3, 4] as SeatId[]) {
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
    name: string,
    clanId?: ClanId
  ): { ok: true; seatId: SeatId; token: string; view: ClientView } | { ok: false; error: string } {
    const res = seatJoinLobby(this.state, seatId, name, clanId);
    if (res.error) return { ok: false, error: res.error };
    this.state = res.state;
    const newToken = generateSeatToken();
    const newPin = generateReclaimPin();
    this.seatTokens[seatId] = newToken;
    this.reclaimPins[seatId] = newPin;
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
    this.persist();
    this.broadcastAll();
    return { ok: true };
  }

  reclaimWithPin(
    seatId: SeatId,
    pin: string
  ): { ok: true; seatId: SeatId; token: string; view: ClientView } | { ok: false; error: string } {
    const p = this.state.players[seatId];
    if (!p || !p.joined || p.isBot) {
      return { ok: false, error: 'その席は引き継ぎ対象ではありません' };
    }
    if (!verifyTokenConstantTime(pin, this.reclaimPins[seatId])) {
      return { ok: false, error: '4桁PINが一致しません（TV画面の番号をご確認ください）' };
    }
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
    // Allow RETURN_TO_LOBBY / ADVANCE_FINALE / REMATCH even during presentation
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

    // Emit personal notifications (e.g. Scout / Scorpion peek) only to the owning seat
    for (const ev of res.events) {
      if (ev.kind === 'SCOUT_REVEAL' && ev.seatId !== undefined) {
        this.hooks.onPersonalNotice(ev.seatId, {
          kind: 'SCOUT_REVEAL',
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
    // Prioritize most impactful TV-first presentation
    const priority =
      events.find((e) => e.kind === 'TURN_ORDER_ROLL') ??
      events.find((e) => e.kind === 'ROUND_RESOLUTION') ??
      events.find((e) => e.kind === 'INITIATIVE_REVEAL') ??
      events.find((e) => e.kind === 'CARD_EFFECT') ??
      events.find((e) => e.kind === 'SHUGENJA_REMOVE');

    if (!priority) return;
    const kind: PresentationState['kind'] =
      priority.kind === 'SHUGENJA_REMOVE' ? 'CARD_EFFECT' : (priority.kind as PresentationState['kind']);
    const durationMs = this.presentationDurationMs ?? PRESENTATION_DURATIONS_MS[kind];

    this.clearPresentation();
    this.activePresentation = {
      id: `pres_${Date.now()}_${this.state.version}`,
      kind,
      title: priority.title,
      subtitle: priority.subtitle ?? '',
      durationMs,
      startedAt: Date.now(),
      ...(priority.highlightProvinceIds ? { highlightProvinceIds: priority.highlightProvinceIds } : {}),
      ...(priority.initiativeCard ? { initiativeCard: priority.initiativeCard } : {}),
      ...(priority.resolution ? { resolution: priority.resolution } : {}),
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

    // 2. Human turn timeout safeguard so match never stalls on disconnected phone
    if (this.state.phase === 'SETUP_CHOICE') {
      const seat = this.state.activeSeats.find((s) => {
        const p = this.state.players[s]!;
        return !p.isBot && !p.connected && (!p.secretObjective || p.setupPicksRemaining > 0);
      });
      if (seat !== undefined) {
        this.turnFallbackTimer = setTimeout(() => {
          this.turnFallbackTimer = null;
          const p = this.state.players[seat];
          if (
            this.state.phase === 'SETUP_CHOICE' &&
            p &&
            !p.isBot &&
            !p.connected &&
            (!p.secretObjective || p.setupPicksRemaining > 0)
          ) {
            const act = chooseBotAction(this.state, seat);
            if (act) this.handleAction(seat, act);
          }
        }, this.turnTimeoutMs);
      }
      return;
    }

    if (
      this.state.phase === 'UPKEEP_DRAGON' ||
      this.state.phase === 'UPKEEP_TERRITORY' ||
      this.state.phase === 'PLACEMENT'
    ) {
      const seat = this.state.currentTurnSeat;
      if (seat !== null && !this.state.players[seat]?.isBot && !this.state.players[seat]?.connected) {
        this.turnFallbackTimer = setTimeout(() => {
          this.turnFallbackTimer = null;
          if (this.state.currentTurnSeat === seat && !this.state.players[seat]?.connected) {
            const act = chooseBotAction(this.state, seat);
            if (act) this.handleAction(seat, act);
          }
        }, this.turnTimeoutMs);
      }
    }
  }

  private findPendingBotSeat(): SeatId | null {
    if (this.state.phase === 'SETUP_CHOICE') {
      for (const s of this.state.activeSeats) {
        const p = this.state.players[s]!;
        if (p.isBot && (!p.secretObjective || p.setupPicksRemaining > 0)) return s;
      }
      return null;
    }
    if (
      this.state.phase === 'UPKEEP_DRAGON' ||
      this.state.phase === 'UPKEEP_TERRITORY' ||
      this.state.phase === 'PLACEMENT'
    ) {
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
    for (const s of [0, 1, 2, 3, 4] as SeatId[]) {
      if (this.state.players[s]?.joined && !this.state.players[s]?.isBot) {
        this.hooks.onClientUpdate(s, this.getClientView(s));
      }
    }
  }
}
