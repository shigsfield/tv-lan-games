import type { Server as SocketIOServer, Socket } from 'socket.io';
import { chooseBotAction, chooseSafeFallbackAction } from '../bot/botPlayer';
import {
  applyAction,
  createInitialState,
  getDecisionSeatIndex,
  toClientView,
  toHostView,
} from '../engine/reducer';
import type { ClientGameActionPayload } from '../shared/protocol';
import type {
  AuthoritativeGameState,
  BotPersona,
  GameAction,
  HostGameView,
  NetworkView,
  PersonalCueEvent,
  PresentationEvent,
} from '../shared/types';
import type { LanCandidate } from './network';
import {
  AtomicPersistence,
  SAVE_SCHEMA_VERSION,
  generateFourDigitPin,
  generateSeatToken,
  verifyPinConstantTime,
  verifyTokenConstantTime,
} from './persistence';

interface SocketRoleInfo {
  role: 'tv' | 'play';
  seatIndex: number | null;
}

export class RoomManager {
  private io: SocketIOServer | null = null;
  private state: AuthoritativeGameState;
  private seatTokens: Record<number, string> = {};
  private reclaimPins: Record<number, string> = {};
  private socketRoles = new Map<string, SocketRoleInfo>();
  private processedActionIds: string[] = [];

  private presentationQueue: PresentationEvent[] = [];
  private activePresentation: PresentationEvent | null = null;
  private presentationTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingCues = new Map<number, PersonalCueEvent>();

  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private openGavelTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly persistence: AtomicPersistence | null;
  private readonly port: number;
  private readonly lanCandidates: LanCandidate[];
  private selectedLanIp: string;
  private readonly botDelayMs: number;

  constructor(options: {
    persistence: AtomicPersistence | null;
    port: number;
    lanCandidates: LanCandidate[];
    botDelayMs?: number;
  }) {
    this.persistence = options.persistence;
    this.port = options.port;
    this.lanCandidates = options.lanCandidates;
    this.selectedLanIp = options.lanCandidates[0]?.ip ?? '127.0.0.1';
    this.botDelayMs = options.botDelayMs ?? 780;
    this.state = createInitialState();
  }

  async hydrate(): Promise<void> {
    if (!this.persistence) return;
    const saved = await this.persistence.load();
    if (!saved) return;
    this.state = saved.state;
    this.seatTokens = saved.seatTokens ?? {};
    this.reclaimPins = saved.reclaimPins ?? {};
    for (const p of this.state.players) {
      if (p.occupied && !p.isBot) {
        p.connected = false;
        if (!this.reclaimPins[p.seatIndex]) {
          this.reclaimPins[p.seatIndex] = generateFourDigitPin();
        }
        if (!this.seatTokens[p.seatIndex]) {
          this.seatTokens[p.seatIndex] = generateSeatToken();
        }
      }
    }
    if (this.state.phase === 'TURN_ORDER_ROLL') {
      const rolled = applyAction(this.state, { type: 'COMPLETE_ROLL' });
      if (!rolled.error) {
        this.state = rolled.state;
        for (const c of rolled.cues) {
          this.pendingCues.set(c.seatIndex, c.cue);
        }
        this.persistNow();
      }
    }
    this.scheduleTurnAndBot();
  }

  attachServer(io: SocketIOServer): void {
    this.io = io;
  }

  getPhase(): string {
    return this.state.phase;
  }

  getNetworkView(): NetworkView {
    const selected =
      this.lanCandidates.find((c) => c.ip === this.selectedLanIp) ??
      this.lanCandidates[0] ?? {
        ip: '127.0.0.1',
        playUrl: `http://127.0.0.1:${this.port}/play`,
        qrDataUrl: '',
      };
    return {
      port: this.port,
      selectedIp: selected.ip,
      selectedPlayUrl: selected.playUrl,
      selectedQrDataUrl: selected.qrDataUrl,
      candidates: this.lanCandidates,
    };
  }

  selectLanIp(ip: string): { ok: boolean; error?: string } {
    if (!this.lanCandidates.some((c) => c.ip === ip)) {
      return { ok: false, error: '選択されたIPアドレスが見つかりません' };
    }
    this.selectedLanIp = ip;
    this.broadcastViews();
    return { ok: true };
  }

