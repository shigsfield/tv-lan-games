export type SeatId = 0 | 1 | 2 | 3;

export const ALL_SEATS: readonly SeatId[] = [0, 1, 2, 3];

export type SubEmblem = 'orca' | 'marlin' | 'turtle' | 'manta';

export type BotPersona = 'tracker' | 'stealth' | 'bomber';

export type Direction = 'N' | 'S' | 'E' | 'W';

export type SectorId = 'NW' | 'NE' | 'SW' | 'SE';

export type ResourceTier = 'NONE' | 'RING' | 'CORE';

export type IslandMotif = 'lighthouse' | 'iceberg' | 'wreck' | 'volcano' | 'rock';

export interface Coord {
  x: number; // 0..9 -> A..J
  y: number; // 0..9 -> 1..10
}

export interface IslandDef {
  x: number;
  y: number;
  name: string;
  motif: IslandMotif;
  sector: SectorId;
}

export type GamePhase =
  | 'LOBBY'
  | 'TURN_ORDER_ROLL'
  | 'DEPLOY'
  | 'NAVIGATION'
  | 'TACTICAL'
  | 'FINALE';

export type SecretObjectiveId =
  | 'DEEP_MINER'
  | 'SILENT_HUNTER'
  | 'PRECISION_ACE'
  | 'UNSINKABLE'
  | 'FOUR_SEAS';

export interface PublicMoveRecord {
  round: number;
  direction: Direction | 'SILENT' | 'REBOOT';
  resourcePing: ResourceTier;
  mineEvaded?: boolean;
}

export interface TorpedoHitEntry {
  targetSeat: SeatId;
  impact: 'DIRECT' | 'NEAR';
  sunk: boolean;
}

export interface PublicTacticalRecord {
  round: number;
  seatId: SeatId;
  kind: 'TORPEDO' | 'SONAR' | 'REPAIR' | 'CHARGE';
  target?: Coord; // present for TORPEDO; omitted for SONAR to preserve center secrecy
  sonarSector?: SectorId; // coarse quadrant only on SONAR
  hits?: TorpedoHitEntry[];
  healed?: number;
}

export interface LeaderSectorPing {
  round: number;
  seatId: SeatId;
  sector: SectorId;
}

export interface PersonalIntelEntry {
  id: string;
  round: number;
  kind: 'SONAR_RESULT' | 'REBOOT_POS' | 'LEADER_SUPPLY';
  center?: Coord;
  detectedSeats?: SeatId[];
  message: string;
}

export interface PublicLogEntry {
  id: string;
  round: number;
  icon: 'move' | 'silent' | 'resource' | 'torpedo' | 'sonar' | 'repair' | 'charge' | 'mine' | 'reboot' | 'ping';
  seatId?: SeatId;
  text: string;
}

export interface PlayerState {
  seatId: SeatId;
  name: string;
  emblem: SubEmblem;
  joined: boolean;
  isBot: boolean;
  botPersona: BotPersona;
  connected: boolean;
  hp: number;
  energy: number;
  // Strictly SECRET fields (never leaked to TV or other players)
  pos: Coord | null;
  trail: Coord[];
  pendingDeploy: Coord | null;
  deployConfirmed: boolean;
  pendingMove: { direction: Direction; silent: boolean } | null;
  moveConfirmed: boolean;
  publicMoves: PublicMoveRecord[];
  intelLog: PersonalIntelEntry[];
  // Scoring & stats
  resourceScore: number;
  combatScore: number;
  sinkBonusScore: number;
  repairPenalty: number;
  publicScore: number;
  scoreHistory: number[];
  resourceTicks: number;
  silentCount: number;
  hitCount: number;
  directHitCount: number;
  sinkCount: number;
  rebootCount: number;
  visitedSectors: SectorId[];
  secretObjective: SecretObjectiveId;
}

export interface PublicPlayerView {
  seatId: SeatId;
  name: string;
  emblem: SubEmblem;
  joined: boolean;
  isBot: boolean;
  botPersona: BotPersona;
  connected: boolean;
  hp: number;
  energy: number;
  deployConfirmed: boolean;
  moveConfirmed: boolean;
  publicMoves: PublicMoveRecord[];
  resourceScore: number;
  combatScore: number;
  sinkBonusScore: number;
  repairPenalty: number;
  publicScore: number;
  resourceTicks: number;
  silentCount: number;
  hitCount: number;
  sinkCount: number;
  rebootCount: number;
  // Revealed only at FINALE stage >= 4
  revealedObjective?: {
    id: SecretObjectiveId;
    name: string;
    desc: string;
    bonus: number;
    met: boolean;
  };
}

export interface FinaleScoreRow {
  rank: number;
  seatId: SeatId;
  name: string;
  emblem: SubEmblem;
  resourceScore: number;
  combatScore: number;
  sinkBonusScore: number;
  repairPenalty: number;
  objectiveId: SecretObjectiveId;
  objectiveName: string;
  objectiveDesc: string;
  objectiveBonus: number;
  objectiveMet: boolean;
  objectiveScore: number;
  totalScore: number;
  hitCount: number;
  rebootCount: number;
  tieBreakReason: string | null;
  scoreHistory: number[]; // index 0..round (final point includes objectiveScore)
}

export interface TorpedoBlastMeta {
  attackerSeat: SeatId;
  target: Coord;
  hits: TorpedoHitEntry[];
  round: number;
}

