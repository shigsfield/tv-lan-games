export type SeatId = 0 | 1 | 2 | 3 | 4;

export type ClanId =
  | 'crab'
  | 'crane'
  | 'dragon'
  | 'lion'
  | 'phoenix'
  | 'scorpion'
  | 'unicorn';

export type SeatEmblem = 'circle' | 'diamond' | 'triangle' | 'hexagon' | 'star';

export type TerritoryMotif =
  | 'wall'
  | 'fan'
  | 'mountain'
  | 'banner'
  | 'lantern'
  | 'mask'
  | 'steed'
  | 'pagoda'
  | 'anchor'
  | 'oni'
  | 'darkflame';

export type CombatTokenKind =
  | 'army'
  | 'navy'
  | 'shinobi'
  | 'blessing'
  | 'diplomacy'
  | 'raid'
  | 'bluff';

export interface CombatToken {
  id: string;
  kind: CombatTokenKind;
  strength: number;
  isClanSpecial?: boolean;
}

export type SpecialTokenKind =
  | 'scorched'
  | 'peace'
  | 'shrine'
  | 'battlefield'
  | 'harbor'
  | 'honor2'
  | 'honor3'
  | 'def1_hon1'
  | 'def2_hon1';

export type TerritoryCardEffectId =
  | 'place_shrine'
  | 'place_battlefield'
  | 'place_harbor'
  | 'place_honor2'
  | 'place_honor3'
  | 'place_def1_hon1'
  | 'place_def2_hon1'
  | 'fortify_two'
  | 'recall_discard_2'
  | 'grant_scout'
  | 'grant_blessing_draw'
  | 'remove_enemy_faceup'
  | 'claim_empty_province'
  | 'swap_secret_peek'
  | 'shadow_north_blitz'
  | 'shadow_north_corrupt'
  | 'shadow_south_purge'
  | 'shadow_south_oni';

export interface TerritoryCardDef {
  id: string;
  territoryId: string;
  name: string;
  shortDesc: string;
  isShadowlands: boolean;
  effect: TerritoryCardEffectId;
  needsProvince?: 'own' | 'empty' | 'landlocked_non_locked' | 'any_non_locked' | 'enemy_faceup' | 'any_non_scorched';
}

export type SecretObjectiveKind =
  | 'control_imperial_capital'
  | 'control_eastern_isles'
  | 'control_two_territories'
  | 'control_most_provinces'
  | 'control_fewest_provinces_high_flowers'
  | 'control_coastal_four'
  | 'control_landlocked_five'
  | 'faceup_tokens_five'
  | 'control_three_capitals'
  | 'control_shadowlands_both'
  | 'control_north_east_pair'
  | 'control_south_west_pair';

export interface SecretObjectiveDef {
  id: string;
  name: string;
  shortDesc: string;
  honor: number;
  kind: SecretObjectiveKind;
  targetTerritories?: string[];
}

export interface ClanDef {
  id: ClanId;
  name: string;
  shortName: string;
  abilityName: string;
  abilityShort: string;
  capitalProvinceId: string;
  homeTerritoryId: string;
  specialToken: { kind: CombatTokenKind; strength: number; label: string };
}

export interface TerritoryDef {
  id: string;
  name: string;
  motif: TerritoryMotif;
  isShadowlands: boolean;
  provinceIds: string[];
  labelX: number;
  labelY: number;
  regionKey: 'north' | 'west' | 'center' | 'east' | 'south';
}

export interface ProvinceDef {
  id: string;
  territoryId: string;
  name: string;
  flowers: number;
  printedDefense: number;
  isCoastal: boolean;
  capitalClan?: ClanId;
  cx: number;
  cy: number;
  path: string;
  coastalAnchor?: { x: number; y: number };
}

export interface BorderDef {
  id: string;
  kind: 'land' | 'coastal';
  provinceA: string;
  provinceB?: string; // undefined for coastal sea border
  x: number;
  y: number;
}

export type InitiativeCardDef =
  | { id: string; kind: 'clan'; clanId: ClanId; name: string; desc: string }
  | { id: string; kind: 'neutral'; rule: 'most_territory_cards' | 'most_provinces' | 'most_control_tokens'; name: string; desc: string };