  registerSocket(socket: Socket): void {
    const auth = (socket.handshake.auth ?? {}) as {
      role?: unknown;
      seatToken?: unknown;
    };
    const role: 'tv' | 'play' = auth.role === 'tv' ? 'tv' : 'play';
    let matchedSeat: number | null = null;

    if (role === 'play' && typeof auth.seatToken === 'string' && auth.seatToken.length > 0) {
      for (const p of this.state.players) {
        if (p.occupied && !p.isBot && verifyTokenConstantTime(this.seatTokens[p.seatIndex], auth.seatToken)) {
          matchedSeat = p.seatIndex;
          this.evictOtherSocketsForSeat(matchedSeat, socket.id);
          p.connected = true;
          break;
        }
      }
    }

    this.socketRoles.set(socket.id, { role, seatIndex: matchedSeat });
    if (role === 'tv') {
      socket.join('tv');
      socket.emit('tv:state', this.getHostView());
    } else {
      socket.join('play');
      this.emitPlayStateToSocket(socket, matchedSeat);
      if (matchedSeat !== null) {
        this.broadcastViews();
      }
    }
  }

  unregisterSocket(socket: Socket): void {
    const info = this.socketRoles.get(socket.id);
    this.socketRoles.delete(socket.id);
    if (!info || info.seatIndex === null) return;

    const stillConnected = Array.from(this.socketRoles.values()).some(
      (r) => r.role === 'play' && r.seatIndex === info.seatIndex
    );
    const p = this.state.players[info.seatIndex];
    if (p && !p.isBot && !stillConnected) {
      p.connected = false;
      this.broadcastViews();
    }
  }

  private evictOtherSocketsForSeat(seatIndex: number, keepSocketId: string): void {
    if (!this.io) return;
    for (const [sockId, info] of this.socketRoles.entries()) {
      if (sockId !== keepSocketId && info.role === 'play' && info.seatIndex === seatIndex) {
        info.seatIndex = null;
        const oldSock = this.io.sockets.sockets.get(sockId);
        if (oldSock) {
          oldSock.emit('seat:evicted', { reason: '別の端末がこの席に再参加しました' });
          this.emitPlayStateToSocket(oldSock, null);
        }
      }
    }
  }

  claimSeat(
    socket: Socket,
    seatIndex: number,
    displayName: string
  ): { ok: boolean; error?: string; seatIndex?: number; seatToken?: string } {
    const res = applyAction(this.state, { type: 'CLAIM_SEAT', seatIndex, displayName });
    if (res.error) return { ok: false, error: res.error };

    // Release any previous seat held by this socket
    const prev = this.socketRoles.get(socket.id);
    if (prev && prev.seatIndex !== null && prev.seatIndex !== seatIndex && res.state.phase === 'LOBBY') {
      const released = applyAction(res.state, { type: 'RELEASE_SEAT', seatIndex: prev.seatIndex });
      if (!released.error) {
        delete this.seatTokens[prev.seatIndex];
        delete this.reclaimPins[prev.seatIndex];
        this.state = released.state;
      } else {
        this.state = res.state;
      }
    } else {
      this.state = res.state;
    }

    const token = generateSeatToken();
    const pin = generateFourDigitPin();
    this.seatTokens[seatIndex] = token;
    this.reclaimPins[seatIndex] = pin;
    this.socketRoles.set(socket.id, { role: 'play', seatIndex });

    this.broadcastViews();
    this.persistNow();
    return { ok: true, seatIndex, seatToken: token };
  }

  releaseSeat(socket: Socket): { ok: boolean; error?: string } {
    const info = this.socketRoles.get(socket.id);
    if (!info || info.seatIndex === null) return { ok: false, error: '座席に参加していません' };
    const seatIndex = info.seatIndex;
    const res = applyAction(this.state, { type: 'RELEASE_SEAT', seatIndex });
    if (res.error) return { ok: false, error: res.error };
    delete this.seatTokens[seatIndex];
    delete this.reclaimPins[seatIndex];
    info.seatIndex = null;
    this.state = res.state;
    this.broadcastViews();
    this.persistNow();
    return { ok: true };
  }

  reclaimSeatByPin(
    socket: Socket,
    seatIndex: number,
    pin: string
  ): { ok: boolean; error?: string; seatIndex?: number; seatToken?: string } {
    const p = this.state.players[seatIndex];
    if (!p || !p.occupied || p.isBot) {
      return { ok: false, error: 'その席は再参加の対象ではありません' };
    }
    if (!verifyPinConstantTime(this.reclaimPins[seatIndex], pin)) {
      return { ok: false, error: '4桁PINが一致しません（テレビ画面を確認してください）' };
    }

    // Evict previous socket and immediately rotate BOTH token and PIN
    this.evictOtherSocketsForSeat(seatIndex, socket.id);
    const newToken = generateSeatToken();
    const newPin = generateFourDigitPin();
    this.seatTokens[seatIndex] = newToken;
    this.reclaimPins[seatIndex] = newPin;
    p.connected = true;
    this.socketRoles.set(socket.id, { role: 'play', seatIndex });

    this.broadcastViews();
    this.persistNow();
    return { ok: true, seatIndex, seatToken: newToken };
  }

