import type {
  BotPersona,
  Coord,
  Direction,
  IslandDef,
  ResourceTier,
  SeatId,
  SecretObjectiveId,
  SectorId,
  SubEmblem,
} from './types';

export { ALL_SEATS } from './types';

export const GRID_SIZE = 10;
export const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;
export const MAX_ROUNDS = 8;
export const MAX_HP = 4;
export const MAX_ENERGY = 6;

export const TORPEDO_COST = 3;
export const TORPEDO_MIN_MANHATTAN = 2;
export const TORPEDO_MAX_MANHATTAN = 5;
export const TORPEDO_DIRECT_DAMAGE = 2;
export const TORPEDO_NEAR_DAMAGE = 1;
export const TORPEDO_DIRECT_SCORE = 5;
export const TORPEDO_NEAR_SCORE = 2;
export const SINK_BONUS_SCORE = 3;
export const REBOOT_PENALTY_SCORE = 2;

export const SILENT_COST = 2;
export const SONAR_COST = 2;
export const REPAIR_COST = 2;

export const CORE_RESOURCE_SCORE = 2;
export const CORE_RESOURCE_ENERGY = 1;
export const RING_RESOURCE_SCORE = 1;

export const INITIAL_ENERGY_BY_ORDER: readonly number[] = [2, 3, 3, 4];

export function mineRingForRound(round: number): number {
  if (round >= 7) return 2;
  if (round >= 4) return 1;
  return 0;
}

export interface SeatDef {
  seatId: SeatId;
  defaultName: string;
  shortName: string;
  emblem: SubEmblem;
  tokenVar: string;
  fgVar: string;
  textVar: string;
  shapeName: string;
}

export const SEAT_DEFS: readonly SeatDef[] = [
  {
    seatId: 0,
    defaultName: 'シャチ号',
    shortName: 'シャチ',
    emblem: 'orca',
    tokenVar: 'var(--player-0)',
    fgVar: 'var(--player-0-fg)',
    textVar: 'var(--text-coral)',
    shapeName: '菱',
  },
  {
    seatId: 1,
    defaultName: 'カジキ号',
    shortName: 'カジキ',
    emblem: 'marlin',
    tokenVar: 'var(--player-1)',
    fgVar: 'var(--player-1-fg)',
    textVar: 'var(--text-blue)',
    shapeName: '円',
  },
  {
    seatId: 2,
    defaultName: 'ウミガメ号',
    shortName: 'ウミガメ',
    emblem: 'turtle',
    tokenVar: 'var(--player-2)',
    fgVar: 'var(--player-2-fg)',
    textVar: 'var(--text-green)',
    shapeName: '角',
  },
  {
    seatId: 3,
    defaultName: 'マンタ号',
    shortName: 'マンタ',
    emblem: 'manta',
    tokenVar: 'var(--player-3)',
    fgVar: 'var(--player-3-fg)',
    textVar: 'var(--text-yellow)',
    shapeName: '三角',
  },
];

export const BOT_PERSONA_LABELS: Record<BotPersona, { name: string; short: string; desc: string }> = {
  tracker: { name: '追跡AI', short: '追跡', desc: 'ソナーと航路推理で狙いを絞る' },
  stealth: { name: '隠密AI', short: '隠密', desc: '無音潜航で中央資源を静かに稼ぐ' },
  bomber: { name: '砲撃AI', short: '砲撃', desc: '魚雷を積極的に撃ち込み制圧する' },
};

export const BOT_PERSONA_CYCLE: readonly BotPersona[] = ['tracker', 'stealth', 'bomber'];

