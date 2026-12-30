import {
  CHAIN_IDS,
  CHAINS,
  HAND_SIZE,
  INITIAL_BASE_CASH,
  MAX_BUY_PER_TURN,
  MAX_HISTORY_ENTRIES,
  MAX_SHARES_PER_CHAIN,
  SAFE_CHAIN_SIZE,
  SECRET_GOALS,
  SECRET_GOAL_IDS,
  SEAT_DEFS,
  SUBSIDY_CASH,
  TOTAL_TILES,
  TURN_ORDER_CASH_STEP,
  formatMoney,
  formatTileLabel,
  getChainFinancials,
  type BotPersonality,
  type ChainId,
  type SecretGoalId,
  type TileId,
} from '../shared/constants';
import type {
  AuthoritativeGameState,
  BonusLineItem,
  CellValue,
  ChainState,
  EngineResult,
  FinalePlayerBreakdown,
  FinaleSummary,
  GameAction,
  HistoryEntry,
  NetWorthSnapshot,
  PendingMergerState,
  PersonalCueEvent,
  PlayerState,
  StagedPresentationEvent,
  StockLineItem,
} from '../shared/types';
import {
  calculateShareholderPayouts,
  canDeclareEndGame,
  classifyTilePlacement,
  estimatePlayerNetWorth,
  getActiveChains,
  getInactiveChains,
  getShareholderRanks,
} from './board';
import { shuffle } from './prng';

function emptyShares(): Record<ChainId, number> {
  return {
    todai: 0,
    fusha: 0,
    hansen: 0,
    onsen: 0,
    shinrin: 0,
    okan: 0,
    tenmon: 0,
  };
}

function createInitialChains(): Record<ChainId, ChainState> {
  return Object.fromEntries(
    CHAIN_IDS.map((id) => [
      id,
      {
        id,
        active: false,
        size: 0,
        bankShares: MAX_SHARES_PER_CHAIN,
        hqTileId: null,
      } satisfies ChainState,
    ])
  ) as Record<ChainId, ChainState>;
}

export function createLobbyState(seed: number, turnTimerSeconds = 60): AuthoritativeGameState {
  return {
    version: 1,
    phase: 'LOBBY',
    rngState: seed >>> 0,
    config: { turnTimerSeconds },
    board: Array<CellValue>(TOTAL_TILES).fill('EMPTY'),
    tileBag: [],
    chains: createInitialChains(),
    players: {},
    seatOrderJoined: [],
    turnOrder: [],
    turnCursor: 0,
    turnNumber: 0,
    consecutiveBlockedTurns: 0,
    pendingFound: null,
    pendingMerger: null,
    lastMovedTileId: null,
    lastMovedChainId: null,
    lastMovedBySeat: null,
    history: [],
    netWorthHistory: [],
    finale: null,
    turnDeadlineMs: null,
    demoStepIndex: 0,
  };
}

export function addSeatToLobby(
  state: AuthoritativeGameState,
  seatIndex: number,
  displayName: string,
  isBot: boolean,
  botPersonality: BotPersonality | null
): AuthoritativeGameState {
  if (state.phase !== 'LOBBY' || state.players[seatIndex]) return state;
  const player: PlayerState = {
    seatIndex,
    displayName,
    isBot,
    botPersonality,
    connected: true,
    cash: INITIAL_BASE_CASH,
    shares: emptyShares(),
    hand: [],
    goalCandidates: [],
    secretGoal: null,
    mergersTriggered: 0,
  };
  return {
    ...state,
    version: state.version + 1,
    players: { ...state.players, [seatIndex]: player },
    seatOrderJoined: [...state.seatOrderJoined, seatIndex].sort((a, b) => a - b),
  };
}

export function removeSeatFromLobby(
  state: AuthoritativeGameState,
  seatIndex: number
): AuthoritativeGameState {
  if (state.phase !== 'LOBBY' || !state.players[seatIndex]) return state;
  const nextPlayers = { ...state.players };
  delete nextPlayers[seatIndex];
  return {
    ...state,
    version: state.version + 1,
    players: nextPlayers,
    seatOrderJoined: state.seatOrderJoined.filter((s) => s !== seatIndex),
  };
}

function cloneState(state: AuthoritativeGameState): AuthoritativeGameState {
  return {
    ...state,
    config: { ...state.config },
    board: [...state.board],
    tileBag: [...state.tileBag],
    chains: Object.fromEntries(
      CHAIN_IDS.map((id) => [id, { ...state.chains[id] }])
    ) as Record<ChainId, ChainState>,
    players: Object.fromEntries(
      Object.entries(state.players).map(([k, p]) => [
        Number(k),
        {
          ...p,
          shares: { ...p.shares },
          hand: [...p.hand],
          goalCandidates: [...p.goalCandidates],
        },
      ])
    ),
    seatOrderJoined: [...state.seatOrderJoined],
    turnOrder: [...state.turnOrder],
    pendingFound: state.pendingFound
      ? {
          ...state.pendingFound,
          connectedTiles: [...state.pendingFound.connectedTiles],
          availableChains: [...state.pendingFound.availableChains],
        }
      : null,
    pendingMerger: state.pendingMerger
      ? {
          ...state.pendingMerger,
          connectedUnincorporated: [...state.pendingMerger.connectedUnincorporated],
          adjacentChains: [...state.pendingMerger.adjacentChains],
          survivorCandidates: [...state.pendingMerger.survivorCandidates],
          absorbedQueue: [...state.pendingMerger.absorbedQueue],
          currentPayouts: state.pendingMerger.currentPayouts.map((x) => ({ ...x })),
          disposeQueue: [...state.pendingMerger.disposeQueue],
        }
      : null,
    history: [...state.history],
    netWorthHistory: state.netWorthHistory.map((s) => ({ turn: s.turn, values: { ...s.values } })),
    finale: state.finale,
  };
}

function pushHistory(
  state: AuthoritativeGameState,
  entry: Omit<HistoryEntry, 'id' | 'turn'>
): void {
  const next: HistoryEntry = {
    ...entry,
    id: `h-${state.version}-${state.history.length}-${state.turnNumber}`,
    turn: state.turnNumber,
  };
  state.history = [...state.history.slice(-(MAX_HISTORY_ENTRIES - 1)), next];
}

