export type Direction = 'N' | 'E' | 'S' | 'W';

export type CourseId = 'standard' | 'corridor';

export type MatchPhase =
  | 'LOBBY'
  | 'BRIEFING'
  | 'TURN_ORDER_ROLL'
  | 'DIRECTIVE_SELECT'
  | 'PROGRAMMING'
  | 'FINALE';

export type BotPersona = 'racer' | 'tactician' | 'careful';

export type ProgramCardKind =
  | 'MOVE_1'
  | 'MOVE_2'
  | 'MOVE_3'
  | 'BACK_1'
  | 'TURN_RIGHT'
  | 'TURN_LEFT'
  | 'U_TURN'
  | 'CHARGE_REPAIR';

export interface ProgramCard {
  id: string;
  kind: ProgramCardKind;
  label: string;
  shortLabel: string;
  priority: number; // 10..840 unique per deck
}

export type DirectiveId =
  | 'NO_REBOOT'
  | 'ENERGY_HOARD'
  | 'LASER_SNIPER'
  | 'FAST_CHECK'
  | 'PUSH_MASTER'
  | 'REPAIR_MASTER';

export interface DirectiveDef {
  id: DirectiveId;
  name: string;
  conditionText: string;
  bonus: number;
}

export type TileKind =
  | 'FLOOR'
  | 'PIT'
  | 'CONVEYOR_1'
  | 'CONVEYOR_2'
  | 'GEAR_CW'
  | 'GEAR_CCW'
  | 'REPAIR';

export interface Coord {
  x: number;
  y: number;
}

export interface TileDef {
  kind: TileKind;
  dir?: Direction; // conveyor direction
  turnDir?: 'CW' | 'CCW'; // curved conveyor hint (used for arrow visual & rotation)
  walls?: Direction[]; // outgoing walls on N/E/S/W
  wallLaser?: Direction; // emitter fires from opposite wall along this direction
}

export interface FlagDef {
  number: number; // 1, 2, 3
  x: number;
  y: number;
}

export interface CourseDef {
  id: CourseId;
  name: string;
  shortDesc: string;
  width: number; // 12
  height: number; // 10
  antenna: Coord;
  startDocks: Coord[]; // 6 dock positions
  rebootPod: Coord;
  flags: FlagDef[];
  tiles: TileDef[][]; // [y][x]
}

export type RobotFrameId = 'volt' | 'spanner' | 'gear' | 'magne' | 'turbo' | 'prism';

export interface RobotMeta {
  seatIndex: number;
  name: string;
  frameId: RobotFrameId;
  frameDesc: string;
}

export interface PlayerState {
  seatIndex: number;
  occupied: boolean;
  isBot: boolean;
  botPersona: BotPersona;
  displayName: string;
  connected: boolean;

  x: number;
  y: number;
  facing: Direction;
  archivePos: Coord;
  checkpointIndex: number; // 0 = hasn't touched Flag 1, 3 = cleared all flags
  damage: number; // 0..4 standing, 5 triggers immediate reboot -> resets to 2
  energy: number; // 0..8
  rebootedThisRound: boolean;
  rebootCount: number;
  laserHitCount: number;
  pushCount: number;
  repairCount: number;

  directiveChoices: DirectiveId[];
  secretDirective: DirectiveId | null;

  hand: ProgramCard[];
  program: ProgramCard[]; // length 0 or 5
  submittedProgram: boolean;

  scoreHistory: number[]; // end of each completed round (masked until FINALE)
}

export interface PublicPlayerView {
  seatIndex: number;
  occupied: boolean;
  isBot: boolean;
  botPersona: BotPersona;
  displayName: string;
  connected: boolean;
  x: number;
  y: number;
  facing: Direction;
  archivePos: Coord;
  checkpointIndex: number;
  damage: number;
  energy: number;
  rebootedThisRound: boolean;
  rebootCount: number;
  laserHitCount: number;
  pushCount: number;
  repairCount: number;
  hasSelectedDirective: boolean;
  submittedProgram: boolean;
  handCount: number;
  // Revealed only at FINALE
  secretDirective?: DirectiveId | null;
  scoreHistory?: number[];
}

export interface LaserBeamSegment {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  sourceKind: 'wall' | 'robot';
  sourceSeat: number | null;
  hitSeat: number | null;
  leaderBounty: boolean;
}

export interface RobotStepPose {
  seatIndex: number;
  x: number;
  y: number;
  facing: Direction;
  damage: number;
  energy: number;
  checkpointIndex: number;
  rebootedThisRound: boolean;
}

export interface RevealedCardSummary {
  seatIndex: number;
  card: ProgramCard;
  skippedByReboot: boolean;
}

export interface RegisterStepSnapshot {
  round: number;
  registerNumber: number; // 1..5
  beforeRobots: RobotStepPose[];
  afterRobots: RobotStepPose[];
  revealedCards: RevealedCardSummary[];
  laserBeams: LaserBeamSegment[];
  highlights: Coord[];
  narrationLines: string[];
  flagCapturedSeats: number[];
  rebootedSeats: number[];
}

export type PresentationKind = 'TURN_ORDER_ROLL' | 'REGISTER_STEP' | 'ROUND_FINALE';

