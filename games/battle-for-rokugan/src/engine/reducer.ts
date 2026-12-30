import {
  BORDER_MAP,
  BORDERS,
  CLAN_LIST,
  CLAN_MAP,
  HAND_TARGET_SIZE,
  MANUAL_SETUP_PICKS_PER_PLAYER,
  MAX_SEATS,
  NEUTRAL_INITIATIVE_CARDS,
  PROVINCE_MAP,
  PROVINCES,
  SEAT_EMBLEMS,
  SEAT_LABELS,
  SECRET_OBJECTIVES,
  SETUP_EXTRA_PROVINCES_BY_COUNT,
  TERRITORY_CARD_MAP,
  TERRITORY_CARDS,
  TERRITORY_MAP,
  TERRITORIES,
  TOTAL_ROUNDS,
  buildClanCombatDeck,
  getLandNeighbors,
  getTokenShortLabel,
} from '../shared/constants';
import type {
  ActionPayload,
  ActionResult,
  BattleResolutionRecord,
  BotPersonality,
  ClanId,
  ClientView,
  CombatToken,
  CombatTokenKind,
  EngineEvent,
  FinaleScoreRow,
  GameState,
  HostView,
  InitiativeCardDef,
  LogEntry,
  PlacedToken,
  PlayerState,
  PresentationState,
  ProvinceState,
  PublicPlacedToken,
  PublicPlayerState,
  RoundResolutionSummary,
  SeatId,
  SecretObjectiveDef,
  TerritoryCardDef,
} from '../shared/types';
import { shuffleWithRng } from './prng';

const BOT_NAMES: Record<BotPersonality, string[]> = {
  fortress: ['堅城AI', '鉄壁AI', '守山AI'],
  trickster: ['奇策AI', '影霧AI', '幻術AI'],
  warlord: ['覇道AI', '烈火AI', '疾風AI'],
};

const ALL_TOKEN_KINDS: CombatTokenKind[] = [
  'army',
  'navy',
  'shinobi',
  'blessing',
  'diplomacy',
  'raid',
  'bluff',
];

function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

function addLog(
  state: GameState,
  icon: LogEntry['icon'],
  text: string,
  seatId: SeatId | null = null,
  provinceId?: string
): void {
  const id = `log_${state.nextLogSeq++}`;
  state.logs.push({ id, round: state.round, seatId, icon, text, ...(provinceId ? { provinceId } : {}) });
  if (state.logs.length > 60) {
    state.logs = state.logs.slice(state.logs.length - 60);
  }
}

function makeEmptyProvinces(): Record<string, ProvinceState> {
  const out: Record<string, ProvinceState> = {};
  for (const p of PROVINCES) {
    out[p.id] = { ownerSeat: null, faceupTokens: 0, specialToken: null };
  }
  return out;
}

function makeEmptyPlayer(seatId: SeatId, clanId: ClanId): PlayerState {
  return {
    seatId,
    name: `大名${SEAT_LABELS[seatId]}`,
    emblem: SEAT_EMBLEMS[seatId]!,
    clanId,
    isBot: false,
    joined: false,
    connected: false,
    hand: [],
    drawPile: [],
    discardPile: [],
    secretObjectiveOptions: [],
    secretObjective: null,
    scoutCards: 2,
    shugenjaCards: 1,
    hasFirstPlayerCard: false,
    firstPlayerUsedThisRound: false,
    clanAbilityUsedThisRound: false,
    territoryCardIds: [],
    isRonin: false,
    passedTerritoryPhase: false,
    shadowlandsUsedThisTurn: false,
    scoutedTokenIds: [],
    setupPicksRemaining: 0,
    totalDefensesWon: 0,
    totalBattlesWon: 0,
    totalTokensLost: 0,
    honorHistory: [0],
  };
}

export function createInitialState(seed = 123456789): GameState {
  const players: Record<number, PlayerState> = {};
  for (let i = 0; i < MAX_SEATS; i++) {
    const s = i as SeatId;
    players[s] = makeEmptyPlayer(s, CLAN_LIST[i]!.id);
  }
  return {
    phase: 'LOBBY',
    round: 1,
    version: 1,
    rngState: seed >>> 0,
    activeSeats: [],
    turnOrder: [],
    firstPlayerSeat: 0,
    currentTurnSeat: null,
    placementTurnsTakenBySeat: {},
    placementSeq: 1,
    initiativeDeck: [],
    currentInitiativeCard: null,
    provinces: makeEmptyProvinces(),
    territoryCardPools: {},
    territoryCardOwners: {},
    placedTokens: [],
    players,
    finaleStage: 0,
    finaleScores: [],
    lastResolution: null,
    lastMove: null,
    logs: [],
    nextLogSeq: 1,
    nextTokenSeq: 1,
    createdAt: Date.now(),
  };
}

export function isProvinceCoastalEffective(state: GameState, provinceId: string): boolean {
  const def = PROVINCE_MAP[provinceId];
  const ps = state.provinces[provinceId];
  if (!def || !ps) return false;
  return def.isCoastal || ps.specialToken === 'harbor';
}

export function isProvinceBlocked(state: GameState, provinceId: string): boolean {
  const sp = state.provinces[provinceId]?.specialToken;
  return sp === 'scorched' || sp === 'peace';
}

export function getControlledProvinceIds(state: GameState, seatId: SeatId): string[] {
  return PROVINCES.filter((p) => state.provinces[p.id]?.ownerSeat === seatId).map((p) => p.id);
}

export function doesSeatControlTerritory(state: GameState, seatId: SeatId, territoryId: string): boolean {
  const t = TERRITORY_MAP[territoryId];
  if (!t) return false;
  const nonScorched = t.provinceIds.filter((pid) => state.provinces[pid]?.specialToken !== 'scorched');
  if (nonScorched.length === 0) return false;
  return nonScorched.every((pid) => state.provinces[pid]?.ownerSeat === seatId);
}

export function getControlledTerritories(state: GameState, seatId: SeatId, includeShadowlands = false): string[] {
  return TERRITORIES.filter((t) => {
    if (!includeShadowlands && t.isShadowlands) return false;
    return doesSeatControlTerritory(state, seatId, t.id);
  }).map((t) => t.id);
}

export function countHonorForProvince(state: GameState, provinceId: string): number {
  const def = PROVINCE_MAP[provinceId];
  const ps = state.provinces[provinceId];
  if (!def || !ps) return 0;
  let honor = def.flowers;
  if (ps.specialToken === 'honor2') honor += 2;
  if (ps.specialToken === 'honor3') honor += 3;
  if (ps.specialToken === 'def1_hon1' || ps.specialToken === 'def2_hon1') honor += 1;
  return honor;
}

export function computeLiveHonorParts(
  state: GameState,
  seatId: SeatId
): { flowerHonor: number; faceupHonor: number; territoryHonor: number; provinceCount: number; faceupCount: number; territoryCount: number } {
  let flowerHonor = 0;
  let faceupHonor = 0;
  let provinceCount = 0;
  let faceupCount = 0;
  for (const p of PROVINCES) {
    const ps = state.provinces[p.id]!;
    if (ps.ownerSeat !== seatId) continue;
    provinceCount++;
    const t = TERRITORY_MAP[p.territoryId]!;
    flowerHonor += countHonorForProvince(state, p.id);
    if (!t.isShadowlands) {
      faceupHonor += ps.faceupTokens;
      faceupCount += ps.faceupTokens;
    }
  }
  const territories = getControlledTerritories(state, seatId, false);
  const territoryHonor = territories.length * 5;
  return { flowerHonor, faceupHonor, territoryHonor, provinceCount, faceupCount, territoryCount: territories.length };
}

export function evaluateSecretObjective(state: GameState, seatId: SeatId, obj: SecretObjectiveDef): boolean {
  const controlled = getControlledProvinceIds(state, seatId);
  const parts = computeLiveHonorParts(state, seatId);
  switch (obj.kind) {
    case 'control_imperial_capital':
      return doesSeatControlTerritory(state, seatId, 'imperial_capital');
    case 'control_eastern_isles':
      return doesSeatControlTerritory(state, seatId, 'eastern_isles');
    case 'control_two_territories':
      return parts.territoryCount >= 2;
    case 'control_most_provinces': {
      const counts = state.activeSeats.map((s) => getControlledProvinceIds(state, s).length);
      const maxCount = Math.max(0, ...counts);
      return controlled.length > 0 && controlled.length === maxCount;
    }
    case 'control_fewest_provinces_high_flowers':
      return controlled.length > 0 && controlled.length <= 5 && parts.flowerHonor >= 10;
    case 'control_coastal_four':
      return controlled.filter((pid) => isProvinceCoastalEffective(state, pid)).length >= 4;
    case 'control_landlocked_five':
      return controlled.filter((pid) => !isProvinceCoastalEffective(state, pid)).length >= 5;
    case 'faceup_tokens_five':
      return parts.faceupCount >= 5;
    case 'control_three_capitals':
      return controlled.filter((pid) => Boolean(PROVINCE_MAP[pid]?.capitalClan)).length >= 3;
    case 'control_shadowlands_both':
      return (
        state.provinces['blighted_gate']?.ownerSeat === seatId &&
        state.provinces['abyss_crater']?.ownerSeat === seatId
      );
    case 'control_north_east_pair':
      return (
        doesSeatControlTerritory(state, seatId, 'dragon_peaks') ||
        doesSeatControlTerritory(state, seatId, 'phoenix_woods')
      );
    case 'control_south_west_pair':
      return (
        doesSeatControlTerritory(state, seatId, 'scorpion_basin') ||
        doesSeatControlTerritory(state, seatId, 'crab_coast')
      );
  }
}

export function getEffectiveDefenseBonus(
  state: GameState,
  provinceId: string,
  ignorePrintedDefense = false
): { printed: number; faceup: number; special: number; total: number } {
  const def = PROVINCE_MAP[provinceId]!;
  const ps = state.provinces[provinceId]!;
  const printed = ignorePrintedDefense ? 0 : def.printedDefense;
  let faceupMult = 1;
  if (ps.ownerSeat !== null && state.players[ps.ownerSeat]?.clanId === 'crab') {
    faceupMult = 2;
  }
  const faceup = ps.ownerSeat !== null ? ps.faceupTokens * faceupMult : 0;
  let special = 0;
  if (ps.specialToken === 'def1_hon1') special = 1;
  if (ps.specialToken === 'def2_hon1') special = 2;
  return { printed, faceup, special, total: printed + faceup + special };
}

function getNextTurnSeat(state: GameState, fromSeat: SeatId): SeatId {
  const order = state.turnOrder;
  const idx = order.indexOf(fromSeat);
  if (idx === -1) return order[0]!;
  return order[(idx + 1) % order.length]!;
}

function getClockwiseOrderFrom(state: GameState, startSeat: SeatId): SeatId[] {
  const order = state.turnOrder;
  const idx = order.indexOf(startSeat);
  if (idx === -1) return [...order];
  return [...order.slice(idx), ...order.slice(0, idx)];
}

export function seatJoinLobby(state: GameState, seatId: SeatId, name: string, clanId?: ClanId): ActionResult {
  const s = cloneState(state);
  if (s.phase !== 'LOBBY') {
    return { state, error: '試合中のため新規参加できません（4桁PINで途中再参加してください）', events: [] };
  }
  const p = s.players[seatId]!;
  if (p.joined) {
    return { state, error: 'この席はすでに他の参加者が確保しています', events: [] };
  }
  p.joined = true;
  p.connected = true;
  p.isBot = false;
  p.name = name.trim().slice(0, 16) || `大名${SEAT_LABELS[seatId]}`;
  if (clanId) {
    const taken = Object.values(s.players).some((o) => o.joined && o.seatId !== seatId && o.clanId === clanId);
    if (!taken) p.clanId = clanId;
  } else {
    const used = new Set(Object.values(s.players).filter((o) => o.joined && o.seatId !== seatId).map((o) => o.clanId));
    if (used.has(p.clanId)) {
      const avail = CLAN_LIST.find((c) => !used.has(c.id));
      if (avail) p.clanId = avail.id;
    }
  }
  s.version++;
  return { state: s, events: [{ kind: 'INFO', seatId, title: `${p.name} が席 ${SEAT_LABELS[seatId]} に着席` }] };
}

