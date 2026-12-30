import {
  ARTIST_ORDER,
  ARTISTS,
  AUCTION_TYPES,
  BASE_STARTING_CASH,
  BOT_NAMES,
  BOT_PERSONAS,
  DEAL_TABLE,
  DEFAULT_OPEN_GAVEL_SECONDS,
  DEFAULT_TURN_TIMER_SECONDS,
  GALLERY_ZERO_SUBSIDY,
  GAME_SCHEMA_VERSION,
  MAX_SEATS,
  MIN_PLAYERS,
  PATRON_BONUS_AMOUNT,
  PATRON_POLICIES,
  PATRON_POLICY_IDS,
  SEASON_END_CARD_COUNT,
  SEASON_VALUE_TILES,
  TOTAL_SEASONS,
  TURN_ORDER_CASH_STEP,
  createFullDeck,
  emptyArtistCounts,
  formatG,
  getCumulativeArtistValue,
} from '../shared/constants';
import type {
  ArtistId,
  AuctionState,
  AuthoritativeGameState,
  BotPersona,
  ClientGameView,
  EngineResult,
  FinaleRankingRow,
  GameAction,
  HistoryEntry,
  HostGameView,
  NetworkView,
  PaintingCard,
  PatronPolicyId,
  PersonalCueEvent,
  PlayerState,
  PresentationEvent,
  PublicAuctionView,
  PublicPlayerSummary,
  SeasonSettlementRecord,
} from '../shared/types';
import { createProductionSeed, shuffleWithSeed } from './prng';

function cloneState(s: AuthoritativeGameState): AuthoritativeGameState {
  return structuredClone(s);
}

function createEmptyPlayer(seatIndex: number): PlayerState {
  return {
    seatIndex,
    occupied: false,
    displayName: '',
    isBot: false,
    botPersona: null,
    connected: false,
    hand: [],
    cash: 0,
    initialCash: 0,
    subsidyTotal: 0,
    salesIncomeTotal: 0,
    purchaseSpendTotal: 0,
    paintingPayoutTotal: 0,
    totalPaintingsWon: 0,
    valuedPaintingsWon: 0,
    maxPaintingsInSingleSeason: 0,
    wonByArtist: emptyArtistCounts(),
    seasonPurchases: [],
    secretPatron: null,
    patronCandidates: [],
  };
}

export function createInitialState(seed?: number): AuthoritativeGameState {
  return {
    schemaVersion: GAME_SCHEMA_VERSION,
    prngState: seed ?? createProductionSeed(),
    phase: 'LOBBY',
    seasonIndex: 0,
    config: {
      turnTimerSeconds: DEFAULT_TURN_TIMER_SECONDS,
      openGavelSeconds: DEFAULT_OPEN_GAVEL_SECONDS,
    },
    players: Array.from({ length: MAX_SEATS }, (_, i) => createEmptyPlayer(i)),
    turnOrder: [],
    activeTurnSeat: null,
    nextSeasonStartSeat: null,
    deck: [],
    seasonArtistCounts: emptyArtistCounts(),
    artistSeasonValues: Array.from({ length: TOTAL_SEASONS }, () => emptyArtistCounts()),
    seasonCardsPlayed: [],
    auction: null,
    seasonSettlements: [],
    netWorthHistory: [],
    finale: null,
    demoStep: 0,
    history: [],
    highlight: { artistId: null, seatIndex: null, kind: null, seq: 0 },
    statusText: '参加者を待っています（3〜5人・AI含む）',
    waitingSeatIndices: [],
    turnDeadlineMs: null,
    actionSeq: 0,
  };
}

function nextId(s: AuthoritativeGameState, prefix: string): string {
  s.actionSeq += 1;
  return `${prefix}-${s.actionSeq}`;
}

function addHistory(
  s: AuthoritativeGameState,
  icon: HistoryEntry['icon'],
  text: string,
  actorSeat: number | null
): void {
  s.history.unshift({
    id: nextId(s, 'hist'),
    season: s.seasonIndex + 1,
    icon,
    text,
    actorSeat,
  });
  if (s.history.length > 24) {
    s.history.length = 24;
  }
}

function setHighlight(
  s: AuthoritativeGameState,
  artistId: ArtistId | null,
  seatIndex: number | null,
  kind: 'play' | 'bid' | 'sold' | 'season' | null
): void {
  s.highlight = {
    artistId,
    seatIndex,
    kind,
    seq: s.highlight.seq + 1,
  };
}

function clockwiseOrderFrom(turnOrder: readonly number[], startSeat: number, includeStart: boolean): number[] {
  const idx = turnOrder.indexOf(startSeat);
  if (idx === -1) return [];
  const res: number[] = [];
  const count = turnOrder.length;
  for (let offset = includeStart ? 0 : 1; offset < count; offset++) {
    res.push(turnOrder[(idx + offset) % count]!);
  }
  return res;
}

function clockwiseNextSeat(turnOrder: readonly number[], fromSeat: number): number {
  if (turnOrder.length === 0) return fromSeat;
  const idx = turnOrder.indexOf(fromSeat);
  if (idx === -1) return turnOrder[0]!;
  return turnOrder[(idx + 1) % turnOrder.length]!;
}

function clockwiseNextWithCards(s: AuthoritativeGameState, fromSeat: number): number | null {
  if (s.turnOrder.length === 0) return null;
  const idx = s.turnOrder.indexOf(fromSeat);
  const start = idx === -1 ? 0 : (idx + 1) % s.turnOrder.length;
  for (let offset = 0; offset < s.turnOrder.length; offset++) {
    const seat = s.turnOrder[(start + offset) % s.turnOrder.length]!;
    if ((s.players[seat]?.hand.length ?? 0) > 0) {
      return seat;
    }
  }
  return null;
}

function allHandsEmpty(s: AuthoritativeGameState): boolean {
  return s.turnOrder.every((seat) => (s.players[seat]?.hand.length ?? 0) === 0);
}

function seatName(s: AuthoritativeGameState, seatIndex: number): string {
  return s.players[seatIndex]?.displayName || `席${seatIndex + 1}`;
}

export function canOfferDoubleSecond(player: PlayerState | undefined, artistId: ArtistId): boolean {
  if (!player) return false;
  return player.hand.some((c) => c.artistId === artistId && c.auctionType !== 'DOUBLE');
}

export function getDoubleCandidateCards(player: PlayerState | undefined, artistId: ArtistId): PaintingCard[] {
  if (!player) return [];
  return player.hand.filter((c) => c.artistId === artistId && c.auctionType !== 'DOUBLE');
}

export function getCurrentResponderSeat(s: AuthoritativeGameState): number | null {
  const a = s.auction;
  if (!a) return null;
  switch (s.phase) {
    case 'DOUBLE_OFFER':
      return a.doubleOfferOrder[a.doubleOfferCursor] ?? null;
    case 'AUCTION_ONCE_AROUND':
      return a.bidOrder[a.bidCursor] ?? null;
    case 'AUCTION_FIXED_SET':
      return a.auctioneerSeat;
    case 'AUCTION_FIXED_OFFER':
      return a.offerOrder[a.offerCursor] ?? null;
    default:
      return null;
  }
}

/**
 * Returns a single seat when the phase waits on exactly one player (used by AI bot scheduler).
 */
export function getDecisionSeatIndex(s: AuthoritativeGameState): number | null {
  switch (s.phase) {
    case 'TURN_PLAY_CARD':
      return s.activeTurnSeat;
    case 'DOUBLE_OFFER':
    case 'AUCTION_ONCE_AROUND':
    case 'AUCTION_FIXED_SET':
    case 'AUCTION_FIXED_OFFER':
      return getCurrentResponderSeat(s);
    case 'AUCTION_OPEN': {
      const a = s.auction;
      if (!a) return null;
      // Return first active non-passed non-leading seat with cash > currentBid
      return (
        s.turnOrder.find(
          (seat) =>
            seat !== a.leaderSeat &&
            !a.passedSeats.includes(seat) &&
            (s.players[seat]?.cash ?? 0) > a.currentBid
        ) ?? null
      );
    }
    case 'AUCTION_SEALED': {
      const a = s.auction;
      if (!a) return null;
      return s.turnOrder.find((seat) => !a.sealedSubmittedSeats.includes(seat)) ?? null;
    }
    default:
      return null;
  }
}

