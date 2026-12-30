import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  BOT_PERSONALITY_LABELS,
  CHAIN_IDS,
  MAX_PLAYERS,
  SEAT_DEFS,
  getChainFinancials,
  type BotPersonality,
  type ChainId,
} from '../shared/constants';
import type {
  AuthoritativeGameState,
  ClientGameView,
  GameAction,
  HostGameView,
  NetworkInfoView,
  PersonalCueEvent,
  PublicChainView,
  PublicPlayerView,
  RoomSeatInfo,
  StagedPresentationEvent,
} from '../shared/types';
import { canDeclareEndGame, classifyTilePlacement, getShareholderRanks } from '../engine/board';
import {
  addSeatToLobby,
  applyAction,
  chooseSafeFallbackAction,
  createLobbyState,
  getActiveSeatIndex,
  getDecisionSeatIndex,
  getWaitingMessage,
  removeSeatFromLobby,
} from '../engine/reducer';
import { chooseBotAction } from '../bot/botPlayer';
import {
  AtomicPersistence,
  SAVE_SCHEMA_VERSION,
  generateFourDigitPin,
  generateSeatToken,
  verifyPinConstantTime,
  verifyTokenConstantTime,
} from './persistence';
import type { LanCandidate } from './network';

interface RoomOptions {
  persistence: AtomicPersistence | null;
  port: number;
  lanCandidates: LanCandidate[];
  botDelayMs?: number;
}

interface PendingClientCue {
  seatIndex: number;
  cue: PersonalCueEvent;
}

function randomSeed(): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0]! || 0x1337beef;
}

function buildPublicChains(state: AuthoritativeGameState): Record<ChainId, PublicChainView> {
  return Object.fromEntries(
    CHAIN_IDS.map((id) => {
      const ch = state.chains[id];
      const fin = getChainFinancials(id, ch.size);
      const { leaders, secondPlace } = getShareholderRanks(id, state.players);
      return [
        id,
        {
          ...ch,
          price: fin.price,
          majorityBonus: fin.majorityBonus,
          minorityBonus: fin.minorityBonus,
          foundingPrice: fin.foundingPrice,
          isSafe: fin.isSafe,
          isEndSize: fin.isEndSize,
          leaders,
          secondPlace,
        } satisfies PublicChainView,
      ];
    })
  ) as Record<ChainId, PublicChainView>;
}

function buildPublicPlayers(state: AuthoritativeGameState): PublicPlayerView[] {
  const ordered =
    state.turnOrder.length > 0
      ? state.turnOrder
      : state.seatOrderJoined;
  return ordered
    .map((seatIndex) => state.players[seatIndex])
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => ({
      seatIndex: p.seatIndex,
      displayName: p.displayName,
      isBot: p.isBot,
      botPersonality: p.botPersonality,
      connected: p.connected,
      cash: p.cash,
      shares: { ...p.shares },
      handCount: p.hand.length,
      hasSelectedGoal: p.secretGoal !== null,
      mergersTriggered: p.mergersTriggered,
      revealedGoal: state.phase === 'FINALE' ? p.secretGoal : null,
    }));
}

function buildSeats(
  state: AuthoritativeGameState,
  reclaimPins: Record<number, string>,
  includePins: boolean
): RoomSeatInfo[] {
  return Array.from({ length: MAX_PLAYERS }, (_, seatIndex) => {
    const p = state.players[seatIndex];
    if (!p) {
      return {
        seatIndex,
        occupied: false,
        displayName: '',
        isBot: false,
        botPersonality: null,
        connected: false,
      };
    }
    const base: RoomSeatInfo = {
      seatIndex,
      occupied: true,
      displayName: p.displayName,
      isBot: p.isBot,
      botPersonality: p.botPersonality,
      connected: p.connected,
    };
    if (includePins && !p.isBot && reclaimPins[seatIndex]) {
      base.reclaimPin = reclaimPins[seatIndex];
    }
    return base;
  });
}

function summarizePresentation(ev: StagedPresentationEvent | null): string | null {
  if (!ev) return null;
  switch (ev.type) {
    case 'TURN_ORDER_REVEAL':
      return 'TV画面でプレイ順を抽選しています…';
    case 'TILE_PLACED':
      return ev.effect === 'EXPAND' ? 'TV画面でホテル拡大を演出中…' : 'TV画面で建物配置を表示中…';
    case 'CHAIN_FOUNDED':
      return 'TV画面で新ホテル設立をお祝い中…';
    case 'MERGER_STARTED':
      return 'TV画面で合併ボーナスを支給中…';
    case 'STOCKS_BOUGHT':
      return 'TV画面で株式購入を反映中…';
    case 'FINALE_READY':
      return 'TV画面で最終決算を準備中…';
  }
}