function playerLabel(state: AuthoritativeGameState, seatIndex: number): string {
  const seat = SEAT_DEFS[seatIndex];
  const p = state.players[seatIndex];
  if (!seat) return p?.displayName ?? `席${seatIndex + 1}`;
  return p ? `${seat.symbol}${p.displayName}` : seat.name;
}

function recordNetWorthSnapshot(state: AuthoritativeGameState): void {
  const values: Record<number, number> = {};
  for (const seat of state.turnOrder) {
    const p = state.players[seat];
    if (p) {
      values[seat] = estimatePlayerNetWorth(p, state.chains, state.players);
    }
  }
  const snap: NetWorthSnapshot = { turn: state.turnNumber, values };
  if (state.netWorthHistory.length > 0 && state.netWorthHistory[state.netWorthHistory.length - 1]!.turn === state.turnNumber) {
    state.netWorthHistory[state.netWorthHistory.length - 1] = snap;
  } else {
    state.netWorthHistory.push(snap);
  }
}

function getActiveSeat(state: AuthoritativeGameState): number | null {
  if (state.turnOrder.length === 0) return null;
  return state.turnOrder[state.turnCursor] ?? null;
}

export function getDecisionSeatIndex(state: AuthoritativeGameState): number | null {
  if (state.phase === 'MERGER_DISPOSE_SHARES') {
    return state.pendingMerger?.currentDisposeSeat ?? null;
  }
  if (
    state.phase === 'PLACE_TILE' ||
    state.phase === 'CHOOSE_FOUND_CHAIN' ||
    state.phase === 'MERGER_CHOOSE_SURVIVOR' ||
    state.phase === 'BUY_STOCKS'
  ) {
    return getActiveSeat(state);
  }
  return null;
}

function drawHandToLimit(state: AuthoritativeGameState, seatIndex: number): void {
  const player = state.players[seatIndex];
  if (!player) return;

  // Discard permanently dead tiles first (never playable again)
  const kept: TileId[] = [];
  for (const tileId of player.hand) {
    const cls = classifyTilePlacement(state.board, state.chains, tileId);
    if (cls.permanentDead) {
      continue;
    }
    kept.push(tileId);
  }
  player.hand = kept;

  while (player.hand.length < HAND_SIZE && state.tileBag.length > 0) {
    const drawn = state.tileBag.pop()!;
    const cls = classifyTilePlacement(state.board, state.chains, drawn);
    if (cls.permanentDead) {
      continue; // auto-discard dead draw
    }
    player.hand.push(drawn);
  }
  player.hand.sort((a, b) => a - b);
}

function evaluateSecretGoal(
  goalId: SecretGoalId | null,
  player: PlayerState,
  chains: Record<ChainId, ChainState>,
  players: Record<number, PlayerState>,
  cashBeforeFinale: number
): { achieved: boolean; bonus: number; reason: string } {
  if (!goalId) {
    return { achieved: false, bonus: 0, reason: '未設定' };
  }
  const def = SECRET_GOALS[goalId];
  const active = getActiveChains(chains);

  switch (goalId) {
    case 'diversified': {
      const count = active.filter((id) => (player.shares[id] ?? 0) >= 2).length;
      const achieved = count >= 3;
      return {
        achieved,
        bonus: achieved ? def.bonus : 0,
        reason: `存続ホテル2株以上: ${count}/3社`,
      };
    }
    case 'safe_leader': {
      const safeChains = active.filter((id) => chains[id].size >= SAFE_CHAIN_SIZE);
      const achieved = safeChains.some((id) =>
        getShareholderRanks(id, players).leaders.includes(player.seatIndex)
      );
      return {
        achieved,
        bonus: achieved ? def.bonus : 0,
        reason: achieved ? '安全圏ホテルで筆頭株主を達成' : '安全圏ホテルの筆頭株主なし',
      };
    }
    case 'budget_builder': {
      const todaiOk = chains.todai.active && player.shares.todai >= 6;
      const fushaOk = chains.fusha.active && player.shares.fusha >= 6;
      const best = Math.max(
        chains.todai.active ? player.shares.todai : 0,
        chains.fusha.active ? player.shares.fusha : 0
      );
      const achieved = todaiOk || fushaOk;
      return {
        achieved,
        bonus: achieved ? def.bonus : 0,
        reason: `存続中の灯台/風車 最大保有: ${best}/6株`,
      };
    }
    case 'luxury_patron': {
      const targets: ChainId[] = ['okan', 'tenmon'];
      const achieved = targets.some((id) => {
        if (!chains[id].active) return false;
        const { leaders, secondPlace } = getShareholderRanks(id, players);
        return leaders.includes(player.seatIndex) || secondPlace.includes(player.seatIndex);
      });
      return {
        achieved,
        bonus: achieved ? def.bonus : 0,
        reason: achieved ? '王冠または天文で1〜2位株主を達成' : '王冠/天文の1〜2位株主なし',
      };
    }
    case 'cash_reserve': {
      const achieved = cashBeforeFinale >= 3500;
      return {
        achieved,
        bonus: achieved ? def.bonus : 0,
        reason: `決算突入時の現金: ${formatMoney(cashBeforeFinale)} / 3,500G`,
      };
    }
    case 'merger_maker': {
      const achieved = player.mergersTriggered >= 2;
      return {
        achieved,
        bonus: achieved ? def.bonus : 0,
        reason: `起こした合併回数: ${player.mergersTriggered}/2回`,
      };
    }
  }
}

