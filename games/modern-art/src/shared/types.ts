export type ArtistId = 'tsukikage' | 'sunahara' | 'kazami' | 'morino' | 'hoshino';

export type AuctionType = 'OPEN' | 'ONCE_AROUND' | 'SEALED' | 'FIXED_PRICE' | 'DOUBLE';

export type PatronPolicyId =
  | 'scarce_patron'
  | 'diverse_curator'
  | 'season_sweep'
  | 'master_dealer'
  | 'eye_for_value'
  | 'top_trend';

export type BotPersona = 'conservative' | 'aggressive' | 'trend';

export type GamePhase =
  | 'LOBBY'
  | 'BRIEFING'
  | 'TURN_ORDER_ROLL'
  | 'PATRON_SELECT'
  | 'TURN_PLAY_CARD'
  | 'DOUBLE_OFFER'
  | 'AUCTION_OPEN'
  | 'AUCTION_ONCE_AROUND'
  | 'AUCTION_SEALED'
  | 'AUCTION_FIXED_SET'
  | 'AUCTION_FIXED_OFFER'
  | 'FINALE';

export interface PaintingCard {
  id: string;
  artistId: ArtistId;
  auctionType: AuctionType;
  title: string;
  serial: number;
}

export interface PlayerState {
  seatIndex: number;
  occupied: boolean;
  displayName: string;
  isBot: boolean;
  botPersona: BotPersona | null;
  connected: boolean;

  hand: PaintingCard[];
  cash: number;
  initialCash: number;
  subsidyTotal: number;
  salesIncomeTotal: number;
  purchaseSpendTotal: number;
  paintingPayoutTotal: number;
  totalPaintingsWon: number;
  valuedPaintingsWon: number;
  maxPaintingsInSingleSeason: number;
  wonByArtist: Record<ArtistId, number>;
  seasonPurchases: PaintingCard[];

  secretPatron: PatronPolicyId | null;
  patronCandidates: PatronPolicyId[];
}

export interface PublicPlayerSummary {
  seatIndex: number;
  occupied: boolean;
  displayName: string;
  isBot: boolean;
  botPersona: BotPersona | null;
  connected: boolean;
  handCount: number;
  totalPaintingsWon: number;
  seasonPurchaseCount: number;
  seasonPurchasesByArtist: Record<ArtistId, number>;
  wonByArtist: Record<ArtistId, number>;
  pin?: string; // TV only
}

export interface AuctionState {
  primaryCard: PaintingCard;
  secondCard: PaintingCard | null;
  auctionType: AuctionType; // actual running auction type (DOUBLE while in DOUBLE_OFFER, 2nd card's type once matched)
  originalAuctioneerSeat: number;
  auctioneerSeat: number;
  doubleOfferOrder: number[];
  doubleOfferCursor: number;

  // OPEN & ONCE_AROUND
  currentBid: number;
  leaderSeat: number | null;
  passedSeats: number[];
  bidOrder: number[];
  bidCursor: number;
  openGavelDeadlineMs: number | null;

  // SEALED
  sealedBids: Record<number, number>; // authoritative secret bids
  sealedSubmittedSeats: number[];

  // FIXED_PRICE
  fixedPrice: number | null;
  offerOrder: number[];
  offerCursor: number;
}

export interface PublicAuctionView {
  primaryCard: PaintingCard;
  secondCard: PaintingCard | null;
  auctionType: AuctionType;
  originalAuctioneerSeat: number;
  auctioneerSeat: number;
  currentResponderSeat: number | null;
  currentBid: number;
  leaderSeat: number | null;
  passedSeats: number[];
  openGavelDeadlineMs: number | null;
  sealedSubmittedSeats: number[];
  fixedPrice: number | null;
}

export interface HistoryEntry {
  id: string;
  season: number;
  icon: 'card' | 'bid' | 'sold' | 'double' | 'season' | 'subsidy' | 'system';
  text: string;
  actorSeat: number | null;
}

export interface NetWorthSnapshot {
  label: string;
  season: number;
  values: Record<number, number>;
}

