import {
  CHAIN_IDS,
  COLS,
  ROWS,
  SAFE_CHAIN_SIZE,
  coordsToTile,
  getChainFinancials,
  tileToCoords,
  type ChainId,
  type TileId,
} from '../shared/constants';
import type {
  CellValue,
  ChainState,
  MergerPayout,
  PlayerState,
  TileClassification,
} from '../shared/types';

export function getOrthogonalNeighbors(tileId: TileId): TileId[] {
  const { col, row } = tileToCoords(tileId);
  const neighbors: TileId[] = [];
  if (row > 0) neighbors.push(coordsToTile(col, row - 1));
  if (row < ROWS - 1) neighbors.push(coordsToTile(col, row + 1));
  if (col > 0) neighbors.push(coordsToTile(col - 1, row));
  if (col < COLS - 1) neighbors.push(coordsToTile(col + 1, row));
  return neighbors;
}

export function collectConnectedUnincorporated(
  board: readonly CellValue[],
  startTileId: TileId
): TileId[] {
  const visited = new Set<TileId>();
  const queue: TileId[] = [];
  const result: TileId[] = [];

  for (const n of getOrthogonalNeighbors(startTileId)) {
    if (board[n] === 'UNINCORPORATED' && !visited.has(n)) {
      visited.add(n);
      queue.push(n);
    }
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    result.push(current);
    for (const n of getOrthogonalNeighbors(current)) {
      if (board[n] === 'UNINCORPORATED' && !visited.has(n)) {
        visited.add(n);
        queue.push(n);
      }
    }
  }
  return result;
}

export function getInactiveChains(chains: Record<ChainId, ChainState>): ChainId[] {
  return CHAIN_IDS.filter((id) => !chains[id].active);
}

export function getActiveChains(chains: Record<ChainId, ChainState>): ChainId[] {
  return CHAIN_IDS.filter((id) => chains[id].active);
}

export function getShareholderRanks(
  chainId: ChainId,
  players: Record<number, PlayerState>
): { leaders: number[]; secondPlace: number[] } {
  const holders = Object.values(players)
    .map((p) => ({ seatIndex: p.seatIndex, count: p.shares[chainId] ?? 0 }))
    .filter((h) => h.count > 0)
    .sort((a, b) => b.count - a.count || a.seatIndex - b.seatIndex);

  if (holders.length === 0) {
    return { leaders: [], secondPlace: [] };
  }

  const maxCount = holders[0]!.count;
  const leaders = holders.filter((h) => h.count === maxCount).map((h) => h.seatIndex);
  if (leaders.length >= 2) {
    return { leaders, secondPlace: [] };
  }

  const remaining = holders.filter((h) => h.count < maxCount);
  if (remaining.length === 0) {
    return { leaders, secondPlace: [] };
  }
  const secondCount = remaining[0]!.count;
  const secondPlace = remaining.filter((h) => h.count === secondCount).map((h) => h.seatIndex);
  return { leaders, secondPlace };
}

export function calculateShareholderPayouts(
  chainId: ChainId,
  size: number,
  players: Record<number, PlayerState>
): MergerPayout[] {
  const { majorityBonus, minorityBonus } = getChainFinancials(chainId, size);
  const { leaders, secondPlace } = getShareholderRanks(chainId, players);
  if (leaders.length === 0) return [];

  const round10 = (v: number) => Math.floor(v / 10) * 10;

  if (leaders.length >= 2) {
    const share = round10((majorityBonus + minorityBonus) / leaders.length);
    return leaders.map((seatIndex) => ({
      seatIndex,
      rank: '1位タイ',
      amount: share,
      sharesHeld: players[seatIndex]?.shares[chainId] ?? 0,
    }));
  }

  const firstSeat = leaders[0]!;
  if (secondPlace.length === 0) {
    return [
      {
        seatIndex: firstSeat,
        rank: '単独総取り',
        amount: majorityBonus + minorityBonus,
        sharesHeld: players[firstSeat]?.shares[chainId] ?? 0,
      },
    ];
  }

  const minorityEach = round10(minorityBonus / secondPlace.length);
  return [
    {
      seatIndex: firstSeat,
      rank: 1,
      amount: majorityBonus,
      sharesHeld: players[firstSeat]?.shares[chainId] ?? 0,
    },
    ...secondPlace.map((seatIndex) => ({
      seatIndex,
      rank: 2 as const,
      amount: minorityEach,
      sharesHeld: players[seatIndex]?.shares[chainId] ?? 0,
    })),
  ];
}