export function settleFinale(state: AuthoritativeGameState, endReason: string): FinaleSummary {
  const active = getActiveChains(state.chains);

  const rawRows: FinalePlayerBreakdown[] = state.turnOrder.map((seatIndex, turnOrderIndex) => {
    const player = state.players[seatIndex]!;
    const cashBeforeFinale = player.cash;
    const survivorBonuses: BonusLineItem[] = [];
    let survivorBonusTotal = 0;
    let safeMajorityBonusTotal = 0;
    const stockLiquidation: StockLineItem[] = [];
    let stockLiquidationTotal = 0;
    let liquidatedShareCount = 0;

    for (const chainId of active) {
      const ch = state.chains[chainId];
      const fin = getChainFinancials(chainId, ch.size);
      const payouts = calculateShareholderPayouts(chainId, ch.size, state.players);
      const mine = payouts.find((p) => p.seatIndex === seatIndex);
      if (mine) {
        const rankLabel =
          mine.rank === 1
            ? '1位'
            : mine.rank === 2
              ? '2位'
              : mine.rank === '1位タイ'
                ? '1位タイ'
                : '単独総取り';
        survivorBonuses.push({ chainId, rankLabel, amount: mine.amount });
        survivorBonusTotal += mine.amount;
        if (ch.size >= SAFE_CHAIN_SIZE && mine.rank !== 2) {
          safeMajorityBonusTotal += mine.amount;
        }
      }

      const shares = player.shares[chainId] ?? 0;
      if (shares > 0) {
        const amount = shares * fin.price;
        stockLiquidation.push({ chainId, shares, pricePerShare: fin.price, amount });
        stockLiquidationTotal += amount;
        liquidatedShareCount += shares;
      }
    }

    const goalEval = evaluateSecretGoal(
      player.secretGoal,
      player,
      state.chains,
      state.players,
      cashBeforeFinale
    );

    const totalAssets =
      cashBeforeFinale + survivorBonusTotal + stockLiquidationTotal + goalEval.bonus;

    return {
      seatIndex,
      rank: 1,
      cashBeforeFinale,
      survivorBonuses,
      survivorBonusTotal,
      stockLiquidation,
      stockLiquidationTotal,
      goalId: player.secretGoal,
      goalAchieved: goalEval.achieved,
      goalBonus: goalEval.bonus,
      goalReason: goalEval.reason,
      totalAssets,
      safeMajorityBonusTotal,
      liquidatedShareCount,
      turnOrderIndex,
    };
  });

  rawRows.sort((a, b) => {
    if (b.totalAssets !== a.totalAssets) return b.totalAssets - a.totalAssets;
    if (b.safeMajorityBonusTotal !== a.safeMajorityBonusTotal) {
      return b.safeMajorityBonusTotal - a.safeMajorityBonusTotal;
    }
    if (b.liquidatedShareCount !== a.liquidatedShareCount) {
      return b.liquidatedShareCount - a.liquidatedShareCount;
    }
    return b.turnOrderIndex - a.turnOrderIndex;
  });

  rawRows.forEach((row, idx) => {
    row.rank = idx + 1;
  });

  // Push finale snapshot into netWorthHistory so chart reflects true final assets including secret goal bonus
  const finalValues: Record<number, number> = {};
  for (const r of rawRows) {
    finalValues[r.seatIndex] = r.totalAssets;
  }
  state.netWorthHistory.push({ turn: state.turnNumber + 1, values: finalValues });

  return {
    rankings: rawRows,
    winnerSeats: rawRows.length > 0 ? [rawRows[0]!.seatIndex] : [],
    tieBreakerNote: '同点時: ①安全圏ホテルの筆頭ボーナス合計 ②精算時の総保有株数 ③後の手番順',
    endReason,
  };
}

function enterFinale(
  state: AuthoritativeGameState,
  endReason: string,
  events: StagedPresentationEvent[]
): void {
  state.phase = 'FINALE';
  state.pendingFound = null;
  state.pendingMerger = null;
  state.turnDeadlineMs = null;
  state.finale = settleFinale(state, endReason);
  pushHistory(state, {
    seatIndex: null,
    icon: 'end',
    message: `決算終了（${endReason}）`,
  });
  events.push({
    id: `ev-finale-${state.version}`,
    type: 'FINALE_READY',
    durationMs: 2200,
    endReason,
  });
}

function finalizeMergerIntoBoard(
  state: AuthoritativeGameState,
  pm: PendingMergerState,
  survivingChain: ChainId
): void {
  const absorbedSet = new Set(pm.adjacentChains.filter((id) => id !== survivingChain));
  const newTiles: TileId[] = [pm.tileId, ...pm.connectedUnincorporated];

  for (const t of newTiles) {
    state.board[t] = survivingChain;
  }
  for (let i = 0; i < state.board.length; i++) {
    const val = state.board[i];
    if (val && val !== 'EMPTY' && val !== 'UNINCORPORATED' && absorbedSet.has(val)) {
      state.board[i] = survivingChain;
    }
  }

  let totalAdded = newTiles.length;
  for (const absId of absorbedSet) {
    totalAdded += state.chains[absId].size;
    state.chains[absId].active = false;
    state.chains[absId].size = 0;
    state.chains[absId].hqTileId = null;
  }
  state.chains[survivingChain].size += totalAdded;
  state.chains[survivingChain].active = true;
  if (state.chains[survivingChain].hqTileId === null) {
    state.chains[survivingChain].hqTileId = pm.tileId;
  }

  state.lastMovedChainId = survivingChain;
  state.pendingMerger = null;
  state.phase = 'BUY_STOCKS';
}