export interface PlacedToken {
  id: string;
  ownerSeat: SeatId;
  token: CombatToken;
  placement: 'border' | 'province';
  targetId: string; // borderId or provinceId
  attackTargetProvinceId?: string; // for land/coastal border attacks
  blessing?: CombatToken | null;
  revealed: boolean;
  placedRound: number;
  placedOrder: number;
}

export interface PublicPlacedToken {
  id: string;
  ownerSeat: SeatId;
  token: CombatToken | null; // null if hidden from this viewer
  placement: 'border' | 'province';
  targetId: string;
  attackTargetProvinceId?: string;
  blessing: CombatToken | null; // always public (placed faceup)
  revealed: boolean;
  scouted?: boolean;
  placedRound: number;
  placedOrder: number;
}

export interface ProvinceState {
  ownerSeat: SeatId | null;
  faceupTokens: number; // +1 defense (+2 for Crab), +1 Honor at end (0 in Shadowlands)
  specialToken: SpecialTokenKind | null;
}

export type BotPersonality = 'fortress' | 'trickster' | 'warlord';

export interface PlayerState {
  seatId: SeatId;
  name: string;
  emblem: SeatEmblem;
  clanId: ClanId;
  isBot: boolean;
  botPersonality?: BotPersonality;
  joined: boolean;
  connected: boolean;
  hand: CombatToken[];
  drawPile: CombatToken[];
  discardPile: CombatToken[];
  secretObjectiveOptions: SecretObjectiveDef[];
  secretObjective: SecretObjectiveDef | null;
  scoutCards: number;
  shugenjaCards: number;
  hasFirstPlayerCard: boolean;
  firstPlayerUsedThisRound: boolean;
  clanAbilityUsedThisRound: boolean;
  territoryCardIds: string[]; // held territory cards (unplayed)
  isRonin: boolean;
  passedTerritoryPhase: boolean;
  shadowlandsUsedThisTurn: boolean;
  scoutedTokenIds: string[];
  setupPicksRemaining: number;
  totalDefensesWon: number;
  totalBattlesWon: number;
  totalTokensLost: number;
  honorHistory: number[]; // index 0 = start, index r = end of round r
}

export interface PublicPlayerState {
  seatId: SeatId;
  name: string;
  emblem: SeatEmblem;
  clanId: ClanId;
  isBot: boolean;
  botPersonality?: BotPersonality;
  joined: boolean;
  connected: boolean;
  handCount: number;
  drawPileCount: number;
  discardCount: number;
  discardCountsByKind: Record<CombatTokenKind, number>;
  secretObjectiveChosen: boolean;
  secretObjective: SecretObjectiveDef | null; // revealed only at FINALE stage >= 4 or to self
  scoutCards: number;
  shugenjaCards: number;
  hasFirstPlayerCard: boolean;
  clanAbilityUsedThisRound: boolean;
  territoryCardIds: string[];
  territoryCardsInfo: TerritoryCardDef[];
  isRonin: boolean;
  passedTerritoryPhase: boolean;
  provinceCount: number;
  faceupTokenCount: number;
  liveFlowerHonor: number;
  liveTerritoryHonor: number;
  liveFaceupHonor: number;
  setupPicksRemaining: number;
  totalDefensesWon: number;
  totalBattlesWon: number;
  honorHistory: number[]; // masked until FINALE
}

export type GamePhase =
  | 'LOBBY'
  | 'TURN_ORDER_ROLL'
  | 'SETUP_CHOICE'
  | 'UPKEEP_DRAGON'
  | 'UPKEEP_TERRITORY'
  | 'PLACEMENT'
  | 'RESOLUTION'
  | 'FINALE';

export interface LogEntry {
  id: string;
  round: number;
  seatId: SeatId | null;
  icon: 'sword' | 'shield' | 'raid' | 'peace' | 'scout' | 'shugenja' | 'card' | 'crown' | 'bluff' | 'blessing' | 'info' | 'clan';
  text: string;
  provinceId?: string;
}