export function seatLeaveLobby(state: GameState, seatId: SeatId): ActionResult {
  const s = cloneState(state);
  if (s.phase !== 'LOBBY') {
    return { state, error: '試合中は退席できません', events: [] };
  }
  const p = s.players[seatId]!;
  p.joined = false;
  p.connected = false;
  p.isBot = false;
  p.name = `大名${SEAT_LABELS[seatId]}`;
  s.version++;
  return { state: s, events: [] };
}

function getTakenClans(state: GameState, excludeSeat?: SeatId): Set<ClanId> {
  const out = new Set<ClanId>();
  for (let i = 0; i < MAX_SEATS; i++) {
    const p = state.players[i]!;
    if (p.joined && i !== excludeSeat) out.add(p.clanId);
  }
  return out;
}

export function drawTokensForSeat(state: GameState, seatId: SeatId): void {
  const p = state.players[seatId]!;
  // Ensure bluff token is always behind screen if not already on board (it returns after reveal)
  const bluffInHand = p.hand.some((t) => t.kind === 'bluff');
  if (!bluffInHand) {
    const bluffIdx = p.discardPile.findIndex((t) => t.kind === 'bluff');
    if (bluffIdx >= 0) {
      const [b] = p.discardPile.splice(bluffIdx, 1);
      if (b) p.hand.push(b);
    }
  }
  const target = p.clanId === 'dragon' ? HAND_TARGET_SIZE + 1 : HAND_TARGET_SIZE;
  while (p.hand.length < target) {
    if (p.drawPile.length === 0) {
      // Recycle non-bluff discard if pool completely emptied
      const recyclable = p.discardPile.filter((t) => t.kind !== 'bluff');
      if (recyclable.length === 0) break;
      const sh = shuffleWithRng(recyclable, state.rngState);
      state.rngState = sh.nextState;
      p.drawPile = sh.items;
      p.discardPile = p.discardPile.filter((t) => t.kind === 'bluff');
    }
    const next = p.drawPile.shift();
    if (!next) break;
    p.hand.push(next);
  }
}

function startRoundUpkeep(state: GameState, events: EngineEvent[]): void {
  // Check Ronin status & reset round flags
  for (const seat of state.activeSeats) {
    const p = state.players[seat]!;
    p.clanAbilityUsedThisRound = false;
    p.firstPlayerUsedThisRound = false;
    p.passedTerritoryPhase = false;
    p.shadowlandsUsedThisTurn = false;
    p.scoutedTokenIds = [];
    state.placementTurnsTakenBySeat[seat] = 0;

    const controlled = getControlledProvinceIds(state, seat);
    const wasRonin = p.isRonin;
    p.isRonin = controlled.length === 0;
    if (p.isRonin && !wasRonin) {
      addLog(state, 'sword', `${p.name} が領地0のため「浪人」状態になった（陸境はどこでも攻撃可）`, seat);
    }
  }

  // Determine First Player via Initiative Deck (Round 2..5)
  if (state.round > 1 && state.initiativeDeck.length > 0) {
    const card = state.initiativeDeck.shift()!;
    state.currentInitiativeCard = card;
    const prevFirst = state.firstPlayerSeat;
    let newFirst = prevFirst;

    if (card.kind === 'clan') {
      const holder = state.activeSeats.find((s) => state.players[s]!.clanId === card.clanId);
      if (holder !== undefined) newFirst = holder;
    } else {
      // Tie-breaker: closest clockwise-next (or right) from previous first player
      const candidates = getClockwiseOrderFrom(state, getNextTurnSeat(state, prevFirst));
      let bestScore = -1;
      for (const s of candidates) {
        let score = 0;
        if (card.rule === 'most_territory_cards') {
          score = state.players[s]!.territoryCardIds.length;
        } else if (card.rule === 'most_provinces') {
          score = getControlledProvinceIds(state, s).length;
        } else {
          score = PROVINCES.reduce((acc, pr) => {
            const ps = state.provinces[pr.id]!;
            return ps.ownerSeat === s ? acc + 1 + ps.faceupTokens : acc;
          }, 0);
        }
        if (score > bestScore) {
          bestScore = score;
          newFirst = s;
        }
      }
    }

    for (const s of state.activeSeats) {
      state.players[s]!.hasFirstPlayerCard = s === newFirst && state.activeSeats.length >= 3;
    }
    state.firstPlayerSeat = newFirst;
    const firstName = state.players[newFirst]!.name;
    addLog(state, 'crown', `第${state.round}ラウンド先手: ${firstName}（${card.name}）`, newFirst);
    events.push({
      kind: 'INITIATIVE_REVEAL',
      seatId: newFirst,
      title: `第${state.round}ラウンド 先手決定`,
      subtitle: `${card.name} → ${firstName}`,
      initiativeCard: card,
    });
  } else if (state.round === 1) {
    for (const s of state.activeSeats) {
      state.players[s]!.hasFirstPlayerCard = s === state.firstPlayerSeat && state.activeSeats.length >= 3;
    }
  }

  // Draw combat tokens
  for (const s of state.activeSeats) {
    drawTokensForSeat(state, s);
  }

  // Check if Dragon needs to return 1 non-bluff token
  const dragonSeat = state.activeSeats.find((s) => {
    const p = state.players[s]!;
    return p.clanId === 'dragon' && p.hand.length > HAND_TARGET_SIZE && p.hand.some((t) => t.kind !== 'bluff');
  });

  if (dragonSeat !== undefined) {
    state.phase = 'UPKEEP_DRAGON';
    state.currentTurnSeat = dragonSeat;
    return;
  }

  advanceFromDragonUpkeep(state);
}

function advanceFromDragonUpkeep(state: GameState): void {
  // Check if anyone has a playable non-Shadowlands territory card in Rounds 2..5
  const anyNonShadowCard =
    state.round > 1 &&
    state.activeSeats.some((s) =>
      state.players[s]!.territoryCardIds.some((cid) => !TERRITORY_CARD_MAP[cid]?.isShadowlands)
    );

  if (anyNonShadowCard) {
    state.phase = 'UPKEEP_TERRITORY';
    const order = getClockwiseOrderFrom(state, state.firstPlayerSeat);
    const firstWithCard = order.find((s) =>
      state.players[s]!.territoryCardIds.some((cid) => !TERRITORY_CARD_MAP[cid]?.isShadowlands)
    );
    state.currentTurnSeat = firstWithCard ?? state.firstPlayerSeat;
    return;
  }

  enterPlacementPhase(state);
}

function enterPlacementPhase(state: GameState): void {
  state.phase = 'PLACEMENT';
  state.currentTurnSeat = state.firstPlayerSeat;
  for (const s of state.activeSeats) {
    state.players[s]!.shadowlandsUsedThisTurn = false;
  }
  addLog(state, 'sword', `第${state.round}ラウンド 配置フェーズ開始`, state.firstPlayerSeat);
}

function autoFillRemainingSetupProvinces(state: GameState): void {
  const totalExtra = SETUP_EXTRA_PROVINCES_BY_COUNT[state.activeSeats.length] ?? 4;
  const targetTotal = 1 + totalExtra; // capital + extra
  const order = getClockwiseOrderFrom(state, state.firstPlayerSeat);

  let addedAny = true;
  while (addedAny) {
    addedAny = false;
    for (const seat of order) {
      const owned = getControlledProvinceIds(state, seat);
      if (owned.length >= targetTotal) continue;
      // Prefer unoccupied non-shadowlands province adjacent to own provinces, then nearest unoccupied
      const empty = PROVINCES.filter(
        (p) => state.provinces[p.id]!.ownerSeat === null && !TERRITORY_MAP[p.territoryId]!.isShadowlands
      );
      if (empty.length === 0) break;
      const adjacentEmpty = empty.filter((p) =>
        getLandNeighbors(p.id).some((n) => state.provinces[n]?.ownerSeat === seat)
      );
      const pool = adjacentEmpty.length > 0 ? adjacentEmpty : empty;
      // Score by flowers descending + slight preference for completing own home territory
      const homeTerr = CLAN_MAP[state.players[seat]!.clanId].homeTerritoryId;
      const sorted = [...pool].sort((a, b) => {
        const scoreA = (a.territoryId === homeTerr ? 3 : 0) + a.flowers;
        const scoreB = (b.territoryId === homeTerr ? 3 : 0) + b.flowers;
        return scoreB - scoreA || a.id.localeCompare(b.id);
      });
      const pick = sorted[0]!;
      state.provinces[pick.id]!.ownerSeat = seat;
      state.provinces[pick.id]!.faceupTokens = 0;
      addedAny = true;
    }
  }
}

function recordHonorHistory(state: GameState): void {
  for (const s of state.activeSeats) {
    const p = state.players[s]!;
    const parts = computeLiveHonorParts(state, s);
    const total = parts.flowerHonor + parts.faceupHonor + parts.territoryHonor;
    p.honorHistory.push(total);
  }
}