function advanceMergerResolution(
  state: AuthoritativeGameState,
  events: StagedPresentationEvent[],
  cues: Array<{ seatIndex: number; cue: PersonalCueEvent }>
): void {
  const pm = state.pendingMerger;
  if (!pm || !pm.survivingChain) return;

  // Continue current absorbed chain if shareholders remain in dispose queue
  if (pm.currentAbsorbed && pm.disposeQueue.length > 0) {
    const nextSeat = pm.disposeQueue.shift()!;
    pm.currentDisposeSeat = nextSeat;
    state.phase = 'MERGER_DISPOSE_SHARES';
    cues.push({
      seatIndex: nextSeat,
      cue: {
        id: `cue-dispose-${state.version}-${nextSeat}-${pm.currentAbsorbed}`,
        kind: 'ACTION_REQUIRED',
        message: `${CHAINS[pm.currentAbsorbed].shortName}株の整理（交換・売却）`,
      },
    });
    return;
  }

  // Move to next absorbed chain in queue
  if (pm.absorbedQueue.length > 0) {
    const nextAbs = pm.absorbedQueue.shift()!;
    const absSize = state.chains[nextAbs].size;
    const absPrice = getChainFinancials(nextAbs, absSize).price;
    const payouts = calculateShareholderPayouts(nextAbs, absSize, state.players);

    for (const payout of payouts) {
      const target = state.players[payout.seatIndex];
      if (target) {
        target.cash += payout.amount;
        cues.push({
          seatIndex: payout.seatIndex,
          cue: {
            id: `cue-bonus-${state.version}-${payout.seatIndex}-${nextAbs}`,
            kind: 'BONUS_RECEIVED',
            message: `${CHAINS[nextAbs].shortName}の株主ボーナス +${formatMoney(payout.amount)}`,
            amount: payout.amount,
          },
        });
      }
    }

    const activeSeat = getActiveSeat(state) ?? 0;
    const orderedSeats: number[] = [];
    for (let i = 0; i < state.turnOrder.length; i++) {
      const s = state.turnOrder[(state.turnCursor + i) % state.turnOrder.length]!;
      if ((state.players[s]?.shares[nextAbs] ?? 0) > 0) {
        orderedSeats.push(s);
      }
    }

    pm.currentAbsorbed = nextAbs;
    pm.currentAbsorbedSize = absSize;
    pm.currentAbsorbedPrice = absPrice;
    pm.currentPayouts = payouts;
    pm.disposeQueue = orderedSeats;

    pushHistory(state, {
      seatIndex: activeSeat,
      icon: 'merge',
      message: `${CHAINS[pm.survivingChain].shortName}が${CHAINS[nextAbs].shortName}（${absSize}区画）を吸収合併`,
      tileId: pm.tileId,
      chainId: pm.survivingChain,
    });

    if (payouts.length > 0) {
      pushHistory(state, {
        seatIndex: payouts[0]!.seatIndex,
        icon: 'bonus',
        message: payouts
          .map((p) => `${SEAT_DEFS[p.seatIndex]?.symbol ?? ''}${formatMoney(p.amount)}`)
          .join(' / '),
        chainId: nextAbs,
      });
    }

    events.push({
      id: `ev-merge-${state.version}-${nextAbs}`,
      type: 'MERGER_STARTED',
      durationMs: 3600,
      seatIndex: activeSeat,
      tileId: pm.tileId,
      survivingChain: pm.survivingChain,
      absorbedChain: nextAbs,
      absorbedSize: absSize,
      absorbedPrice: absPrice,
      payouts,
    });

    if (pm.disposeQueue.length > 0) {
      const firstDispose = pm.disposeQueue.shift()!;
      pm.currentDisposeSeat = firstDispose;
      state.phase = 'MERGER_DISPOSE_SHARES';
      cues.push({
        seatIndex: firstDispose,
        cue: {
          id: `cue-dispose-${state.version}-${firstDispose}-${nextAbs}`,
          kind: 'ACTION_REQUIRED',
          message: `${CHAINS[nextAbs].shortName}株の整理（交換・売却）`,
        },
      });
      return;
    }

    // No players hold shares in this absorbed chain; recurse to next absorbed chain
    pm.currentAbsorbed = null;
    pm.currentDisposeSeat = null;
    advanceMergerResolution(state, events, cues);
    return;
  }

  // All absorbed chains resolved: update board & sizes and enter BUY_STOCKS
  finalizeMergerIntoBoard(state, pm, pm.survivingChain);
}

function advanceToNextTurn(
  state: AuthoritativeGameState,
  events: StagedPresentationEvent[],
  cues: Array<{ seatIndex: number; cue: PersonalCueEvent }>
): void {
  const prevSeat = getActiveSeat(state);
  if (prevSeat !== null) {
    drawHandToLimit(state, prevSeat);

    // Anti-stall city subsidy: after turn 3, prevent zero-cash zero-stock softlock
    const prevPlayer = state.players[prevSeat];
    if (prevPlayer && state.turnNumber >= 3) {
      const totalShares = CHAIN_IDS.reduce((s, id) => s + (prevPlayer.shares[id] ?? 0), 0);
      if (prevPlayer.cash < SUBSIDY_CASH && totalShares === 0) {
        prevPlayer.cash += SUBSIDY_CASH;
        pushHistory(state, {
          seatIndex: prevSeat,
          icon: 'subsidy',
          message: `${playerLabel(state, prevSeat)}に経営支援配当 +${formatMoney(SUBSIDY_CASH)}`,
        });
        cues.push({
          seatIndex: prevSeat,
          cue: {
            id: `cue-subsidy-${state.version}-${prevSeat}`,
            kind: 'SUBSIDY_RECEIVED',
            message: `経営支援配当 +${formatMoney(SUBSIDY_CASH)}`,
            amount: SUBSIDY_CASH,
          },
        });
      }
    }
  }

  recordNetWorthSnapshot(state);

  // Check if nobody has any playable tile left when bag is empty (or everyone blocked)
  const anyPlayableAcrossTable = state.turnOrder.some((s) =>
    (state.players[s]?.hand ?? []).some((t) => classifyTilePlacement(state.board, state.chains, t).playable)
  );
  const canEnd = canDeclareEndGame(state.chains);

  if (state.consecutiveBlockedTurns >= state.turnOrder.length * 2) {
    enterFinale(state, '配置可能なタイルがなくなったため自動決算', events);
    return;
  }
  if (!anyPlayableAcrossTable && state.tileBag.length === 0) {
    enterFinale(state, canEnd ? '終了条件到達・山札切れにより自動決算' : '全プレイヤーの配置可能タイル切れにより自動決算', events);
    return;
  }

  state.turnCursor = (state.turnCursor + 1) % state.turnOrder.length;
  state.turnNumber += 1;
  state.phase = 'PLACE_TILE';

  const nextSeat = getActiveSeat(state);
  if (nextSeat !== null) {
    drawHandToLimit(state, nextSeat);
    cues.push({
      seatIndex: nextSeat,
      cue: {
        id: `cue-turn-${state.version}-${nextSeat}`,
        kind: 'TURN_ARRIVE',
        message: 'あなたの手番です（タイルを1枚配置）',
      },
    });
  }
}