function getEligibleOpenSeats(s: AuthoritativeGameState): number[] {
  const a = s.auction;
  if (!a || s.phase !== 'AUCTION_OPEN') return [];
  return s.turnOrder.filter(
    (seat) =>
      seat !== a.leaderSeat &&
      !a.passedSeats.includes(seat) &&
      (s.players[seat]?.cash ?? 0) > a.currentBid
  );
}

function refreshStatusAndWaiting(s: AuthoritativeGameState): void {
  const seasonLabel = `シーズン${s.seasonIndex + 1}`;
  switch (s.phase) {
    case 'LOBBY': {
      const count = s.players.filter((p) => p.occupied).length;
      s.waitingSeatIndices = [];
      s.statusText =
        count < MIN_PLAYERS
          ? `参加者を待っています（現在${count}人・あと${MIN_PLAYERS - count}人で開始可能）`
          : `準備完了（${count}人）— 「試合開始」で順番抽選を行います`;
      break;
    }
    case 'BRIEFING':
      s.waitingSeatIndices = [];
      s.statusText = 'ルール説明・AI実践デモを再生中';
      break;
    case 'TURN_ORDER_ROLL':
      s.waitingSeatIndices = [];
      s.statusText = 'プレイ順を抽選しています…';
      break;
    case 'PATRON_SELECT': {
      const pending = s.turnOrder.filter((seat) => s.players[seat]?.secretPatron === null);
      s.waitingSeatIndices = pending;
      s.statusText =
        pending.length > 0
          ? `秘密のパトロン方針の選択待ち：${pending.map((i) => seatName(s, i)).join('・')}`
          : '準備完了';
      break;
    }
    case 'TURN_PLAY_CARD': {
      const active = s.activeTurnSeat;
      s.waitingSeatIndices = active !== null ? [active] : [];
      s.statusText =
        active !== null
          ? `${seasonLabel}｜${seatName(s, active)} の出品待ち`
          : `${seasonLabel}`;
      break;
    }
    case 'DOUBLE_OFFER': {
      const resp = getCurrentResponderSeat(s);
      const artistName = s.auction ? ARTISTS[s.auction.primaryCard.artistId].shortName : '';
      s.waitingSeatIndices = resp !== null ? [resp] : [];
      s.statusText =
        resp !== null
          ? `${seasonLabel}｜ダブル出品（${artistName}）— ${seatName(s, resp)} の相乗り判断待ち`
          : `${seasonLabel}｜ダブル出品`;
      break;
    }
    case 'AUCTION_OPEN': {
      const a = s.auction;
      const eligible = getEligibleOpenSeats(s);
      s.waitingSeatIndices = eligible;
      if (a) {
        const leadText =
          a.leaderSeat !== null
            ? `最高額 ${formatG(a.currentBid)}（${seatName(s, a.leaderSeat)}）`
            : '入札待ち';
        s.statusText = `${seasonLabel}｜公開競り — ${leadText}`;
      }
      break;
    }
    case 'AUCTION_ONCE_AROUND': {
      const resp = getCurrentResponderSeat(s);
      s.waitingSeatIndices = resp !== null ? [resp] : [];
      s.statusText =
        resp !== null
          ? `${seasonLabel}｜一巡競り — ${seatName(s, resp)} の入札待ち`
          : `${seasonLabel}｜一巡競り`;
      break;
    }
    case 'AUCTION_SEALED': {
      const a = s.auction;
      const pending = a ? s.turnOrder.filter((seat) => !a.sealedSubmittedSeats.includes(seat)) : [];
      s.waitingSeatIndices = pending;
      s.statusText =
        pending.length > 0
          ? `${seasonLabel}｜秘密入札 — 入力待ち：${pending.map((i) => seatName(s, i)).join('・')}`
          : `${seasonLabel}｜秘密入札 — 開票中`;
      break;
    }
    case 'AUCTION_FIXED_SET': {
      const a = s.auction;
      s.waitingSeatIndices = a ? [a.auctioneerSeat] : [];
      s.statusText = a ? `${seasonLabel}｜指値販売 — ${seatName(s, a.auctioneerSeat)} の定価設定待ち` : '';
      break;
    }
    case 'AUCTION_FIXED_OFFER': {
      const a = s.auction;
      const resp = getCurrentResponderSeat(s);
      s.waitingSeatIndices = resp !== null ? [resp] : [];
      s.statusText =
        a && resp !== null
          ? `${seasonLabel}｜指値販売（${formatG(a.fixedPrice ?? 0)}）— ${seatName(s, resp)} の購入判断待ち`
          : `${seasonLabel}｜指値販売`;
      break;
    }
    case 'FINALE':
      s.waitingSeatIndices = [];
      s.statusText = '最終決算 — 優勝者が決定しました';
      break;
  }
}

function recordNetWorthSnapshot(s: AuthoritativeGameState, label: string, includePatronBonus: boolean): void {
  const values: Record<number, number> = {};
  for (const seat of s.turnOrder) {
    const p = s.players[seat];
    if (!p) continue;
    let total = p.cash;
    if (includePatronBonus && s.finale) {
      const row = s.finale.rankings.find((r) => r.seatIndex === seat);
      if (row) total = row.totalAssets;
    }
    values[seat] = total;
  }
  s.netWorthHistory.push({
    label,
    season: s.seasonIndex + 1,
    values,
  });
}

function resetMatchFieldsForLobby(s: AuthoritativeGameState, keepOccupied: boolean): void {
  s.phase = 'LOBBY';
  s.seasonIndex = 0;
  s.turnOrder = [];
  s.activeTurnSeat = null;
  s.nextSeasonStartSeat = null;
  s.deck = [];
  s.seasonArtistCounts = emptyArtistCounts();
  s.artistSeasonValues = Array.from({ length: TOTAL_SEASONS }, () => emptyArtistCounts());
  s.seasonCardsPlayed = [];
  s.auction = null;
  s.seasonSettlements = [];
  s.netWorthHistory = [];
  s.finale = null;
  s.demoStep = 0;
  s.history = [];
  s.highlight = { artistId: null, seatIndex: null, kind: null, seq: 0 };
  s.turnDeadlineMs = null;

  for (let i = 0; i < MAX_SEATS; i++) {
    const prev = s.players[i]!;
    if (keepOccupied && prev.occupied) {
      s.players[i] = {
        ...createEmptyPlayer(i),
        occupied: true,
        displayName: prev.displayName,
        isBot: prev.isBot,
        botPersona: prev.botPersona,
        connected: prev.connected,
      };
    } else {
      s.players[i] = createEmptyPlayer(i);
    }
  }
  refreshStatusAndWaiting(s);
}

function dealSeasonCards(s: AuthoritativeGameState, seasonIdx: number): void {
  const count = s.turnOrder.length;
  const table = DEAL_TABLE[count] ?? DEAL_TABLE[4]!;
  const perPlayer = table[seasonIdx] ?? 0;
  if (perPlayer <= 0) return;

  for (const seat of s.turnOrder) {
    const p = s.players[seat]!;
    for (let i = 0; i < perPlayer; i++) {
      const card = s.deck.pop();
      if (card) p.hand.push(card);
    }
    // Sort hand by artist scarcity order then auction type for easy mobile reading
    p.hand.sort((a, b) => {
      const ai = ARTIST_ORDER.indexOf(a.artistId);
      const bi = ARTIST_ORDER.indexOf(b.artistId);
      if (ai !== bi) return ai - bi;
      return a.serial - b.serial;
    });
  }
}