export function getPlacementDisabledReason(
  state: GameState,
  seatId: SeatId,
  token: CombatToken,
  placement: 'border' | 'province',
  targetId: string,
  attackTargetProvinceId?: string,
  blessingTokenId?: string,
  allowFeint = false
): string | null {
  if (state.phase !== 'PLACEMENT') return '今は配置フェーズではありません';
  if (state.currentTurnSeat !== seatId) return '他のプレイヤーの手番です';
  const p = state.players[seatId]!;

  // Blessing placed directly onto existing own unblessed facedown token
  if (token.kind === 'blessing') {
    const hostToken = state.placedTokens.find((pt) => pt.id === targetId);
    if (!hostToken) return '加護を乗せる自分の駒を選んでください';
    if (hostToken.ownerSeat !== seatId) return '自分の駒にのみ加護を乗せられます';
    if (hostToken.blessing) return 'すでに加護が乗っている駒には重ねられません';
    if (hostToken.token.kind !== 'army' && hostToken.token.kind !== 'navy' && hostToken.token.kind !== 'shinobi') {
      return '加護は陸軍・海軍・忍びの上にのみ置けます';
    }
    if (hostToken.revealed) return '公開済みの駒には加護を置けません';
    return null;
  }

  // Optional attached blessing validation
  if (blessingTokenId) {
    const bTok = p.hand.find((t) => t.id === blessingTokenId);
    if (!bTok || bTok.kind !== 'blessing') return '指定した加護トークンが手札にありません';
    if (token.kind !== 'army' && token.kind !== 'navy' && token.kind !== 'shinobi') {
      return '加護は陸軍・海軍・忍びと同時配置のみ可能です';
    }
  }

  if (placement === 'border') {
    const border = BORDER_MAP[targetId];
    if (!border) return '無効な国境です';
    const occupied = state.placedTokens.some((pt) => pt.placement === 'border' && pt.targetId === targetId);
    if (occupied) return 'この国境にはすでに駒が置かれています';

    const provA = state.provinces[border.provinceA]!;
    const provB = border.provinceB ? state.provinces[border.provinceB] : null;
    if (isProvinceBlocked(state, border.provinceA)) return '焦土または平和の州の国境には置けません';
    if (border.provinceB && isProvinceBlocked(state, border.provinceB)) {
      return '焦土または平和の州の国境には置けません';
    }

    // Shrine check
    if (provA.specialToken === 'shrine' && provA.ownerSeat !== seatId) {
      return '聖域のある州には攻撃・隣接配置できません';
    }
    if (border.provinceB && provB?.specialToken === 'shrine' && provB.ownerSeat !== seatId) {
      return '聖域のある州には攻撃・隣接配置できません';
    }

    if (token.kind === 'shinobi' || token.kind === 'diplomacy' || token.kind === 'raid') {
      return `${token.kind === 'shinobi' ? '忍び' : token.kind === 'diplomacy' ? '外交' : '襲撃'}は州の中央に配置してください`;
    }

    if (border.kind === 'land') {
      if (token.kind === 'navy') return '海軍は沿岸（海境）か港の州にのみ置けます';
      const targetProv = attackTargetProvinceId;
      if (!targetProv || (targetProv !== border.provinceA && targetProv !== border.provinceB)) {
        return '攻撃先の州を指定してください';
      }
      const fromProv = targetProv === border.provinceA ? border.provinceB! : border.provinceA;
      const targetOwner = state.provinces[targetProv]?.ownerSeat;
      if (targetOwner === seatId) return '自領へ向けて攻撃することはできません';
      if (state.provinces[targetProv]?.specialToken === 'shrine') return '聖域の州は攻撃できません';

      if (token.kind === 'army' && !allowFeint) {
        if (!p.isRonin && state.provinces[fromProv]?.ownerSeat !== seatId) {
          return '自領と隣接する陸境からのみ進軍できます';
        }
      }
      return null;
    } else {
      // coastal border
      if (token.kind === 'army') return '陸軍は海境には置けません（海軍を使用）';
      const targetProv = border.provinceA;
      if (state.provinces[targetProv]?.ownerSeat === seatId) return '自領への海境には攻撃できません（中央で防衛）';
      if (state.provinces[targetProv]?.specialToken === 'shrine') return '聖域の州は攻撃できません';
      return null;
    }
  } else {
    // Province center placement
    const provDef = PROVINCE_MAP[targetId];
    const ps = state.provinces[targetId];
    if (!provDef || !ps) return '無効な州です';
    if (isProvinceBlocked(state, targetId)) return '焦土または平和の州には駒を置けません';
    if (ps.specialToken === 'shrine' && ps.ownerSeat !== seatId) {
      return '他家の聖域州には駒を置けません';
    }

    if (token.kind === 'army') {
      if (ps.ownerSeat !== seatId && !allowFeint) return '陸軍で中央を守るには自領を選んでください';
      return null;
    }
    if (token.kind === 'navy') {
      if (!isProvinceCoastalEffective(state, targetId)) return '海軍は沿岸州または「港」のある州でのみ防衛できます';
      if (ps.ownerSeat !== seatId && !allowFeint) return '海軍で中央を守るには自領を選んでください';
      return null;
    }
    if (token.kind === 'shinobi') {
      // Can be placed anywhere non-blocked (defend own or attack enemy/empty)
      return null;
    }
    if (token.kind === 'diplomacy') {
      if (p.isRonin) return '浪人状態の間は外交トークンを置けません';
      if (ps.specialToken === 'battlefield') return '戦場印のある州では外交できません';
      if (ps.ownerSeat !== seatId && !allowFeint) return '外交は自分が支配している州にのみ置けます';
      return null;
    }
    if (token.kind === 'raid') {
      if (p.isRonin) return '浪人状態の間は襲撃トークンを置けません';
      if (ps.specialToken === 'battlefield') return '戦場印のある州では襲撃できません';
      if (ps.ownerSeat === seatId) return '自領に襲撃トークンは置けません';
      if (!allowFeint) {
        const hasAdjacentOwned = getLandNeighbors(targetId).some((n) => state.provinces[n]?.ownerSeat === seatId);
        const hasOwnShinobiHere = state.placedTokens.some(
          (pt) =>
            pt.placement === 'province' &&
            pt.targetId === targetId &&
            pt.ownerSeat === seatId &&
            pt.token.kind === 'shinobi'
        );
        if (!hasAdjacentOwned && !hasOwnShinobiHere) {
          return '襲撃は自領に隣接するか、自分の忍びがいる州でのみ発動します';
        }
      }
      return null;
    }
    if (token.kind === 'bluff') {
      return null;
    }
  }
  return 'この場所には配置できません';
}

function getAllPlacedTokensInvolvedWithProvince(state: GameState, provinceId: string): PlacedToken[] {
  return state.placedTokens.filter((pt) => {
    if (pt.placement === 'province') return pt.targetId === provinceId;
    const b = BORDER_MAP[pt.targetId];
    return b ? b.provinceA === provinceId || b.provinceB === provinceId : false;
  });
}

function discardPlacedToken(state: GameState, pt: PlacedToken): void {
  const owner = state.players[pt.ownerSeat]!;
  if (pt.token.kind === 'bluff') {
    owner.hand.push(pt.token);
  } else {
    owner.discardPile.push(pt.token);
    owner.totalTokensLost++;
  }
  if (pt.blessing) {
    owner.discardPile.push(pt.blessing);
  }
  state.placedTokens = state.placedTokens.filter((t) => t.id !== pt.id);
}

