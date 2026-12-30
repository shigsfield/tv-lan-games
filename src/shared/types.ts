import type {
  BotPersonality,
  ChainId,
  SecretGoalId,
  TileId,
} from './constants';

export type CellValue = 'EMPTY' | 'UNINCORPORATED' | ChainId;

export type GamePhase =
  | 'LOBBY'
  | 'BRIEFING'
  | 'TURN_ORDER_ROLL'
  | 'GOAL_SELECT'
  | 'PLACE_TILE'
  | 'CHOOSE_FOUND_CHAIN'
  | 'MERGER_CHOOSE_SURVIVOR'
  | 'MERGER_DISPOSE_SHARES'
  | 'BUY_STOCKS'
  | 'FINALE';

export interface ChainState {
  id: ChainId;
  active: boolean;
  size: number;
  bankShares: number;
  hqTileId: TileId | null;
}

export interface PlayerState {
  seatIndex: number;
  displayName: string;
  isBot: boolean;
  botPersonality: BotPersonality | null;
  connected: boolean;
  cash: number;
  shares: Record<ChainId, number>;
  hand: TileId[];
  goalCandidates: SecretGoalId[];
  secretGoal: SecretGoalId | null;
  mergersTriggered: number;
}

export interface PendingFoundState {
  tileId: TileId;
  connectedTiles: TileId[];
  availableChains: ChainId[];
}

export interface MergerPayout {
  seatIndex: number;
  rank: 1 | 2 | '1位タイ' | '単独総取り';
  amount: number;
  sharesHeld: number;
}

export interface PendingMergerState {
  tileId: TileId;
  connectedUnincorporated: TileId[];
  adjacentChains: ChainId[];
  survivorCandidates: ChainId[]; // populated during MERGER_CHOOSE_SURVIVOR
  survivingChain: ChainId | null;
  absorbedQueue: ChainId[]; // remaining absorbed chains to resolve
  currentAbsorbed: ChainId | null;
  currentAbsorbedSize: number;
  currentAbsorbedPrice: number;
  currentPayouts: MergerPayout[];
  disposeQueue: number[]; // seat indices needing disposal for currentAbsorbed
  currentDisposeSeat: number | null;
  survivorOriginalSize: number;
}

export interface HistoryEntry {
  id: string;
  turn: number;
  seatIndex: number | null;
  icon: 'tile' | 'found' | 'expand' | 'merge' | 'buy' | 'bonus' | 'goal' | 'subsidy' | 'end' | 'system';
  message: string;
  tileId?: TileId;
  chainId?: ChainId;
}

export interface NetWorthSnapshot {
  turn: number;
  values: Record<number, number>; // seatIndex -> estimated total asset value (without unrevealed goal bonus until finale)
}

export interface StockLineItem {
  chainId: ChainId;
  shares: number;
  pricePerShare: number;
  amount: number;
}

export interface BonusLineItem {
  chainId: ChainId;
  rankLabel: string;
  amount: number;
}

export interface FinalePlayerBreakdown {
  seatIndex: number;
  rank: number;
  cashBeforeFinale: number;
  survivorBonuses: BonusLineItem[];
  survivorBonusTotal: number;
  stockLiquidation: StockLineItem[];
  stockLiquidationTotal: number;
  goalId: SecretGoalId | null;
  goalAchieved: boolean;
  goalBonus: number;
  goalReason: string;
  totalAssets: number;
  safeMajorityBonusTotal: number;
  liquidatedShareCount: number;
  turnOrderIndex: number;
}

export interface FinaleSummary {
  rankings: FinalePlayerBreakdown[];
  winnerSeats: number[];
  tieBreakerNote: string;
  endReason: string;
}