export function classifyTilePlacement(
  board: readonly CellValue[],
  chains: Record<ChainId, ChainState>,
  tileId: TileId,
  players?: Record<number, PlayerState>,
  forSeatIndex?: number
): TileClassification {
  if (board[tileId] !== 'EMPTY') {
    return {
      tileId,
      playable: false,
      permanentDead: true,
      reason: 'すでに建物がある区画です',
      adjacentChains: [],
      connectedUnincorporated: [],
    };
  }

  const adjChainSet = new Set<ChainId>();
  for (const n of getOrthogonalNeighbors(tileId)) {
    const val = board[n];
    if (val && val !== 'EMPTY' && val !== 'UNINCORPORATED') {
      adjChainSet.add(val);
    }
  }
  const adjacentChains = Array.from(adjChainSet);
  const connectedUnincorporated = collectConnectedUnincorporated(board, tileId);

  // Rule 1: Merging two or more Safe chains (size >= 11) is permanently illegal.
  const safeAdjacent = adjacentChains.filter((id) => chains[id].size >= SAFE_CHAIN_SIZE);
  if (safeAdjacent.length >= 2) {
    return {
      tileId,
      playable: false,
      permanentDead: true,
      reason: '安全圏（11区画以上）のホテル同士をつなぐため配置できません',
      adjacentChains,
      connectedUnincorporated,
    };
  }

  // Rule 2: Solo placement (no adjacent chains, no adjacent unincorporated tiles)
  if (adjacentChains.length === 0 && connectedUnincorporated.length === 0) {
    return {
      tileId,
      playable: true,
      permanentDead: false,
      effect: 'SOLO',
      adjacentChains: [],
      connectedUnincorporated: [],
    };
  }

  // Rule 3: Founding a new chain
  if (adjacentChains.length === 0 && connectedUnincorporated.length > 0) {
    const available = getInactiveChains(chains);
    if (available.length === 0) {
      return {
        tileId,
        playable: false,
        permanentDead: false,
        reason: '7社すべて設立中のため新しいホテルを作れません',
        adjacentChains: [],
        connectedUnincorporated,
      };
    }
    return {
      tileId,
      playable: true,
      permanentDead: false,
      effect: 'FOUND',
      adjacentChains: [],
      connectedUnincorporated,
      projectedSize: 1 + connectedUnincorporated.length,
    };
  }

  // Rule 4: Expanding a single chain
  if (adjacentChains.length === 1) {
    const chainId = adjacentChains[0]!;
    const projectedSize = chains[chainId].size + 1 + connectedUnincorporated.length;
    const projectedPrice = getChainFinancials(chainId, projectedSize).price;
    return {
      tileId,
      playable: true,
      permanentDead: false,
      effect: 'EXPAND',
      adjacentChains,
      connectedUnincorporated,
      projectedChain: chainId,
      projectedSize,
      projectedPrice,
    };
  }

  // Rule 5: Merger of 2..4 chains
  const sortedBySize = [...adjacentChains].sort((a, b) => chains[b].size - chains[a].size);
  const maxSize = chains[sortedBySize[0]!].size;
  const survivorCandidates = sortedBySize.filter((id) => chains[id].size === maxSize);
  const defaultSurvivor = survivorCandidates[0]!;
  const projectedSize =
    adjacentChains.reduce((sum, id) => sum + chains[id].size, 0) + 1 + connectedUnincorporated.length;
  const projectedPrice = getChainFinancials(defaultSurvivor, projectedSize).price;

  const projectedMergerPreview = adjacentChains
    .filter((id) => id !== defaultSurvivor || survivorCandidates.length > 1)
    .map((id) => {
      const fin = getChainFinancials(id, chains[id].size);
      let estimatedBonusForPlayer = 0;
      if (players && forSeatIndex !== undefined) {
        const payouts = calculateShareholderPayouts(id, chains[id].size, players);
        const mine = payouts.find((p) => p.seatIndex === forSeatIndex);
        estimatedBonusForPlayer = mine?.amount ?? 0;
      }
      return {
        absorbedChain: id,
        size: chains[id].size,
        price: fin.price,
        estimatedBonusForPlayer,
      };
    });

  return {
    tileId,
    playable: true,
    permanentDead: false,
    effect: 'MERGE',
    adjacentChains,
    connectedUnincorporated,
    survivorCandidates,
    projectedChain: survivorCandidates.length === 1 ? defaultSurvivor : undefined,
    projectedSize,
    projectedPrice,
    projectedMergerPreview,
  };
}

export function canDeclareEndGame(chains: Record<ChainId, ChainState>): boolean {
  const active = getActiveChains(chains);
  if (active.length === 0) return false;
  if (active.some((id) => chains[id].size >= 41)) return true;
  if (active.every((id) => chains[id].size >= SAFE_CHAIN_SIZE)) return true;
  return false;
}

export function estimatePlayerNetWorth(
  player: PlayerState,
  chains: Record<ChainId, ChainState>,
  players: Record<number, PlayerState>
): number {
  let total = player.cash;
  for (const chainId of CHAIN_IDS) {
    const ch = chains[chainId];
    if (!ch.active) continue;
    const fin = getChainFinancials(chainId, ch.size);
    const held = player.shares[chainId] ?? 0;
    if (held > 0) {
      total += held * fin.price;
    }
    const payouts = calculateShareholderPayouts(chainId, ch.size, players);
    const myBonus = payouts.find((p) => p.seatIndex === player.seatIndex);
    if (myBonus) {
      total += myBonus.amount;
    }
  }
  return total;
}