  addBot(seatIndex?: number, persona?: BotPersona): { ok: boolean; error?: string } {
    return this.executeSystemAction({ type: 'ADD_BOT', seatIndex, persona });
  }

  removeBot(seatIndex: number): { ok: boolean; error?: string } {
    return this.executeSystemAction({ type: 'REMOVE_BOT', seatIndex });
  }

  fillBots(targetCount?: number): { ok: boolean; error?: string } {
    return this.executeSystemAction({ type: 'FILL_BOTS', targetCount });
  }

  configure(turnTimerSeconds?: number, openGavelSeconds?: number): { ok: boolean; error?: string } {
    return this.executeSystemAction({ type: 'CONFIGURE', turnTimerSeconds, openGavelSeconds });
  }

  openBriefing(): { ok: boolean; error?: string } {
    return this.executeSystemAction({ type: 'OPEN_BRIEFING' });
  }

  setDemoStep(step: number): { ok: boolean; error?: string } {
    return this.executeSystemAction({ type: 'SET_DEMO_STEP', step });
  }

  finishBriefing(): { ok: boolean; error?: string } {
    return this.executeSystemAction({ type: 'FINISH_BRIEFING' });
  }

  startMatch(skipBriefing = false): { ok: boolean; error?: string } {
    return this.executeSystemAction({ type: 'START_MATCH', skipBriefing });
  }

  returnHome(): { ok: boolean; error?: string } {
    this.clearPresentationAndTimers();
    this.pendingCues.clear();
    // Clear bot tokens only; keep human tokens & PINs for their claimed seats
    for (let i = 0; i < this.state.players.length; i++) {
      if (this.state.players[i]?.isBot) {
        delete this.seatTokens[i];
        delete this.reclaimPins[i];
      }
    }
    return this.executeSystemAction({ type: 'RETURN_HOME' });
  }

  rematch(): { ok: boolean; error?: string } {
    this.clearPresentationAndTimers();
    this.pendingCues.clear();
    return this.executeSystemAction({ type: 'REMATCH' });
  }

  handleClientAction(
    socket: Socket,
    actionId: string,
    payload: ClientGameActionPayload
  ): { ok: boolean; error?: string; deduplicated?: boolean } {
    const info = this.socketRoles.get(socket.id);
    if (!info || info.seatIndex === null) {
      return { ok: false, error: '座席に参加していません' };
    }
    if (this.activePresentation !== null) {
      return { ok: false, error: 'TV画面の演出が終わるまでお待ちください' };
    }
    if (this.processedActionIds.includes(actionId)) {
      return { ok: true, deduplicated: true };
    }

    const fullAction = { ...payload, seatIndex: info.seatIndex } as GameAction;
    const res = applyAction(this.state, fullAction);
    if (res.error) {
      return { ok: false, error: res.error };
    }

    this.processedActionIds.push(actionId);
    if (this.processedActionIds.length > 128) {
      this.processedActionIds.shift();
    }

    this.commitEngineResult(res.state, res.events, res.cues);
    return { ok: true };
  }

  handleTvPresentationDone(eventId: string): void {
    if (!this.activePresentation || this.activePresentation.id !== eventId) return;
    this.finishCurrentPresentation();
  }

  private executeSystemAction(action: GameAction): { ok: boolean; error?: string } {
    const res = applyAction(this.state, action);
    if (res.error) return { ok: false, error: res.error };
    this.commitEngineResult(res.state, res.events, res.cues);
    return { ok: true };
  }

  private commitEngineResult(
    nextState: AuthoritativeGameState,
    events: PresentationEvent[],
    cues: Array<{ seatIndex: number; cue: PersonalCueEvent }>
  ): void {
    this.state = nextState;
    for (const c of cues) {
      this.pendingCues.set(c.seatIndex, c.cue);
    }

    if (events.length > 0) {
      this.presentationQueue.push(...events);
      if (!this.activePresentation) {
        this.startNextPresentation();
      } else {
        this.broadcastViews();
      }
    } else {
      this.scheduleTurnAndBot();
      this.broadcastViews();
    }
    this.persistNow();
  }