export interface SeasonSettlementRecord {
  season: number; // 1..4
  triggerReason: string;
  playedCounts: Record<ArtistId, number>;
  rankings: Array<{
    artistId: ArtistId;
    rank: 1 | 2 | 3;
    count: number;
    addedValue: number;
    cumulativeValue: number;
  }>;
  payouts: Array<{
    seatIndex: number;
    paintingCount: number;
    paintingPayout: number;
    subsidy: number;
  }>;
}

export interface FinaleRankingRow {
  rank: number;
  seatIndex: number;
  turnOrderIndex: number;
  initialCash: number;
  subsidyTotal: number;
  salesIncomeTotal: number;
  purchaseSpendTotal: number;
  paintingPayoutTotal: number;
  cashBeforePatron: number;
  patronId: PatronPolicyId | null;
  patronAchieved: boolean;
  patronBonus: number;
  totalAssets: number;
  valuedPaintingsWon: number;
}

export interface FinaleResult {
  endReason: string;
  tieBreakerNote: string;
  rankings: FinaleRankingRow[];
  cumulativeArtistValues: Record<ArtistId, number>;
}

export interface MatchConfig {
  turnTimerSeconds: number; // 0 = no limit
  openGavelSeconds: number; // live countdown in OPEN auction
}

export interface HighlightState {
  artistId: ArtistId | null;
  seatIndex: number | null;
  kind: 'play' | 'bid' | 'sold' | 'season' | null;
  seq: number;
}

export type PresentationEvent =
  | {
      id: string;
      kind: 'TURN_ORDER_ROULETTE';
      durationMs: number;
      title: string;
      subtitle: string;
      turnOrder: number[];
      playerNames: Record<number, string>;
    }
  | {
      id: string;
      kind: 'SEALED_REVEAL';
      durationMs: number;
      title: string;
      subtitle: string;
      cards: PaintingCard[];
      auctioneerSeat: number;
      winnerSeat: number;
      winningBid: number;
      bids: Array<{ seatIndex: number; amount: number; isWinner: boolean; tieBreakNote?: string }>;
    }
  | {
      id: string;
      kind: 'AUCTION_SOLD';
      durationMs: number;
      title: string;
      subtitle: string;
      cards: PaintingCard[];
      auctioneerSeat: number;
      winnerSeat: number;
      price: number;
      selfBuy: boolean;
    }
  | {
      id: string;
      kind: 'SEASON_SETTLEMENT';
      durationMs: number;
      title: string;
      subtitle: string;
      record: SeasonSettlementRecord;
    }
  | {
      id: string;
      kind: 'FINALE_START';
      durationMs: number;
      title: string;
      subtitle: string;
    };

export interface PersonalCueEvent {
  id: string;
  kind: 'turnArrive' | 'soldIncome' | 'actionRequired';
  message: string;
}

export interface NetworkView {
  port: number;
  selectedIp: string;
  selectedPlayUrl: string;
  selectedQrDataUrl: string;
  candidates: Array<{ ip: string; playUrl: string; qrDataUrl: string }>;
}

export interface AuthoritativeGameState {
  schemaVersion: number;
  prngState: number;
  phase: GamePhase;
  seasonIndex: number; // 0..3 (Seasons 1..4)
  config: MatchConfig;
  players: PlayerState[]; // fixed length 5 (seats 0..4)
  turnOrder: number[]; // randomized seat indices
  activeTurnSeat: number | null;
  nextSeasonStartSeat: number | null;

  deck: PaintingCard[];
  seasonArtistCounts: Record<ArtistId, number>;
  artistSeasonValues: Array<Record<ArtistId, number>>; // 4 entries (S1..S4)
  seasonCardsPlayed: Array<{ artistId: ArtistId; cardId: string; auctionType: AuctionType; seatIndex: number }>;

  auction: AuctionState | null;
  seasonSettlements: SeasonSettlementRecord[];
  netWorthHistory: NetWorthSnapshot[];
  finale: FinaleResult | null;

  demoStep: number;
  history: HistoryEntry[];
  highlight: HighlightState;
  statusText: string;
  waitingSeatIndices: number[];
  turnDeadlineMs: number | null;
  actionSeq: number;
}