function launchMatchFromLobby(
  s: AuthoritativeGameState,
  events: PresentationEvent[],
  skipBriefing: boolean
): string | null {
  const occupiedSeats = s.players.filter((p) => p.occupied).map((p) => p.seatIndex);
  if (occupiedSeats.length < MIN_PLAYERS) {
    return `あと${MIN_PLAYERS - occupiedSeats.length}人の参加（AI追加可）が必要です`;
  }

  if (!skipBriefing) {
    s.phase = 'BRIEFING';
    s.demoStep = 0;
    refreshStatusAndWaiting(s);
    return null;
  }

  // Shuffle turn order randomly (even though seat claiming was first-come)
  const orderShuf = shuffleWithSeed(occupiedSeats, s.prngState);
  s.prngState = orderShuf.nextState;
  s.turnOrder = orderShuf.result;

  // Shuffle full 70-card deck
  const deckShuf = shuffleWithSeed(createFullDeck(), s.prngState);
  s.prngState = deckShuf.nextState;
  s.deck = deckShuf.result;

  // Shuffle 6 patron policies and deal 2 candidates per player
  const patronShuf = shuffleWithSeed(PATRON_POLICY_IDS, s.prngState);
  s.prngState = patronShuf.nextState;
  const patronPool = [...patronShuf.result, ...patronShuf.result];

  s.seasonIndex = 0;
  s.seasonArtistCounts = emptyArtistCounts();
  s.artistSeasonValues = Array.from({ length: TOTAL_SEASONS }, () => emptyArtistCounts());
  s.seasonCardsPlayed = [];
  s.auction = null;
  s.seasonSettlements = [];
  s.netWorthHistory = [];
  s.finale = null;
  s.history = [];
  s.highlight = { artistId: null, seatIndex: null, kind: null, seq: 0 };

  s.turnOrder.forEach((seat, idx) => {
    const p = s.players[seat]!;
    const startCash = BASE_STARTING_CASH + idx * TURN_ORDER_CASH_STEP;
    p.hand = [];
    p.cash = startCash;
    p.initialCash = startCash;
    p.subsidyTotal = 0;
    p.salesIncomeTotal = 0;
    p.purchaseSpendTotal = 0;
    p.paintingPayoutTotal = 0;
    p.totalPaintingsWon = 0;
    p.valuedPaintingsWon = 0;
    p.maxPaintingsInSingleSeason = 0;
    p.wonByArtist = emptyArtistCounts();
    p.seasonPurchases = [];
    p.secretPatron = null;
    p.patronCandidates = [
      patronPool[(idx * 2) % patronPool.length]!,
      patronPool[(idx * 2 + 1) % patronPool.length]!,
    ];
  });

  // Deduplicate if same candidate accidentally paired (rare edge case)
  for (const seat of s.turnOrder) {
    const p = s.players[seat]!;
    if (p.patronCandidates[0] === p.patronCandidates[1]) {
      const alt = PATRON_POLICY_IDS.find((id) => id !== p.patronCandidates[0])!;
      p.patronCandidates = [p.patronCandidates[0]!, alt];
    }
  }

  dealSeasonCards(s, 0);
  s.activeTurnSeat = s.turnOrder[0] ?? null;
  s.nextSeasonStartSeat = null;
  s.phase = 'TURN_ORDER_ROLL';

  recordNetWorthSnapshot(s, '開始', false);
  addHistory(s, 'system', `プレイ順を抽選決定（${s.turnOrder.map((i) => seatName(s, i)).join(' → ')}）`, null);
  refreshStatusAndWaiting(s);

  const playerNames: Record<number, string> = {};
  for (const seat of s.turnOrder) {
    playerNames[seat] = seatName(s, seat);
  }
  events.push({
    id: nextId(s, 'evt'),
    kind: 'TURN_ORDER_ROULETTE',
    durationMs: 2400,
    title: 'プレイ順の抽選',
    subtitle: '座席は早い者勝ち・順番はランダムで決定（後手番ほど初期資金+2G補正）',
    turnOrder: [...s.turnOrder],
    playerNames,
  });

  return null;
}

function evaluatePatronPolicy(
  s: AuthoritativeGameState,
  p: PlayerState,
  cumulativeValues: Record<ArtistId, number>
): boolean {
  const id = p.secretPatron;
  if (!id) return false;
  switch (id) {
    case 'scarce_patron':
      return cumulativeValues.tsukikage >= 50 || cumulativeValues.sunahara >= 50;
    case 'diverse_curator': {
      const distinctArtists = ARTIST_ORDER.filter((a) => p.wonByArtist[a] > 0).length;
      return distinctArtists >= 3 && p.totalPaintingsWon >= 5;
    }
    case 'season_sweep':
      return p.maxPaintingsInSingleSeason >= 3;
    case 'master_dealer':
      return p.salesIncomeTotal >= 80;
    case 'eye_for_value':
      return p.valuedPaintingsWon >= 4;
    case 'top_trend': {
      const maxVal = Math.max(...ARTIST_ORDER.map((a) => cumulativeValues[a]));
      if (maxVal <= 0) return false;
      const topArtists = ARTIST_ORDER.filter((a) => cumulativeValues[a] === maxVal);
      return topArtists.some((a) => p.wonByArtist[a] >= 2);
    }
  }
}