export interface BattleResolutionRecord {
  provinceId: string;
  provinceName: string;
  defenderSeat: SeatId | null;
  printedDefense: number;
  faceupDefense: number;
  specialDefense: number;
  defenderStrength: number;
  attackers: Array<{
    seatId: SeatId;
    strength: number;
    effectiveDefenseAgainst: number;
    ignoredPrintedDefense: boolean;
  }>;
  winnerSeat: SeatId | null;
  outcome: 'conquered' | 'defended' | 'uncontested_defense' | 'failed_empty' | 'tied_failed';
  grantedFaceupDefense: boolean;
  note: string;
}

export interface RoundResolutionSummary {
  round: number;
  revealedCount: number;
  removedBluffs: Array<{ seatId: SeatId; provinceId: string; reason: string }>;
  removedIllegal: Array<{ seatId: SeatId; provinceId: string; reason: string }>;
  raidsResolved: Array<{ seatId: SeatId; provinceId: string; provinceName: string }>;
  diplomacyResolved: Array<{ seatId: SeatId; provinceId: string; provinceName: string }>;
  battles: BattleResolutionRecord[];
  territoriesClaimed: Array<{ seatId: SeatId; territoryId: string; territoryName: string; cardName: string }>;
  territoriesLost: Array<{ seatId: SeatId; territoryId: string; territoryName: string }>;
}

export interface FinaleScoreRow {
  seatId: SeatId;
  name: string;
  clanId: ClanId;
  emblem: SeatEmblem;
  flowerHonor: number;
  faceupHonor: number;
  territoryHonor: number;
  objectiveHonor: number;
  objectiveMet: boolean;
  objectiveName: string;
  objectiveDesc: string;
  totalHonor: number;
  territoryCount: number;
  provinceCount: number;
  faceupCount: number;
  battlesWon: number;
  rank: number;
  tieBreakReason?: string;
  honorHistory: number[];
}

export interface PresentationState {
  id: string;
  kind: 'TURN_ORDER_ROLL' | 'INITIATIVE_REVEAL' | 'CARD_EFFECT' | 'ROUND_RESOLUTION';
  title: string;
  subtitle: string;
  durationMs: number;
  startedAt: number;
  highlightProvinceIds?: string[];
  initiativeCard?: InitiativeCardDef;
  resolution?: RoundResolutionSummary;
}

export interface LastMoveHighlight {
  provinceIds: string[];
  borderIds: string[];
  seatId: SeatId | null;
  label: string;
  seq: number;
}

export interface GameState {
  phase: GamePhase;
  round: number; // 1..5
  version: number;
  rngState: number;
  activeSeats: SeatId[];
  turnOrder: SeatId[]; // randomized at start
  firstPlayerSeat: SeatId;
  currentTurnSeat: SeatId | null;
  placementTurnsTakenBySeat: Record<number, number>;
  placementSeq: number;
  initiativeDeck: InitiativeCardDef[];
  currentInitiativeCard: InitiativeCardDef | null;
  provinces: Record<string, ProvinceState>;
  territoryCardPools: Record<string, string | null>; // territoryId -> unplayed cardId or null
  territoryCardOwners: Record<string, SeatId | null>; // territoryId -> owner if unplayed & held
  placedTokens: PlacedToken[];
  players: Record<number, PlayerState>;
  finaleStage: number; // 0=header, 1=flowers, 2=faceup, 3=territories, 4=secretObjectives, 5=winner+chart
  finaleScores: FinaleScoreRow[];
  lastResolution: RoundResolutionSummary | null;
  lastMove: LastMoveHighlight | null;
  logs: LogEntry[];
  nextLogSeq: number;
  nextTokenSeq: number;
  createdAt: number;
}