function resolveRound(state: GameState, events: EngineEvent[]): void {
  const summary: RoundResolutionSummary = {
    round: state.round,
    revealedCount: state.placedTokens.length,
    removedBluffs: [],
    removedIllegal: [],
    raidsResolved: [],
    diplomacyResolved: [],
    battles: [],
    territoriesClaimed: [],
    territoriesLost: [],
  };

  // Step 1: Reveal all combat tokens
  for (const pt of state.placedTokens) {
    pt.revealed = true;
  }

  // Step 2: Discard bluff (except Lion defending own province center!) & illegally placed tokens
  const toCheck = [...state.placedTokens];
  for (const pt of toCheck) {
    const owner = state.players[pt.ownerSeat]!;
    if (pt.token.kind === 'bluff') {
      const isLionDefend =
        owner.clanId === 'lion' &&
        pt.placement === 'province' &&
        state.provinces[pt.targetId]?.ownerSeat === pt.ownerSeat &&
        !isProvinceBlocked(state, pt.targetId);
      if (!isLionDefend) {
        const provId = pt.placement === 'province' ? pt.targetId : (pt.attackTargetProvinceId ?? BORDER_MAP[pt.targetId]?.provinceA ?? '');
        summary.removedBluffs.push({ seatId: pt.ownerSeat, provinceId: provId, reason: 'おとり（手元へ返却）' });
        discardPlacedToken(state, pt);
      }
      continue;
    }

    // Check illegal / unfulfilled placement
    let illegalReason: string | null = null;
    if (pt.placement === 'province') {
      const ps = state.provinces[pt.targetId]!;
      if (isProvinceBlocked(state, pt.targetId)) illegalReason = '封鎖州';
      else if (pt.token.kind === 'army' && ps.ownerSeat !== pt.ownerSeat) illegalReason = '自領外のため防衛無効';
      else if (pt.token.kind === 'navy' && (ps.ownerSeat !== pt.ownerSeat || !isProvinceCoastalEffective(state, pt.targetId))) {
        illegalReason = '沿岸自領外のため無効';
      } else if (pt.token.kind === 'diplomacy' && (ps.ownerSeat !== pt.ownerSeat || ps.specialToken === 'battlefield' || owner.isRonin)) {
        illegalReason = '外交条件未達';
      } else if (pt.token.kind === 'raid') {
        const adj = getLandNeighbors(pt.targetId).some((n) => state.provinces[n]?.ownerSeat === pt.ownerSeat);
        const shin = state.placedTokens.some(
          (o) =>
            o.id !== pt.id &&
            o.placement === 'province' &&
            o.targetId === pt.targetId &&
            o.ownerSeat === pt.ownerSeat &&
            o.token.kind === 'shinobi'
        );
        if (ps.ownerSeat === pt.ownerSeat || ps.specialToken === 'battlefield' || owner.isRonin || (!adj && !shin)) {
          illegalReason = '襲撃条件未達（隣接自領・忍び不在）';
        }
      }
    } else {
      const b = BORDER_MAP[pt.targetId];
      if (!b) illegalReason = '無効国境';
      else if (pt.token.kind === 'army' && b.kind === 'land') {
        const target = pt.attackTargetProvinceId ?? b.provinceA;
        const from = target === b.provinceA ? b.provinceB! : b.provinceA;
        if (!owner.isRonin && state.provinces[from]?.ownerSeat !== pt.ownerSeat) {
          illegalReason = '進軍元が自領ではない';
        }
      } else if (pt.token.kind === 'navy' && b.kind === 'coastal') {
        if (state.provinces[b.provinceA]?.ownerSeat === pt.ownerSeat) illegalReason = '自領海境への攻撃無効';
      }
    }

    if (illegalReason) {
      const provId = pt.placement === 'province' ? pt.targetId : (pt.attackTargetProvinceId ?? BORDER_MAP[pt.targetId]?.provinceA ?? '');
      summary.removedIllegal.push({ seatId: pt.ownerSeat, provinceId: provId, reason: illegalReason });
      discardPlacedToken(state, pt);
    }
  }

  // Step 3: Resolve Raid tokens (before Diplomacy!)
  const raids = state.placedTokens.filter((pt) => pt.token.kind === 'raid' && pt.placement === 'province');
  for (const raid of raids) {
    if (!state.placedTokens.some((t) => t.id === raid.id)) continue;
    const pid = raid.targetId;
    const pName = PROVINCE_MAP[pid]!.name;
    const involved = getAllPlacedTokensInvolvedWithProvince(state, pid);
    for (const inv of involved) {
      discardPlacedToken(state, inv);
    }
    state.provinces[pid]!.ownerSeat = null;
    state.provinces[pid]!.faceupTokens = 0;
    state.provinces[pid]!.specialToken = 'scorched';
    summary.raidsResolved.push({ seatId: raid.ownerSeat, provinceId: pid, provinceName: pName });
    addLog(state, 'raid', `${state.players[raid.ownerSeat]!.name} の襲撃で「${pName}」が焦土化`, raid.ownerSeat, pid);
  }

  // Step 4: Resolve surviving Diplomacy tokens
  const diplos = state.placedTokens.filter((pt) => pt.token.kind === 'diplomacy' && pt.placement === 'province');
  for (const dip of diplos) {
    if (!state.placedTokens.some((t) => t.id === dip.id)) continue;
    const pid = dip.targetId;
    const pName = PROVINCE_MAP[pid]!.name;
    const involved = getAllPlacedTokensInvolvedWithProvince(state, pid);
    for (const inv of involved) {
      discardPlacedToken(state, inv);
    }
    if (state.provinces[pid]!.specialToken !== 'scorched') {
      state.provinces[pid]!.specialToken = 'peace';
    }
    summary.diplomacyResolved.push({ seatId: dip.ownerSeat, provinceId: pid, provinceName: pName });
    addLog(state, 'peace', `${state.players[dip.ownerSeat]!.name} の外交により「${pName}」が平和化`, dip.ownerSeat, pid);
  }

  // Step 5: Resolve Battles & Uncontested Defenses
  for (const pDef of PROVINCES) {
    const pid = pDef.id;
    const ps = state.provinces[pid]!;
    if (isProvinceBlocked(state, pid)) continue;

    // Collect attacking tokens aimed at pid
    const attackersBySeat = new Map<SeatId, number>();
    const defenderTokens: PlacedToken[] = [];
    const attackerTokens: PlacedToken[] = [];

    for (const pt of state.placedTokens) {
      if (pt.placement === 'province' && pt.targetId === pid) {
        if (ps.ownerSeat !== null && pt.ownerSeat === ps.ownerSeat) {
          defenderTokens.push(pt);
        } else {
          attackerTokens.push(pt);
          const str = pt.token.strength + (pt.blessing?.strength ?? 0);
          attackersBySeat.set(pt.ownerSeat, (attackersBySeat.get(pt.ownerSeat) ?? 0) + str);
        }
      } else if (pt.placement === 'border') {
        const b = BORDER_MAP[pt.targetId];
        if (!b) continue;
        const target = b.kind === 'coastal' ? b.provinceA : pt.attackTargetProvinceId;
        if (target === pid && pt.ownerSeat !== ps.ownerSeat) {
          attackerTokens.push(pt);
          const str = pt.token.strength + (pt.blessing?.strength ?? 0);
          attackersBySeat.set(pt.ownerSeat, (attackersBySeat.get(pt.ownerSeat) ?? 0) + str);
        }
      }
    }

    if (attackersBySeat.size === 0 && defenderTokens.length === 0) continue;

    const normalDef = getEffectiveDefenseBonus(state, pid, false);
    const unicornDef = getEffectiveDefenseBonus(state, pid, true);

    const defenderTokenStrength = defenderTokens.reduce((acc, pt) => {
      const base = pt.token.kind === 'bluff' ? 2 : pt.token.strength;
      return acc + base + (pt.blessing?.strength ?? 0);
    }, 0);

    const defenderTotalNormal = defenderTokenStrength + normalDef.total;
    const defenderTotalVsUnicorn = defenderTokenStrength + unicornDef.total;

    // Uncontested defense check (no attackers, at least one real army/navy/shinobi defender token)
    if (attackersBySeat.size === 0 && ps.ownerSeat !== null) {
      const hasRealDefense = defenderTokens.some(
        (t) => t.token.kind === 'army' || t.token.kind === 'navy' || t.token.kind === 'shinobi'
      );
      for (const dt of defenderTokens) discardPlacedToken(state, dt);
      if (hasRealDefense) {
        ps.faceupTokens++;
        state.players[ps.ownerSeat]!.totalDefensesWon++;
        summary.battles.push({
          provinceId: pid,
          provinceName: pDef.name,
          defenderSeat: ps.ownerSeat,
          printedDefense: normalDef.printed,
          faceupDefense: normalDef.faceup,
          specialDefense: normalDef.special,
          defenderStrength: defenderTotalNormal,
          attackers: [],
          winnerSeat: ps.ownerSeat,
          outcome: 'uncontested_defense',
          grantedFaceupDefense: true,
          note: '守備成功（表向き支配+1）',
        });
      }
      continue;
    }

    // Active Battle!
    const attackersArr = [...attackersBySeat.entries()].map(([seatId, strength]) => {
      const isUnicorn = state.players[seatId]!.clanId === 'unicorn';
      return {
        seatId,
        strength,
        effectiveDefenseAgainst: isUnicorn ? defenderTotalVsUnicorn : defenderTotalNormal,
        ignoredPrintedDefense: isUnicorn && normalDef.printed > 0,
      };
    });

    // Compute which attackers strictly beat (or tie as Crane) their effective defender strength
    const qualifyingAttackers = attackersArr.filter((a) => {
      const isCrane = state.players[a.seatId]!.clanId === 'crane';
      if (ps.ownerSeat === null) {
        return isCrane ? a.strength >= a.effectiveDefenseAgainst && a.strength > 0 : a.strength > a.effectiveDefenseAgainst;
      }
      return isCrane ? a.strength >= a.effectiveDefenseAgainst : a.strength > a.effectiveDefenseAgainst;
    });

    // Also include defender as candidate if owned
    let winnerSeat: SeatId | null = null;
    let outcome: BattleResolutionRecord['outcome'] = 'defended';
    let grantedFaceup = false;
    let note = '';

    if (qualifyingAttackers.length === 0) {
      if (ps.ownerSeat !== null) {
        winnerSeat = ps.ownerSeat;
        outcome = 'defended';
        ps.faceupTokens++;
        grantedFaceup = true;
        state.players[ps.ownerSeat]!.totalDefensesWon++;
        state.players[ps.ownerSeat]!.totalBattlesWon++;
        note = `${state.players[ps.ownerSeat]!.name} が防衛成功（表向き支配+1）`;
      } else {
        winnerSeat = null;
        outcome = 'failed_empty';
        note = '攻略失敗（防御値を上回れず）';
      }
    } else {
      const topAtkStrength = Math.max(...qualifyingAttackers.map((a) => a.strength));
      const topAttackers = qualifyingAttackers.filter((a) => a.strength === topAtkStrength);
      if (topAttackers.length === 1) {
        winnerSeat = topAttackers[0]!.seatId;
        outcome = 'conquered';
        ps.ownerSeat = winnerSeat;
        ps.faceupTokens = 0; // newly conquered starts facedown!
        state.players[winnerSeat]!.totalBattlesWon++;
        note = `${state.players[winnerSeat]!.name} が「${pDef.name}」を占領`;
      } else {
        // Tie among multiple attackers! Check Crane tiebreaker
        const craneAtk = topAttackers.find((a) => state.players[a.seatId]!.clanId === 'crane');
        if (craneAtk) {
          winnerSeat = craneAtk.seatId;
          outcome = 'conquered';
          ps.ownerSeat = winnerSeat;
          ps.faceupTokens = 0;
          state.players[winnerSeat]!.totalBattlesWon++;
          note = `同点勝利：${state.players[winnerSeat]!.name}（鶴）が占領`;
        } else if (ps.ownerSeat !== null) {
          winnerSeat = ps.ownerSeat;
          outcome = 'tied_failed';
          ps.faceupTokens++;
          grantedFaceup = true;
          state.players[ps.ownerSeat]!.totalDefensesWon++;
          note = '攻撃勢力が同点のため防衛側維持（表向き+1）';
        } else {
          winnerSeat = null;
          outcome = 'tied_failed';
          note = '攻撃勢力が同点のため無主のまま';
        }
      }
    }

    for (const dt of defenderTokens) discardPlacedToken(state, dt);
    for (const at of attackerTokens) discardPlacedToken(state, at);

    summary.battles.push({
      provinceId: pid,
      provinceName: pDef.name,
      defenderSeat: outcome === 'conquered' ? null : ps.ownerSeat,
      printedDefense: normalDef.printed,
      faceupDefense: normalDef.faceup,
      specialDefense: normalDef.special,
      defenderStrength: defenderTotalNormal,
      attackers: attackersArr,
      winnerSeat,
      outcome,
      grantedFaceupDefense: grantedFaceup,
      note,
    });
    if (outcome === 'conquered' && winnerSeat !== null) {
      addLog(state, 'sword', note, winnerSeat, pid);
    } else if (grantedFaceup && winnerSeat !== null) {
      addLog(state, 'shield', `${state.players[winnerSeat]!.name} が「${pDef.name}」を防衛成功`, winnerSeat, pid);
    }
  }

  // Step 6: Claim & Return Territory Cards
  for (const t of TERRITORIES) {
    const cardId = state.territoryCardPools[t.id];
    if (!cardId) continue; // already played
    const prevOwner = state.territoryCardOwners[t.id] ?? null;
    const newOwner = state.activeSeats.find((s) => doesSeatControlTerritory(state, s, t.id)) ?? null;

    if (prevOwner !== null && prevOwner !== newOwner) {
      state.players[prevOwner]!.territoryCardIds = state.players[prevOwner]!.territoryCardIds.filter((id) => id !== cardId);
      state.territoryCardOwners[t.id] = null;
      summary.territoriesLost.push({ seatId: prevOwner, territoryId: t.id, territoryName: t.name });
      addLog(state, 'card', `${state.players[prevOwner]!.name} が「${t.name}」の地方札を失った`, prevOwner);
    }
    if (newOwner !== null && newOwner !== prevOwner) {
      state.players[newOwner]!.territoryCardIds.push(cardId);
      state.territoryCardOwners[t.id] = newOwner;
      const cardName = TERRITORY_CARD_MAP[cardId]?.name ?? '地方札';
      summary.territoriesClaimed.push({ seatId: newOwner, territoryId: t.id, territoryName: t.name, cardName });
      addLog(state, 'card', `${state.players[newOwner]!.name} が「${t.name}」を制圧し地方札獲得`, newOwner);
    }
  }

  state.lastResolution = summary;
  recordHonorHistory(state);

  events.push({
    kind: 'ROUND_RESOLUTION',
    title: `第${state.round}ラウンド 解決結果`,
    subtitle: `合戦 ${summary.battles.length}件・襲撃 ${summary.raidsResolved.length}件・外交 ${summary.diplomacyResolved.length}件`,
    highlightProvinceIds: [
      ...summary.raidsResolved.map((r) => r.provinceId),
      ...summary.diplomacyResolved.map((d) => d.provinceId),
      ...summary.battles.map((b) => b.provinceId),
    ],
    resolution: summary,
  });

  if (state.round >= TOTAL_ROUNDS) {
    state.phase = 'FINALE';
    state.currentTurnSeat = null;
    state.finaleStage = 0;
    state.finaleScores = computeScoreBreakdown(state);
    addLog(state, 'crown', '全5ラウンド終了！最終名誉計算へ', null);
  } else {
    state.round++;
    startRoundUpkeep(state, events);
  }
}

export function computeScoreBreakdown(state: GameState): FinaleScoreRow[] {
  const rows: FinaleScoreRow[] = state.activeSeats.map((seatId) => {
    const p = state.players[seatId]!;
    const parts = computeLiveHonorParts(state, seatId);
    const obj = p.secretObjective;
    const objMet = obj ? evaluateSecretObjective(state, seatId, obj) : false;
    const objHonor = objMet && obj ? obj.honor : 0;
    const totalHonor = parts.flowerHonor + parts.faceupHonor + parts.territoryHonor + objHonor;
    const fullHistory = [...p.honorHistory];
    if (fullHistory.length > 0) {
      fullHistory[fullHistory.length - 1] = totalHonor;
    }
    return {
      seatId,
      name: p.name,
      clanId: p.clanId,
      emblem: p.emblem,
      flowerHonor: parts.flowerHonor,
      faceupHonor: parts.faceupHonor,
      territoryHonor: parts.territoryHonor,
      objectiveHonor: objHonor,
      objectiveMet: objMet,
      objectiveName: obj?.name ?? '—',
      objectiveDesc: obj?.shortDesc ?? '—',
      totalHonor,
      territoryCount: parts.territoryCount,
      provinceCount: parts.provinceCount,
      faceupCount: parts.faceupCount,
      battlesWon: p.totalBattlesWon,
      rank: 1,
      honorHistory: fullHistory,
    };
  });

  // 4-level tie-breaker: Total Honor -> Regular Territories -> Provinces -> Faceup Tokens -> Battles Won
  rows.sort((a, b) => {
    if (b.totalHonor !== a.totalHonor) return b.totalHonor - a.totalHonor;
    if (b.territoryCount !== a.territoryCount) return b.territoryCount - a.territoryCount;
    if (b.provinceCount !== a.provinceCount) return b.provinceCount - a.provinceCount;
    if (b.faceupCount !== a.faceupCount) return b.faceupCount - a.faceupCount;
    return b.battlesWon - a.battlesWon;
  });

  for (let i = 0; i < rows.length; i++) {
    const cur = rows[i]!;
    if (i > 0) {
      const prev = rows[i - 1]!;
      if (cur.totalHonor === prev.totalHonor) {
        if (prev.territoryCount !== cur.territoryCount) {
          prev.tieBreakReason = prev.tieBreakReason ?? '支配地方数で上位';
          cur.tieBreakReason = '同点（支配地方数）';
        } else if (prev.provinceCount !== cur.provinceCount) {
          prev.tieBreakReason = prev.tieBreakReason ?? '支配州数で上位';
          cur.tieBreakReason = '同点（支配州数）';
        } else if (prev.faceupCount !== cur.faceupCount) {
          prev.tieBreakReason = prev.tieBreakReason ?? '表向き支配数で上位';
          cur.tieBreakReason = '同点（表向き支配数）';
        } else {
          cur.tieBreakReason = '完全同点';
        }
      }
    }
    cur.rank = i + 1;
  }

  return rows;
}