function resolveSeasonEnd(
  s: AuthoritativeGameState,
  triggerReason: string,
  triggerSeat: number,
  events: PresentationEvent[],
  cues: Array<{ seatIndex: number; cue: PersonalCueEvent }>
): void {
  const seasonIdx = s.seasonIndex;
  const counts = { ...s.seasonArtistCounts };

  // Rank artists that have at least 1 card played this season: count DESC, scarcity (tiePriority) ASC
  const rankedArtists = ARTIST_ORDER.filter((a) => counts[a] > 0).sort((a, b) => {
    const diff = counts[b] - counts[a];
    if (diff !== 0) return diff;
    return ARTISTS[a].tiePriority - ARTISTS[b].tiePriority;
  });

  const seasonValues = emptyArtistCounts();
  const topRankings: SeasonSettlementRecord['rankings'] = [];
  const topSet = new Set<ArtistId>();

  rankedArtists.slice(0, 3).forEach((artistId, idx) => {
    const added = SEASON_VALUE_TILES[idx]!;
    seasonValues[artistId] = added;
    topSet.add(artistId);
    const cumulativeSoFar = getCumulativeArtistValue(s.artistSeasonValues, artistId, seasonIdx - 1) + added;
    topRankings.push({
      artistId,
      rank: (idx + 1) as 1 | 2 | 3,
      count: counts[artistId],
      addedValue: added,
      cumulativeValue: cumulativeSoFar,
    });
  });

  s.artistSeasonValues[seasonIdx] = seasonValues;

  // Compute active payout per artist (only artists ranked Top 3 THIS season pay out)
  const payoutPriceByArtist = emptyArtistCounts();
  for (const a of ARTIST_ORDER) {
    if (topSet.has(a)) {
      payoutPriceByArtist[a] = getCumulativeArtistValue(s.artistSeasonValues, a, seasonIdx);
    } else {
      payoutPriceByArtist[a] = 0;
    }
  }

  const payouts: SeasonSettlementRecord['payouts'] = [];
  for (const seat of s.turnOrder) {
    const p = s.players[seat]!;
    const countWon = p.seasonPurchases.length;
    if (countWon > p.maxPaintingsInSingleSeason) {
      p.maxPaintingsInSingleSeason = countWon;
    }
    let paintingPayout = 0;
    for (const card of p.seasonPurchases) {
      const price = payoutPriceByArtist[card.artistId];
      paintingPayout += price;
      if (price > 0) {
        p.valuedPaintingsWon += 1;
      }
    }
    p.cash += paintingPayout;
    p.paintingPayoutTotal += paintingPayout;

    // Anti-stall gallery subsidy in Seasons 1..3 for players with 0 won paintings
    let subsidy = 0;
    if (seasonIdx < TOTAL_SEASONS - 1 && countWon === 0) {
      subsidy = GALLERY_ZERO_SUBSIDY;
      p.cash += subsidy;
      p.subsidyTotal += subsidy;
      addHistory(s, 'subsidy', `${seatName(s, seat)} に助成金 +${formatG(subsidy)}`, seat);
    }

    p.seasonPurchases = [];
    payouts.push({ seatIndex: seat, paintingCount: countWon, paintingPayout, subsidy });

    if (paintingPayout + subsidy > 0) {
      cues.push({
        seatIndex: seat,
        cue: {
          id: nextId(s, 'cue'),
          kind: 'soldIncome',
          message: `シーズン${seasonIdx + 1}決算で +${formatG(paintingPayout + subsidy)} を受け取りました`,
        },
      });
    }
  }

  const record: SeasonSettlementRecord = {
    season: seasonIdx + 1,
    triggerReason,
    playedCounts: counts,
    rankings: topRankings,
    payouts,
  };
  s.seasonSettlements.push(record);
  s.auction = null;
  setHighlight(s, topRankings[0]?.artistId ?? null, null, 'season');

  const topSummary = topRankings
    .map((r) => `${r.rank}位 ${ARTISTS[r.artistId].shortName}(+${r.addedValue}G)`)
    .join(' / ');
  addHistory(s, 'season', `S${seasonIdx + 1}決算：${topSummary || '成立なし'}`, null);

  events.push({
    id: nextId(s, 'evt'),
    kind: 'SEASON_SETTLEMENT',
    durationMs: 3200,
    title: `シーズン${seasonIdx + 1} 決算`,
    subtitle: triggerReason,
    record,
  });

  recordNetWorthSnapshot(s, `S${seasonIdx + 1}決算`, false);

  if (seasonIdx >= TOTAL_SEASONS - 1) {
    // Finale settlement!
    const cumulativeValues = emptyArtistCounts();
    for (const a of ARTIST_ORDER) {
      cumulativeValues[a] = getCumulativeArtistValue(s.artistSeasonValues, a, TOTAL_SEASONS - 1);
    }

    const rows: FinaleRankingRow[] = s.turnOrder.map((seat, turnOrderIndex) => {
      const p = s.players[seat]!;
      const achieved = evaluatePatronPolicy(s, p, cumulativeValues);
      const bonus = achieved ? PATRON_BONUS_AMOUNT : 0;
      const cashBeforePatron = p.cash;
      return {
        rank: 1,
        seatIndex: seat,
        turnOrderIndex,
        initialCash: p.initialCash,
        subsidyTotal: p.subsidyTotal,
        salesIncomeTotal: p.salesIncomeTotal,
        purchaseSpendTotal: p.purchaseSpendTotal,
        paintingPayoutTotal: p.paintingPayoutTotal,
        cashBeforePatron,
        patronId: p.secretPatron,
        patronAchieved: achieved,
        patronBonus: bonus,
        totalAssets: cashBeforePatron + bonus,
        valuedPaintingsWon: p.valuedPaintingsWon,
      };
    });

    // 4-level tie-breaker: totalAssets DESC -> valuedPaintingsWon DESC -> salesIncomeTotal DESC -> turnOrderIndex DESC
    rows.sort((a, b) => {
      if (b.totalAssets !== a.totalAssets) return b.totalAssets - a.totalAssets;
      if (b.valuedPaintingsWon !== a.valuedPaintingsWon) return b.valuedPaintingsWon - a.valuedPaintingsWon;
      if (b.salesIncomeTotal !== a.salesIncomeTotal) return b.salesIncomeTotal - a.salesIncomeTotal;
      return b.turnOrderIndex - a.turnOrderIndex;
    });

    rows.forEach((r, idx) => {
      r.rank = idx + 1;
    });

    s.finale = {
      endReason: `シーズン4終了（${triggerReason}）`,
      tieBreakerNote: '同点時：①総資産 → ②価値付き落札数 → ③他者への累計売却益 → ④後手番優先',
      rankings: rows,
      cumulativeArtistValues: cumulativeValues,
    };
    s.phase = 'FINALE';
    s.activeTurnSeat = null;
    recordNetWorthSnapshot(s, '最終決算', true);
    refreshStatusAndWaiting(s);

    events.push({
      id: nextId(s, 'evt'),
      kind: 'FINALE_START',
      durationMs: 2200,
      title: '全4シーズン終了！',
      subtitle: '秘密のパトロン方針を開示し、最終総資産を集計しています…',
    });
    return;
  }

  // Advance to next season
  s.seasonIndex = seasonIdx + 1;
  s.seasonArtistCounts = emptyArtistCounts();
  s.seasonCardsPlayed = [];
  dealSeasonCards(s, s.seasonIndex);

  const nextStartCandidate = clockwiseNextSeat(s.turnOrder, triggerSeat);
  const nextActive = clockwiseNextWithCards(s, clockwiseOrderFrom(s.turnOrder, nextStartCandidate, true)[s.turnOrder.length - 1] ?? nextStartCandidate);
  s.activeTurnSeat = nextActive ?? nextStartCandidate;
  s.phase = 'TURN_PLAY_CARD';

  if (allHandsEmpty(s)) {
    resolveSeasonEnd(s, '全員の手札がなくなりました', s.activeTurnSeat, events, cues);
    return;
  }

  refreshStatusAndWaiting(s);
  if (s.activeTurnSeat !== null) {
    cues.push({
      seatIndex: s.activeTurnSeat,
      cue: {
        id: nextId(s, 'cue'),
        kind: 'turnArrive',
        message: `シーズン${s.seasonIndex + 1}開始！あなたの出品番です`,
      },
    });
  }
}

function startAuctionForLot(
  s: AuthoritativeGameState,
  auction: AuctionState,
  events: PresentationEvent[],
  cues: Array<{ seatIndex: number; cue: PersonalCueEvent }>
): void {
  s.auction = auction;
  const targetType = auction.auctionType;

  if (targetType === 'OPEN') {
    auction.currentBid = 0;
    auction.leaderSeat = null;
    auction.passedSeats = s.turnOrder.filter((seat) => (s.players[seat]?.cash ?? 0) <= 0);
    auction.openGavelDeadlineMs = null;
    s.phase = 'AUCTION_OPEN';
    refreshStatusAndWaiting(s);
    // Notify all eligible seats
    for (const seat of getEligibleOpenSeats(s)) {
      cues.push({
        seatIndex: seat,
        cue: {
          id: nextId(s, 'cue'),
          kind: 'actionRequired',
          message: `公開競り（${ARTISTS[auction.primaryCard.artistId].shortName}${auction.secondCard ? '×2枚' : ''}）が始まりました`,
        },
      });
    }
    if (getEligibleOpenSeats(s).length === 0) {
      settleAuction(s, auction.auctioneerSeat, 0, events, cues);
    }
    return;
  }

  if (targetType === 'ONCE_AROUND') {
    auction.currentBid = 0;
    auction.leaderSeat = null;
    auction.passedSeats = [];
    // Clockwise starting left of auctioneer, ending with auctioneer
    auction.bidOrder = [
      ...clockwiseOrderFrom(s.turnOrder, auction.auctioneerSeat, false),
      auction.auctioneerSeat,
    ];
    auction.bidCursor = 0;
    s.phase = 'AUCTION_ONCE_AROUND';
    refreshStatusAndWaiting(s);
    const first = getCurrentResponderSeat(s);
    if (first !== null) {
      cues.push({
        seatIndex: first,
        cue: {
          id: nextId(s, 'cue'),
          kind: 'turnArrive',
          message: `一巡競りの入札番です（${ARTISTS[auction.primaryCard.artistId].shortName}）`,
        },
      });
    }
    return;
  }

  if (targetType === 'SEALED') {
    auction.sealedBids = {};
    auction.sealedSubmittedSeats = [];
    s.phase = 'AUCTION_SEALED';
    refreshStatusAndWaiting(s);
    for (const seat of s.turnOrder) {
      cues.push({
        seatIndex: seat,
        cue: {
          id: nextId(s, 'cue'),
          kind: 'actionRequired',
          message: `秘密入札（${ARTISTS[auction.primaryCard.artistId].shortName}${auction.secondCard ? '×2枚' : ''}）の金額を入力してください`,
        },
      });
    }
    return;
  }

  if (targetType === 'FIXED_PRICE') {
    auction.fixedPrice = null;
    auction.offerOrder = clockwiseOrderFrom(s.turnOrder, auction.auctioneerSeat, false);
    auction.offerCursor = 0;
    s.phase = 'AUCTION_FIXED_SET';
    refreshStatusAndWaiting(s);
    cues.push({
      seatIndex: auction.auctioneerSeat,
      cue: {
        id: nextId(s, 'cue'),
        kind: 'turnArrive',
        message: '指値販売の定価を設定してください',
      },
    });
  }
}