export function applyAction(stateInput: AuthoritativeGameState, action: GameAction): EngineResult {
  const state = cloneState(stateInput);
  const events: StagedPresentationEvent[] = [];
  const cues: Array<{ seatIndex: number; cue: PersonalCueEvent }> = [];

  const fail = (error: string): EngineResult => ({ state: stateInput, events: [], cues: [], error });

  switch (action.type) {
    case 'OPEN_BRIEFING': {
      if (state.phase !== 'LOBBY') return fail('ロビー中のみルール説明を開けます');
      state.phase = 'BRIEFING';
      state.demoStepIndex = 0;
      state.version += 1;
      return { state, events, cues };
    }

    case 'CLOSE_BRIEFING': {
      if (state.phase !== 'BRIEFING') return fail('ルール説明中ではありません');
      state.phase = 'LOBBY';
      state.version += 1;
      return { state, events, cues };
    }

    case 'SET_DEMO_STEP': {
      state.demoStepIndex = Math.max(0, Math.min(6, action.stepIndex));
      state.version += 1;
      return { state, events, cues };
    }

    case 'START_MATCH': {
      if (state.phase !== 'LOBBY' && state.phase !== 'BRIEFING') {
        return fail('すでに試合が開始されています');
      }
      const joined = [...state.seatOrderJoined];
      if (joined.length < 2) {
        return fail('2人以上（AI含む）で開始できます');
      }

      // Reset board & chains
      state.board = Array<CellValue>(TOTAL_TILES).fill('EMPTY');
      state.chains = createInitialChains();
      state.history = [];
      state.netWorthHistory = [];
      state.finale = null;
      state.pendingFound = null;
      state.pendingMerger = null;
      state.lastMovedTileId = null;
      state.lastMovedChainId = null;
      state.lastMovedBySeat = null;
      state.consecutiveBlockedTurns = 0;

      // Shuffle randomized turn order
      const orderShuffle = shuffle(state.rngState, joined);
      state.rngState = orderShuffle.rngState;
      state.turnOrder = orderShuffle.items;
      state.turnCursor = 0;
      state.turnNumber = 1;

      // Shuffle tile bag
      const allTiles = Array.from({ length: TOTAL_TILES }, (_, i) => i);
      const bagShuffle = shuffle(state.rngState, allTiles);
      state.rngState = bagShuffle.rngState;
      state.tileBag = bagShuffle.items;

      // Place initial starter building? Classic Acquire gives each player 1 opening tile or empty start.
      // Pure empty start with 6-tile hands + cash compensation by turn order.
      const startingCash: Record<number, number> = {};
      state.turnOrder.forEach((seatIndex, idx) => {
        const p = state.players[seatIndex]!;
        const cash = INITIAL_BASE_CASH + idx * TURN_ORDER_CASH_STEP;
        startingCash[seatIndex] = cash;
        p.cash = cash;
        p.shares = emptyShares();
        p.hand = [];
        p.secretGoal = null;
        p.goalCandidates = [];
        p.mergersTriggered = 0;
        drawHandToLimit(state, seatIndex);
      });

      // Deal 2 distinct secret goal candidates to each player
      const goalShuffle = shuffle(state.rngState, [...SECRET_GOAL_IDS, ...SECRET_GOAL_IDS]);
      state.rngState = goalShuffle.rngState;
      const pool = goalShuffle.items;
      state.turnOrder.forEach((seatIndex, idx) => {
        const p = state.players[seatIndex]!;
        const g1 = pool[idx % pool.length]!;
        let g2 = SECRET_GOAL_IDS[(SECRET_GOAL_IDS.indexOf(g1) + 1 + (idx % 5)) % SECRET_GOAL_IDS.length]!;
        if (g2 === g1) {
          g2 = SECRET_GOAL_IDS[(SECRET_GOAL_IDS.indexOf(g1) + 1) % SECRET_GOAL_IDS.length]!;
        }
        p.goalCandidates = [g1, g2];
      });

      state.phase = 'TURN_ORDER_ROLL';
      state.version += 1;
      pushHistory(state, {
        seatIndex: null,
        icon: 'system',
        message: 'プレイ順をランダム抽選しました',
      });
      events.push({
        id: `ev-roll-${state.version}`,
        type: 'TURN_ORDER_REVEAL',
        durationMs: 3200,
        turnOrder: [...state.turnOrder],
        startingCash,
      });
      return { state, events, cues };
    }

    case 'COMPLETE_ROLL': {
      if (state.phase !== 'TURN_ORDER_ROLL') return fail('抽選フェーズではありません');
      state.phase = 'GOAL_SELECT';
      state.version += 1;
      for (const seatIndex of state.turnOrder) {
        const p = state.players[seatIndex]!;
        if (!p.isBot) {
          cues.push({
            seatIndex,
            cue: {
              id: `cue-goal-${state.version}-${seatIndex}`,
              kind: 'ACTION_REQUIRED',
              message: '秘密の投資方針を2択から選んでください',
            },
          });
        }
      }
      return { state, events, cues };
    }

    case 'SELECT_GOAL': {
      if (state.phase !== 'GOAL_SELECT') return fail('今は投資方針を選択できません');
      const player = state.players[action.seatIndex];
      if (!player) return fail('座席が見つかりません');
      if (!player.goalCandidates.includes(action.goalId)) {
        return fail('提示された候補から選択してください');
      }
      if (player.secretGoal !== null) {
        return fail('すでに選択済みです');
      }
      player.secretGoal = action.goalId;
      state.version += 1;

      const allSelected = state.turnOrder.every((s) => state.players[s]?.secretGoal !== null);
      if (allSelected) {
        state.phase = 'PLACE_TILE';
        recordNetWorthSnapshot(state);
        pushHistory(state, {
          seatIndex: null,
          icon: 'goal',
          message: '全員の投資方針が決定！開発スタート',
        });
        const firstSeat = getActiveSeat(state);
        if (firstSeat !== null) {
          cues.push({
            seatIndex: firstSeat,
            cue: {
              id: `cue-start-turn-${state.version}-${firstSeat}`,
              kind: 'TURN_ARRIVE',
              message: 'あなたから第1手です（タイルを配置）',
            },
          });
        }
      }
      return { state, events, cues };
    }

    case 'PLACE_TILE': {
      if (state.phase !== 'PLACE_TILE') return fail('今はタイルを配置できません');
      const activeSeat = getActiveSeat(state);
      if (activeSeat !== action.seatIndex) return fail('あなたの手番ではありません');
      const player = state.players[action.seatIndex];
      if (!player) return fail('座席が見つかりません');
      if (!player.hand.includes(action.tileId)) return fail('そのタイルは手札にありません');

      const cls = classifyTilePlacement(state.board, state.chains, action.tileId);
      if (!cls.playable) return fail(cls.reason ?? 'この区画には配置できません');

      // Remove tile from hand
      player.hand = player.hand.filter((t) => t !== action.tileId);
      state.consecutiveBlockedTurns = 0;
      state.lastMovedTileId = action.tileId;
      state.lastMovedBySeat = action.seatIndex;
      state.version += 1;

      if (cls.effect === 'SOLO') {
        state.board[action.tileId] = 'UNINCORPORATED';
        state.lastMovedChainId = null;
        state.phase = 'BUY_STOCKS';
        pushHistory(state, {
          seatIndex: action.seatIndex,
          icon: 'tile',
          message: `${playerLabel(state, action.seatIndex)}が区画${formatTileLabel(action.tileId)}に建設`,
          tileId: action.tileId,
        });
        events.push({
          id: `ev-tile-${state.version}`,
          type: 'TILE_PLACED',
          durationMs: 1500,
          seatIndex: action.seatIndex,
          tileId: action.tileId,
          effect: 'SOLO',
        });
        return { state, events, cues };
      }

      if (cls.effect === 'EXPAND') {
        const chainId = cls.projectedChain!;
        const toFlip = [action.tileId, ...cls.connectedUnincorporated];
        for (const t of toFlip) {
          state.board[t] = chainId;
        }
        state.chains[chainId].size += toFlip.length;
        state.lastMovedChainId = chainId;
        state.phase = 'BUY_STOCKS';
        const fin = getChainFinancials(chainId, state.chains[chainId].size);
        pushHistory(state, {
          seatIndex: action.seatIndex,
          icon: 'expand',
          message: `${playerLabel(state, action.seatIndex)}が${CHAINS[chainId].shortName}を拡大（${state.chains[chainId].size}区画・${formatMoney(fin.price)}）`,
          tileId: action.tileId,
          chainId,
        });
        events.push({
          id: `ev-expand-${state.version}`,
          type: 'TILE_PLACED',
          durationMs: 1700,
          seatIndex: action.seatIndex,
          tileId: action.tileId,
          effect: 'EXPAND',
          chainId,
          newSize: state.chains[chainId].size,
          newPrice: fin.price,
        });
        return { state, events, cues };
      }

      if (cls.effect === 'FOUND') {
        state.board[action.tileId] = 'UNINCORPORATED';
        const availableChains = getInactiveChains(state.chains);
        state.pendingFound = {
          tileId: action.tileId,
          connectedTiles: [...cls.connectedUnincorporated],
          availableChains,
        };
        state.phase = 'CHOOSE_FOUND_CHAIN';
        return { state, events, cues };
      }

      if (cls.effect === 'MERGE') {
        player.mergersTriggered += 1;
        state.board[action.tileId] = 'UNINCORPORATED';
        const candidates = cls.survivorCandidates ?? [];
        const pm: PendingMergerState = {
          tileId: action.tileId,
          connectedUnincorporated: [...cls.connectedUnincorporated],
          adjacentChains: [...cls.adjacentChains],
          survivorCandidates: [...candidates],
          survivingChain: candidates.length === 1 ? candidates[0]! : null,
          absorbedQueue: [],
          currentAbsorbed: null,
          currentAbsorbedSize: 0,
          currentAbsorbedPrice: 0,
          currentPayouts: [],
          disposeQueue: [],
          currentDisposeSeat: null,
          survivorOriginalSize: candidates.length === 1 ? state.chains[candidates[0]!].size : 0,
        };
        state.pendingMerger = pm;

        if (candidates.length > 1) {
          state.phase = 'MERGER_CHOOSE_SURVIVOR';
          return { state, events, cues };
        }

        const survivor = candidates[0]!;
        pm.absorbedQueue = pm.adjacentChains
          .filter((id) => id !== survivor)
          .sort((a, b) => state.chains[b].size - state.chains[a].size || a.localeCompare(b));
        advanceMergerResolution(state, events, cues);
        return { state, events, cues };
      }

      return fail('不明な配置結果です');
    }

    case 'PASS_NO_PLAYABLE_TILE': {
      if (state.phase !== 'PLACE_TILE') return fail('今はパスできません');
      const activeSeat = getActiveSeat(state);
      if (activeSeat !== action.seatIndex) return fail('あなたの手番ではありません');
      const player = state.players[action.seatIndex];
      if (!player) return fail('座席が見つかりません');

      const hasPlayable = player.hand.some(
        (t) => classifyTilePlacement(state.board, state.chains, t).playable
      );
      if (hasPlayable) return fail('配置できるタイルが手札に残っています');

      state.consecutiveBlockedTurns += 1;
      state.version += 1;
      state.phase = 'BUY_STOCKS';
      pushHistory(state, {
        seatIndex: action.seatIndex,
        icon: 'system',
        message: `${playerLabel(state, action.seatIndex)}は配置可能タイルなし（株式購入のみ）`,
      });
      return { state, events, cues };
    }

    case 'CHOOSE_FOUND_CHAIN': {
      if (state.phase !== 'CHOOSE_FOUND_CHAIN' || !state.pendingFound) {
        return fail('今はホテル設立フェーズではありません');
      }
      const activeSeat = getActiveSeat(state);
      if (activeSeat !== action.seatIndex) return fail('あなたの手番ではありません');
      const pf = state.pendingFound;
      if (!pf.availableChains.includes(action.chainId)) {
        return fail('そのホテルは現在設立できません');
      }

      const chain = state.chains[action.chainId];
      const tilesToClaim = [pf.tileId, ...pf.connectedTiles];
      for (const t of tilesToClaim) {
        state.board[t] = action.chainId;
      }
      chain.active = true;
      chain.size = tilesToClaim.length;
      chain.hqTileId = pf.tileId;

      const player = state.players[action.seatIndex]!;
      let founderShareGranted = false;
      if (chain.bankShares > 0) {
        chain.bankShares -= 1;
        player.shares[action.chainId] += 1;
        founderShareGranted = true;
      }

      const fin = getChainFinancials(action.chainId, chain.size);
      state.lastMovedTileId = pf.tileId;
      state.lastMovedChainId = action.chainId;
      state.pendingFound = null;
      state.phase = 'BUY_STOCKS';
      state.version += 1;

      pushHistory(state, {
        seatIndex: action.seatIndex,
        icon: 'found',
        message: `${playerLabel(state, action.seatIndex)}が${CHAINS[action.chainId].shortName}を設立（${chain.size}区画${founderShareGranted ? '・創業株+1' : ''}）`,
        tileId: pf.tileId,
        chainId: action.chainId,
      });
      events.push({
        id: `ev-found-${state.version}`,
        type: 'CHAIN_FOUNDED',
        durationMs: 2400,
        seatIndex: action.seatIndex,
        tileId: pf.tileId,
        chainId: action.chainId,
        size: chain.size,
        price: fin.price,
        founderShareGranted,
      });
      return { state, events, cues };
    }

    case 'MERGER_CHOOSE_SURVIVOR': {
      if (state.phase !== 'MERGER_CHOOSE_SURVIVOR' || !state.pendingMerger) {
        return fail('今は存続ホテル選択フェーズではありません');
      }
      const activeSeat = getActiveSeat(state);
      if (activeSeat !== action.seatIndex) return fail('あなたの手番ではありません');
      const pm = state.pendingMerger;
      if (!pm.survivorCandidates.includes(action.survivingChain)) {
        return fail('最大規模のホテル候補から選択してください');
      }
      pm.survivingChain = action.survivingChain;
      pm.survivorOriginalSize = state.chains[action.survivingChain].size;
      pm.absorbedQueue = pm.adjacentChains
        .filter((id) => id !== action.survivingChain)
        .sort((a, b) => state.chains[b].size - state.chains[a].size || a.localeCompare(b));
      state.version += 1;
      advanceMergerResolution(state, events, cues);
      return { state, events, cues };
    }

    case 'DISPOSE_MERGER_STOCK': {
      if (state.phase !== 'MERGER_DISPOSE_SHARES' || !state.pendingMerger) {
        return fail('今は株整理フェーズではありません');
      }
      const pm = state.pendingMerger;
      if (pm.currentDisposeSeat !== action.seatIndex || !pm.currentAbsorbed || !pm.survivingChain) {
        return fail('あなたの選択順ではありません');
      }
      const player = state.players[action.seatIndex]!;
      const absId = pm.currentAbsorbed;
      const survId = pm.survivingChain;
      const held = player.shares[absId];
      const { tradePairs, sellCount } = action;

      if (tradePairs < 0 || sellCount < 0) return fail('枚数は0以上で指定してください');
      if (tradePairs * 2 + sellCount > held) {
        return fail(`保有している${held}株を超えています`);
      }
      if (tradePairs > state.chains[survId].bankShares) {
        return fail(`${CHAINS[survId].shortName}の銀行在庫（${state.chains[survId].bankShares}株）が不足しています`);
      }

      const tradedAbs = tradePairs * 2;
      const soldCash = sellCount * pm.currentAbsorbedPrice;

      player.shares[absId] -= tradedAbs + sellCount;
      state.chains[absId].bankShares += tradedAbs + sellCount;

      player.shares[survId] += tradePairs;
      state.chains[survId].bankShares -= tradePairs;

      player.cash += soldCash;
      state.version += 1;

      const kept = held - tradedAbs - sellCount;
      pushHistory(state, {
        seatIndex: action.seatIndex,
        icon: 'merge',
        message: `${playerLabel(state, action.seatIndex)}: ${CHAINS[absId].shortName} 交換${tradePairs} / 売却${sellCount} / 保持${kept}`,
        chainId: absId,
      });

      pm.currentDisposeSeat = null;
      if (pm.disposeQueue.length === 0) {
        pm.currentAbsorbed = null;
      }
      advanceMergerResolution(state, events, cues);
      return { state, events, cues };
    }

    case 'BUY_STOCKS': {
      if (state.phase !== 'BUY_STOCKS') return fail('今は株式購入フェーズではありません');
      const activeSeat = getActiveSeat(state);
      if (activeSeat !== action.seatIndex) return fail('あなたの手番ではありません');
      const player = state.players[action.seatIndex]!;

      let totalCount = 0;
      let totalCost = 0;
      const purchaseList: Array<{ chainId: ChainId; count: number; cost: number }> = [];

      for (const chainId of CHAIN_IDS) {
        const count = action.purchases[chainId] ?? 0;
        if (count < 0) return fail('購入数は0以上で指定してください');
        if (count === 0) continue;
        const ch = state.chains[chainId];
        if (!ch.active) return fail(`${CHAINS[chainId].shortName}は未設立のため購入できません`);
        if (count > ch.bankShares) {
          return fail(`${CHAINS[chainId].shortName}は残り${ch.bankShares}株しかありません`);
        }
        const price = getChainFinancials(chainId, ch.size).price;
        const cost = count * price;
        totalCount += count;
        totalCost += cost;
        purchaseList.push({ chainId, count, cost });
      }

      if (totalCount > MAX_BUY_PER_TURN) {
        return fail(`1手番で買える株は最大${MAX_BUY_PER_TURN}株までです`);
      }
      if (totalCost > player.cash) {
        return fail(`資金が${formatMoney(totalCost - player.cash)}不足しています`);
      }

      for (const item of purchaseList) {
        state.chains[item.chainId].bankShares -= item.count;
        player.shares[item.chainId] += item.count;
      }
      player.cash -= totalCost;
      state.version += 1;

      if (purchaseList.length > 0) {
        pushHistory(state, {
          seatIndex: action.seatIndex,
          icon: 'buy',
          message: `${playerLabel(state, action.seatIndex)}が購入: ${purchaseList
            .map((x) => `${CHAINS[x.chainId].shortName}×${x.count}`)
            .join('・')}（${formatMoney(totalCost)}）`,
          chainId: purchaseList[0]!.chainId,
        });
        events.push({
          id: `ev-buy-${state.version}`,
          type: 'STOCKS_BOUGHT',
          durationMs: 1650,
          seatIndex: action.seatIndex,
          purchases: purchaseList,
          totalCost,
        });
      }

      if (action.declareEndGame && canDeclareEndGame(state.chains)) {
        const has41 = getActiveChains(state.chains).some((id) => state.chains[id].size >= 41);
        recordNetWorthSnapshot(state);
        enterFinale(
          state,
          has41
            ? `${playerLabel(state, action.seatIndex)}が決算宣言（41区画以上の巨大ホテル誕生）`
            : `${playerLabel(state, action.seatIndex)}が決算宣言（全存続ホテルが安全圏到達）`,
          events
        );
        return { state, events, cues };
      }

      advanceToNextTurn(state, events, cues);
      return { state, events, cues };
    }

    case 'RETURN_HOME': {
      const lobby = createLobbyState(state.rngState, state.config.turnTimerSeconds);
      // Preserve seated participants (reset their match stats)
      for (const seatIndex of state.seatOrderJoined) {
        const p = state.players[seatIndex];
        if (!p) continue;
        lobby.players[seatIndex] = {
          seatIndex,
          displayName: p.displayName,
          isBot: p.isBot,
          botPersonality: p.botPersonality,
          connected: p.connected,
          cash: INITIAL_BASE_CASH,
          shares: emptyShares(),
          hand: [],
          goalCandidates: [],
          secretGoal: null,
          mergersTriggered: 0,
        };
        lobby.seatOrderJoined.push(seatIndex);
      }
      lobby.version = state.version + 1;
      return { state: lobby, events, cues };
    }

    case 'REMATCH': {
      if (state.phase !== 'FINALE' && state.phase !== 'LOBBY') {
        return fail('試合終了後に再戦できます');
      }
      const reset = createLobbyState(state.rngState, state.config.turnTimerSeconds);
      for (const seatIndex of state.seatOrderJoined) {
        const p = state.players[seatIndex];
        if (!p) continue;
        reset.players[seatIndex] = {
          seatIndex,
          displayName: p.displayName,
          isBot: p.isBot,
          botPersonality: p.botPersonality,
          connected: p.connected,
          cash: INITIAL_BASE_CASH,
          shares: emptyShares(),
          hand: [],
          goalCandidates: [],
          secretGoal: null,
          mergersTriggered: 0,
        };
        reset.seatOrderJoined.push(seatIndex);
      }
      reset.version = state.version + 1;
      return applyAction(reset, { type: 'START_MATCH', skipBriefing: true });
    }
  }
}