export interface PresentationEvent {
  id: string;
  kind: PresentationKind;
  durationMs: number;
  title: string;
  subtitle: string;
  turnOrderSnapshot?: number[];
  registerSnapshot?: RegisterStepSnapshot;
}

export type PersonalCueKind = 'turnArrive' | 'actionRequired' | 'reward' | 'warning';

export interface PersonalCueEvent {
  id: string;
  kind: PersonalCueKind;
  message: string;
}

export interface ActionLogEntry {
  id: string;
  round: number;
  icon: 'move' | 'push' | 'laser' | 'reboot' | 'flag' | 'repair' | 'conveyor' | 'gear' | 'system';
  text: string;
  seatIndex: number | null;
}

export interface ScoreBreakdown {
  seatIndex: number;
  displayName: string;
  isBot: boolean;
  rank: number;
  fullClear: boolean;
  checkpointIndex: number;
  rebootCount: number;
  energy: number;
  flagPoints: number;
  directivePoints: number;
  directiveName: string;
  directiveAchieved: boolean;
  energyPoints: number;
  tacticalPoints: number; // laserHit*2 + push*1
  rebootPenalty: number; // -4 * rebootCount (negative or 0)
  totalScore: number;
  tieBreakReason: string | null;
  scoreHistory: number[];
}

export interface MatchConfig {
  courseId: CourseId;
  maxRounds: 6 | 8 | 10;
  turnTimerSeconds: 0 | 45 | 60 | 90;
}

export interface AuthoritativeGameState {
  phase: MatchPhase;
  round: number;
  config: MatchConfig;
  seed: number;
  rngState: number;
  demoStep: number;
  eventSeq: number;

  players: PlayerState[]; // always length 6
  turnOrder: number[]; // active seat indices in priority/dock order
  deck: ProgramCard[];
  winnerByFullClear: number | null;
  rankings: ScoreBreakdown[];

  lastHighlights: Coord[];
  history: ActionLogEntry[];
  turnDeadlineMs: number | null;
}

export interface NetworkCandidateView {
  ip: string;
  playUrl: string;
  qrDataUrl: string;
}

export interface NetworkView {
  port: number;
  selectedIp: string;
  selectedPlayUrl: string;
  selectedQrDataUrl: string;
  candidates: NetworkCandidateView[];
}

export interface HostGameView {
  phase: MatchPhase;
  round: number;
  config: MatchConfig;
  demoStep: number;
  players: PublicPlayerView[];
  turnOrder: number[];
  reclaimPins: Record<number, string>;
  winnerByFullClear: number | null;
  rankings: ScoreBreakdown[];
  lastHighlights: Coord[];
  history: ActionLogEntry[];
  waitingLabel: string;
  turnDeadlineMs: number | null;
  activePresentation: PresentationEvent | null;
  network: NetworkView;
}

export interface ClientGameView {
  phase: MatchPhase;
  round: number;
  config: MatchConfig;
  demoStep: number;
  seatIndex: number | null;
  players: PublicPlayerView[];
  turnOrder: number[];
  winnerByFullClear: number | null;
  rankings: ScoreBreakdown[];
  lastHighlights: Coord[];
  history: ActionLogEntry[];
  waitingLabel: string;
  waitingForTv: boolean;
  turnDeadlineMs: number | null;
  activePresentation: PresentationEvent | null;
  personalCue: PersonalCueEvent | null;
  // Private fields strictly scoped to viewerSeat (masked while waitingForTv)
  myHand: ProgramCard[];
  myProgram: ProgramCard[];
  mySubmittedProgram: boolean;
  myDirectiveChoices: DirectiveId[];
  mySecretDirective: DirectiveId | null;
}

export interface GhostStep {
  registerNumber: number;
  x: number;
  y: number;
  facing: Direction;
  rebooted: boolean;
  hitFlag: number | null;
}

export type GameAction =
  | { type: 'CLAIM_SEAT'; seatIndex: number; displayName: string }
  | { type: 'RELEASE_SEAT'; seatIndex: number }
  | { type: 'ADD_BOT'; seatIndex?: number; persona?: BotPersona }
  | { type: 'REMOVE_BOT'; seatIndex: number }
  | { type: 'FILL_BOTS'; targetCount?: number }
  | {
      type: 'CONFIGURE';
      courseId?: CourseId;
      maxRounds?: 6 | 8 | 10;
      turnTimerSeconds?: 0 | 45 | 60 | 90;
    }
  | { type: 'OPEN_BRIEFING' }
  | { type: 'SET_DEMO_STEP'; step: number }
  | { type: 'FINISH_BRIEFING' }
  | { type: 'START_MATCH'; skipBriefing?: boolean }
  | { type: 'COMPLETE_ROLL' }
  | { type: 'SELECT_DIRECTIVE'; seatIndex: number; directiveId: DirectiveId }
  | { type: 'USE_EMERGENCY_REPAIR'; seatIndex: number }
  | { type: 'SUBMIT_PROGRAM'; seatIndex: number; cardIds: [string, string, string, string, string] }
  | { type: 'RETURN_HOME' }
  | { type: 'REMATCH' };

export interface EngineResult {
  state: AuthoritativeGameState;
  events: PresentationEvent[];
  cues: Array<{ seatIndex: number; cue: PersonalCueEvent }>;
  error?: string;
}