function settleAuction(
  s: AuthoritativeGameState,
  winnerSeat: number,
  price: number,
  events: PresentationEvent[],
  cues: Array<{ seatIndex: number; cue: PersonalCueEvent }>
): void {
  const auction = s.auction;
  if (!auction) return;

  const cards = auction.secondCard ? [auction.primaryCard, auction.secondCard] : [auction.primaryCard];
  const auctioneerSeat = auction.auctioneerSeat;
  const selfBuy = winnerSeat === auctioneerSeat;
  const winner = s.players[winnerSeat]!;
  const auctioneer = s.players[auctioneerSeat]!;

  winner.cash -= price;
  winner.purchaseSpendTotal += price;
  if (!selfBuy && price > 0) {
    auctioneer.cash += price;
    auctioneer.salesIncomeTotal += price;
  }

  for (const card of cards) {
    winner.seasonPurchases.push(card);
    winner.totalPaintingsWon += 1;
    winner.wonByArtist[card.artistId] += 1;
  }

  const artistName = ARTISTS[auction.primaryCard.artistId].shortName;
  const lotLabel = cards.length === 2 ? `${artistName} 2枚セット` : artistName;
  const soldText = selfBuy
    ? `${seatName(s, winnerSeat)} が ${lotLabel} を ${formatG(price)} で自己買取`
    : `${seatName(s, winnerSeat)} が ${lotLabel} を ${formatG(price)} で落札（出品者: ${seatName(s, auctioneerSeat)}）`;

  addHistory(s, 'sold', soldText, winnerSeat);
  setHighlight(s, auction.primaryCard.artistId, winnerSeat, 'sold');

  events.push({
    id: nextId(s, 'evt'),
    kind: 'AUCTION_SOLD',
    durationMs: 1850,
    title: selfBuy ? '自己買取で決定' : '落札決定！',
    subtitle: soldText,
    cards,
    auctioneerSeat,
    winnerSeat,
    price,
    selfBuy,
  });

  if (!selfBuy && price > 0) {
    cues.push({
      seatIndex: auctioneerSeat,
      cue: {
        id: nextId(s, 'cue'),
        kind: 'soldIncome',
        message: `${seatName(s, winnerSeat)} の落札で +${formatG(price)} を受け取りました`,
      },
    });
  }

  s.auction = null;

  if (allHandsEmpty(s)) {
    resolveSeasonEnd(s, '全員の手札を出し切りました', auctioneerSeat, events, cues);
    return;
  }

  const nextSeat = clockwiseNextWithCards(s, auctioneerSeat);
  if (nextSeat === null) {
    resolveSeasonEnd(s, '全員の手札を出し切りました', auctioneerSeat, events, cues);
    return;
  }

  s.activeTurnSeat = nextSeat;
  s.phase = 'TURN_PLAY_CARD';
  refreshStatusAndWaiting(s);
  cues.push({
    seatIndex: nextSeat,
    cue: {
      id: nextId(s, 'cue'),
      kind: 'turnArrive',
      message: 'あなたの出品番です',
    },
  });
}

function finalizeSealedAuction(
  s: AuthoritativeGameState,
  events: PresentationEvent[],
  cues: Array<{ seatIndex: number; cue: PersonalCueEvent }>
): void {
  const auction = s.auction;
  if (!auction) return;

  // Tie-break order: auctioneer first, then clockwise in turnOrder
  const tieOrder = clockwiseOrderFrom(s.turnOrder, auction.auctioneerSeat, true);
  let bestSeat = auction.auctioneerSeat;
  let bestBid = -1;

  for (const seat of tieOrder) {
    const bid = auction.sealedBids[seat] ?? 0;
    if (bid > bestBid) {
      bestBid = bid;
      bestSeat = seat;
    }
  }

  if (bestBid <= 0) {
    bestSeat = auction.auctioneerSeat;
    bestBid = 0;
  }

  const tiedCount = tieOrder.filter((seat) => (auction.sealedBids[seat] ?? 0) === bestBid).length;
  const bidsSummary = tieOrder.map((seat) => {
    const amount = auction.sealedBids[seat] ?? 0;
    const isWinner = seat === bestSeat;
    return {
      seatIndex: seat,
      amount,
      isWinner,
      tieBreakNote: isWinner && tiedCount > 1 ? '同額のため主催者優先順で落札' : undefined,
    };
  });

  const cards = auction.secondCard ? [auction.primaryCard, auction.secondCard] : [auction.primaryCard];
  events.push({
    id: nextId(s, 'evt'),
    kind: 'SEALED_REVEAL',
    durationMs: 2500,
    title: '秘密入札 一斉開票',
    subtitle: `${seatName(s, bestSeat)} が ${formatG(bestBid)} で落札${tiedCount > 1 ? '（同額優先適用）' : ''}`,
    cards,
    auctioneerSeat: auction.auctioneerSeat,
    winnerSeat: bestSeat,
    winningBid: bestBid,
    bids: bidsSummary,
  });

  settleAuction(s, bestSeat, bestBid, events, cues);
}