export function chooseSafeFallbackAction(
  state: AuthoritativeGameState,
  seatIndex: number
): GameAction | null {
  const player = state.players[seatIndex];
  if (!player) return null;

  switch (state.phase) {
    case 'GOAL_SELECT': {
      const first = player.goalCandidates[0];
      return first ? { type: 'SELECT_GOAL', seatIndex, goalId: first } : null;
    }
    case 'PLACE_TILE': {
      const playable = player.hand.find(
        (t) => classifyTilePlacement(state.board, state.chains, t).playable
      );
      if (playable !== undefined) {
        return { type: 'PLACE_TILE', seatIndex, tileId: playable };
      }
      return { type: 'PASS_NO_PLAYABLE_TILE', seatIndex };
    }
    case 'CHOOSE_FOUND_CHAIN': {
      const first = state.pendingFound?.availableChains[0];
      return first ? { type: 'CHOOSE_FOUND_CHAIN', seatIndex, chainId: first } : null;
    }
    case 'MERGER_CHOOSE_SURVIVOR': {
      const first = state.pendingMerger?.survivorCandidates[0];
      return first ? { type: 'MERGER_CHOOSE_SURVIVOR', seatIndex, survivingChain: first } : null;
    }
    case 'MERGER_DISPOSE_SHARES': {
      return { type: 'DISPOSE_MERGER_STOCK', seatIndex, tradePairs: 0, sellCount: 0 };
    }
    case 'BUY_STOCKS': {
      return { type: 'BUY_STOCKS', seatIndex, purchases: {}, declareEndGame: false };
    }
    default:
      return null;
  }
}