export interface HostGameView {
  phase: GamePhase;
  seasonIndex: number;
  config: MatchConfig;
  players: PublicPlayerSummary[];
  turnOrder: number[];
  activeTurnSeat: number | null;
  seasonArtistCounts: Record<ArtistId, number>;
  artistSeasonValues: Array<Record<ArtistId, number>>;
  seasonCardsPlayed: Array<{ artistId: ArtistId; cardId: string; auctionType: AuctionType; seatIndex: number }>;
  auction: PublicAuctionView | null;
  seasonSettlements: SeasonSettlementRecord[];
  netWorthHistory: NetWorthSnapshot[]; // empty before FINALE
  finale: FinaleResult | null;
  demoStep: number;
  history: HistoryEntry[];
  highlight: HighlightState;
  statusText: string;
  waitingSeatIndices: number[];
  turnDeadlineMs: number | null;
  activePresentation: PresentationEvent | null;
  network: NetworkView;
}

export interface ClientGameView {
  phase: GamePhase;
  seasonIndex: number;
  config: MatchConfig;
  mySeatIndex: number | null;
  players: PublicPlayerSummary[];
  turnOrder: number[];
  activeTurnSeat: number | null;
  seasonArtistCounts: Record<ArtistId, number>;
  artistSeasonValues: Array<Record<ArtistId, number>>;
  auction: PublicAuctionView | null;
  seasonSettlements: SeasonSettlementRecord[];
  netWorthHistory: NetWorthSnapshot[]; // empty before FINALE
  finale: FinaleResult | null;
  history: HistoryEntry[];
  highlight: HighlightState;
  statusText: string;
  waitingSeatIndices: number[];
  turnDeadlineMs: number | null;

  // Secret fields for THIS seat only
  myHand: PaintingCard[];
  myCash: number;
  myPatron: PatronPolicyId | null;
  myPatronCandidates: PatronPolicyId[];
  mySealedBid: number | null;
  mySeasonPurchases: PaintingCard[];

  waitingForTv: boolean;
  activePresentationKind: PresentationEvent['kind'] | null;
  cue: PersonalCueEvent | null;
}

export type GameAction =
  | { type: 'CLAIM_SEAT'; seatIndex: number; displayName: string }
  | { type: 'RELEASE_SEAT'; seatIndex: number }
  | { type: 'ADD_BOT'; seatIndex?: number; persona?: BotPersona }
  | { type: 'REMOVE_BOT'; seatIndex: number }
  | { type: 'FILL_BOTS'; targetCount?: number }
  | { type: 'CONFIGURE'; turnTimerSeconds?: number; openGavelSeconds?: number }
  | { type: 'OPEN_BRIEFING' }
  | { type: 'SET_DEMO_STEP'; step: number }
  | { type: 'FINISH_BRIEFING' }
  | { type: 'START_MATCH'; skipBriefing?: boolean }
  | { type: 'COMPLETE_ROLL' }
  | { type: 'RETURN_HOME' }
  | { type: 'REMATCH' }
  | { type: 'CHOOSE_PATRON'; seatIndex: number; patronId: PatronPolicyId }
  | { type: 'PLAY_CARD'; seatIndex: number; cardId: string }
  | { type: 'OFFER_DOUBLE_SECOND'; seatIndex: number; cardId: string }
  | { type: 'DECLINE_DOUBLE_SECOND'; seatIndex: number }
  | { type: 'BID_OPEN'; seatIndex: number; amount: number }
  | { type: 'PASS_OPEN'; seatIndex: number }
  | { type: 'CLOSE_OPEN_GAVEL' }
  | { type: 'BID_ONCE'; seatIndex: number; amount: number }
  | { type: 'PASS_ONCE'; seatIndex: number }
  | { type: 'SUBMIT_SEALED_BID'; seatIndex: number; amount: number }
  | { type: 'SET_FIXED_PRICE'; seatIndex: number; price: number }
  | { type: 'RESPOND_FIXED_PRICE'; seatIndex: number; accept: boolean };

export interface EngineResult {
  state: AuthoritativeGameState;
  events: PresentationEvent[];
  cues: Array<{ seatIndex: number; cue: PersonalCueEvent }>;
  error?: string;
}