function advancePlacementTurn(state: GameState, events: EngineEvent[]): void {
  const allDone = state.activeSeats.every((s) => {
    const p = state.players[s]!;
    const turns = state.placementTurnsTakenBySeat[s] ?? 0;
    return turns >= 5 || p.hand.length <= 1;
  });
  if (allDone) {
    resolveRound(state, events);
    return;
  }

  const start = state.currentTurnSeat ?? state.firstPlayerSeat;
  const order = getClockwiseOrderFrom(state, getNextTurnSeat(state, start));
  for (const s of order) {
    const p = state.players[s]!;
    const turns = state.placementTurnsTakenBySeat[s] ?? 0;
    if (turns < 5 && p.hand.length > 1) {
      state.currentTurnSeat = s;
      p.shadowlandsUsedThisTurn = false;
      return;
    }
  }
  resolveRound(state, events);
}

function applyTerritoryCardEffect(
  state: GameState,
  seatId: SeatId,
  card: TerritoryCardDef,
  targetProvinceId?: string,
  targetPlacedTokenId?: string
): { error?: string; highlightProvinceIds?: string[] } {
  const p = state.players[seatId]!;
  switch (card.effect) {
    case 'place_shrine':
    case 'place_battlefield':
    case 'place_honor2':
    case 'place_honor3':
    case 'place_def1_hon1': {
      if (!targetProvinceId || !state.provinces[targetProvinceId] || isProvinceBlocked(state, targetProvinceId)) {
        return { error: '焦土・平和以外の州を選んでください' };
      }
      const spMap: Record<string, ProvinceState['specialToken']> = {
        place_shrine: 'shrine',
        place_battlefield: 'battlefield',
        place_honor2: 'honor2',
        place_honor3: 'honor3',
        place_def1_hon1: 'def1_hon1',
      };
      state.provinces[targetProvinceId]!.specialToken = spMap[card.effect]!;
      return { highlightProvinceIds: [targetProvinceId] };
    }
    case 'place_harbor': {
      if (
        !targetProvinceId ||
        !state.provinces[targetProvinceId] ||
        isProvinceBlocked(state, targetProvinceId) ||
        isProvinceCoastalEffective(state, targetProvinceId)
      ) {
        return { error: '内陸かつ非封鎖の州を選んでください' };
      }
      state.provinces[targetProvinceId]!.specialToken = 'harbor';
      return { highlightProvinceIds: [targetProvinceId] };
    }
    case 'place_def2_hon1': {
      if (!targetProvinceId || state.provinces[targetProvinceId]?.ownerSeat !== seatId || isProvinceBlocked(state, targetProvinceId)) {
        return { error: '自分の非封鎖州を選んでください' };
      }
      state.provinces[targetProvinceId]!.specialToken = 'def2_hon1';
      return { highlightProvinceIds: [targetProvinceId] };
    }
    case 'fortify_two': {
      const own = getControlledProvinceIds(state, seatId).filter((pid) => !isProvinceBlocked(state, pid));
      const picks: string[] = [];
      if (targetProvinceId && own.includes(targetProvinceId)) picks.push(targetProvinceId);
      for (const pid of own) {
        if (picks.length >= 2) break;
        if (!picks.includes(pid)) picks.push(pid);
      }
      for (const pid of picks) state.provinces[pid]!.faceupTokens++;
      return { highlightProvinceIds: picks };
    }
    case 'recall_discard_2': {
      const nonBluff = p.discardPile.filter((t) => t.kind !== 'bluff');
      const sh = shuffleWithRng(nonBluff, state.rngState);
      state.rngState = sh.nextState;
      const take = sh.items.slice(0, 2);
      const takeIds = new Set(take.map((t) => t.id));
      p.drawPile.push(...take);
      p.discardPile = p.discardPile.filter((t) => !takeIds.has(t.id));
      const rsh = shuffleWithRng(p.drawPile, state.rngState);
      state.rngState = rsh.nextState;
      p.drawPile = rsh.items;
      return {};
    }
    case 'grant_scout': {
      p.scoutCards++;
      return {};
    }
    case 'grant_blessing_draw': {
      p.hand.push({ id: `bonus_bless_${state.nextTokenSeq++}`, kind: 'blessing', strength: 2 });
      return {};
    }
    case 'remove_enemy_faceup': {
      if (!targetProvinceId) return { error: '対象の州を選んでください' };
      const ps = state.provinces[targetProvinceId];
      if (!ps || ps.ownerSeat === null || ps.ownerSeat === seatId || ps.faceupTokens <= 0) {
        return { error: '表向き支配トークンを持つ他家の州を選んでください' };
      }
      ps.faceupTokens--;
      return { highlightProvinceIds: [targetProvinceId] };
    }
    case 'claim_empty_province': {
      if (!targetProvinceId) return { error: '無主の州を選んでください' };
      const ps = state.provinces[targetProvinceId];
      if (!ps || ps.ownerSeat !== null || isProvinceBlocked(state, targetProvinceId)) {
        return { error: '支配者のいない非封鎖州を選んでください' };
      }
      ps.ownerSeat = seatId;
      ps.faceupTokens = 0;
      return { highlightProvinceIds: [targetProvinceId] };
    }
    case 'shadow_north_blitz':
    case 'shadow_south_purge': {
      const target = state.placedTokens.find((pt) => pt.id === targetPlacedTokenId);
      if (!target || target.ownerSeat === seatId || target.blessing) {
        return { error: '加護のない他家の裏向き駒を選んでください' };
      }
      // Sacrifice: remove 1 own faceup token if available
      const ownFaceup = PROVINCES.find(
        (pr) => state.provinces[pr.id]!.ownerSeat === seatId && state.provinces[pr.id]!.faceupTokens > 0
      );
      if (ownFaceup) {
        state.provinces[ownFaceup.id]!.faceupTokens--;
      }
      const provId = target.placement === 'province' ? target.targetId : BORDER_MAP[target.targetId]?.provinceA;
      discardPlacedToken(state, target);
      return provId ? { highlightProvinceIds: [provId] } : {};
    }
    case 'shadow_north_corrupt': {
      if (!targetProvinceId) return { error: '表向き支配のある他家州を選んでください' };
      const ps = state.provinces[targetProvinceId];
      if (!ps || ps.ownerSeat === null || ps.ownerSeat === seatId || ps.faceupTokens <= 0) {
        return { error: '表向き支配トークンを持つ他家の州を選んでください' };
      }
      const ownFaceup = PROVINCES.find(
        (pr) => state.provinces[pr.id]!.ownerSeat === seatId && state.provinces[pr.id]!.faceupTokens > 0
      );
      if (ownFaceup) state.provinces[ownFaceup.id]!.faceupTokens--;
      ps.faceupTokens--;
      return { highlightProvinceIds: [targetProvinceId] };
    }
    case 'shadow_south_oni': {
      p.hand.push({ id: `oni_bless_${state.nextTokenSeq++}`, kind: 'blessing', strength: 3, isClanSpecial: true });
      return {};
    }
    default:
      return {};
  }
}