export function applyAction(inputState: AuthoritativeGameState, action: GameAction): EngineResult {
  const s = cloneState(inputState);
  const events: PresentationEvent[] = [];
  const cues: Array<{ seatIndex: number; cue: PersonalCueEvent }> = [];

  const fail = (error: string): EngineResult => ({ state: inputState, events: [], cues: [], error });

  switch (action.type) {
    case 'CLAIM_SEAT': {
      if (s.phase !== 'LOBBY') return fail('試合開始後は新規の座席参加はできません（PIN再参加を利用してください）');
      const seat = s.players[action.seatIndex];
      if (!seat) return fail('無効な座席です');
      if (seat.occupied) return fail('その席はすでに選ばれています');
      seat.occupied = true;
      seat.displayName = action.displayName.trim();
      seat.isBot = false;
      seat.botPersona = null;
      seat.connected = true;
      refreshStatusAndWaiting(s);
      return { state: s, events, cues };
    }

    case 'RELEASE_SEAT': {
      if (s.phase !== 'LOBBY') return fail('試合中は座席を解放できません');
      const seat = s.players[action.seatIndex];
      if (!seat || !seat.occupied || seat.isBot) return fail('解放できる座席がありません');
      s.players[action.seatIndex] = createEmptyPlayer(action.seatIndex);
      refreshStatusAndWaiting(s);
      return { state: s, events, cues };
    }

    case 'ADD_BOT': {
      if (s.phase !== 'LOBBY') return fail('ロビー中のみAIを追加できます');
      const targetIdx =
        action.seatIndex !== undefined
          ? action.seatIndex
          : s.players.findIndex((p) => !p.occupied);
      if (targetIdx < 0 || targetIdx >= MAX_SEATS) return fail('空いている席がありません');
      const slot = s.players[targetIdx]!;
      if (slot.occupied) return fail('その席はすでに埋まっています');
      const persona: BotPersona =
        action.persona ?? BOT_PERSONAS[targetIdx % BOT_PERSONAS.length]!.id;
      slot.occupied = true;
      slot.isBot = true;
      slot.botPersona = persona;
      slot.connected = true;
      slot.displayName = BOT_NAMES[targetIdx] ?? `AI${targetIdx + 1}`;
      refreshStatusAndWaiting(s);
      return { state: s, events, cues };
    }

    case 'REMOVE_BOT': {
      if (s.phase !== 'LOBBY') return fail('ロビー中のみAIを削除できます');
      const slot = s.players[action.seatIndex];
      if (!slot || !slot.isBot) return fail('その席はAIではありません');
      s.players[action.seatIndex] = createEmptyPlayer(action.seatIndex);
      refreshStatusAndWaiting(s);
      return { state: s, events, cues };
    }

    case 'FILL_BOTS': {
      if (s.phase !== 'LOBBY') return fail('ロビー中のみAIを補充できます');
      const target = Math.max(MIN_PLAYERS, Math.min(MAX_SEATS, action.targetCount ?? 4));
      let occupiedCount = s.players.filter((p) => p.occupied).length;
      for (let i = 0; i < MAX_SEATS && occupiedCount < target; i++) {
        if (!s.players[i]!.occupied) {
          const persona = BOT_PERSONAS[i % BOT_PERSONAS.length]!.id;
          s.players[i] = {
            ...createEmptyPlayer(i),
            occupied: true,
            isBot: true,
            botPersona: persona,
            connected: true,
            displayName: BOT_NAMES[i] ?? `AI${i + 1}`,
          };
          occupiedCount++;
        }
      }
      refreshStatusAndWaiting(s);
      return { state: s, events, cues };
    }

    case 'CONFIGURE': {
      if (action.turnTimerSeconds !== undefined) {
        s.config.turnTimerSeconds = action.turnTimerSeconds;
      }
      if (action.openGavelSeconds !== undefined) {
        s.config.openGavelSeconds = action.openGavelSeconds;
      }
      return { state: s, events, cues };
    }

    case 'OPEN_BRIEFING': {
      if (s.phase === 'LOBBY') {
        s.phase = 'BRIEFING';
        s.demoStep = 0;
        refreshStatusAndWaiting(s);
      }
      return { state: s, events, cues };
    }

    case 'SET_DEMO_STEP': {
      s.demoStep = Math.max(0, Math.min(6, action.step));
      return { state: s, events, cues };
    }

    case 'FINISH_BRIEFING': {
      if (s.phase !== 'BRIEFING') return { state: s, events, cues };
      const occupiedCount = s.players.filter((p) => p.occupied).length;
      if (occupiedCount < MIN_PLAYERS) {
        s.phase = 'LOBBY';
        refreshStatusAndWaiting(s);
        return { state: s, events, cues };
      }
      const err = launchMatchFromLobby(s, events, true);
      if (err) return fail(err);
      return { state: s, events, cues };
    }

    case 'START_MATCH': {
      if (s.phase !== 'LOBBY' && s.phase !== 'BRIEFING') return fail('すでに試合が始まっています');
      const err = launchMatchFromLobby(s, events, Boolean(action.skipBriefing));
      if (err) return fail(err);
      return { state: s, events, cues };
    }

    case 'COMPLETE_ROLL': {
      if (s.phase !== 'TURN_ORDER_ROLL') return { state: s, events, cues };
      s.phase = 'PATRON_SELECT';
      refreshStatusAndWaiting(s);
      for (const seat of s.turnOrder) {
        cues.push({
          seatIndex: seat,
          cue: {
            id: nextId(s, 'cue'),
            kind: 'actionRequired',
            message: '秘密のパトロン方針を1つ選んでください',
          },
        });
      }
      return { state: s, events, cues };
    }

    case 'RETURN_HOME': {
      resetMatchFieldsForLobby(s, true);
      return { state: s, events, cues };
    }

    case 'REMATCH': {
      resetMatchFieldsForLobby(s, true);
      const err = launchMatchFromLobby(s, events, true);
      if (err) return fail(err);
      return { state: s, events, cues };
    }

    case 'CHOOSE_PATRON': {
      if (s.phase !== 'PATRON_SELECT') return fail('現在はパトロン方針の選択フェーズではありません');
      const p = s.players[action.seatIndex];
      if (!p || !p.occupied) return fail('無効な座席です');
      if (p.secretPatron !== null) return fail('すでに方針を選択済みです');
      if (!p.patronCandidates.includes(action.patronId)) {
        return fail('候補に含まれていない方針です');
      }
      p.secretPatron = action.patronId;

      const allChosen = s.turnOrder.every((seat) => s.players[seat]?.secretPatron !== null);
      if (allChosen) {
        s.phase = 'TURN_PLAY_CARD';
        s.activeTurnSeat = s.turnOrder[0] ?? null;
        addHistory(s, 'system', '全員の方針が決定！シーズン1を開始します', null);
        if (s.activeTurnSeat !== null) {
          cues.push({
            seatIndex: s.activeTurnSeat,
            cue: {
              id: nextId(s, 'cue'),
              kind: 'turnArrive',
              message: 'シーズン1の最初の出品番です',
            },
          });
        }
      }
      refreshStatusAndWaiting(s);
      return { state: s, events, cues };
    }

    case 'PLAY_CARD': {
      if (s.phase !== 'TURN_PLAY_CARD') return fail('現在は出品のタイミングではありません');
      if (s.activeTurnSeat !== action.seatIndex) return fail('あなたの出品番ではありません');
      const p = s.players[action.seatIndex];
      if (!p) return fail('無効な座席です');
      const cardIdx = p.hand.findIndex((c) => c.id === action.cardId);
      if (cardIdx === -1) return fail('そのカードは手札にありません');

      const [card] = p.hand.splice(cardIdx, 1);
      if (!card) return fail('カードを取得できませんでした');

      s.seasonArtistCounts[card.artistId] += 1;
      s.seasonCardsPlayed.push({
        artistId: card.artistId,
        cardId: card.id,
        auctionType: card.auctionType,
        seatIndex: action.seatIndex,
      });
      setHighlight(s, card.artistId, action.seatIndex, 'play');

      const newCount = s.seasonArtistCounts[card.artistId];
      const artistName = ARTISTS[card.artistId].shortName;

      // 5th Card Rule: immediately ends the season without auctioning this 5th card
      if (newCount >= SEASON_END_CARD_COUNT) {
        addHistory(s, 'season', `${seatName(s, action.seatIndex)} が ${artistName} の5枚目を出品 → シーズン即終了`, action.seatIndex);
        resolveSeasonEnd(
          s,
          `${artistName}の5枚目が出品されました（5枚目は競売なし）`,
          action.seatIndex,
          events,
          cues
        );
        return { state: s, events, cues };
      }

      if (card.auctionType === 'DOUBLE') {
        const offerOrder = clockwiseOrderFrom(s.turnOrder, action.seatIndex, true);
        s.auction = {
          primaryCard: card,
          secondCard: null,
          auctionType: 'DOUBLE',
          originalAuctioneerSeat: action.seatIndex,
          auctioneerSeat: action.seatIndex,
          doubleOfferOrder: offerOrder,
          doubleOfferCursor: 0,
          currentBid: 0,
          leaderSeat: null,
          passedSeats: [],
          bidOrder: [],
          bidCursor: 0,
          openGavelDeadlineMs: null,
          sealedBids: {},
          sealedSubmittedSeats: [],
          fixedPrice: null,
          offerOrder: [],
          offerCursor: 0,
        };
        s.phase = 'DOUBLE_OFFER';
        addHistory(s, 'double', `${seatName(s, action.seatIndex)} が ${artistName} のダブル出品を開始`, action.seatIndex);
        refreshStatusAndWaiting(s);
        cues.push({
          seatIndex: action.seatIndex,
          cue: {
            id: nextId(s, 'cue'),
            kind: 'actionRequired',
            message: `ダブル出品：同じ${artistName}の通常カードを重ねますか？`,
          },
        });
        return { state: s, events, cues };
      }

      const typeLabel = AUCTION_TYPES[card.auctionType].label;
      addHistory(s, 'card', `${seatName(s, action.seatIndex)} が ${artistName}（${typeLabel}）を出品`, action.seatIndex);
      const auction: AuctionState = {
        primaryCard: card,
        secondCard: null,
        auctionType: card.auctionType,
        originalAuctioneerSeat: action.seatIndex,
        auctioneerSeat: action.seatIndex,
        doubleOfferOrder: [],
        doubleOfferCursor: 0,
        currentBid: 0,
        leaderSeat: null,
        passedSeats: [],
        bidOrder: [],
        bidCursor: 0,
        openGavelDeadlineMs: null,
        sealedBids: {},
        sealedSubmittedSeats: [],
        fixedPrice: null,
        offerOrder: [],
        offerCursor: 0,
      };
      startAuctionForLot(s, auction, events, cues);
      return { state: s, events, cues };
    }

    case 'OFFER_DOUBLE_SECOND': {
      if (s.phase !== 'DOUBLE_OFFER' || !s.auction) return fail('現在はダブル出品の相乗り受付中ではありません');
      const responder = getCurrentResponderSeat(s);
      if (responder !== action.seatIndex) return fail('あなたの相乗り判断番ではありません');
      const p = s.players[action.seatIndex];
      if (!p) return fail('無効な座席です');

      const artistId = s.auction.primaryCard.artistId;
      const cardIdx = p.hand.findIndex((c) => c.id === action.cardId);
      if (cardIdx === -1) return fail('そのカードは手札にありません');
      const card = p.hand[cardIdx]!;
      if (card.artistId !== artistId) {
        return fail(`${ARTISTS[artistId].shortName}のカードのみ重ねられます`);
      }
      if (card.auctionType === 'DOUBLE') {
        return fail('ダブル出品カードに別のダブル出品は重ねられません');
      }

      p.hand.splice(cardIdx, 1);
      s.seasonArtistCounts[artistId] += 1;
      s.seasonCardsPlayed.push({
        artistId,
        cardId: card.id,
        auctionType: card.auctionType,
        seatIndex: action.seatIndex,
      });
      setHighlight(s, artistId, action.seatIndex, 'play');

      const artistName = ARTISTS[artistId].shortName;
      const newCount = s.seasonArtistCounts[artistId];

      // 5th Card Rule triggered by the 2nd card of a DOUBLE lot: neither card is auctioned!
      if (newCount >= SEASON_END_CARD_COUNT) {
        addHistory(
          s,
          'season',
          `${seatName(s, action.seatIndex)} が ${artistName} の2枚目（通算5枚目）を出してシーズン即終了`,
          action.seatIndex
        );
        resolveSeasonEnd(
          s,
          `${artistName}の5枚目がダブルの2枚目として出され即終了（2枚とも競売なし）`,
          action.seatIndex,
          events,
          cues
        );
        return { state: s, events, cues };
      }

      const takeover = action.seatIndex !== s.auction.originalAuctioneerSeat;
      s.auction.secondCard = card;
      s.auction.auctioneerSeat = action.seatIndex;
      s.auction.auctionType = card.auctionType;
      addHistory(
        s,
        'double',
        `${seatName(s, action.seatIndex)} が ${artistName} の2枚目を重ねて ${AUCTION_TYPES[card.auctionType].label}（2枚組）${takeover ? '／主催権移動' : ''}`,
        action.seatIndex
      );
      startAuctionForLot(s, s.auction, events, cues);
      return { state: s, events, cues };
    }

    case 'DECLINE_DOUBLE_SECOND': {
      if (s.phase !== 'DOUBLE_OFFER' || !s.auction) return fail('現在はダブル出品の相乗り受付中ではありません');
      const responder = getCurrentResponderSeat(s);
      if (responder !== action.seatIndex) return fail('あなたの相乗り判断番ではありません');

      s.auction.doubleOfferCursor += 1;
      const nextResponder = getCurrentResponderSeat(s);
      if (nextResponder === null) {
        // Everyone declined -> original auctioneer receives the single DOUBLE card for 0G
        settleAuction(s, s.auction.originalAuctioneerSeat, 0, events, cues);
        return { state: s, events, cues };
      }

      refreshStatusAndWaiting(s);
      cues.push({
        seatIndex: nextResponder,
        cue: {
          id: nextId(s, 'cue'),
          kind: 'actionRequired',
          message: `ダブル出品：${ARTISTS[s.auction.primaryCard.artistId].shortName}の2枚目を重ねますか？`,
        },
      });
      return { state: s, events, cues };
    }

    case 'BID_OPEN': {
      if (s.phase !== 'AUCTION_OPEN' || !s.auction) return fail('現在は公開競り中ではありません');
      const p = s.players[action.seatIndex];
      if (!p || !p.occupied) return fail('無効な座席です');
      if (action.amount <= s.auction.currentBid) {
        return fail(`現在の最高額（${formatG(s.auction.currentBid)}）より高い金額を入力してください`);
      }
      if (action.amount > p.cash) {
        return fail(`あと${formatG(action.amount - p.cash)}不足しています`);
      }

      s.auction.currentBid = action.amount;
      s.auction.leaderSeat = action.seatIndex;
      // Reset passedSeats, auto-passing only those who strictly cannot outbid this amount
      s.auction.passedSeats = s.turnOrder.filter(
        (seat) => seat !== action.seatIndex && (s.players[seat]?.cash ?? 0) <= action.amount
      );
      setHighlight(s, s.auction.primaryCard.artistId, action.seatIndex, 'bid');
      addHistory(s, 'bid', `${seatName(s, action.seatIndex)} が ${formatG(action.amount)} で入札`, action.seatIndex);

      if (getEligibleOpenSeats(s).length === 0) {
        settleAuction(s, action.seatIndex, action.amount, events, cues);
        return { state: s, events, cues };
      }

      refreshStatusAndWaiting(s);
      return { state: s, events, cues };
    }

    case 'PASS_OPEN': {
      if (s.phase !== 'AUCTION_OPEN' || !s.auction) return fail('現在は公開競り中ではありません');
      if (s.auction.leaderSeat === action.seatIndex) {
        return fail('現在あなたが最高額の入札者です（パスできません）');
      }
      if (!s.auction.passedSeats.includes(action.seatIndex)) {
        s.auction.passedSeats.push(action.seatIndex);
      }

      if (getEligibleOpenSeats(s).length === 0) {
        const winner = s.auction.leaderSeat ?? s.auction.auctioneerSeat;
        const price = s.auction.leaderSeat !== null ? s.auction.currentBid : 0;
        settleAuction(s, winner, price, events, cues);
        return { state: s, events, cues };
      }

      refreshStatusAndWaiting(s);
      return { state: s, events, cues };
    }

    case 'CLOSE_OPEN_GAVEL': {
      if (s.phase !== 'AUCTION_OPEN' || !s.auction) return { state: s, events, cues };
      const winner = s.auction.leaderSeat ?? s.auction.auctioneerSeat;
      const price = s.auction.leaderSeat !== null ? s.auction.currentBid : 0;
      settleAuction(s, winner, price, events, cues);
      return { state: s, events, cues };
    }

    case 'BID_ONCE': {
      if (s.phase !== 'AUCTION_ONCE_AROUND' || !s.auction) return fail('現在は一巡競り中ではありません');
      const responder = getCurrentResponderSeat(s);
      if (responder !== action.seatIndex) return fail('あなたの入札番ではありません');
      const p = s.players[action.seatIndex]!;
      if (action.amount <= s.auction.currentBid) {
        return fail(`現在の最高額（${formatG(s.auction.currentBid)}）より高い金額が必要です`);
      }
      if (action.amount > p.cash) {
        return fail(`あと${formatG(action.amount - p.cash)}不足しています`);
      }

      s.auction.currentBid = action.amount;
      s.auction.leaderSeat = action.seatIndex;
      addHistory(s, 'bid', `${seatName(s, action.seatIndex)} が一巡競りで ${formatG(action.amount)}`, action.seatIndex);
      s.auction.bidCursor += 1;

      const nextResponder = getCurrentResponderSeat(s);
      if (nextResponder === null) {
        settleAuction(s, s.auction.leaderSeat, s.auction.currentBid, events, cues);
        return { state: s, events, cues };
      }
      refreshStatusAndWaiting(s);
      cues.push({
        seatIndex: nextResponder,
        cue: {
          id: nextId(s, 'cue'),
          kind: 'turnArrive',
          message: `一巡競り：現在 ${formatG(s.auction.currentBid)} — あなたの番です`,
        },
      });
      return { state: s, events, cues };
    }

    case 'PASS_ONCE': {
      if (s.phase !== 'AUCTION_ONCE_AROUND' || !s.auction) return fail('現在は一巡競り中ではありません');
      const responder = getCurrentResponderSeat(s);
      if (responder !== action.seatIndex) return fail('あなたの入札番ではありません');
      s.auction.bidCursor += 1;

      const nextResponder = getCurrentResponderSeat(s);
      if (nextResponder === null) {
        const winner = s.auction.leaderSeat ?? s.auction.auctioneerSeat;
        const price = s.auction.leaderSeat !== null ? s.auction.currentBid : 0;
        settleAuction(s, winner, price, events, cues);
        return { state: s, events, cues };
      }
      refreshStatusAndWaiting(s);
      cues.push({
        seatIndex: nextResponder,
        cue: {
          id: nextId(s, 'cue'),
          kind: 'turnArrive',
          message: `一巡競り：現在 ${formatG(s.auction.currentBid)} — あなたの番です`,
        },
      });
      return { state: s, events, cues };
    }

    case 'SUBMIT_SEALED_BID': {
      if (s.phase !== 'AUCTION_SEALED' || !s.auction) return fail('現在は秘密入札中ではありません');
      const p = s.players[action.seatIndex];
      if (!p || !p.occupied) return fail('無効な座席です');
      if (s.auction.sealedSubmittedSeats.includes(action.seatIndex)) {
        return fail('すでに秘密入札を送信済みです');
      }
      if (action.amount < 0 || action.amount > p.cash) {
        return fail(`所持金（${formatG(p.cash)}）以下で入力してください`);
      }

      s.auction.sealedBids[action.seatIndex] = action.amount;
      s.auction.sealedSubmittedSeats.push(action.seatIndex);

      if (s.auction.sealedSubmittedSeats.length >= s.turnOrder.length) {
        finalizeSealedAuction(s, events, cues);
        return { state: s, events, cues };
      }

      refreshStatusAndWaiting(s);
      return { state: s, events, cues };
    }

    case 'SET_FIXED_PRICE': {
      if (s.phase !== 'AUCTION_FIXED_SET' || !s.auction) return fail('現在は指値設定中ではありません');
      if (s.auction.auctioneerSeat !== action.seatIndex) return fail('主催者のみ定価を設定できます');
      const p = s.players[action.seatIndex]!;
      if (action.price < 0 || action.price > p.cash) {
        return fail(`自己買取できる金額（0〜${formatG(p.cash)}）で設定してください`);
      }

      s.auction.fixedPrice = action.price;
      s.phase = 'AUCTION_FIXED_OFFER';
      addHistory(s, 'bid', `${seatName(s, action.seatIndex)} が指値 ${formatG(action.price)} を提示`, action.seatIndex);
      refreshStatusAndWaiting(s);
      const nextResponder = getCurrentResponderSeat(s);
      if (nextResponder !== null) {
        cues.push({
          seatIndex: nextResponder,
          cue: {
            id: nextId(s, 'cue'),
            kind: 'turnArrive',
            message: `指値販売 ${formatG(action.price)} — 買いますか？`,
          },
        });
      }
      return { state: s, events, cues };
    }

    case 'RESPOND_FIXED_PRICE': {
      if (s.phase !== 'AUCTION_FIXED_OFFER' || !s.auction) return fail('現在は指値購入の受付中ではありません');
      const responder = getCurrentResponderSeat(s);
      if (responder !== action.seatIndex) return fail('あなたの判断番ではありません');
      const price = s.auction.fixedPrice ?? 0;
      const p = s.players[action.seatIndex]!;

      if (action.accept) {
        if (p.cash < price) {
          return fail(`あと${formatG(price - p.cash)}不足しています`);
        }
        settleAuction(s, action.seatIndex, price, events, cues);
        return { state: s, events, cues };
      }

      s.auction.offerCursor += 1;
      const nextResponder = getCurrentResponderSeat(s);
      if (nextResponder === null) {
        // Nobody bought -> auctioneer pays bank their own fixed price
        settleAuction(s, s.auction.auctioneerSeat, price, events, cues);
        return { state: s, events, cues };
      }

      refreshStatusAndWaiting(s);
      cues.push({
        seatIndex: nextResponder,
        cue: {
          id: nextId(s, 'cue'),
          kind: 'turnArrive',
          message: `指値販売 ${formatG(price)} — 買いますか？`,
        },
      });
      return { state: s, events, cues };
    }
  }
}

