import type { ArtistId, AuctionType, BotPersona, PaintingCard, PatronPolicyId } from './types';

export const GAME_SCHEMA_VERSION = 1;
export const MAX_SEATS = 5;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 5;
export const TOTAL_SEASONS = 4;
export const SEASON_END_CARD_COUNT = 5;
export const BASE_STARTING_CASH = 100;
export const TURN_ORDER_CASH_STEP = 2;
export const SEASON_VALUE_TILES = [30, 20, 10] as const;
export const GALLERY_ZERO_SUBSIDY = 8;
export const PATRON_BONUS_AMOUNT = 25;
export const DEFAULT_TURN_TIMER_SECONDS = 60;
export const DEFAULT_OPEN_GAVEL_SECONDS = 12;

export interface SeatDef {
  seatIndex: number;
  label: string;
  shape: 'circle' | 'diamond' | 'triangle' | 'hex' | 'star';
  shapeName: string;
  colorToken: string;
}

export const SEAT_DEFS: readonly SeatDef[] = [
  { seatIndex: 0, label: '席1', shape: 'circle', shapeName: '丸', colorToken: 'var(--player-0)' },
  { seatIndex: 1, label: '席2', shape: 'diamond', shapeName: 'ひし形', colorToken: 'var(--player-1)' },
  { seatIndex: 2, label: '席3', shape: 'triangle', shapeName: '三角', colorToken: 'var(--player-2)' },
  { seatIndex: 3, label: '席4', shape: 'hex', shapeName: '六角', colorToken: 'var(--player-3)' },
  { seatIndex: 4, label: '席5', shape: 'star', shapeName: '星', colorToken: 'var(--player-4)' },
] as const;

export interface ArtistDef {
  id: ArtistId;
  name: string;
  shortName: string;
  motifName: string;
  motifDesc: string;
  cardCount: number;
  tiePriority: number; // 1 = scarcest (wins ties)
  distribution: Record<AuctionType, number>;
}

/**
 * 5 artists ordered strictly left-to-right by scarcity.
 * Visual differentiation uses sculptural isometric motifs & frame geometry (not 5 rainbow hues).
 */
export const ARTIST_ORDER: readonly ArtistId[] = [
  'tsukikage',
  'sunahara',
  'kazami',
  'morino',
  'hoshino',
] as const;

export const ARTISTS: Record<ArtistId, ArtistDef> = {
  tsukikage: {
    id: 'tsukikage',
    name: '月影 凛',
    shortName: '月影',
    motifName: '月塔',
    motifDesc: '三日月と尖塔',
    cardCount: 12,
    tiePriority: 1,
    distribution: { OPEN: 3, ONCE_AROUND: 3, SEALED: 2, FIXED_PRICE: 2, DOUBLE: 2 },
  },
  sunahara: {
    id: 'sunahara',
    name: '砂原 朔',
    shortName: '砂原',
    motifName: '砂時計',
    motifDesc: '双円錐の砂時計',
    cardCount: 13,
    tiePriority: 2,
    distribution: { OPEN: 3, ONCE_AROUND: 3, SEALED: 3, FIXED_PRICE: 2, DOUBLE: 2 },
  },
  kazami: {
    id: 'kazami',
    name: '風見 湊',
    shortName: '風見',
    motifName: '帆船',
    motifDesc: '幾何学の帆船',
    cardCount: 14,
    tiePriority: 3,
    distribution: { OPEN: 3, ONCE_AROUND: 3, SEALED: 3, FIXED_PRICE: 3, DOUBLE: 2 },
  },
  morino: {
    id: 'morino',
    name: '森野 樹',
    shortName: '森野',
    motifName: '巨木',
    motifDesc: '枝葉の巨木',
    cardCount: 15,
    tiePriority: 4,
    distribution: { OPEN: 3, ONCE_AROUND: 3, SEALED: 3, FIXED_PRICE: 3, DOUBLE: 3 },
  },
  hoshino: {
    id: 'hoshino',
    name: '星野 昴',
    shortName: '星野',
    motifName: '天球儀',
    motifDesc: '環付き天球儀',
    cardCount: 16,
    tiePriority: 5,
    distribution: { OPEN: 4, ONCE_AROUND: 3, SEALED: 3, FIXED_PRICE: 3, DOUBLE: 3 },
  },
};