export interface ViewBase {
  phase: GamePhase;
  round: number;
  version: number;
  activeSeats: SeatId[];
  turnOrder: SeatId[];
  firstPlayerSeat: SeatId;
  currentTurnSeat: SeatId | null;
  placementTurnsTakenBySeat: Record<number, number>;
  currentInitiativeCard: InitiativeCardDef | null;
  initiativeDeckRemaining: number;
  provinces: Record<string, ProvinceState>;
  territoryCardAvailability: Record<string, boolean>; // true if unplayed card exists on board
  territoryCardOwners: Record<string, SeatId | null>;
  players: PublicPlayerState[];
  placedTokens: PublicPlacedToken[];
  finaleStage: number;
  finaleScores: FinaleScoreRow[];
  lastResolution: RoundResolutionSummary | null;
  lastMove: LastMoveHighlight | null;
  logs: LogEntry[];
  waitingMessage: string;
  activePresentation: PresentationState | null;
}

export interface HostView extends ViewBase {
  kind: 'host';
  reclaimPins: Record<number, string>;
  lanUrls: string[];
}

export interface ClientView extends ViewBase {
  kind: 'client';
  viewerSeat: SeatId | null;
  myHand: CombatToken[];
  mySecretObjectiveOptions: SecretObjectiveDef[];
  mySecretObjective: SecretObjectiveDef | null;
  myTerritoryCards: TerritoryCardDef[];
  myScoutedTokenIds: string[];
  myShadowlandsUsedThisTurn: boolean;
  myFirstPlayerUsedThisRound: boolean;
  myClanAbilityUsedThisRound: boolean;
}

export type ActionPayload =
  | { type: 'SELECT_CLAN'; actionId: string; clanId: ClanId }
  | { type: 'ADD_BOT'; actionId: string; clanId?: ClanId; personality?: BotPersonality }
  | { type: 'REMOVE_BOT'; actionId: string; seatId: SeatId }
  | { type: 'START_MATCH'; actionId: string }
  | { type: 'CHOOSE_SECRET_OBJECTIVE'; actionId: string; objectiveId: string }
  | { type: 'PICK_SETUP_PROVINCE'; actionId: string; provinceId: string }
  | { type: 'DRAGON_RETURN_TOKEN'; actionId: string; tokenId: string }
  | { type: 'PLAY_TERRITORY_CARD'; actionId: string; cardId: string; targetProvinceId?: string; targetSeat?: SeatId }
  | { type: 'PASS_TERRITORY_PHASE'; actionId: string }
  | { type: 'USE_SCOUT'; actionId: string; placedTokenId: string }
  | { type: 'USE_SHUGENJA'; actionId: string; placedTokenId: string }
  | { type: 'USE_FIRST_PLAYER_CARD'; actionId: string; targetPlacedTokenId: string; mode: 'peek' | 'discard' }
  | { type: 'USE_SCORPION_PEEK'; actionId: string; placedTokenId: string }
  | { type: 'USE_PHOENIX_SWAP'; actionId: string; handTokenId: string; placedTokenId: string }
  | { type: 'USE_SHADOWLANDS_CARD'; actionId: string; cardId: string; targetProvinceId?: string; targetPlacedTokenId?: string }
  | {
      type: 'PLACE_COMBAT_TOKEN';
      actionId: string;
      tokenId: string;
      placement: 'border' | 'province';
      targetId: string; // borderId, provinceId, or placedTokenId when blessing
      attackTargetProvinceId?: string;
      blessingTokenId?: string;
      allowFeint?: boolean;
    }
  | { type: 'ADVANCE_FINALE'; actionId: string }
  | { type: 'RETURN_TO_LOBBY'; actionId: string }
  | { type: 'REMATCH'; actionId: string };

export interface EngineEvent {
  kind:
    | 'TURN_ORDER_ROLL'
    | 'INITIATIVE_REVEAL'
    | 'TOKEN_PLACED'
    | 'CARD_EFFECT'
    | 'SCOUT_REVEAL'
    | 'SHUGENJA_REMOVE'
    | 'ROUND_RESOLUTION'
    | 'FINALE_STAGE'
    | 'INFO';
  seatId?: SeatId;
  targetSeat?: SeatId;
  title: string;
  subtitle?: string;
  highlightProvinceIds?: string[];
  initiativeCard?: InitiativeCardDef;
  resolution?: RoundResolutionSummary;
  scoutedToken?: { placedTokenId: string; token: CombatToken; ownerSeat: SeatId };
}

export interface ActionResult {
  state: GameState;
  error?: string;
  events: EngineEvent[];
}