function toPublicPlayers(s: AuthoritativeGameState, pins?: Record<number, string>): PublicPlayerSummary[] {
  return s.players.map((p) => {
    const byArtist = emptyArtistCounts();
    for (const c of p.seasonPurchases) {
      byArtist[c.artistId] += 1;
    }
    return {
      seatIndex: p.seatIndex,
      occupied: p.occupied,
      displayName: p.displayName,
      isBot: p.isBot,
      botPersona: p.botPersona,
      connected: p.connected,
      handCount: p.hand.length,
      totalPaintingsWon: p.totalPaintingsWon,
      seasonPurchaseCount: p.seasonPurchases.length,
      seasonPurchasesByArtist: byArtist,
      wonByArtist: { ...p.wonByArtist },
      ...(pins && p.occupied && !p.isBot && pins[p.seatIndex] ? { pin: pins[p.seatIndex] } : {}),
    };
  });
}

function toPublicAuction(s: AuthoritativeGameState): PublicAuctionView | null {
  const a = s.auction;
  if (!a) return null;
  return {
    primaryCard: a.primaryCard,
    secondCard: a.secondCard,
    auctionType: a.auctionType,
    originalAuctioneerSeat: a.originalAuctioneerSeat,
    auctioneerSeat: a.auctioneerSeat,
    currentResponderSeat: getCurrentResponderSeat(s),
    currentBid: a.currentBid,
    leaderSeat: a.leaderSeat,
    passedSeats: [...a.passedSeats],
    openGavelDeadlineMs: a.openGavelDeadlineMs,
    sealedSubmittedSeats: [...a.sealedSubmittedSeats],
    fixedPrice: a.fixedPrice,
  };
}

