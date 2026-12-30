export const COLS = 12;
export const ROWS = 9;
export const TOTAL_TILES = COLS * ROWS; // 108

export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 2;
export const HAND_SIZE = 6;
export const MAX_BUY_PER_TURN = 3;
export const MAX_SHARES_PER_CHAIN = 25;
export const SAFE_CHAIN_SIZE = 11;
export const END_GAME_CHAIN_SIZE = 41;
export const INITIAL_BASE_CASH = 6000;
export const TURN_ORDER_CASH_STEP = 100;
export const SUBSIDY_CASH = 200;
export const MAX_HISTORY_ENTRIES = 16;

export type TileId = number; // 0..107 = row * COLS + col

export type DistrictId = 'minato' | 'machi' | 'yama' | 'umi' | 'odori' | 'mori';

export interface DistrictDef {
  id: DistrictId;
  name: string;
  shortName: string;
  colStart: number;
  colEnd: number;
  rowStart: number;
  rowEnd: number;
  centerCol: number;
  centerRow: number;
}

export const DISTRICTS: readonly DistrictDef[] = [
  { id: 'minato', name: 'みなと（港湾）', shortName: 'みなと', colStart: 0, colEnd: 3, rowStart: 0, rowEnd: 3, centerCol: 1.5, centerRow: 1.5 },
  { id: 'machi', name: 'まち（旧市街）', shortName: 'まち', colStart: 4, colEnd: 7, rowStart: 0, rowEnd: 3, centerCol: 5.5, centerRow: 1.5 },
  { id: 'yama', name: 'やま（高原）', shortName: 'やま', colStart: 8, colEnd: 11, rowStart: 0, rowEnd: 3, centerCol: 9.5, centerRow: 1.5 },
  { id: 'umi', name: 'うみ（砂浜）', shortName: 'うみ', colStart: 0, colEnd: 3, rowStart: 4, rowEnd: 8, centerCol: 1.5, centerRow: 6 },
  { id: 'odori', name: 'おおどおり（大通り）', shortName: 'おおどおり', colStart: 4, colEnd: 7, rowStart: 4, rowEnd: 8, centerCol: 5.5, centerRow: 6 },
  { id: 'mori', name: 'もり（森林）', shortName: 'もり', colStart: 8, colEnd: 11, rowStart: 4, rowEnd: 8, centerCol: 9.5, centerRow: 6 },
] as const;

export type ChainId = 'todai' | 'fusha' | 'hansen' | 'onsen' | 'shinrin' | 'okan' | 'tenmon';

export type ChainTier = 1 | 2 | 3;

export interface ChainDef {
  id: ChainId;
  name: string;
  shortName: string;
  tier: ChainTier;
  tierLabel: string;
  motifDesc: string;
}

export const CHAIN_IDS: readonly ChainId[] = [
  'todai',
  'fusha',
  'hansen',
  'onsen',
  'shinrin',
  'okan',
  'tenmon',
] as const;

export const CHAINS: Record<ChainId, ChainDef> = {
  todai: { id: 'todai', name: '灯台ホテル', shortName: '灯台', tier: 1, tierLabel: '手頃', motifDesc: '海辺の灯台' },
  fusha: { id: 'fusha', name: '風車ホテル', shortName: '風車', tier: 1, tierLabel: '手頃', motifDesc: '丘の風車' },
  hansen: { id: 'hansen', name: '帆船ホテル', shortName: '帆船', tier: 2, tierLabel: '中堅', motifDesc: '港の帆船' },
  onsen: { id: 'onsen', name: '温泉ホテル', shortName: '温泉', tier: 2, tierLabel: '中堅', motifDesc: '湯煙の楼閣' },
  shinrin: { id: 'shinrin', name: '森林ホテル', shortName: '森林', tier: 2, tierLabel: '中堅', motifDesc: '木造ロッジ' },
  okan: { id: 'okan', name: '王冠ホテル', shortName: '王冠', tier: 3, tierLabel: '高級', motifDesc: '王冠タワー' },
  tenmon: { id: 'tenmon', name: '天文ホテル', shortName: '天文', tier: 3, tierLabel: '高級', motifDesc: '天文ドーム' },
};

export interface SeatDef {
  seatIndex: number;
  name: string;
  shortName: string;
  shapeName: string;
  colorToken: string;
  symbol: string;
}

export const SEAT_DEFS: readonly SeatDef[] = [
  { seatIndex: 0, name: '丸（紅）', shortName: '紅', shapeName: '丸', colorToken: 'var(--player-0)', symbol: '●' },
  { seatIndex: 1, name: '三角（蒼）', shortName: '蒼', shapeName: '三角', colorToken: 'var(--player-1)', symbol: '▲' },
  { seatIndex: 2, name: '四角（翠）', shortName: '翠', shapeName: '四角', colorToken: 'var(--player-2)', symbol: '■' },
  { seatIndex: 3, name: 'ひし形（琥珀）', shortName: '琥珀', shapeName: 'ひし形', colorToken: 'var(--player-3)', symbol: '◆' },
  { seatIndex: 4, name: '星（藤）', shortName: '藤', shapeName: '星', colorToken: 'var(--player-4)', symbol: '★' },
  { seatIndex: 5, name: '五角（銅）', shortName: '銅', shapeName: '五角', colorToken: 'var(--player-5)', symbol: '⬟' },
] as const;