export interface SectorDef {
  id: SectorId;
  name: string;
  shortName: string;
  motif: 'lighthouse' | 'iceberg' | 'wreck' | 'volcano';
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export const SECTOR_DEFS: readonly SectorDef[] = [
  { id: 'NW', name: '灯台海域', shortName: '灯台', motif: 'lighthouse', minX: 0, maxX: 4, minY: 0, maxY: 4 },
  { id: 'NE', name: '氷山海域', shortName: '氷山', motif: 'iceberg', minX: 5, maxX: 9, minY: 0, maxY: 4 },
  { id: 'SW', name: '沈船海域', shortName: '沈船', motif: 'wreck', minX: 0, maxX: 4, minY: 5, maxY: 9 },
  { id: 'SE', name: '火山海域', shortName: '火山', motif: 'volcano', minX: 5, maxX: 9, minY: 5, maxY: 9 },
];

export const SECTOR_MAP: Record<SectorId, SectorDef> = {
  NW: SECTOR_DEFS[0]!,
  NE: SECTOR_DEFS[1]!,
  SW: SECTOR_DEFS[2]!,
  SE: SECTOR_DEFS[3]!,
};

/**
 * 12 asymmetric islands distributed across rings 0, 1, and core (2..7)
 * so directional histories quickly narrow down candidate positions without
 * ever disconnecting open water or creating dead-end traps.
 */
export const ISLAND_CELLS: readonly IslandDef[] = [
  // Ring 0 (outermost)
  { x: 6, y: 0, name: '北岬岩', motif: 'rock', sector: 'NE' },
  { x: 0, y: 6, name: '西暗礁', motif: 'rock', sector: 'SW' },
  { x: 9, y: 3, name: '東断崖', motif: 'rock', sector: 'NE' },
  // Ring 1
  { x: 3, y: 1, name: '灯台外礁', motif: 'lighthouse', sector: 'NW' },
  { x: 8, y: 1, name: '氷山外礁', motif: 'iceberg', sector: 'NE' },
  { x: 8, y: 6, name: '噴煙外礁', motif: 'volcano', sector: 'SE' },
  { x: 3, y: 8, name: '沈船外礁', motif: 'wreck', sector: 'SW' },
  // Core (2..7)
  { x: 2, y: 4, name: '灯台島', motif: 'lighthouse', sector: 'NW' },
  { x: 5, y: 2, name: '氷山島', motif: 'iceberg', sector: 'NE' },
  { x: 7, y: 4, name: '黒潮岩', motif: 'rock', sector: 'NE' },
  { x: 3, y: 6, name: '沈船島', motif: 'wreck', sector: 'SW' },
  { x: 6, y: 6, name: '火山島', motif: 'volcano', sector: 'SE' },
];

export const ISLAND_LOOKUP = new Map<string, IslandDef>(
  ISLAND_CELLS.map((isle) => [`${isle.x},${isle.y}`, isle])
);

export const DIRECTION_DEFS: Record<Direction, { label: string; short: string; arrow: string; dx: number; dy: number }> = {
  N: { label: '北', short: '北', arrow: '↑', dx: 0, dy: -1 },
  S: { label: '南', short: '南', arrow: '↓', dx: 0, dy: 1 },
  E: { label: '東', short: '東', arrow: '→', dx: 1, dy: 0 },
  W: { label: '西', short: '西', arrow: '←', dx: -1, dy: 0 },
};

export const ALL_DIRECTIONS: readonly Direction[] = ['N', 'S', 'E', 'W'];

export interface SecretObjectiveDef {
  id: SecretObjectiveId;
  name: string;
  desc: string;
  bonus: number;
}

export const SECRET_OBJECTIVES: readonly SecretObjectiveDef[] = [
  {
    id: 'DEEP_MINER',
    name: '深海採掘王',
    desc: '資源エリア反応を合計3回以上起こす',
    bonus: 4,
  },
  {
    id: 'SILENT_HUNTER',
    name: '静寂の猟犬',
    desc: '無音潜航を2回以上実行する',
    bonus: 3,
  },
  {
    id: 'PRECISION_ACE',
    name: '魚雷の達人',
    desc: '魚雷を合計2回以上命中（直撃/至近）させる',
    bonus: 4,
  },
  {
    id: 'UNSINKABLE',
    name: '不沈艦',
    desc: '試合中一度も緊急再浮上（0 HP）しない',
    bonus: 3,
  },
  {
    id: 'FOUR_SEAS',
    name: '四海制覇',
    desc: '灯台・氷山・沈船・火山の全4海域を訪れる',
    bonus: 4,
  },
];

export const SECRET_OBJECTIVE_MAP: Record<SecretObjectiveId, SecretObjectiveDef> = {
  DEEP_MINER: SECRET_OBJECTIVES[0]!,
  SILENT_HUNTER: SECRET_OBJECTIVES[1]!,
  PRECISION_ACE: SECRET_OBJECTIVES[2]!,
  UNSINKABLE: SECRET_OBJECTIVES[3]!,
  FOUR_SEAS: SECRET_OBJECTIVES[4]!,
};

export function coordKey(c: Coord): string {
  return `${c.x},${c.y}`;
}

export function coordLabel(c: Coord): string {
  const col = COL_LABELS[c.x] ?? '?';
  return `${col}${c.y + 1}`;
}

export function isInBounds(c: Coord): boolean {
  return c.x >= 0 && c.x < GRID_SIZE && c.y >= 0 && c.y < GRID_SIZE;
}

export function getIslandAt(c: Coord): IslandDef | undefined {
  return ISLAND_LOOKUP.get(coordKey(c));
}

export function isIsland(c: Coord): boolean {
  return ISLAND_LOOKUP.has(coordKey(c));
}

export function isMined(c: Coord, mineRing: number): boolean {
  if (mineRing <= 0) return false;
  return (
    c.x < mineRing ||
    c.x >= GRID_SIZE - mineRing ||
    c.y < mineRing ||
    c.y >= GRID_SIZE - mineRing
  );
}

export function isValidWater(c: Coord, mineRing: number): boolean {
  return isInBounds(c) && !isIsland(c) && !isMined(c, mineRing);
}

export function getResourceTier(c: Coord): ResourceTier {
  if (isIsland(c)) return 'NONE';
  if (c.x >= 4 && c.x <= 5 && c.y >= 4 && c.y <= 5) return 'CORE';
  if (c.x >= 3 && c.x <= 6 && c.y >= 3 && c.y <= 6) return 'RING';
  return 'NONE';
}

export function getSector(c: Coord): SectorId {
  if (c.x <= 4 && c.y <= 4) return 'NW';
  if (c.x >= 5 && c.y <= 4) return 'NE';
  if (c.x <= 4 && c.y >= 5) return 'SW';
  return 'SE';
}

export function manhattanDist(a: Coord, b: Coord): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function chebyshevDist(a: Coord, b: Coord): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function isValidTorpedoTarget(origin: Coord, target: Coord, mineRing: number): { ok: boolean; reason?: string } {
  if (!isInBounds(target)) return { ok: false, reason: '海域の外は狙えません' };
  if (isIsland(target)) {
    const isle = getIslandAt(target);
    return { ok: false, reason: `島（${isle?.name ?? '岩礁'}）には撃てません` };
  }
  if (isMined(target, mineRing)) return { ok: false, reason: '機雷封鎖海域には撃てません' };
  const cheb = chebyshevDist(origin, target);
  if (cheb <= 1) return { ok: false, reason: '自艦の周囲1マスは爆風に巻き込まれるため不可' };
  const man = manhattanDist(origin, target);
  if (man < TORPEDO_MIN_MANHATTAN || man > TORPEDO_MAX_MANHATTAN) {
    return { ok: false, reason: `射程外です（距離2〜5マス／現在${man}マス）` };
  }
  return { ok: true };
}

export function listAllValidWaterCells(mineRing: number, excludeCore = false): Coord[] {
  const cells: Coord[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const c = { x, y };
      if (!isValidWater(c, mineRing)) continue;
      if (excludeCore && getResourceTier(c) === 'CORE') continue;
      cells.push(c);
    }
  }
  return cells;
}

export function moveCoord(c: Coord, dir: Direction): Coord {
  const d = DIRECTION_DEFS[dir];
  return { x: c.x + d.dx, y: c.y + d.dy };
}

/**
 * Finds the nearest valid water cell inside the unmined zone when minefield expands.
 * Deterministic tie-breaking by Manhattan distance, then y, then x.
 */
export function pushInwardFromMines(from: Coord, mineRing: number): Coord {
  if (isValidWater(from, mineRing)) return from;
  const candidates = listAllValidWaterCells(mineRing, false);
  let best = candidates[0] ?? { x: 4, y: 4 };
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = manhattanDist(from, c);
    if (d < bestDist || (d === bestDist && (c.y < best.y || (c.y === best.y && c.x < best.x)))) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}