/**
 * TV view projection: strictly strips all private player hands, cash, secret patron policies,
 * deck order, unrevealed sealed bids, and netWorthHistory prior to FINALE.
 */
export function toHostView(
  s: AuthoritativeGameState,
  reclaimPins: Record<number, string>,
  activePresentation: PresentationEvent | null,
  network: NetworkView
): HostGameView {
  return {
    phase: s.phase,
    seasonIndex: s.seasonIndex,
    config: { ...s.config },
    players: toPublicPlayers(s, reclaimPins),
    turnOrder: [...s.turnOrder],
    activeTurnSeat: s.activeTurnSeat,
    seasonArtistCounts: { ...s.seasonArtistCounts },
    artistSeasonValues: s.artistSeasonValues.map((row) => ({ ...row })),
    seasonCardsPlayed: s.seasonCardsPlayed.map((c) => ({ ...c })),
    auction: toPublicAuction(s),
    seasonSettlements: s.seasonSettlements.map((rec) => structuredClone(rec)),
    netWorthHistory: s.phase === 'FINALE' ? s.netWorthHistory.map((n) => structuredClone(n)) : [],
    finale: s.finale ? structuredClone(s.finale) : null,
    demoStep: s.demoStep,
    history: s.history.slice(0, 8).map((h) => ({ ...h })),
    highlight: { ...s.highlight },
    statusText: s.statusText,
    waitingSeatIndices: [...s.waitingSeatIndices],
    turnDeadlineMs: s.turnDeadlineMs,
    activePresentation: activePresentation ? structuredClone(activePresentation) : null,
    network,
  };
}

/**
 * Phone view projection: exposes ONLY this seat's secret hand, cash, patron, and sealed bid.
 */
export function toClientView(
  s: AuthoritativeGameState,
  seatIndex: number | null,
  waitingForTv: boolean,
  activePresentation: PresentationEvent | null,
  cue: PersonalCueEvent | null
): ClientGameView {
  const me = seatIndex !== null ? s.players[seatIndex] : undefined;
  const mySealedBid =
    seatIndex !== null && s.auction && s.auction.sealedSubmittedSeats.includes(seatIndex)
      ? (s.auction.sealedBids[seatIndex] ?? 0)
      : null;

  return {
    phase: s.phase,
    seasonIndex: s.seasonIndex,
    config: { ...s.config },
    mySeatIndex: seatIndex,
    players: toPublicPlayers(s),
    turnOrder: [...s.turnOrder],
    activeTurnSeat: s.activeTurnSeat,
    seasonArtistCounts: { ...s.seasonArtistCounts },
    artistSeasonValues: s.artistSeasonValues.map((row) => ({ ...row })),
    auction: toPublicAuction(s),
    seasonSettlements: s.seasonSettlements.map((rec) => structuredClone(rec)),
    netWorthHistory: s.phase === 'FINALE' ? s.netWorthHistory.map((n) => structuredClone(n)) : [],
    finale: s.finale ? structuredClone(s.finale) : null,
    history: s.history.slice(0, 6).map((h) => ({ ...h })),
    highlight: { ...s.highlight },
    statusText: s.statusText,
    waitingSeatIndices: [...s.waitingSeatIndices],
    turnDeadlineMs: s.turnDeadlineMs,
    myHand: me ? me.hand.map((c) => ({ ...c })) : [],
    myCash: me ? me.cash : 0,
    myPatron: me ? me.secretPatron : null,
    myPatronCandidates: me ? [...me.patronCandidates] : [],
    mySealedBid,
    mySeasonPurchases: me ? me.seasonPurchases.map((c) => ({ ...c })) : [],
    waitingForTv,
    activePresentationKind: activePresentation ? activePresentation.kind : null,
    cue,
  };
}

export function describePatronShort(id: PatronPolicyId): string {
  return PATRON_POLICIES[id].name;
}