export function getWaitingMessage(state: AuthoritativeGameState): string {
  switch (state.phase) {
    case 'LOBBY':
      return state.seatOrderJoined.length < 2
        ? 'あと' + (2 - state.seatOrderJoined.length) + '人参加で開始できます'
        : '全員の準備ができたらゲームを開始してください';
    case 'BRIEFING':
      return 'ルール説明・実践デモを再生中';
    case 'TURN_ORDER_ROLL':
      return 'プレイ順を抽選しています…';
    case 'GOAL_SELECT': {
      const pending = state.turnOrder.filter((s) => state.players[s]?.secretGoal === null);
      if (pending.length === 0) return '間もなく開始します';
      const names = pending.map((s) => playerLabel(state, s)).join('・');
      return `秘密の投資方針を選択待ち: ${names}`;
    }
    case 'PLACE_TILE': {
      const s = getActiveSeat(state);
      return s !== null ? `${playerLabel(state, s)} のタイル配置を待っています` : '';
    }
    case 'CHOOSE_FOUND_CHAIN': {
      const s = getActiveSeat(state);
      return s !== null ? `${playerLabel(state, s)} の新ホテル選択を待っています` : '';
    }
    case 'MERGER_CHOOSE_SURVIVOR': {
      const s = getActiveSeat(state);
      return s !== null ? `${playerLabel(state, s)} の存続ホテル選択を待っています` : '';
    }
    case 'MERGER_DISPOSE_SHARES': {
      const s = state.pendingMerger?.currentDisposeSeat;
      const abs = state.pendingMerger?.currentAbsorbed;
      if (s !== null && s !== undefined && abs) {
        return `${playerLabel(state, s)} の${CHAINS[abs].shortName}株整理（交換・売却）を待っています`;
      }
      return '合併株の整理を待っています';
    }
    case 'BUY_STOCKS': {
      const s = getActiveSeat(state);
      return s !== null ? `${playerLabel(state, s)} の株式購入を待っています` : '';
    }
    case 'FINALE':
      return 'ゲーム終了！結果を確認できます';
  }
}

export function getActiveSeatIndex(state: AuthoritativeGameState): number | null {
  return getActiveSeat(state);
}
