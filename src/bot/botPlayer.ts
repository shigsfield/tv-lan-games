import {
  CHAIN_IDS,
  MAX_BUY_PER_TURN,
  SAFE_CHAIN_SIZE,
  getChainFinancials,
  type BotPersonality,
  type ChainId,
} from '../shared/constants';
import type { AuthoritativeGameState, GameAction } from '../shared/types';
import {
  calculateShareholderPayouts,
  canDeclareEndGame,
  classifyTilePlacement,
  estimatePlayerNetWorth,
  getActiveChains,
  getShareholderRanks,
} from '../engine/board';

function pickGoal(
  state: AuthoritativeGameState,
  seatIndex: number,
  personality: BotPersonality
): GameAction {
  const p = state.players[seatIndex]!;
  const cands = p.goalCandidates;
  if (cands.length === 1) return { type: 'SELECT_GOAL', seatIndex, goalId: cands[0]! };
  const preferred: Record<BotPersonality, string[]> = {
    balanced: ['diversified', 'cash_reserve', 'safe_leader', 'budget_builder', 'luxury_patron', 'merger_maker'],
    aggressive: ['merger_maker', 'luxury_patron', 'safe_leader', 'diversified', 'budget_builder', 'cash_reserve'],
    piggyback: ['safe_leader', 'diversified', 'budget_builder', 'luxury_patron', 'cash_reserve', 'merger_maker'],
  };
  const order = preferred[personality];
  const chosen = [...cands].sort((a, b) => order.indexOf(a) - order.indexOf(b))[0]!;
  return { type: 'SELECT_GOAL', seatIndex, goalId: chosen };
}

function chooseTileAction(
  state: AuthoritativeGameState,
  seatIndex: number,
  personality: BotPersonality
): GameAction {
  const player = state.players[seatIndex]!;
  const playable = player.hand
    .map((tileId) => classifyTilePlacement(state.board, state.chains, tileId, state.players, seatIndex))
    .filter((c) => c.playable);

  if (playable.length === 0) {
    return { type: 'PASS_NO_PLAYABLE_TILE', seatIndex };
  }

  let bestTile = playable[0]!.tileId;
  let bestScore = -Infinity;

  for (const cls of playable) {
    let score = 0;
    if (cls.effect === 'SOLO') {
      score = 10;
    } else if (cls.effect === 'FOUND') {
      score = player.cash >= 600 ? 65 : 35;
      if (personality === 'aggressive') score += 15;
    } else if (cls.effect === 'EXPAND' && cls.projectedChain) {
      const myShares = player.shares[cls.projectedChain] ?? 0;
      const { leaders } = getShareholderRanks(cls.projectedChain, state.players);
      const isLeader = leaders.includes(seatIndex);
      score = 20 + myShares * 6 + (isLeader ? 18 : 0);
      if (personality === 'piggyback' && myShares > 0) score += 10;
    } else if (cls.effect === 'MERGE') {
      let bonusSum = 0;
      for (const prev of cls.projectedMergerPreview ?? []) {
        bonusSum += prev.estimatedBonusForPlayer;
      }
      score = bonusSum / 100 + (personality === 'aggressive' ? 40 : 15);
      if (player.secretGoal === 'merger_maker') score += 35;
    }
    if (score > bestScore) {
      bestScore = score;
      bestTile = cls.tileId;
    }
  }

  return { type: 'PLACE_TILE', seatIndex, tileId: bestTile };
}

function chooseFoundChain(
  state: AuthoritativeGameState,
  seatIndex: number,
  personality: BotPersonality
): GameAction {
  const pf = state.pendingFound!;
  const player = state.players[seatIndex]!;
  const tierPriority: Record<BotPersonality, ChainId[]> = {
    balanced: ['hansen', 'onsen', 'shinrin', 'todai', 'fusha', 'okan', 'tenmon'],
    aggressive: ['okan', 'tenmon', 'hansen', 'onsen', 'shinrin', 'todai', 'fusha'],
    piggyback: ['todai', 'fusha', 'hansen', 'onsen', 'shinrin', 'okan', 'tenmon'],
  };

  let ordered = tierPriority[personality].filter((id) => pf.availableChains.includes(id));
  if (player.secretGoal === 'budget_builder') {
    ordered = [...ordered].sort((a, b) => {
      const ba = a === 'todai' || a === 'fusha' ? -1 : 0;
      const bb = b === 'todai' || b === 'fusha' ? -1 : 0;
      return ba - bb;
    });
  } else if (player.secretGoal === 'luxury_patron') {
    ordered = [...ordered].sort((a, b) => {
      const ba = a === 'okan' || a === 'tenmon' ? -1 : 0;
      const bb = b === 'okan' || b === 'tenmon' ? -1 : 0;
      return ba - bb;
    });
  }
  return {
    type: 'CHOOSE_FOUND_CHAIN',
    seatIndex,
    chainId: ordered[0] ?? pf.availableChains[0]!,
  };
}

function chooseMergerSurvivor(state: AuthoritativeGameState, seatIndex: number): GameAction {
  const pm = state.pendingMerger!;
  const player = state.players[seatIndex]!;
  // Prefer keeping the chain where bot has more shares (or letting smaller payout chain get absorbed)
  const sorted = [...pm.survivorCandidates].sort((a, b) => {
    const sa = player.shares[a] ?? 0;
    const sb = player.shares[b] ?? 0;
    return sb - sa;
  });
  return {
    type: 'MERGER_CHOOSE_SURVIVOR',
    seatIndex,
    survivingChain: sorted[0]!,
  };
}