export function applyAction(
  inputState: GameState,
  actorSeat: SeatId | null,
  action: ActionPayload
): ActionResult {
  const s = cloneState(inputState);
  const events: EngineEvent[] = [];

  switch (action.type) {
    case 'SELECT_CLAN': {
      if (s.phase !== 'LOBBY' || actorSeat === null) {
        return { state: inputState, error: 'ロビー中のみ氏族を変更できます', events: [] };
      }
      if (getTakenClans(s, actorSeat).has(action.clanId)) {
        return { state: inputState, error: 'その氏族はすでに選択されています', events: [] };
      }
      s.players[actorSeat]!.clanId = action.clanId;
      s.version++;
      return { state: s, events: [{ kind: 'INFO', seatId: actorSeat, title: `${s.players[actorSeat]!.name} が${CLAN_MAP[action.clanId].name}を選択` }] };
    }

    case 'ADD_BOT': {
      if (s.phase !== 'LOBBY') return { state: inputState, error: 'ロビー中のみAIを追加できます', events: [] };
      const emptySeat = ([0, 1, 2, 3, 4] as SeatId[]).find((id) => !s.players[id]!.joined);
      if (emptySeat === undefined) return { state: inputState, error: '空き席がありません（最大5人）', events: [] };
      const usedClans = getTakenClans(s);
      const chosenClan =
        action.clanId && !usedClans.has(action.clanId)
          ? action.clanId
          : (CLAN_LIST.find((c) => !usedClans.has(c.id))?.id ?? 'crab');
      const pers: BotPersonality = action.personality ?? (['fortress', 'trickster', 'warlord'] as const)[emptySeat % 3]!;
      const botCount = Object.values(s.players).filter((p) => p.joined && p.isBot).length;
      const p = s.players[emptySeat]!;
      p.joined = true;
      p.connected = true;
      p.isBot = true;
      p.botPersonality = pers;
      p.clanId = chosenClan;
      p.name = BOT_NAMES[pers][botCount % 3]!;
      s.version++;
      return { state: s, events: [{ kind: 'INFO', seatId: emptySeat, title: `${p.name}（${CLAN_MAP[chosenClan].shortName}）を配置` }] };
    }

    case 'REMOVE_BOT': {
      if (s.phase !== 'LOBBY') return { state: inputState, error: 'ロビー中のみAIを外せます', events: [] };
      const p = s.players[action.seatId];
      if (!p || !p.joined || !p.isBot) return { state: inputState, error: 'AI席ではありません', events: [] };
      p.joined = false;
      p.connected = false;
      p.isBot = false;
      delete p.botPersonality;
      p.name = `大名${SEAT_LABELS[action.seatId]}`;
      s.version++;
      return { state: s, events: [] };
    }

    case 'START_MATCH': {
      if (s.phase !== 'LOBBY') return { state: inputState, error: 'すでに試合が進行中です', events: [] };
      const active = ([0, 1, 2, 3, 4] as SeatId[]).filter((id) => s.players[id]!.joined);
      if (active.length < 2) return { state: inputState, error: '開始するには2人以上（AI可）が必要です', events: [] };
      s.activeSeats = active;
      s.round = 1;
      s.provinces = makeEmptyProvinces();
      s.placedTokens = [];
      s.logs = [];
      s.lastMove = null;
      s.lastResolution = null;
      s.finaleStage = 0;
      s.finaleScores = [];

      // Randomize turn order with Mulberry32
      const orderSh = shuffleWithRng(active, s.rngState);
      s.rngState = orderSh.nextState;
      s.turnOrder = orderSh.items;
      s.firstPlayerSeat = s.turnOrder[0]!;

      // Randomize territory cards (1 per territory)
      s.territoryCardPools = {};
      s.territoryCardOwners = {};
      for (const t of TERRITORIES) {
        const cards = TERRITORY_CARDS.filter((c) => c.territoryId === t.id);
        const sh = shuffleWithRng(cards, s.rngState);
        s.rngState = sh.nextState;
        s.territoryCardPools[t.id] = sh.items[0]!.id;
        s.territoryCardOwners[t.id] = null;
      }

      // Build Initiative Deck (remaining clan cards + neutrals to total 4 cards for Rounds 2..5)
      const firstClan = s.players[s.firstPlayerSeat]!.clanId;
      const remainingClanCards: InitiativeCardDef[] = s.turnOrder
        .filter((seat) => s.players[seat]!.clanId !== firstClan)
        .map((seat) => {
          const cid = s.players[seat]!.clanId;
          return {
            id: `init_${cid}`,
            kind: 'clan' as const,
            clanId: cid,
            name: `${CLAN_MAP[cid].name}の先手`,
            desc: `${CLAN_MAP[cid].name}が先手`,
          };
        });
      const neutSh = shuffleWithRng(NEUTRAL_INITIATIVE_CARDS, s.rngState);
      s.rngState = neutSh.nextState;
      while (remainingClanCards.length < 4 && neutSh.items.length > 0) {
        remainingClanCards.push(neutSh.items.shift()!);
      }
      const initSh = shuffleWithRng(remainingClanCards, s.rngState);
      s.rngState = initSh.nextState;
      s.initiativeDeck = initSh.items;
      s.currentInitiativeCard = {
        id: `init_r1_${firstClan}`,
        kind: 'clan',
        clanId: firstClan,
        name: `${CLAN_MAP[firstClan].name}（抽選先手）`,
        desc: '第1ラウンドの抽選で決定',
      };

      // Deal secret objectives (2 each) & decks & turn-order compensation (+1 Scout for back half!)
      const objSh = shuffleWithRng(SECRET_OBJECTIVES, s.rngState);
      s.rngState = objSh.nextState;
      const half = Math.ceil(s.turnOrder.length / 2);

      for (let idx = 0; idx < s.turnOrder.length; idx++) {
        const seat = s.turnOrder[idx]!;
        const p = s.players[seat]!;
        const fullDeck = buildClanCombatDeck(p.clanId);
        const bluff = fullDeck.find((t) => t.kind === 'bluff')!;
        const nonBluff = fullDeck.filter((t) => t.kind !== 'bluff');
        const dSh = shuffleWithRng(nonBluff, s.rngState);
        s.rngState = dSh.nextState;

        p.hand = [bluff];
        p.drawPile = dSh.items;
        p.discardPile = [];
        p.secretObjectiveOptions = objSh.items.slice(idx * 2, idx * 2 + 2);
        p.secretObjective = null;
        p.scoutCards = idx >= half ? 3 : 2; // catch-up compensation for later turn order!
        p.shugenjaCards = 1;
        p.hasFirstPlayerCard = seat === s.firstPlayerSeat && active.length >= 3;
        p.firstPlayerUsedThisRound = false;
        p.clanAbilityUsedThisRound = false;
        p.territoryCardIds = [];
        p.isRonin = false;
        p.passedTerritoryPhase = false;
        p.shadowlandsUsedThisTurn = false;
        p.scoutedTokenIds = [];
        p.setupPicksRemaining = MANUAL_SETUP_PICKS_PER_PLAYER;
        p.totalBattlesWon = 0;
        p.totalDefensesWon = 0;
        p.totalTokensLost = 0;
        p.honorHistory = [1]; // initial capital blossom = 1

        // Populate clan capital
        const capId = CLAN_MAP[p.clanId].capitalProvinceId;
        s.provinces[capId]!.ownerSeat = seat;
        s.provinces[capId]!.faceupTokens = 0;
      }

      s.phase = 'TURN_ORDER_ROLL';
      s.currentTurnSeat = s.firstPlayerSeat;
      addLog(s, 'crown', `順番抽選完了！先手は ${s.players[s.firstPlayerSeat]!.name}`, s.firstPlayerSeat);
      s.version++;
      events.push({
        kind: 'TURN_ORDER_ROLL',
        seatId: s.firstPlayerSeat,
        title: 'プレイ順 抽選',
        subtitle: `第1ラウンド先手：${s.players[s.firstPlayerSeat]!.name}（${CLAN_MAP[firstClan].shortName}）`,
      });
      return { state: s, events };
    }

    case 'CHOOSE_SECRET_OBJECTIVE': {
      if (s.phase !== 'SETUP_CHOICE' && s.phase !== 'TURN_ORDER_ROLL') {
        return { state: inputState, error: '秘密目標の選択フェーズではありません', events: [] };
      }
      if (actorSeat === null) return { state: inputState, error: '席が必要です', events: [] };
      const p = s.players[actorSeat]!;
      const chosen = p.secretObjectiveOptions.find((o) => o.id === action.objectiveId);
      if (!chosen) return { state: inputState, error: '候補にない秘密目標です', events: [] };
      p.secretObjective = chosen;
      p.secretObjectiveOptions = [];
      addLog(s, 'info', `${p.name} が秘密目標を決定`, actorSeat);
      s.version++;
      maybeCompleteSetup(s, events);
      return { state: s, events };
    }

    case 'PICK_SETUP_PROVINCE': {
      if (s.phase !== 'SETUP_CHOICE' && s.phase !== 'TURN_ORDER_ROLL') {
        return { state: inputState, error: '初期配置フェーズではありません', events: [] };
      }
      if (actorSeat === null) return { state: inputState, error: '席が必要です', events: [] };
      const p = s.players[actorSeat]!;
      if (p.setupPicksRemaining <= 0) return { state: inputState, error: '初期州の選択は完了しています', events: [] };
      const ps = s.provinces[action.provinceId];
      if (!ps) return { state: inputState, error: '無効な州です', events: [] };
      if (ps.ownerSeat !== null) return { state: inputState, error: 'すでに他家が支配している州です', events: [] };

      ps.ownerSeat = actorSeat;
      ps.faceupTokens = 0;
      p.setupPicksRemaining--;
      s.lastMove = {
        provinceIds: [action.provinceId],
        borderIds: [],
        seatId: actorSeat,
        label: `${p.name} が初期拠点「${PROVINCE_MAP[action.provinceId]!.name}」を確保`,
        seq: s.nextLogSeq,
      };
      addLog(s, 'shield', `${p.name} が初期拠点「${PROVINCE_MAP[action.provinceId]!.name}」を確保`, actorSeat, action.provinceId);
      s.version++;
      maybeCompleteSetup(s, events);
      return { state: s, events };
    }

    case 'DRAGON_RETURN_TOKEN': {
      if (s.phase !== 'UPKEEP_DRAGON' || actorSeat === null || s.currentTurnSeat !== actorSeat) {
        return { state: inputState, error: '龍氏族の山札戻し手番ではありません', events: [] };
      }
      const p = s.players[actorSeat]!;
      const idx = p.hand.findIndex((t) => t.id === action.tokenId);
      if (idx === -1) return { state: inputState, error: '手札にその駒がありません', events: [] };
      if (p.hand[idx]!.kind === 'bluff') return { state: inputState, error: 'おとりは山札に戻せません', events: [] };
      const [ret] = p.hand.splice(idx, 1);
      if (ret) p.drawPile.push(ret);
      const rsh = shuffleWithRng(p.drawPile, s.rngState);
      s.rngState = rsh.nextState;
      p.drawPile = rsh.items;
      addLog(s, 'clan', `${p.name}（龍）が山岳の慧眼で1枚を山札に戻した`, actorSeat);
      advanceFromDragonUpkeep(s);
      s.version++;
      return { state: s, events };
    }

    case 'PLAY_TERRITORY_CARD': {
      if (s.phase !== 'UPKEEP_TERRITORY' || actorSeat === null || s.currentTurnSeat !== actorSeat) {
        return { state: inputState, error: '今は地方札の発動手番ではありません', events: [] };
      }
      const p = s.players[actorSeat]!;
      const card = TERRITORY_CARD_MAP[action.cardId];
      if (!card || card.isShadowlands || !p.territoryCardIds.includes(card.id)) {
        return { state: inputState, error: '使用できない地方札です', events: [] };
      }
      const res = applyTerritoryCardEffect(s, actorSeat, card, action.targetProvinceId);
      if (res.error) return { state: inputState, error: res.error, events: [] };

      p.territoryCardIds = p.territoryCardIds.filter((id) => id !== card.id);
      s.territoryCardPools[card.territoryId] = null; // permanently consumed
      s.territoryCardOwners[card.territoryId] = null;
      p.passedTerritoryPhase = false;
      for (const seat of s.activeSeats) {
        if (seat !== actorSeat) s.players[seat]!.passedTerritoryPhase = false;
      }

      const msg = `${p.name} が地方札「${card.name}」を発動`;
      addLog(s, 'card', msg, actorSeat, res.highlightProvinceIds?.[0]);
      events.push({
        kind: 'CARD_EFFECT',
        seatId: actorSeat,
        title: `地方札「${card.name}」`,
        subtitle: card.shortDesc,
        ...(res.highlightProvinceIds ? { highlightProvinceIds: res.highlightProvinceIds } : {}),
      });
      advanceTerritoryPhase(s);
      s.version++;
      return { state: s, events };
    }

    case 'PASS_TERRITORY_PHASE': {
      if (s.phase !== 'UPKEEP_TERRITORY' || actorSeat === null || s.currentTurnSeat !== actorSeat) {
        return { state: inputState, error: '今は地方札フェーズではありません', events: [] };
      }
      s.players[actorSeat]!.passedTerritoryPhase = true;
      advanceTerritoryPhase(s);
      s.version++;
      return { state: s, events };
    }

    case 'USE_SCOUT': {
      if (s.phase !== 'PLACEMENT' || actorSeat === null || s.currentTurnSeat !== actorSeat) {
        return { state: inputState, error: '自分の配置手番でのみ斥候を使えます', events: [] };
      }
      const p = s.players[actorSeat]!;
      if (p.scoutCards <= 0) return { state: inputState, error: '斥候札が残っていません', events: [] };
      const target = s.placedTokens.find((pt) => pt.id === action.placedTokenId);
      if (!target || target.ownerSeat === actorSeat || target.revealed) {
        return { state: inputState, error: '他家の裏向き駒を選んでください', events: [] };
      }
      if (target.blessing) return { state: inputState, error: '加護で守られた駒は偵察できません', events: [] };
      if (p.scoutedTokenIds.includes(target.id)) return { state: inputState, error: 'すでに偵察済みの駒です', events: [] };

      p.scoutCards--;
      p.scoutedTokenIds.push(target.id);
      const provId = target.placement === 'province' ? target.targetId : BORDER_MAP[target.targetId]?.provinceA;
      addLog(s, 'scout', `${p.name} が斥候で敵駒を偵察`, actorSeat, provId);
      s.version++;
      events.push({
        kind: 'SCOUT_REVEAL',
        seatId: actorSeat,
        title: '斥候報告（秘密情報）',
        subtitle: `${s.players[target.ownerSeat]!.name}の駒は「${getTokenShortLabel(target.token)}」`,
        scoutedToken: { placedTokenId: target.id, token: target.token, ownerSeat: target.ownerSeat },
      });
      return { state: s, events };
    }

    case 'USE_SHUGENJA': {
      if (s.phase !== 'PLACEMENT' || actorSeat === null || s.currentTurnSeat !== actorSeat) {
        return { state: inputState, error: '自分の配置手番でのみ修験者を使えます', events: [] };
      }
      const p = s.players[actorSeat]!;
      if (p.shugenjaCards <= 0) return { state: inputState, error: '修験者札はすでに使用済みです', events: [] };
      const target = s.placedTokens.find((pt) => pt.id === action.placedTokenId);
      if (!target || target.ownerSeat === actorSeat || target.revealed) {
        return { state: inputState, error: '他家の裏向き駒を選んでください', events: [] };
      }
      if (target.blessing) return { state: inputState, error: '加護で守られた駒は破壊できません', events: [] };

      p.shugenjaCards--;
      const provId = target.placement === 'province' ? target.targetId : BORDER_MAP[target.targetId]?.provinceA;
      const targetOwnerName = s.players[target.ownerSeat]!.name;
      discardPlacedToken(s, target);
      addLog(s, 'shugenja', `${p.name} が修験者で ${targetOwnerName} の駒を撃破！`, actorSeat, provId);
      s.lastMove = {
        provinceIds: provId ? [provId] : [],
        borderIds: target.placement === 'border' ? [target.targetId] : [],
        seatId: actorSeat,
        label: `${p.name} が修験者で敵駒を除去`,
        seq: s.nextLogSeq,
      };
      s.version++;
      events.push({
        kind: 'SHUGENJA_REMOVE',
        seatId: actorSeat,
        title: '修験者 発動',
        subtitle: `${p.name} が ${targetOwnerName} の伏せ駒を1枚除去`,
        ...(provId ? { highlightProvinceIds: [provId] } : {}),
      });
      return { state: s, events };
    }

    case 'USE_FIRST_PLAYER_CARD': {
      if (s.phase !== 'PLACEMENT' || actorSeat === null || s.currentTurnSeat !== actorSeat) {
        return { state: inputState, error: '自分の配置手番でのみ先手札を使えます', events: [] };
      }
      const p = s.players[actorSeat]!;
      if (!p.hasFirstPlayerCard || p.firstPlayerUsedThisRound) {
        return { state: inputState, error: '先手札はこのラウンド使用できません', events: [] };
      }
      const target = s.placedTokens.find((pt) => pt.id === action.targetPlacedTokenId);
      if (!target || target.ownerSeat === actorSeat || target.revealed || target.blessing) {
        return { state: inputState, error: '加護のない他家の裏向き駒を選んでください', events: [] };
      }
      p.firstPlayerUsedThisRound = true;
      const provId = target.placement === 'province' ? target.targetId : BORDER_MAP[target.targetId]?.provinceA;
      if (action.mode === 'peek') {
        p.scoutedTokenIds.push(target.id);
        addLog(s, 'crown', `${p.name} が先手札で敵駒を偵察`, actorSeat, provId);
        events.push({
          kind: 'SCOUT_REVEAL',
          seatId: actorSeat,
          title: '先手札 偵察結果',
          subtitle: `${s.players[target.ownerSeat]!.name}の駒は「${getTokenShortLabel(target.token)}」`,
          scoutedToken: { placedTokenId: target.id, token: target.token, ownerSeat: target.ownerSeat },
        });
      } else {
        const ownerName = s.players[target.ownerSeat]!.name;
        discardPlacedToken(s, target);
        addLog(s, 'crown', `${p.name} が先手札で ${ownerName} の駒を撤退させた`, actorSeat, provId);
        events.push({
          kind: 'CARD_EFFECT',
          seatId: actorSeat,
          title: '先手札 発動',
          subtitle: `${ownerName} の裏向き駒を1枚除去`,
          ...(provId ? { highlightProvinceIds: [provId] } : {}),
        });
      }
      s.version++;
      return { state: s, events };
    }

    case 'USE_SCORPION_PEEK': {
      if (s.phase !== 'PLACEMENT' || actorSeat === null || s.currentTurnSeat !== actorSeat) {
        return { state: inputState, error: '自分の配置手番でのみ使用できます', events: [] };
      }
      const p = s.players[actorSeat]!;
      if (p.clanId !== 'scorpion') return { state: inputState, error: '蠍氏族の固有能力です', events: [] };
      if (p.clanAbilityUsedThisRound) return { state: inputState, error: 'このラウンドはすでに使用済みです', events: [] };
      const target = s.placedTokens.find((pt) => pt.id === action.placedTokenId);
      if (!target || target.ownerSeat === actorSeat || target.blessing || target.revealed) {
        return { state: inputState, error: '加護のない他家の裏向き駒を選んでください', events: [] };
      }
      p.clanAbilityUsedThisRound = true;
      p.scoutedTokenIds.push(target.id);
      addLog(s, 'clan', `${p.name}（蠍）が影の密偵で敵駒を確認`, actorSeat);
      s.version++;
      events.push({
        kind: 'SCOUT_REVEAL',
        seatId: actorSeat,
        title: '蠍の密偵（秘密情報）',
        subtitle: `${s.players[target.ownerSeat]!.name}の駒は「${getTokenShortLabel(target.token)}」`,
        scoutedToken: { placedTokenId: target.id, token: target.token, ownerSeat: target.ownerSeat },
      });
      return { state: s, events };
    }

    case 'USE_PHOENIX_SWAP': {
      if (s.phase !== 'PLACEMENT' || actorSeat === null || s.currentTurnSeat !== actorSeat) {
        return { state: inputState, error: '自分の配置手番でのみ使用できます', events: [] };
      }
      const p = s.players[actorSeat]!;
      if (p.clanId !== 'phoenix') return { state: inputState, error: '鳳凰氏族の固有能力です', events: [] };
      if (p.clanAbilityUsedThisRound) return { state: inputState, error: 'このラウンドはすでに使用済みです', events: [] };
      const handIdx = p.hand.findIndex((t) => t.id === action.handTokenId);
      if (handIdx === -1) return { state: inputState, error: '手札にその駒がありません', events: [] };
      const handTok = p.hand[handIdx]!;
      if (handTok.kind === 'blessing') return { state: inputState, error: '加護トークンは入れ替え対象外です', events: [] };
      const placed = s.placedTokens.find((pt) => pt.id === action.placedTokenId);
      if (!placed || placed.ownerSeat !== actorSeat || placed.blessing || placed.revealed) {
        return { state: inputState, error: '加護のない自分の裏向き駒を選んでください', events: [] };
      }

      p.clanAbilityUsedThisRound = true;
      p.hand[handIdx] = placed.token;
      placed.token = handTok;
      addLog(s, 'clan', `${p.name}（鳳凰）が霊焔の転移で配置駒を入れ替えた`, actorSeat);
      s.version++;
      events.push({ kind: 'INFO', seatId: actorSeat, title: '鳳凰の転移', subtitle: '手札と盤面の駒を秘密裡に入れ替えました' });
      return { state: s, events };
    }

    case 'USE_SHADOWLANDS_CARD': {
      if (s.phase !== 'PLACEMENT' || actorSeat === null || s.currentTurnSeat !== actorSeat) {
        return { state: inputState, error: '自分の配置手番でのみ影の地札を使えます', events: [] };
      }
      const p = s.players[actorSeat]!;
      if (p.shadowlandsUsedThisTurn) return { state: inputState, error: '1手番に使える影の地札は1枚までです', events: [] };
      const card = TERRITORY_CARD_MAP[action.cardId];
      if (!card || !card.isShadowlands || !p.territoryCardIds.includes(card.id)) {
        return { state: inputState, error: '所持していない影の地札です', events: [] };
      }
      const res = applyTerritoryCardEffect(s, actorSeat, card, action.targetProvinceId, action.targetPlacedTokenId);
      if (res.error) return { state: inputState, error: res.error, events: [] };

      p.shadowlandsUsedThisTurn = true;
      p.territoryCardIds = p.territoryCardIds.filter((id) => id !== card.id);
      s.territoryCardPools[card.territoryId] = null;
      s.territoryCardOwners[card.territoryId] = null;
      addLog(s, 'raid', `${p.name} が影の禁術「${card.name}」を発動`, actorSeat, res.highlightProvinceIds?.[0]);
      events.push({
        kind: 'CARD_EFFECT',
        seatId: actorSeat,
        title: `影の地札「${card.name}」`,
        subtitle: card.shortDesc,
        ...(res.highlightProvinceIds ? { highlightProvinceIds: res.highlightProvinceIds } : {}),
      });
      s.version++;
      return { state: s, events };
    }

    case 'PLACE_COMBAT_TOKEN': {
      if (s.phase !== 'PLACEMENT' || actorSeat === null || s.currentTurnSeat !== actorSeat) {
        return { state: inputState, error: '今はあなたの配置手番ではありません', events: [] };
      }
      const p = s.players[actorSeat]!;
      const tokenIdx = p.hand.findIndex((t) => t.id === action.tokenId);
      if (tokenIdx === -1) return { state: inputState, error: '手札にそのトークンがありません', events: [] };
      const token = p.hand[tokenIdx]!;

      const reason = getPlacementDisabledReason(
        s,
        actorSeat,
        token,
        action.placement,
        action.targetId,
        action.attackTargetProvinceId,
        action.blessingTokenId,
        Boolean(action.allowFeint)
      );
      if (reason) return { state: inputState, error: reason, events: [] };

      if (token.kind === 'blessing') {
        const host = s.placedTokens.find((pt) => pt.id === action.targetId)!;
        host.blessing = token;
        p.hand.splice(tokenIdx, 1);
        const provId = host.placement === 'province' ? host.targetId : (host.attackTargetProvinceId ?? BORDER_MAP[host.targetId]?.provinceA);
        s.lastMove = {
          provinceIds: provId ? [provId] : [],
          borderIds: host.placement === 'border' ? [host.targetId] : [],
          seatId: actorSeat,
          label: `${p.name} が「加護 +${token.strength}」を表向きで付与`,
          seq: s.nextLogSeq,
        };
        addLog(s, 'blessing', `${p.name} が駒に「加護 +${token.strength}」を付与（効果無効化）`, actorSeat, provId);
      } else {
        let attachedBlessing: CombatToken | null = null;
        if (action.blessingTokenId) {
          const bIdx = p.hand.findIndex((t) => t.id === action.blessingTokenId);
          if (bIdx >= 0) {
            attachedBlessing = p.hand[bIdx]!;
          }
        }
        p.hand = p.hand.filter((t) => t.id !== token.id && t.id !== action.blessingTokenId);

        const resolvedAttackTarget =
          action.placement === 'border'
            ? (BORDER_MAP[action.targetId]?.kind === 'coastal'
                ? BORDER_MAP[action.targetId]!.provinceA
                : action.attackTargetProvinceId)
            : undefined;

        const pt: PlacedToken = {
          id: `pt_${s.nextTokenSeq++}`,
          ownerSeat: actorSeat,
          token,
          placement: action.placement,
          targetId: action.targetId,
          ...(resolvedAttackTarget ? { attackTargetProvinceId: resolvedAttackTarget } : {}),
          blessing: attachedBlessing,
          revealed: false,
          placedRound: s.round,
          placedOrder: s.placementSeq++,
        };
        s.placedTokens.push(pt);
        const provId = action.placement === 'province' ? action.targetId : resolvedAttackTarget;
        const whereName = provId ? PROVINCE_MAP[provId]?.name ?? '盤面' : '国境';
        const blessText = attachedBlessing ? `＋加護+${attachedBlessing.strength}` : '';
        s.lastMove = {
          provinceIds: provId ? [provId] : [],
          borderIds: action.placement === 'border' ? [action.targetId] : [],
          seatId: actorSeat,
          label: `${p.name} が「${whereName}」へ伏せ駒を配置${blessText}`,
          seq: s.nextLogSeq,
        };
        addLog(
          s,
          action.placement === 'province' ? 'shield' : 'sword',
          `${p.name} が「${whereName}」に伏せ駒を配置${blessText}`,
          actorSeat,
          provId
        );
      }

      s.placementTurnsTakenBySeat[actorSeat] = (s.placementTurnsTakenBySeat[actorSeat] ?? 0) + 1;
      events.push({ kind: 'TOKEN_PLACED', seatId: actorSeat, title: '配置完了' });
      advancePlacementTurn(s, events);
      s.version++;
      return { state: s, events };
    }

    case 'ADVANCE_FINALE': {
      if (s.phase !== 'FINALE') return { state: inputState, error: '結果発表中ではありません', events: [] };
      if (s.finaleStage < 5) {
        s.finaleStage++;
        s.version++;
        events.push({ kind: 'FINALE_STAGE', title: `内訳開示 ${s.finaleStage}/5` });
      }
      return { state: s, events };
    }

    case 'RETURN_TO_LOBBY': {
      const next = createInitialState((s.rngState + 7919) >>> 0);
      for (let i = 0; i < MAX_SEATS; i++) {
        const old = s.players[i]!;
        if (old.joined) {
          next.players[i]!.joined = true;
          next.players[i]!.connected = old.connected;
          next.players[i]!.isBot = old.isBot;
          if (old.botPersonality) next.players[i]!.botPersonality = old.botPersonality;
          next.players[i]!.name = old.name;
          next.players[i]!.clanId = old.clanId;
        }
      }
      next.version = s.version + 1;
      return { state: next, events: [{ kind: 'INFO', title: 'ロビーへ戻りました' }] };
    }

    case 'REMATCH': {
      const lobbyRes = applyAction(s, null, { type: 'RETURN_TO_LOBBY', actionId: `${action.actionId}_r` });
      return applyAction(lobbyRes.state, null, { type: 'START_MATCH', actionId: `${action.actionId}_s` });
    }
  }
}