export type BotPersonality = 'balanced' | 'aggressive' | 'piggyback';

export const BOT_PERSONALITY_LABELS: Record<BotPersonality, string> = {
  balanced: '堅実AI',
  aggressive: '積極AI',
  piggyback: '相乗りAI',
};

export type SecretGoalId =
  | 'diversified'
  | 'safe_leader'
  | 'budget_builder'
  | 'luxury_patron'
  | 'cash_reserve'
  | 'merger_maker';

export interface SecretGoalDef {
  id: SecretGoalId;
  name: string;
  bonus: number;
  shortRule: string;
  detail: string;
}

export const SECRET_GOALS: Record<SecretGoalId, SecretGoalDef> = {
  diversified: {
    id: 'diversified',
    name: '分散投資家',
    bonus: 1800,
    shortRule: '存続3社以上で各2株以上',
    detail: '終了時に盤上に存続しているホテル3社以上の株を、それぞれ2株以上保有していると達成。',
  },
  safe_leader: {
    id: 'safe_leader',
    name: '大都市の主',
    bonus: 1800,
    shortRule: '安全圏ホテルで筆頭株主',
    detail: '終了時に安全圏（11区画以上）のホテルで筆頭株主（同数1位含む）になっていると達成。',
  },
  budget_builder: {
    id: 'budget_builder',
    name: '手頃チェーン育成',
    bonus: 1600,
    shortRule: '灯台か風車で6株以上',
    detail: '終了時に灯台または風車ホテルが盤上に存続し、いずれかの株を6株以上保有していると達成。',
  },
  luxury_patron: {
    id: 'luxury_patron',
    name: '高級ホテル王',
    bonus: 1800,
    shortRule: '王冠か天文で1位か2位',
    detail: '終了時に王冠または天文ホテルが盤上に存続し、その筆頭または第2位株主になっていると達成。',
  },
  cash_reserve: {
    id: 'cash_reserve',
    name: '堅実資金運用',
    bonus: 1500,
    shortRule: '決算突入時に現金3,500G以上',
    detail: '決算突入時点（最終ボーナス・株精算の前）に手元現金を3,500G以上持っていると達成。',
  },
  merger_maker: {
    id: 'merger_maker',
    name: '再編の仕掛け人',
    bonus: 1800,
    shortRule: '合併を自分の手で2回以上',
    detail: '自分のタイル配置によってホテルの合併を2回以上発生させると達成。',
  },
};

export const SECRET_GOAL_IDS: readonly SecretGoalId[] = [
  'diversified',
  'safe_leader',
  'budget_builder',
  'luxury_patron',
  'cash_reserve',
  'merger_maker',
] as const;

export function tileToCoords(tileId: TileId): { col: number; row: number } {
  const row = Math.floor(tileId / COLS);
  const col = tileId % COLS;
  return { col, row };
}

export function coordsToTile(col: number, row: number): TileId {
  return row * COLS + col;
}

export function formatTileLabel(tileId: TileId): string {
  const { col, row } = tileToCoords(tileId);
  return `${col + 1}-${row + 1}`;
}

export function getDistrictForTile(tileId: TileId): DistrictDef {
  const { col, row } = tileToCoords(tileId);
  const found = DISTRICTS.find(
    (d) => col >= d.colStart && col <= d.colEnd && row >= d.rowStart && row <= d.rowEnd
  );
  return found ?? DISTRICTS[0]!;
}

export interface ChainFinancials {
  price: number;
  majorityBonus: number;
  minorityBonus: number;
  foundingPrice: number;
  isSafe: boolean;
  isEndSize: boolean;
}

export function getChainTierOffset(tier: ChainTier): number {
  return (tier - 1) * 100;
}

export function getChainFinancials(chainId: ChainId, size: number): ChainFinancials {
  const tierOffset = getChainTierOffset(CHAINS[chainId].tier);
  const foundingPrice = 200 + tierOffset;
  if (size < 2) {
    return {
      price: 0,
      majorityBonus: 0,
      minorityBonus: 0,
      foundingPrice,
      isSafe: false,
      isEndSize: false,
    };
  }
  let base = 200;
  if (size === 2) base = 200;
  else if (size === 3) base = 300;
  else if (size === 4) base = 400;
  else if (size === 5) base = 500;
  else if (size <= 10) base = 600;
  else if (size <= 20) base = 700;
  else if (size <= 30) base = 800;
  else if (size <= 40) base = 900;
  else base = 1000;

  const price = base + tierOffset;
  return {
    price,
    majorityBonus: price * 10,
    minorityBonus: price * 5,
    foundingPrice,
    isSafe: size >= SAFE_CHAIN_SIZE,
    isEndSize: size >= END_GAME_CHAIN_SIZE,
  };
}

export function formatMoney(amount: number): string {
  return `${amount.toLocaleString('ja-JP')}G`;
}

export const TURN_TIMER_OPTIONS = [60, 90, 0] as const; // 0 = 無制限