export function toHostView(
  state: AuthoritativeGameState,
  reclaimPins: Record<number, string>,
  activePresentation: StagedPresentationEvent | null,
  network: NetworkInfoView
): HostGameView {
  return {
    version: state.version,
    phase: state.phase,
    config: { ...state.config },
    board: [...state.board],
    remainingTiles: state.tileBag.length,
    chains: buildPublicChains(state),
    players: buildPublicPlayers(state),
    turnOrder: [...state.turnOrder],
    activeSeatIndex: getActiveSeatIndex(state),
    decisionSeatIndex: getDecisionSeatIndex(state),
    waitingMessage: getWaitingMessage(state),
    turnNumber: state.turnNumber,
    canDeclareEndGame: canDeclareEndGame(state.chains),
    pendingFound: state.pendingFound ? { ...state.pendingFound } : null,
    pendingMerger: state.pendingMerger ? { ...state.pendingMerger } : null,
    lastMovedTileId: state.lastMovedTileId,
    lastMovedChainId: state.lastMovedChainId,
    lastMovedBySeat: state.lastMovedBySeat,
    history: [...state.history],
    netWorthHistory: state.phase === 'FINALE' ? state.netWorthHistory.map((s) => ({ turn: s.turn, values: { ...s.values } })) : [],
    finale: state.finale,
    turnDeadlineMs: state.turnDeadlineMs,
    activePresentation,
    seats: buildSeats(state, reclaimPins, true),
    network,
    demoStepIndex: state.demoStepIndex,
  };
}

export function toClientView(
  state: AuthoritativeGameState,
  seatIndex: number | null,
  waitingForTvPresentation: boolean,
  activePresentation: StagedPresentationEvent | null,
  personalCue: PersonalCueEvent | null
): ClientGameView {
  const me = seatIndex !== null ? state.players[seatIndex] : undefined;
  const myHand = me ? [...me.hand] : [];
  const myTileClassifications =
    me && seatIndex !== null
      ? myHand.map((tileId) => classifyTilePlacement(state.board, state.chains, tileId, state.players, seatIndex))
      : [];

  return {
    version: state.version,
    phase: state.phase,
    config: { ...state.config },
    board: [...state.board],
    remainingTiles: state.tileBag.length,
    chains: buildPublicChains(state),
    players: buildPublicPlayers(state),
    mySeatIndex: seatIndex,
    myHand,
    myTileClassifications,
    myGoalCandidates: me ? [...me.goalCandidates] : [],
    mySecretGoal: me ? me.secretGoal : null,
    turnOrder: [...state.turnOrder],
    activeSeatIndex: getActiveSeatIndex(state),
    decisionSeatIndex: getDecisionSeatIndex(state),
    waitingMessage: getWaitingMessage(state),
    turnNumber: state.turnNumber,
    canDeclareEndGame: canDeclareEndGame(state.chains),
    pendingFound: state.pendingFound ? { ...state.pendingFound } : null,
    pendingMerger: state.pendingMerger ? { ...state.pendingMerger } : null,
    lastMovedTileId: state.lastMovedTileId,
    lastMovedChainId: state.lastMovedChainId,
    lastMovedBySeat: state.lastMovedBySeat,
    history: [...state.history],
    netWorthHistory: state.phase === 'FINALE' ? state.netWorthHistory.map((s) => ({ turn: s.turn, values: { ...s.values } })) : [],
    finale: state.finale,
    turnDeadlineMs: state.turnDeadlineMs,
    waitingForTvPresentation,
    activePresentationSummary: waitingForTvPresentation ? summarizePresentation(activePresentation) : null,
    seats: buildSeats(state, {}, false),
    personalCue,
  };
}

export class RoomManager {
  private io: Server | null = null;
  private state: AuthoritativeGameState;
  private seatTokens: Record<number, string> = {};
  private reclaimPins: Record<number, string> = {};
  private seatSockets = new Map<number, string>(); // seatIndex -> socketId
  private socketRoles = new Map<string, { role: 'tv' | 'play'; seatIndex: number | null }>();
  private processedActionIds: string[] = [];
  private presentationQueue: StagedPresentationEvent[] = [];
  private activePresentation: StagedPresentationEvent | null = null;
  private presentationTimer: ReturnType<typeof setTimeout> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingCues = new Map<number, PersonalCueEvent>();
  private readonly persistence: AtomicPersistence | null;
  private readonly port: number;
  private readonly lanCandidates: LanCandidate[];
  private selectedIp: string;
  private readonly botDelayMs: number;