function maybeCompleteSetup(state: GameState, events: EngineEvent[]): void {
  const allObjDone = state.activeSeats.every((s) => state.players[s]!.secretObjective !== null);
  const allPickDone = state.activeSeats.every((s) => state.players[s]!.setupPicksRemaining <= 0);
  if (allObjDone && allPickDone) {
    autoFillRemainingSetupProvinces(state);
    recordHonorHistory(state); // index 1 overwritten? wait: let's keep index 0 as Round 0 start
    for (const s of state.activeSeats) {
      const p = state.players[s]!;
      const last = p.honorHistory.pop() ?? 0;
      p.honorHistory = [last];
    }
    startRoundUpkeep(state, events);
  }
}

function advanceTerritoryPhase(state: GameState): void {
  const allPassed = state.activeSeats.every((s) => {
    const p = state.players[s]!;
    const hasNonShadow = p.territoryCardIds.some((cid) => !TERRITORY_CARD_MAP[cid]?.isShadowlands);
    return p.passedTerritoryPhase || !hasNonShadow;
  });
  if (allPassed) {
    enterPlacementPhase(state);
    return;
  }
  const order = getClockwiseOrderFrom(state, getNextTurnSeat(state, state.currentTurnSeat ?? state.firstPlayerSeat));
  for (const s of order) {
    const p = state.players[s]!;
    const hasNonShadow = p.territoryCardIds.some((cid) => !TERRITORY_CARD_MAP[cid]?.isShadowlands);
    if (!p.passedTerritoryPhase && hasNonShadow) {
      state.currentTurnSeat = s;
      return;
    }
  }
  enterPlacementPhase(state);
}