export interface AuctionTypeDef {
  id: AuctionType;
  label: string;
  shortLabel: string;
  summary: string;
  ruleTip: string;
}

export const AUCTION_TYPES: Record<AuctionType, AuctionTypeDef> = {
  OPEN: {
    id: 'OPEN',
    label: '公開競り',
    shortLabel: '公開',
    summary: '全員が自由に入札し、最高額が落札',
    ruleTip: '現在の最高額より高い金額を何度でも入札できます。他の全員がパスすると決着します。',
  },
  ONCE_AROUND: {
    id: 'ONCE_AROUND',
    label: '一巡競り',
    shortLabel: '一巡',
    summary: '主催者の左から1回ずつ入札し、主催者が最後',
    ruleTip: '1人1回だけ上乗せまたはパスを選べます。最後に主催者が決めます。',
  },
  SEALED: {
    id: 'SEALED',
    label: '秘密入札',
    shortLabel: '秘密',
    summary: '全員同時に金額を伏せて入札',
    ruleTip: '一斉公開で最高額が落札。同額のときは主催者に近い順（主催者最優先）で決まります。',
  },
  FIXED_PRICE: {
    id: 'FIXED_PRICE',
    label: '指値販売',
    shortLabel: '指値',
    summary: '主催者が定価を提示し、順に購入可否を選択',
    ruleTip: '最初に「買う」と言った人が落札。全員が断ると主催者が自分でその定価を銀行へ払います。',
  },
  DOUBLE: {
    id: 'DOUBLE',
    label: 'ダブル出品',
    shortLabel: 'ダブル',
    summary: '同じ作家の通常カードを重ねて2枚セット競売',
    ruleTip: '他人が重ねると主催権もその人へ移ります。誰も重ねなければ出品者が0Gで受け取ります。',
  },
};

export const DEAL_TABLE: Record<number, readonly [number, number, number, number]> = {
  3: [10, 6, 6, 0],
  4: [9, 4, 4, 0],
  5: [8, 3, 3, 0],
};

export interface PatronPolicyDef {
  id: PatronPolicyId;
  name: string;
  shortDesc: string;
  conditionText: string;
  bonus: number;
}

export const PATRON_POLICY_IDS: readonly PatronPolicyId[] = [
  'scarce_patron',
  'diverse_curator',
  'season_sweep',
  'master_dealer',
  'eye_for_value',
  'top_trend',
] as const;

export const PATRON_POLICIES: Record<PatronPolicyId, PatronPolicyDef> = {
  scarce_patron: {
    id: 'scarce_patron',
    name: '希少作家の後援',
    shortDesc: '月影か砂原を累計50G以上へ',
    conditionText: '全4シーズン終了時、月影または砂原の累積価値が50G以上',
    bonus: PATRON_BONUS_AMOUNT,
  },
  diverse_curator: {
    id: 'diverse_curator',
    name: '多彩な収集家',
    shortDesc: '3作家以上・合計5枚以上落札',
    conditionText: '全4シーズンで3人以上の作家の作品を合計5枚以上落札',
    bonus: PATRON_BONUS_AMOUNT,
  },
  season_sweep: {
    id: 'season_sweep',
    name: '勝負の買い占め',
    shortDesc: '1シーズンで3枚以上落札',
    conditionText: 'いずれか1シーズン中に3枚以上の作品を落札',
    bonus: PATRON_BONUS_AMOUNT,
  },
  master_dealer: {
    id: 'master_dealer',
    name: '敏腕オークショニア',
    shortDesc: '他者への累計売却益80G以上',
    conditionText: '自分の出品を他プレイヤーに買わせた累計売却益が80G以上',
    bonus: PATRON_BONUS_AMOUNT,
  },
  eye_for_value: {
    id: 'eye_for_value',
    name: '目利きギャラリスト',
    shortDesc: '価値付き作品を累計4枚以上',
    conditionText: '決算で10G以上の値がついた作品を累計4枚以上落札',
    bonus: PATRON_BONUS_AMOUNT,
  },
  top_trend: {
    id: 'top_trend',
    name: '頂点作家の推挙',
    shortDesc: '最終1位作家の作品を2枚以上',
    conditionText: '全4シーズン終了時に累積価値1位（同率可）の作家の作品を2枚以上落札',
    bonus: PATRON_BONUS_AMOUNT,
  },
};