  private startNextPresentation(): void {
    if (this.presentationTimer) {
      clearTimeout(this.presentationTimer);
      this.presentationTimer = null;
    }
    this.clearTurnAndBotTimers();

    const next = this.presentationQueue.shift() ?? null;
    this.activePresentation = next;

    if (!next) {
      if (this.state.phase === 'TURN_ORDER_ROLL') {
        const res = applyAction(this.state, { type: 'COMPLETE_ROLL' });
        if (!res.error) {
          this.state = res.state;
          for (const c of res.cues) {
            this.pendingCues.set(c.seatIndex, c.cue);
          }
          this.persistNow();
        }
      }
      this.scheduleTurnAndBot();
      this.broadcastViews();
      return;
    }

    this.broadcastViews();
    const hasTvConnected = this.io && (this.io.sockets.adapter.rooms.get('tv')?.size ?? 0) > 0;
    const fallbackMs = hasTvConnected ? next.durationMs + 500 : Math.min(next.durationMs, 150);
    this.presentationTimer = setTimeout(() => {
      this.finishCurrentPresentation();
    }, fallbackMs);
  }

  private finishCurrentPresentation(): void {
    if (this.presentationTimer) {
      clearTimeout(this.presentationTimer);
      this.presentationTimer = null;
    }
    this.activePresentation = null;
    this.startNextPresentation();
  }

  private clearTurnAndBotTimers(): void {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
    if (this.openGavelTimer) {
      clearTimeout(this.openGavelTimer);
      this.openGavelTimer = null;
    }
  }

  private clearPresentationAndTimers(): void {
    this.clearTurnAndBotTimers();
    if (this.presentationTimer) {
      clearTimeout(this.presentationTimer);
      this.presentationTimer = null;
    }
    this.activePresentation = null;
    this.presentationQueue = [];
  }

  private scheduleTurnAndBot(): void {
    this.clearTurnAndBotTimers();
    if (this.activePresentation !== null) return;

    const phase = this.state.phase;
    if (phase === 'LOBBY' || phase === 'BRIEFING' || phase === 'TURN_ORDER_ROLL' || phase === 'FINALE') {
      this.state.turnDeadlineMs = null;
      return;
    }

    // Simultaneous PATRON_SELECT
    if (phase === 'PATRON_SELECT') {
      const pendingBot = this.state.turnOrder.find(
        (s) => this.state.players[s]?.isBot && this.state.players[s]?.secretPatron === null
      );
      if (pendingBot !== undefined) {
        this.botTimer = setTimeout(() => {
          this.runBotStep(pendingBot);
        }, Math.min(this.botDelayMs, 300));
        return;
      }
      this.setTurnDeadline(() => {
        for (const s of this.state.turnOrder) {
          if (this.state.players[s]?.secretPatron === null) {
            const fb = chooseSafeFallbackAction(this.state, s);
            if (fb) {
              const res = applyAction(this.state, fb);
              if (!res.error) this.state = res.state;
            }
          }
        }
        this.scheduleTurnAndBot();
        this.broadcastViews();
        this.persistNow();
      });
      return;
    }

    // Simultaneous AUCTION_SEALED
    if (phase === 'AUCTION_SEALED' && this.state.auction) {
      const pendingBot = this.state.turnOrder.find(
        (s) => this.state.players[s]?.isBot && !this.state.auction!.sealedSubmittedSeats.includes(s)
      );
      if (pendingBot !== undefined) {
        this.botTimer = setTimeout(() => {
          this.runBotStep(pendingBot);
        }, Math.min(this.botDelayMs, 420));
        return;
      }
      this.setTurnDeadline(() => {
        const auction = this.state.auction;
        if (!auction) return;
        for (const s of this.state.turnOrder) {
          if (!auction.sealedSubmittedSeats.includes(s)) {
            const res = applyAction(this.state, { type: 'SUBMIT_SEALED_BID', seatIndex: s, amount: 0 });
            if (!res.error) {
              this.state = res.state;
              if (res.events.length > 0) {
                this.commitEngineResult(res.state, res.events, res.cues);
                return;
              }
            }
          }
        }
        this.scheduleTurnAndBot();
        this.broadcastViews();
        this.persistNow();
      });
      return;
    }

    // Live gavel AUCTION_OPEN: allow bots to bid promptly, and run gavel countdown when humans are eligible
    if (phase === 'AUCTION_OPEN' && this.state.auction) {
      const a = this.state.auction;
      const eligible = this.state.turnOrder.filter(
        (s) =>
          s !== a.leaderSeat &&
          !a.passedSeats.includes(s) &&
          (this.state.players[s]?.cash ?? 0) > a.currentBid
      );
      if (eligible.length === 0) {
        const res = applyAction(this.state, { type: 'CLOSE_OPEN_GAVEL' });
        if (!res.error) this.commitEngineResult(res.state, res.events, res.cues);
        return;
      }

      const eligibleHuman = eligible.some((s) => !this.state.players[s]?.isBot);
      const gavelSec = this.state.config.openGavelSeconds || 12;
      if (eligibleHuman) {
        a.openGavelDeadlineMs = Date.now() + gavelSec * 1000;
        this.openGavelTimer = setTimeout(() => {
          const res = applyAction(this.state, { type: 'CLOSE_OPEN_GAVEL' });
          if (!res.error) this.commitEngineResult(res.state, res.events, res.cues);
        }, gavelSec * 1000);
      } else {
        a.openGavelDeadlineMs = null;
      }

      const eligibleBot = eligible.find((s) => this.state.players[s]?.isBot);
      if (eligibleBot !== undefined) {
        this.botTimer = setTimeout(() => {
          this.runBotStep(eligibleBot);
        }, this.botDelayMs);
      }
      return;
    }

    // Single active decision seat
    const decisionSeat = getDecisionSeatIndex(this.state);
    if (decisionSeat === null) return;
    const player = this.state.players[decisionSeat];
    if (!player) return;

    if (player.isBot) {
      this.state.turnDeadlineMs = null;
      this.botTimer = setTimeout(() => {
        this.runBotStep(decisionSeat);
      }, this.botDelayMs);
      return;
    }

    this.setTurnDeadline(() => {
      const fb = chooseSafeFallbackAction(this.state, decisionSeat);
      if (fb) {
        const res = applyAction(this.state, fb);
        if (!res.error) this.commitEngineResult(res.state, res.events, res.cues);
      }
    });
  }