export function transitionFromTurnOrderRoll(state: GameState): GameState {
  if (state.phase !== 'TURN_ORDER_ROLL') return state;
  const s = cloneState(state);
  s.phase = 'SETUP_CHOICE';
  s.version++;
  return s;
}

function buildWaitingMessage(state: GameState): string {
  switch (state.phase) {
    case 'LOBBY': {
      const cnt = Object.values(state.players).filter((p) => p.joined).length;
      return cnt < 2 ? 'スマホ参加またはAI追加で2人以上にして開始してください' : `${cnt}人参加中 — 試合開始できます`;
    }
    case 'TURN_ORDER_ROLL':
      return 'プレイ順の抽選演出中…';
    case 'SETUP_CHOICE': {
      const pending = state.activeSeats.filter((s) => {
        const p = state.players[s]!;
        return !p.secretObjective || p.setupPicksRemaining > 0;
      });
      if (pending.length === 0) return '開戦準備完了…';
      return `${pending.map((s) => state.players[s]!.name).join('・')} の秘密目標／初期拠点選択を待機中`;
    }
    case 'UPKEEP_DRAGON':
      return `${state.currentTurnSeat !== null ? state.players[state.currentTurnSeat]!.name : '龍氏族'} が山札に戻す1枚を選択中`;
    case 'UPKEEP_TERRITORY':
      return `${state.currentTurnSeat !== null ? state.players[state.currentTurnSeat]!.name : ''} が地方札を発動またはパス選択中`;
    case 'PLACEMENT': {
      if (state.currentTurnSeat === null) return '解決フェーズへ移行中…';
      const p = state.players[state.currentTurnSeat]!;
      const turnNo = (state.placementTurnsTakenBySeat[state.currentTurnSeat] ?? 0) + 1;
      return `${p.name}（${CLAN_MAP[p.clanId].shortName}）が第${turnNo}手を配置中`;
    }
    case 'RESOLUTION':
      return `第${state.round}ラウンド 解決中…`;
    case 'FINALE':
      return state.finaleStage < 5 ? 'スコア内訳を開示中…' : '最終結果';
  }
}

function buildPublicPlayers(state: GameState, viewerSeat: SeatId | null): PublicPlayerState[] {
  const revealAllSecrets = state.phase === 'FINALE' && state.finaleStage >= 4;
  return ([0, 1, 2, 3, 4] as SeatId[]).map((seatId) => {
    const p = state.players[seatId]!;
    const parts = computeLiveHonorParts(state, seatId);
    const discardCountsByKind = Object.fromEntries(
      ALL_TOKEN_KINDS.map((k) => [k, p.discardPile.filter((t) => t.kind === k).length])
    ) as Record<CombatTokenKind, number>;

    const showSecret = revealAllSecrets || viewerSeat === seatId;
    return {
      seatId: p.seatId,
      name: p.name,
      emblem: p.emblem,
      clanId: p.clanId,
      isBot: p.isBot,
      ...(p.botPersonality ? { botPersonality: p.botPersonality } : {}),
      joined: p.joined,
      connected: p.connected,
      handCount: p.hand.length,
      drawPileCount: p.drawPile.length,
      discardCount: p.discardPile.length,
      discardCountsByKind,
      secretObjectiveChosen: p.secretObjective !== null,
      secretObjective: showSecret ? p.secretObjective : null,
      scoutCards: p.scoutCards,
      shugenjaCards: p.shugenjaCards,
      hasFirstPlayerCard: p.hasFirstPlayerCard,
      clanAbilityUsedThisRound: p.clanAbilityUsedThisRound,
      territoryCardIds: [...p.territoryCardIds],
      territoryCardsInfo: p.territoryCardIds.map((id) => TERRITORY_CARD_MAP[id]!).filter(Boolean),
      isRonin: p.isRonin,
      passedTerritoryPhase: p.passedTerritoryPhase,
      provinceCount: parts.provinceCount,
      faceupTokenCount: parts.faceupCount,
      liveFlowerHonor: parts.flowerHonor,
      liveTerritoryHonor: parts.territoryHonor,
      liveFaceupHonor: parts.faceupHonor,
      setupPicksRemaining: p.setupPicksRemaining,
      totalDefensesWon: p.totalDefensesWon,
      totalBattlesWon: p.totalBattlesWon,
      honorHistory: state.phase === 'FINALE' && state.finaleStage >= 5 ? [...p.honorHistory] : [],
    };
  });
}

function buildPublicPlacedTokens(state: GameState, viewerSeat: SeatId | null): PublicPlacedToken[] {
  const scouted = viewerSeat !== null ? new Set(state.players[viewerSeat]!.scoutedTokenIds) : new Set<string>();
  return state.placedTokens.map((pt) => {
    const canSee = pt.revealed || (viewerSeat !== null && (pt.ownerSeat === viewerSeat || scouted.has(pt.id)));
    return {
      id: pt.id,
      ownerSeat: pt.ownerSeat,
      token: canSee ? pt.token : null,
      placement: pt.placement,
      targetId: pt.targetId,
      ...(pt.attackTargetProvinceId ? { attackTargetProvinceId: pt.attackTargetProvinceId } : {}),
      blessing: pt.blessing ?? null,
      revealed: pt.revealed,
      scouted: viewerSeat !== null && scouted.has(pt.id),
      placedRound: pt.placedRound,
      placedOrder: pt.placedOrder,
    };
  });
}

export function toHostView(
  state: GameState,
  reclaimPins: Record<number, string>,
  lanUrls: string[],
  activePresentation: PresentationState | null
): HostView {
  const territoryCardAvailability: Record<string, boolean> = {};
  for (const t of TERRITORIES) {
    territoryCardAvailability[t.id] = state.territoryCardPools[t.id] !== null && state.territoryCardPools[t.id] !== undefined;
  }
  return {
    kind: 'host',
    phase: state.phase,
    round: state.round,
    version: state.version,
    activeSeats: [...state.activeSeats],
    turnOrder: [...state.turnOrder],
    firstPlayerSeat: state.firstPlayerSeat,
    currentTurnSeat: state.currentTurnSeat,
    placementTurnsTakenBySeat: { ...state.placementTurnsTakenBySeat },
    currentInitiativeCard: state.currentInitiativeCard,
    initiativeDeckRemaining: state.initiativeDeck.length,
    provinces: structuredClone(state.provinces),
    territoryCardAvailability,
    territoryCardOwners: { ...state.territoryCardOwners },
    players: buildPublicPlayers(state, null),
    placedTokens: buildPublicPlacedTokens(state, null),
    finaleStage: state.finaleStage,
    finaleScores: state.phase === 'FINALE' ? state.finaleScores : [],
    lastResolution: state.lastResolution,
    lastMove: state.lastMove,
    logs: [...state.logs],
    waitingMessage: buildWaitingMessage(state),
    activePresentation,
    reclaimPins: { ...reclaimPins },
    lanUrls: [...lanUrls],
  };
}

export function toClientView(
  state: GameState,
  viewerSeat: SeatId | null,
  activePresentation: PresentationState | null
): ClientView {
  const territoryCardAvailability: Record<string, boolean> = {};
  for (const t of TERRITORIES) {
    territoryCardAvailability[t.id] = state.territoryCardPools[t.id] !== null && state.territoryCardPools[t.id] !== undefined;
  }
  const me = viewerSeat !== null ? state.players[viewerSeat]! : null;
  return {
    kind: 'client',
    viewerSeat,
    phase: state.phase,
    round: state.round,
    version: state.version,
    activeSeats: [...state.activeSeats],
    turnOrder: [...state.turnOrder],
    firstPlayerSeat: state.firstPlayerSeat,
    currentTurnSeat: state.currentTurnSeat,
    placementTurnsTakenBySeat: { ...state.placementTurnsTakenBySeat },
    currentInitiativeCard: state.currentInitiativeCard,
    initiativeDeckRemaining: state.initiativeDeck.length,
    provinces: structuredClone(state.provinces),
    territoryCardAvailability,
    territoryCardOwners: { ...state.territoryCardOwners },
    players: buildPublicPlayers(state, viewerSeat),
    placedTokens: buildPublicPlacedTokens(state, viewerSeat),
    finaleStage: state.finaleStage,
    finaleScores: state.phase === 'FINALE' ? state.finaleScores : [],
    lastResolution: state.lastResolution,
    lastMove: state.lastMove,
    logs: [...state.logs],
    waitingMessage: buildWaitingMessage(state),
    activePresentation,
    myHand: me ? [...me.hand] : [],
    mySecretObjectiveOptions: me ? [...me.secretObjectiveOptions] : [],
    mySecretObjective: me ? me.secretObjective : null,
    myTerritoryCards: me ? me.territoryCardIds.map((id) => TERRITORY_CARD_MAP[id]!).filter(Boolean) : [],
    myScoutedTokenIds: me ? [...me.scoutedTokenIds] : [],
    myShadowlandsUsedThisTurn: me ? me.shadowlandsUsedThisTurn : false,
    myFirstPlayerUsedThisRound: me ? me.firstPlayerUsedThisRound : false,
    myClanAbilityUsedThisRound: me ? me.clanAbilityUsedThisRound : false,
  };
}