  constructor(options: RoomOptions) {
    this.persistence = options.persistence;
    this.port = options.port;
    this.lanCandidates = options.lanCandidates;
    this.selectedIp = options.lanCandidates[0]?.ip ?? '127.0.0.1';
    this.botDelayMs = options.botDelayMs ?? 850;
    this.state = createLobbyState(randomSeed(), 60);
  }

  async hydrate(): Promise<void> {
    if (!this.persistence) return;
    const saved = await this.persistence.load();
    if (saved) {
      this.state = saved.state;
      this.seatTokens = saved.seatTokens ?? {};
      this.reclaimPins = saved.reclaimPins ?? {};
      // Mark all human players disconnected until they reconnect via token or PIN
      for (const p of Object.values(this.state.players)) {
        if (!p.isBot) {
          p.connected = false;
        }
      }
      // Recover turn-order presentation that is not persisted across restarts
      if (this.state.phase === 'TURN_ORDER_ROLL') {
        const res = applyAction(this.state, { type: 'COMPLETE_ROLL' });
        if (!res.error) {
          this.state = res.state;
          for (const c of res.cues) {
            this.pendingCues.set(c.seatIndex, c.cue);
          }
        }
      }
      this.persistNow();
    }
  }

  attachServer(io: Server): void {
    this.io = io;
    if (
      this.state.phase === 'TURN_ORDER_ROLL' &&
      !this.activePresentation &&
      this.presentationQueue.length === 0
    ) {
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
  }

  getPhase(): string {
    return this.state.phase;
  }

  getNetworkView(): NetworkInfoView {
    return {
      port: this.port,
      selectedIp: this.selectedIp,
      lanCandidates: this.lanCandidates,
    };
  }

  selectLanIp(ip: string): boolean {
    if (!this.lanCandidates.some((c) => c.ip === ip)) return false;
    this.selectedIp = ip;
    this.broadcastViews();
    return true;
  }

  registerSocket(socket: Socket): void {
    const auth = socket.handshake.auth as { role?: string; seatToken?: string } | undefined;
    const role = auth?.role === 'tv' ? 'tv' : 'play';
    let restoredSeat: number | null = null;

    if (role === 'play' && typeof auth?.seatToken === 'string' && auth.seatToken.length > 0) {
      for (const [seatKey, expected] of Object.entries(this.seatTokens)) {
        const seatIndex = Number(seatKey);
        if (this.state.players[seatIndex] && !this.state.players[seatIndex]!.isBot) {
          if (verifyTokenConstantTime(expected, auth.seatToken)) {
            restoredSeat = seatIndex;
            break;
          }
        }
      }
    }

    this.socketRoles.set(socket.id, { role, seatIndex: restoredSeat });

    if (role === 'tv') {
      socket.join('tv');
      socket.emit('tv:state', this.getHostView());
    } else {
      socket.join('play');
      if (restoredSeat !== null) {
        this.bindSeatSocket(restoredSeat, socket);
        socket.emit('seat:restored', {
          seatIndex: restoredSeat,
          seatToken: this.seatTokens[restoredSeat],
        });
      }
      this.emitPlayStateToSocket(socket, restoredSeat);
      if (restoredSeat !== null) {
        this.broadcastViews();
      }
    }
  }

  unregisterSocket(socket: Socket): void {
    const info = this.socketRoles.get(socket.id);
    this.socketRoles.delete(socket.id);
    if (!info || info.role !== 'play' || info.seatIndex === null) return;
    const activeSocketId = this.seatSockets.get(info.seatIndex);
    if (activeSocketId === socket.id) {
      this.seatSockets.delete(info.seatIndex);
      const p = this.state.players[info.seatIndex];
      if (p && !p.isBot) {
        p.connected = false;
        this.persistNow();
        this.broadcastViews();
      }
    }
  }

  private bindSeatSocket(seatIndex: number, socket: Socket): void {
    const prevSocketId = this.seatSockets.get(seatIndex);
    if (prevSocketId && prevSocketId !== socket.id && this.io) {
      const oldSocket = this.io.sockets.sockets.get(prevSocketId);
      if (oldSocket) {
        const oldInfo = this.socketRoles.get(prevSocketId);
        if (oldInfo) oldInfo.seatIndex = null;
        oldSocket.emit('seat:evicted', { message: '別の端末がこの席を引き継ぎました' });
        oldSocket.disconnect(true);
      }
    }
    this.seatSockets.set(seatIndex, socket.id);
    const info = this.socketRoles.get(socket.id);
    if (info) info.seatIndex = seatIndex;
    const p = this.state.players[seatIndex];
    if (p) p.connected = true;
  }

  claimSeat(socket: Socket, seatIndex: number, displayName: string): { ok: boolean; error?: string; seatToken?: string } {
    if (this.state.phase !== 'LOBBY') {
      return { ok: false, error: '試合中のため新規席は取れません。4桁PINで既存席に再参加できます' };
    }
    if (this.state.players[seatIndex]) {
      return { ok: false, error: 'この席はすでに選ばれています' };
    }
    const oldInfo = this.socketRoles.get(socket.id);
    if (oldInfo && oldInfo.seatIndex !== null && oldInfo.seatIndex !== seatIndex) {
      // Release old seat first
      this.releaseSeat(socket);
    }

    this.state = addSeatToLobby(this.state, seatIndex, displayName, false, null);
    const token = generateSeatToken();
    const pin = generateFourDigitPin();
    this.seatTokens[seatIndex] = token;
    this.reclaimPins[seatIndex] = pin;
    this.bindSeatSocket(seatIndex, socket);
    this.persistNow();
    this.broadcastViews();
    return { ok: true, seatToken: token };
  }

  releaseSeat(socket: Socket): { ok: boolean; error?: string } {
    const info = this.socketRoles.get(socket.id);
    if (!info || info.seatIndex === null) return { ok: true };
    const seatIndex = info.seatIndex;
    if (this.state.phase !== 'LOBBY') {
      return { ok: false, error: '試合中は席を解放できません（再参加はPINで行えます）' };
    }
    this.seatSockets.delete(seatIndex);
    delete this.seatTokens[seatIndex];
    delete this.reclaimPins[seatIndex];
    info.seatIndex = null;
    this.state = removeSeatFromLobby(this.state, seatIndex);
    this.persistNow();
    this.broadcastViews();
    return { ok: true };
  }

  reclaimSeatByPin(
    socket: Socket,
    seatIndex: number,
    pin: string
  ): { ok: boolean; error?: string; seatToken?: string } {
    const p = this.state.players[seatIndex];
    if (!p || p.isBot) {
      return { ok: false, error: 'その座席は引き継ぎ対象ではありません' };
    }
    const expectedPin = this.reclaimPins[seatIndex];
    if (!verifyPinConstantTime(expectedPin, pin)) {
      return { ok: false, error: '4桁PINが一致しません（TV画面で確認してください）' };
    }
    // Rotate both token and PIN immediately on every successful reclaim!
    const newToken = generateSeatToken();
    const newPin = generateFourDigitPin();
    this.seatTokens[seatIndex] = newToken;
    this.reclaimPins[seatIndex] = newPin;
    this.bindSeatSocket(seatIndex, socket);
    this.persistNow();
    this.broadcastViews();
    return { ok: true, seatToken: newToken };
  }

  addBot(seatIndex: number, personality: BotPersonality): { ok: boolean; error?: string } {
    if (this.state.phase !== 'LOBBY') {
      return { ok: false, error: 'ロビー中のみAIを追加できます' };
    }
    if (this.state.players[seatIndex]) {
      return { ok: false, error: 'この席はすでに埋まっています' };
    }
    const seatLabel = SEAT_DEFS[seatIndex]?.shortName ?? `${seatIndex + 1}`;
    const name = `${BOT_PERSONALITY_LABELS[personality]}・${seatLabel}`;
    this.state = addSeatToLobby(this.state, seatIndex, name, true, personality);
    this.persistNow();
    this.broadcastViews();
    return { ok: true };
  }

  removeBot(seatIndex: number): { ok: boolean; error?: string } {
    if (this.state.phase !== 'LOBBY') {
      return { ok: false, error: 'ロビー中のみAIを削除できます' };
    }
    const p = this.state.players[seatIndex];
    if (!p || !p.isBot) {
      return { ok: false, error: 'AI席ではありません' };
    }
    this.state = removeSeatFromLobby(this.state, seatIndex);
    this.persistNow();
    this.broadcastViews();
    return { ok: true };
  }

  configureLobby(turnTimerSeconds: number): { ok: boolean; error?: string } {
    if (this.state.phase !== 'LOBBY') {
      return { ok: false, error: 'ロビー中のみ設定を変更できます' };
    }
    this.state = {
      ...this.state,
      version: this.state.version + 1,
      config: { turnTimerSeconds },
    };
    this.persistNow();
    this.broadcastViews();
    return { ok: true };
  }

  openBriefing(): { ok: boolean; error?: string } {
    return this.executeSystemAction({ type: 'OPEN_BRIEFING' });
  }

  closeBriefing(): { ok: boolean; error?: string } {
    return this.executeSystemAction({ type: 'CLOSE_BRIEFING' });
  }

  setDemoStep(stepIndex: number): { ok: boolean; error?: string } {
    return this.executeSystemAction({ type: 'SET_DEMO_STEP', stepIndex });
  }

  startMatch(skipBriefing = false): { ok: boolean; error?: string } {
    return this.executeSystemAction({ type: 'START_MATCH', skipBriefing });
  }

  returnHome(): { ok: boolean; error?: string } {
    this.clearPresentationAndTimers();
    const res = this.executeSystemAction({ type: 'RETURN_HOME' });
    this.pendingCues.clear();
    return res;
  }

  rematch(): { ok: boolean; error?: string } {
    this.clearPresentationAndTimers();
    this.pendingCues.clear();
    return this.executeSystemAction({ type: 'REMATCH' });
  }

  handleClientAction(
    socket: Socket,
    actionId: string,
    payload:
      | { type: 'SELECT_GOAL'; goalId: string }
      | { type: 'PLACE_TILE'; tileId: number }
      | { type: 'PASS_NO_PLAYABLE_TILE' }
      | { type: 'CHOOSE_FOUND_CHAIN'; chainId: string }
      | { type: 'MERGER_CHOOSE_SURVIVOR'; survivingChain: string }
      | { type: 'DISPOSE_MERGER_STOCK'; tradePairs: number; sellCount: number }
      | { type: 'BUY_STOCKS'; purchases: Partial<Record<ChainId, number>>; declareEndGame?: boolean }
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
    events: StagedPresentationEvent[],
    cues: PendingClientCue[]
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
    // Server failsafe if no TV client sends tv:presentationDone (or to prevent lockup)
    const fallbackMs = this.io && (this.io.sockets.adapter.rooms.get('tv')?.size ?? 0) > 0
      ? next.durationMs + 450
      : Math.min(next.durationMs, 150);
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
    if (
      phase === 'LOBBY' ||
      phase === 'BRIEFING' ||
      phase === 'TURN_ORDER_ROLL' ||
      phase === 'FINALE'
    ) {
      this.state.turnDeadlineMs = null;
      return;
    }

    // Check simultaneous GOAL_SELECT bots first
    if (phase === 'GOAL_SELECT') {
      const pendingBot = this.state.turnOrder.find(
        (s) => this.state.players[s]?.isBot && this.state.players[s]?.secretGoal === null
      );
      if (pendingBot !== undefined) {
        this.botTimer = setTimeout(() => {
          const botAction = chooseBotAction(this.state, pendingBot);
          if (botAction) {
            const res = applyAction(this.state, botAction);
            if (!res.error) this.commitEngineResult(res.state, res.events, res.cues);
          }
        }, Math.min(this.botDelayMs, 350));
        return;
      }
      this.setTurnDeadline(() => {
        for (const s of this.state.turnOrder) {
          if (this.state.players[s]?.secretGoal === null) {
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

    const decisionSeat = getDecisionSeatIndex(this.state);
    if (decisionSeat === null) return;
    const player = this.state.players[decisionSeat];
    if (!player) return;

    if (player.isBot) {
      this.state.turnDeadlineMs = null;
      this.botTimer = setTimeout(() => {
        const botAction = chooseBotAction(this.state, decisionSeat);
        if (botAction) {
          const res = applyAction(this.state, botAction);
          if (!res.error) {
            this.commitEngineResult(res.state, res.events, res.cues);
          }
        }
      }, this.botDelayMs);
      return;
    }

    this.setTurnDeadline(() => {
      const fb = chooseSafeFallbackAction(this.state, decisionSeat);
      if (fb) {
        const res = applyAction(this.state, fb);
        if (!res.error) {
          this.commitEngineResult(res.state, res.events, res.cues);
        }
      }
    });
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