export interface PresentationState {
  id: string;
  kind:
    | 'TURN_ORDER_ROLL'
    | 'NAVIGATION_REVEAL'
    | 'TORPEDO_STRIKE'
    | 'SONAR_SCAN'
    | 'MINEFIELD_SHRINK';
  title: string;
  subtitle: string;
  durationMs: number;
  startedAt: number;
  turnOrder?: SeatId[];
  blastTarget?: Coord;
  blastHits?: TorpedoHitEntry[];
  highlightSector?: SectorId;
  highlightCore?: boolean;
  newMineRing?: number;
  moveSummary?: Array<{ seatId: SeatId; direction: Direction | 'SILENT'; resourcePing: ResourceTier }>;
}

export interface GameState {
  version: number;
  seed: number;
  rngState: number;
  phase: GamePhase;
  round: number;
  maxRounds: number;
  mineRing: number; // 0 = none, 1 = outer ring mined, 2 = outer 2 rings mined
  activeSeats: SeatId[];
  turnOrder: SeatId[]; // randomized base order for the match
  tacticalOrder: SeatId[]; // rotated per round
  currentTurnSeat: SeatId | null;
  players: Record<number, PlayerState>;
  tacticalLog: PublicTacticalRecord[];
  leaderSectorPings: LeaderSectorPing[];
  publicLog: PublicLogEntry[];
  lastBlast: TorpedoBlastMeta | null;
  lastHighlightSector: SectorId | null;
  finaleStage: number; // 0..5
  finaleScores: FinaleScoreRow[];
  winnerSeat: SeatId | null;
}

export interface HostView {
  version: number;
  phase: GamePhase;
  round: number;
  maxRounds: number;
  mineRing: number;
  activeSeats: SeatId[];
  turnOrder: SeatId[];
  tacticalOrder: SeatId[];
  currentTurnSeat: SeatId | null;
  players: PublicPlayerView[];
  tacticalLog: PublicTacticalRecord[];
  leaderSectorPings: LeaderSectorPing[];
  publicLog: PublicLogEntry[];
  lastBlast: TorpedoBlastMeta | null;
  lastHighlightSector: SectorId | null;
  finaleStage: number;
  finaleScores: FinaleScoreRow[];
  reclaimPins: Record<number, string>;
  lanUrls: string[];
  presentation: PresentationState | null;
  waitingText: string;
}

export interface ClientSelfView {
  seatId: SeatId;
  pos: Coord | null;
  trail: Coord[];
  pendingDeploy: Coord | null;
  deployConfirmed: boolean;
  pendingMove: { direction: Direction; silent: boolean } | null;
  moveConfirmed: boolean;
  hp: number;
  energy: number;
  publicScore: number;
  intelLog: PersonalIntelEntry[];
  visitedSectors: SectorId[];
  secretObjective: {
    id: SecretObjectiveId;
    name: string;
    desc: string;
    bonus: number;
    progressLabel: string;
    met: boolean;
  };
}

export interface ClientView {
  version: number;
  phase: GamePhase;
  round: number;
  maxRounds: number;
  mineRing: number;
  activeSeats: SeatId[];
  turnOrder: SeatId[];
  tacticalOrder: SeatId[];
  currentTurnSeat: SeatId | null;
  viewerSeat: SeatId | null;
  self: ClientSelfView | null;
  players: PublicPlayerView[];
  tacticalLog: PublicTacticalRecord[];
  leaderSectorPings: LeaderSectorPing[];
  publicLog: PublicLogEntry[];
  lastBlast: TorpedoBlastMeta | null;
  lastHighlightSector: SectorId | null;
  finaleStage: number;
  finaleScores: FinaleScoreRow[];
  presentation: PresentationState | null;
  waitingText: string;
  needsAction: boolean;
}

export type TacticalActionPayload =
  | { kind: 'TORPEDO'; target: Coord }
  | { kind: 'SONAR'; target: Coord }
  | { kind: 'REPAIR' }
  | { kind: 'CHARGE' };

export type ActionPayload =
  | { actionId: string; type: 'ADD_BOT'; seatId: SeatId; persona?: BotPersona }
  | { actionId: string; type: 'REMOVE_BOT'; seatId: SeatId }
  | { actionId: string; type: 'START_MATCH' }
  | { actionId: string; type: 'SUBMIT_DEPLOY'; coord: Coord }
  | { actionId: string; type: 'SUBMIT_MOVE'; direction: Direction; silent: boolean }
  | { actionId: string; type: 'SUBMIT_TACTICAL'; tactical: TacticalActionPayload }
  | { actionId: string; type: 'ADVANCE_FINALE' }
  | { actionId: string; type: 'REMATCH' }
  | { actionId: string; type: 'RETURN_TO_LOBBY' };

export interface EngineEvent {
  kind:
    | 'TURN_ORDER_ROLL'
    | 'NAVIGATION_REVEAL'
    | 'TORPEDO_STRIKE'
    | 'SONAR_SCAN'
    | 'MINEFIELD_SHRINK'
    | 'PERSONAL_INTEL';
  title: string;
  subtitle?: string;
  seatId?: SeatId;
  turnOrder?: SeatId[];
  blastTarget?: Coord;
  blastHits?: TorpedoHitEntry[];
  highlightSector?: SectorId;
  highlightCore?: boolean;
  newMineRing?: number;
  moveSummary?: Array<{ seatId: SeatId; direction: Direction | 'SILENT'; resourcePing: ResourceTier }>;
}