  private runBotStep(seatIndex: number): void {
    const botAction = chooseBotAction(this.state, seatIndex);
    if (botAction) {
      const res = applyAction(this.state, botAction);
      if (!res.error) {
        this.commitEngineResult(res.state, res.events, res.cues);
        return;
      }
    }
    const fallback = chooseSafeFallbackAction(this.state, seatIndex);
    if (fallback) {
      const res = applyAction(this.state, fallback);
      if (!res.error) {
        this.commitEngineResult(res.state, res.events, res.cues);
      }
    }
  }

  private setTurnDeadline(onTimeout: () => void): void {
    const secs = this.state.config.turnTimerSeconds;
    if (secs <= 0) {
      this.state.turnDeadlineMs = null;
      return;
    }
    this.state.turnDeadlineMs = Date.now() + secs * 1000;
    this.turnTimer = setTimeout(onTimeout, secs * 1000);
  }

  getHostView(): HostGameView {
    return toHostView(this.state, this.reclaimPins, this.activePresentation, this.getNetworkView());
  }

  getAuthoritativeStateForTests(): AuthoritativeGameState {
    return this.state;
  }

  getReclaimPinForTests(seatIndex: number): string | undefined {
    return this.reclaimPins[seatIndex];
  }

  private emitPlayStateToSocket(socket: Socket, seatIndex: number | null): void {
    const waiting = this.activePresentation !== null;
    let cue: PersonalCueEvent | null = null;
    if (!waiting && seatIndex !== null) {
      cue = this.pendingCues.get(seatIndex) ?? null;
      if (cue) this.pendingCues.delete(seatIndex);
    }
    socket.emit(
      'play:state',
      toClientView(this.state, seatIndex, waiting, this.activePresentation, cue)
    );
  }

  broadcastViews(): void {
    if (!this.io) return;
    this.io.to('tv').emit('tv:state', this.getHostView());

    for (const [socketId, info] of this.socketRoles.entries()) {
      if (info.role !== 'play') continue;
      const sock = this.io.sockets.sockets.get(socketId);
      if (sock) {
        this.emitPlayStateToSocket(sock, info.seatIndex);
      }
    }
  }

  private persistNow(): void {
    if (!this.persistence) return;
    this.persistence.save({
      schemaVersion: SAVE_SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      state: this.state,
      seatTokens: { ...this.seatTokens },
      reclaimPins: { ...this.reclaimPins },
    });
  }

  dispose(): void {
    this.clearPresentationAndTimers();
  }
}