export type StagedPresentationEvent =
  | {
      id: string;
      type: 'TURN_ORDER_REVEAL';
      durationMs: number;
      turnOrder: number[];
      startingCash: Record<number, number>;
    }
  | {
      id: string;
      type: 'TILE_PLACED';
      durationMs: number;
      seatIndex: number;
      tileId: TileId;
      effect: 'SOLO' | 'EXPAND' | 'FOUND' | 'MERGE';
      chainId?: ChainId;
      newSize?: number;
      newPrice?: number;
    }
  | {
      id: string;
      type: 'CHAIN_FOUNDED';
      durationMs: number;
      seatIndex: number;
      tileId: TileId;
      chainId: ChainId;
      size: number;
      price: number;
      founderShareGranted: boolean;
    }
  | {
      id: string;
      type: 'MERGER_STARTED';
      durationMs: number;
      seatIndex: number;
      tileId: TileId;
      survivingChain: ChainId;
      absorbedChain: ChainId;
      absorbedSize: number;
      absorbedPrice: number;
      payouts: MergerPayout[];
    }
  | {
      id: string;
      type: 'STOCKS_BOUGHT';
      durationMs: number;
      seatIndex: number;
      purchases: Array<{ chainId: ChainId; count: number; cost: number }>;
      totalCost: number;
    }
  | {
      id: string;
      type: 'FINALE_READY';
      durationMs: number;
      endReason: string;
    };

export interface GameConfig {
  turnTimerSeconds: number; // 0 = unlimited
}

export interface AuthoritativeGameState {
  version: number;
  phase: GamePhase;
  rngState: number;
  config: GameConfig;
  board: CellValue[]; // length 108
  tileBag: TileId[];
  chains: Record<ChainId, ChainState>;
  players: Record<number, PlayerState>;
  seatOrderJoined: number[];
  turnOrder: number[]; // seatIndices in randomized order
  turnCursor: number; // index into turnOrder
  turnNumber: number;
  consecutiveBlockedTurns: number;
  pendingFound: PendingFoundState | null;
  pendingMerger: PendingMergerState | null;
  lastMovedTileId: TileId | null;
  lastMovedChainId: ChainId | null;
  lastMovedBySeat: number | null;
  history: HistoryEntry[];
  netWorthHistory: NetWorthSnapshot[];
  finale: FinaleSummary | null;
  turnDeadlineMs: number | null;
  demoStepIndex: number;
}

export interface TileClassification {
  tileId: TileId;
  playable: boolean;
  permanentDead: boolean;
  reason?: string;
  effect?: 'SOLO' | 'EXPAND' | 'FOUND' | 'MERGE';
  adjacentChains: ChainId[];
  connectedUnincorporated: TileId[];
  projectedChain?: ChainId;
  projectedSize?: number;
  projectedPrice?: number;
  survivorCandidates?: ChainId[];
  projectedMergerPreview?: Array<{
    absorbedChain: ChainId;
    size: number;
    price: number;
    estimatedBonusForPlayer: number;
  }>;
}

export interface PublicPlayerView {
  seatIndex: number;
  displayName: string;
  isBot: boolean;
  botPersonality: BotPersonality | null;
  connected: boolean;
  cash: number;
  shares: Record<ChainId, number>;
  handCount: number;
  hasSelectedGoal: boolean;
  mergersTriggered: number;
  revealedGoal: SecretGoalId | null; // only populated in FINALE
}

export interface PublicChainView extends ChainState {
  price: number;
  majorityBonus: number;
  minorityBonus: number;
  foundingPrice: number;
  isSafe: boolean;
  isEndSize: boolean;
  leaders: number[];
  secondPlace: number[];
}

export interface RoomSeatInfo {
  seatIndex: number;
  occupied: boolean;
  displayName: string;
  isBot: boolean;
  botPersonality: BotPersonality | null;
  connected: boolean;
  reclaimPin?: string; // exposed to /tv only for family LAN rejoin
}

export interface NetworkInfoView {
  port: number;
  selectedIp: string;
  lanCandidates: Array<{ ip: string; playUrl: string; qrDataUrl: string }>;
}