function chooseDisposeAction(
  state: AuthoritativeGameState,
  seatIndex: number,
  personality: BotPersonality
): GameAction {
  const pm = state.pendingMerger!;
  const player = state.players[seatIndex]!;
  const absId = pm.currentAbsorbed!;
  const survId = pm.survivingChain!;
  const held = player.shares[absId];
  const bankAvail = state.chains[survId].bankShares;
  const survSize = state.chains[survId].size;

  let remaining = held;
  let tradePairs = 0;
  let sellCount = 0;

  const wantsCash = player.cash < 1200 || player.secretGoal === 'cash_reserve';
  if (!wantsCash && survSize < 25 && bankAvail > 0) {
    const maxTrades = Math.min(Math.floor(remaining / 2), bankAvail);
    tradePairs = personality === 'balanced' ? Math.max(0, Math.floor(maxTrades / 2)) : maxTrades;
    remaining -= tradePairs * 2;
  }

  // Sell remaining absorbed shares for liquidity unless aggressive and chain could resurrect
  if (wantsCash || personality !== 'aggressive' || remaining % 2 === 1) {
    sellCount = remaining;
  }

  return {
    type: 'DISPOSE_MERGER_STOCK',
    seatIndex,
    tradePairs,
    sellCount,
  };
}

function chooseBuyAction(
  state: AuthoritativeGameState,
  seatIndex: number,
  personality: BotPersonality
): GameAction {
  const player = state.players[seatIndex]!;
  const active = getActiveChains(state.chains);
  const purchases: Partial<Record<ChainId, number>> = {};
  let budget = player.cash;
  let bought = 0;

  // Keep cash reserve if goal is cash_reserve
  if (player.secretGoal === 'cash_reserve' && canDeclareEndGame(state.chains)) {
    budget = Math.max(0, player.cash - 3500);
  }

  const rankedChains = active
    .map((chainId) => {
      const ch = state.chains[chainId];
      const fin = getChainFinancials(chainId, ch.size);
      const mine = player.shares[chainId] ?? 0;
      const { leaders, secondPlace } = getShareholderRanks(chainId, state.players);
      const maxOther = Math.max(
        0,
        ...Object.values(state.players)
          .filter((p) => p.seatIndex !== seatIndex)
          .map((p) => p.shares[chainId] ?? 0)
      );
      let score = 0;
      if (ch.bankShares > 0 && fin.price <= budget) {
        score = 50 - fin.price / 30;
        if (leaders.includes(seatIndex)) score += 20;
        else if (mine + 3 >= maxOther) score += 30; // can contest 1st!
        else if (secondPlace.includes(seatIndex)) score += 15;
        if (ch.size >= SAFE_CHAIN_SIZE) score += 10;
        if (player.secretGoal === 'budget_builder' && (chainId === 'todai' || chainId === 'fusha')) score += 35;
        if (player.secretGoal === 'luxury_patron' && (chainId === 'okan' || chainId === 'tenmon')) score += 35;
        if (player.secretGoal === 'diversified' && mine < 2) score += 28;
        if (personality === 'piggyback' && maxOther >= 2 && mine === 0) score += 25;
      } else {
        score = -100;
      }
      return { chainId, price: fin.price, score, bankShares: ch.bankShares };
    })
    .filter((c) => c.score > -50)
    .sort((a, b) => b.score - a.score);

  for (const cand of rankedChains) {
    let leftBank = cand.bankShares;
    while (bought < MAX_BUY_PER_TURN && leftBank > 0 && budget >= cand.price) {
      purchases[cand.chainId] = (purchases[cand.chainId] ?? 0) + 1;
      budget -= cand.price;
      leftBank -= 1;
      bought += 1;
      if (player.secretGoal === 'diversified' && bought >= 1) {
        break; // spread across chains
      }
    }
    if (bought >= MAX_BUY_PER_TURN) break;
  }

  let declareEndGame = false;
  if (canDeclareEndGame(state.chains)) {
    // Project standing with tentative purchases applied
    const myProjected = estimatePlayerNetWorth(player, state.chains, state.players);
    const rivalBest = Math.max(
      0,
      ...Object.values(state.players)
        .filter((p) => p.seatIndex !== seatIndex)
        .map((p) => estimatePlayerNetWorth(p, state.chains, state.players))
    );
    const safeBonus = CHAIN_IDS.some(
      (id) =>
        state.chains[id].size >= SAFE_CHAIN_SIZE &&
        calculateShareholderPayouts(id, state.chains[id].size, state.players).some(
          (p) => p.seatIndex === seatIndex
        )
    );
    if (myProjected >= rivalBest || state.turnNumber >= 48 || (safeBonus && state.turnNumber >= 36)) {
      declareEndGame = true;
    }
  }

  return {
    type: 'BUY_STOCKS',
    seatIndex,
    purchases,
    declareEndGame,
  };
}

export function chooseBotAction(
  state: AuthoritativeGameState,
  seatIndex: number
): GameAction | null {
  const player = state.players[seatIndex];
  if (!player) return null;
  const personality: BotPersonality = player.botPersonality ?? 'balanced';

  switch (state.phase) {
    case 'GOAL_SELECT':
      if (player.secretGoal !== null) return null;
      return pickGoal(state, seatIndex, personality);
    case 'PLACE_TILE':
      return chooseTileAction(state, seatIndex, personality);
    case 'CHOOSE_FOUND_CHAIN':
      return chooseFoundChain(state, seatIndex, personality);
    case 'MERGER_CHOOSE_SURVIVOR':
      return chooseMergerSurvivor(state, seatIndex);
    case 'MERGER_DISPOSE_SHARES':
      return chooseDisposeAction(state, seatIndex, personality);
    case 'BUY_STOCKS':
      return chooseBuyAction(state, seatIndex, personality);
    default:
      return null;
  }
}