export const BOT_PERSONAS: ReadonlyArray<{ id: BotPersona; name: string; desc: string }> = [
  { id: 'conservative', name: '堅実AI', desc: '値崩れを避けて手堅く利ざやを狙います' },
  { id: 'aggressive', name: '強気AI', desc: '人気作家とダブル出品を積極的に競り上げます' },
  { id: 'trend', name: '相場AI', desc: '出枚数と累積価値を見て先行投資します' },
];

export const BOT_NAMES = ['ミナミAI', 'レンAI', 'カエデAI', 'ソラAI', 'ハルAI'] as const;

const WORK_TITLES: Record<ArtistId, readonly string[]> = {
  tsukikage: [
    '宵の尖塔', '薄い月光', '静かな満潮', '銀の階段',
    '夜露の回廊', '影の時計台', '白夜の水門', '藍の屋根',
    '三日月の庭', '霜の鐘楼', '遠い灯り', '黎明の塔',
  ],
  sunahara: [
    '乾いた午刻', '粒の旋律', '赤土の風', '傾く砂丘',
    '琥珀の刻', '陽炎の門', '風の窪地', '午後の影',
    '黄昏の粒', '白い干潟', '遠雷の丘', '砂の記憶', '夕暮れの層',
  ],
  kazami: [
    '朝凪の帆', '水平の線', '白い航跡', '岬の風車',
    '港の三角', '青い波紋', '午前の追い風', '灯台の影',
    '遠い水平線', '潮目の音', '夏の帆影', '凪の桟橋', '秋の海風', '夕波の舟',
  ],
  morino: [
    '深い木漏れ日', '苔の幹', '朝の枝葉', '静かな根',
    '雨上がりの森', '翠のアーチ', '風のざわめき', '光る若葉',
    '古い年輪', '霧の小径', '陽だまりの梢', '秋色の実', '夕暮れの林', '霜の枝', '新緑の柱',
  ],
  hoshino: [
    '北の軌道', '銀の環', '遠い星座', '青い子午線',
    '真夜中の儀', '微かな彗星', '春の星図', '傾く黄道',
    '夏の天頂', '静かな銀河', '秋の南天', '光の座標', '冬の小円', '暁の明星', '双星の輪', '宇宙の庭',
  ],
};

const AUCTION_ORDER: readonly AuctionType[] = [
  'OPEN',
  'ONCE_AROUND',
  'SEALED',
  'FIXED_PRICE',
  'DOUBLE',
];

export function createFullDeck(): PaintingCard[] {
  const deck: PaintingCard[] = [];
  for (const artistId of ARTIST_ORDER) {
    const def = ARTISTS[artistId];
    const titles = WORK_TITLES[artistId];
    let serial = 0;
    for (const auctionType of AUCTION_ORDER) {
      const count = def.distribution[auctionType];
      for (let i = 0; i < count; i++) {
        const titleBody = titles[serial] ?? `作品 ${serial + 1}`;
        deck.push({
          id: `${artistId}-${auctionType.toLowerCase()}-${i + 1}`,
          artistId,
          auctionType,
          title: `${def.shortName}《${titleBody}》`,
          serial: serial + 1,
        });
        serial++;
      }
    }
  }
  return deck;
}

export function emptyArtistCounts(): Record<ArtistId, number> {
  return {
    tsukikage: 0,
    sunahara: 0,
    kazami: 0,
    morino: 0,
    hoshino: 0,
  };
}

export function getCumulativeArtistValue(
  artistSeasonValues: ReadonlyArray<Record<ArtistId, number>>,
  artistId: ArtistId,
  upToSeasonIndex?: number
): number {
  const limit = upToSeasonIndex === undefined ? artistSeasonValues.length - 1 : upToSeasonIndex;
  let total = 0;
  for (let s = 0; s <= limit && s < artistSeasonValues.length; s++) {
    total += artistSeasonValues[s]?.[artistId] ?? 0;
  }
  return total;
}

export function formatG(amount: number): string {
  return `${Math.round(amount).toLocaleString('ja-JP')}G`;
}

export function formatSignedG(amount: number): string {
  const rounded = Math.round(amount);
  if (rounded > 0) return `+${rounded.toLocaleString('ja-JP')}G`;
  return `${rounded.toLocaleString('ja-JP')}G`;
}