export interface HostGameView {
  version: number;
  phase: GamePhase;
  config: GameConfig;
  board: CellValue[];
  remainingTiles: number;
  chains: Record<ChainId, PublicChainView>;
  players: PublicPlayerView[];
  turnOrder: number[];
  activeSeatIndex: number | null;
  decisionSeatIndex: number | null;
  waitingMessage: string;
  turnNumber: number;
  canDeclareEndGame: boolean;
  pendingFound: PendingFoundState | null;
  pendingMerger: PendingMergerState | null;
  lastMovedTileId: TileId | null;
  lastMovedChainId: ChainId | null;
  lastMovedBySeat: number | null;
  history: HistoryEntry[];
  netWorthHistory: NetWorthSnapshot[]; // only populated in FINALE for secret score protection
  finale: FinaleSummary | null;
  turnDeadlineMs: number | null;
  activePresentation: StagedPresentationEvent | null;
  seats: RoomSeatInfo[];
  network: NetworkInfoView;
  demoStepIndex: number;
}

export interface PersonalCueEvent {
  id: string;
  kind: 'TURN_ARRIVE' | 'ACTION_REQUIRED' | 'BONUS_RECEIVED' | 'SUBSIDY_RECEIVED' | 'TIMER_LOW';
  message: string;
  amount?: number;
}

export interface ClientGameView {
  version: number;
  phase: GamePhase;
  config: GameConfig;
  board: CellValue[];
  remainingTiles: number;
  chains: Record<ChainId, PublicChainView>;
  players: PublicPlayerView[];
  mySeatIndex: number | null;
  myHand: TileId[];
  myTileClassifications: TileClassification[];
  myGoalCandidates: SecretGoalId[];
  mySecretGoal: SecretGoalId | null;
  turnOrder: number[];
  activeSeatIndex: number | null;
  decisionSeatIndex: number | null;
  waitingMessage: string;
  turnNumber: number;
  canDeclareEndGame: boolean;
  pendingFound: PendingFoundState | null;
  pendingMerger: PendingMergerState | null;
  lastMovedTileId: TileId | null;
  lastMovedChainId: ChainId | null;
  lastMovedBySeat: number | null;
  history: HistoryEntry[];
  netWorthHistory: NetWorthSnapshot[]; // only populated in FINALE
  finale: FinaleSummary | null;
  turnDeadlineMs: number | null;
  waitingForTvPresentation: boolean;
  activePresentationSummary: string | null;
  seats: Array<Omit<RoomSeatInfo, 'reclaimPin'>>;
  personalCue: PersonalCueEvent | null;
}

export type GameAction =
  | { type: 'OPEN_BRIEFING' }
  | { type: 'CLOSE_BRIEFING' }
  | { type: 'SET_DEMO_STEP'; stepIndex: number }
  | { type: 'START_MATCH'; skipBriefing?: boolean }
  | { type: 'COMPLETE_ROLL' }
  | { type: 'SELECT_GOAL'; seatIndex: number; goalId: SecretGoalId }
  | { type: 'PLACE_TILE'; seatIndex: number; tileId: TileId }
  | { type: 'PASS_NO_PLAYABLE_TILE'; seatIndex: number }
  | { type: 'CHOOSE_FOUND_CHAIN'; seatIndex: number; chainId: ChainId }
  | { type: 'MERGER_CHOOSE_SURVIVOR'; seatIndex: number; survivingChain: ChainId }
  | { type: 'DISPOSE_MERGER_STOCK'; seatIndex: number; tradePairs: number; sellCount: number }
  | { type: 'BUY_STOCKS'; seatIndex: number; purchases: Partial<Record<ChainId, number>>; declareEndGame?: boolean }
  | { type: 'RETURN_HOME' }
  | { type: 'REMATCH' };

export interface EngineResult {
  state: AuthoritativeGameState;
  events: StagedPresentationEvent[];
  cues: Array<{ seatIndex: number; cue: PersonalCueEvent }>;
  error?: string;
}
