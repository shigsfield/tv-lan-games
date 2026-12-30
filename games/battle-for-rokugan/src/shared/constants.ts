import type {
  BorderDef,
  ClanDef,
  ClanId,
  CombatToken,
  InitiativeCardDef,
  ProvinceDef,
  SeatEmblem,
  SeatId,
  SecretObjectiveDef,
  TerritoryCardDef,
  TerritoryDef,
} from './types';

export const MAX_SEATS = 5;
export const TOTAL_ROUNDS = 5;
export const HAND_TARGET_SIZE = 6;
export const TOKENS_PER_CLAN = 27;

export const SEAT_EMBLEMS: readonly SeatEmblem[] = ['circle', 'diamond', 'triangle', 'hexagon', 'star'];

export const SEAT_LABELS: readonly string[] = ['壱', '弐', '参', '肆', '伍'];

export const SETUP_EXTRA_PROVINCES_BY_COUNT: Record<number, number> = {
  2: 11,
  3: 7,
  4: 5,
  5: 4,
};

export const MANUAL_SETUP_PICKS_PER_PLAYER = 2;

export const CLAN_LIST: readonly ClanDef[] = [
  {
    id: 'crab',
    name: '蟹氏族',
    shortName: '蟹',
    abilityName: '堅牢な守備',
    abilityShort: '表向き支配トークン1枚ごとの防衛戦力が+2（通常+1）',
    capitalProvinceId: 'wall_cape',
    homeTerritoryId: 'crab_coast',
    specialToken: { kind: 'navy', strength: 3, label: '海軍 3' },
  },
  {
    id: 'crane',
    name: '鶴氏族',
    shortName: '鶴',
    abilityName: '宮廷の威信',
    abilityShort: '合戦で最高戦力が同点のとき、攻撃・防衛を問わず勝利する',
    capitalProvinceId: 'heron_palace',
    homeTerritoryId: 'crane_shore',
    specialToken: { kind: 'diplomacy', strength: 0, label: '外交（2枚目）' },
  },
  {
    id: 'dragon',
    name: '龍氏族',
    shortName: '龍',
    abilityName: '山岳の慧眼',
    abilityShort: '補充時に1枚多く引き、おとり以外の1枚を選んで山札へ戻す',
    capitalProvinceId: 'cloud_castle',
    homeTerritoryId: 'dragon_peaks',
    specialToken: { kind: 'blessing', strength: 3, label: '加護 +3' },
  },
  {
    id: 'lion',
    name: '獅子氏族',
    shortName: '獅子',
    abilityName: '威風の布陣',
    abilityShort: '自領中央に置いた「おとり」は防衛戦力+2として戦う（終了後手元へ戻る）',
    capitalProvinceId: 'valor_castle',
    homeTerritoryId: 'lion_plains',
    specialToken: { kind: 'army', strength: 6, label: '陸軍 6' },
  },
  {
    id: 'phoenix',
    name: '鳳凰氏族',
    shortName: '鳳凰',
    abilityName: '霊焔の転移',
    abilityShort: '手番開始時（各ラウンド1回）、手札と盤面の自分の裏向き駒を入れ替え可',
    capitalProvinceId: 'flame_shrine',
    homeTerritoryId: 'phoenix_woods',
    specialToken: { kind: 'blessing', strength: 3, label: '加護 +3' },
  },
  {
    id: 'scorpion',
    name: '蠍氏族',
    shortName: '蠍',
    abilityName: '影の密偵',
    abilityShort: '手番開始時（各ラウンド1回）、他家の裏向き駒1枚を密かに覗き見できる',
    capitalProvinceId: 'shadow_keep',
    homeTerritoryId: 'scorpion_basin',
    specialToken: { kind: 'shinobi', strength: 3, label: '忍び 3' },
  },
  {
    id: 'unicorn',
    name: '麒麟氏族',
    shortName: '麒麟',
    abilityName: '疾風の騎兵',
    abilityShort: '攻撃時、その州に印刷された固有の防衛ボーナス（城砦+1/+2）を無視する',
    capitalProvinceId: 'gale_fort',
    homeTerritoryId: 'unicorn_steppe',
    specialToken: { kind: 'raid', strength: 0, label: '襲撃（2枚目）' },
  },
];

export const CLAN_MAP: Record<ClanId, ClanDef> = Object.fromEntries(
  CLAN_LIST.map((c) => [c.id, c])
) as Record<ClanId, ClanDef>;

export const TERRITORIES: readonly TerritoryDef[] = [
  {
    id: 'dragon_peaks',
    name: '雲嶺の山岳',
    motif: 'mountain',
    isShadowlands: false,
    provinceIds: ['cloud_castle', 'jade_valley', 'frost_pass'],
    labelX: 350,
    labelY: 96,
    regionKey: 'north',
  },
  {
    id: 'phoenix_woods',
    name: '霊峰の松林',
    motif: 'lantern',
    isShadowlands: false,
    provinceIds: ['flame_shrine', 'quiet_woods', 'mist_shore'],
    labelX: 644,
    labelY: 74,
    regionKey: 'north',
  },
  {
    id: 'unicorn_steppe',
    name: '疾風の草原',
    motif: 'steed',
    isShadowlands: false,
    provinceIds: ['gale_fort', 'gold_river', 'dusk_pasture'],
    labelX: 148,
    labelY: 256,
    regionKey: 'west',
  },
  {
    id: 'lion_plains',
    name: '黄金の平野',
    motif: 'banner',
    isShadowlands: false,
    provinceIds: ['valor_castle', 'grain_plain', 'old_gate'],
    labelX: 468,
    labelY: 252,
    regionKey: 'center',
  },
  {
    id: 'imperial_capital',
    name: '翡翠の都',
    motif: 'pagoda',
    isShadowlands: false,
    provinceIds: ['emerald_city', 'sakura_garden', 'river_crossing'],
    labelX: 540,
    labelY: 392,
    regionKey: 'center',
  },
  {
    id: 'scorpion_basin',
    name: '霧隠れの盆地',
    motif: 'mask',
    isShadowlands: false,
    provinceIds: ['shadow_keep', 'crimson_inn', 'bamboo_village'],
    labelX: 294,
    labelY: 426,
    regionKey: 'west',
  },
  {
    id: 'crane_shore',
    name: '白鷺の海岸',
    motif: 'fan',
    isShadowlands: false,
    provinceIds: ['heron_palace', 'pearl_beach', 'koto_village'],
    labelX: 720,
    labelY: 472,
    regionKey: 'east',
  },
  {
    id: 'eastern_isles',
    name: '潮騒の群島',
    motif: 'anchor',
    isShadowlands: false,
    provinceIds: ['tide_island', 'coral_isle'],
    labelX: 888,
    labelY: 326,
    regionKey: 'east',
  },
  {
    id: 'crab_coast',
    name: '鉄壁の湾岸',
    motif: 'wall',
    isShadowlands: false,
    provinceIds: ['wall_cape', 'white_bay', 'forge_valley'],
    labelX: 418,
    labelY: 542,
    regionKey: 'south',
  },
  {
    id: 'shadow_north',
    name: '影の地・北門',
    motif: 'oni',
    isShadowlands: true,
    provinceIds: ['blighted_gate'],
    labelX: 78,
    labelY: 468,
    regionKey: 'south',
  },
  {
    id: 'shadow_south',
    name: '影の地・深淵',
    motif: 'darkflame',
    isShadowlands: true,
    provinceIds: ['abyss_crater'],
    labelX: 84,
    labelY: 632,
    regionKey: 'south',
  },
];

export const TERRITORY_MAP: Record<string, TerritoryDef> = Object.fromEntries(
  TERRITORIES.map((t) => [t.id, t])
);

/**
 * 28 provinces arranged on a clean 1000×660 planar vector map.
 * Main landmass fills x: 75..785, y: 55..615; Eastern Isles sit at x: 825..955, y: 190..445.
 */
export const PROVINCES: readonly ProvinceDef[] = [
  // Dragon Peaks (north-west)
  {
    id: 'cloud_castle',
    territoryId: 'dragon_peaks',
    name: '雲嶺の城',
    flowers: 1,
    printedDefense: 1,
    isCoastal: false,
    capitalClan: 'dragon',
    cx: 268,
    cy: 112,
    path: 'M176,66 L326,56 L354,132 L252,174 L172,140 Z',
  },
  {
    id: 'jade_valley',
    territoryId: 'dragon_peaks',
    name: '翡翠の渓谷',
    flowers: 2,
    printedDefense: 0,
    isCoastal: false,
    cx: 416,
    cy: 108,
    path: 'M326,56 L496,60 L492,150 L354,132 Z',
  },
  {
    id: 'frost_pass',
    territoryId: 'dragon_peaks',
    name: '霧氷の峠',
    flowers: 1,
    printedDefense: 0,
    isCoastal: false,
    cx: 344,
    cy: 184,
    path: 'M252,174 L354,132 L456,160 L422,228 L294,230 Z',
  },

  // Phoenix Woods (north-east)
  {
    id: 'flame_shrine',
    territoryId: 'phoenix_woods',
    name: '霊焔の社',
    flowers: 1,
    printedDefense: 1,
    isCoastal: true,
    capitalClan: 'phoenix',
    cx: 704,
    cy: 116,
    path: 'M628,58 L774,78 L788,162 L662,172 L614,126 Z',
    coastalAnchor: { x: 800, y: 120 },
  },
  {
    id: 'quiet_woods',
    territoryId: 'phoenix_woods',
    name: '静寂の森',
    flowers: 2,
    printedDefense: 0,
    isCoastal: false,
    cx: 560,
    cy: 122,
    path: 'M496,60 L628,58 L614,126 L628,188 L492,150 Z',
  },
  {
    id: 'mist_shore',
    territoryId: 'phoenix_woods',
    name: '朝霧の磯',
    flowers: 1,
    printedDefense: 0,
    isCoastal: true,
    cx: 702,
    cy: 222,
    path: 'M628,188 L662,172 L788,162 L782,262 L636,270 Z',
    coastalAnchor: { x: 798, y: 218 },
  },

  // Unicorn Steppe (west)
  {
    id: 'gale_fort',
    territoryId: 'unicorn_steppe',
    name: '疾風の砦',
    flowers: 1,
    printedDefense: 1,
    isCoastal: false,
    capitalClan: 'unicorn',
    cx: 150,
    cy: 204,
    path: 'M84,158 L172,140 L252,174 L232,268 L94,258 Z',
  },
  {
    id: 'gold_river',
    territoryId: 'unicorn_steppe',
    name: '砂金の河原',
    flowers: 2,
    printedDefense: 0,
    isCoastal: false,
    cx: 228,
    cy: 300,
    path: 'M232,268 L252,174 L294,230 L282,326 L186,348 Z',
  },
  {
    id: 'dusk_pasture',
    territoryId: 'unicorn_steppe',
    name: '夕凪の牧野',
    flowers: 1,
    printedDefense: 0,
    isCoastal: true,
    cx: 124,
    cy: 326,
    path: 'M94,258 L232,268 L186,348 L128,402 L68,360 Z',
    coastalAnchor: { x: 64, y: 314 },
  },

  // Lion Plains (upper center)
  {
    id: 'valor_castle',
    territoryId: 'lion_plains',
    name: '武門の城',
    flowers: 1,
    printedDefense: 1,
    isCoastal: false,
    capitalClan: 'lion',
    cx: 486,
    cy: 214,
    path: 'M456,160 L492,150 L560,178 L544,264 L422,228 Z',
  },
  {
    id: 'grain_plain',
    territoryId: 'lion_plains',
    name: '穂波の郷',
    flowers: 2,
    printedDefense: 0,
    isCoastal: false,
    cx: 590,
    cy: 244,
    path: 'M560,178 L628,188 L636,270 L544,264 Z',
  },
  {
    id: 'old_gate',
    territoryId: 'lion_plains',
    name: '古道の関',
    flowers: 1,
    printedDefense: 0,
    isCoastal: false,
    cx: 386,
    cy: 282,
    path: 'M294,230 L422,228 L460,296 L388,334 L282,326 Z',
  },

  // Scorpion Basin (mid-west)
  {
    id: 'shadow_keep',
    territoryId: 'scorpion_basin',
    name: '影縫いの城',
    flowers: 1,
    printedDefense: 1,
    isCoastal: false,
    capitalClan: 'scorpion',
    cx: 312,
    cy: 386,
    path: 'M282,326 L388,334 L394,424 L272,442 L226,386 Z',
  },
  {
    id: 'crimson_inn',
    territoryId: 'scorpion_basin',
    name: '紅蓮の宿',
    flowers: 2,
    printedDefense: 0,
    isCoastal: false,
    cx: 192,
    cy: 392,
    path: 'M186,348 L282,326 L226,386 L272,442 L152,438 L128,402 Z',
  },
  {
    id: 'bamboo_village',
    territoryId: 'scorpion_basin',
    name: '竹林の隠れ里',
    flowers: 1,
    printedDefense: 0,
    isCoastal: false,
    cx: 344,
    cy: 472,
    path: 'M272,442 L394,424 L424,492 L308,522 L254,484 Z',
  },

  // Imperial Capital (center-east)
  {
    id: 'sakura_garden',
    territoryId: 'imperial_capital',
    name: '桜花の御苑',
    flowers: 2,
    printedDefense: 0,
    isCoastal: false,
    cx: 500,
    cy: 318,
    path: 'M422,228 L544,264 L574,344 L468,368 L460,296 Z',
  },
  {
    id: 'river_crossing',
    territoryId: 'imperial_capital',
    name: '大河の渡し',
    flowers: 2,
    printedDefense: 0,
    isCoastal: false,
    cx: 454,
    cy: 416,
    path: 'M388,334 L460,296 L468,368 L528,412 L424,492 L394,424 Z',
  },
  {
    id: 'emerald_city',
    territoryId: 'imperial_capital',
    name: '翡翠の帝都',
    flowers: 3,
    printedDefense: 1,
    isCoastal: true,
    cx: 604,
    cy: 344,
    path: 'M544,264 L636,270 L668,358 L574,388 L574,344 Z',
    coastalAnchor: { x: 678, y: 314 },
  },

  // Crane Shore (east coast)
  {
    id: 'heron_palace',
    territoryId: 'crane_shore',
    name: '白鷺の宮',
    flowers: 1,
    printedDefense: 1,
    isCoastal: true,
    capitalClan: 'crane',
    cx: 726,
    cy: 340,
    path: 'M636,270 L782,262 L788,368 L668,358 Z',
    coastalAnchor: { x: 800, y: 316 },
  },
  {
    id: 'pearl_beach',
    territoryId: 'crane_shore',
    name: '真珠の浜',
    flowers: 2,
    printedDefense: 0,
    isCoastal: true,
    cx: 696,
    cy: 422,
    path: 'M574,388 L668,358 L788,368 L748,468 L614,478 L528,412 Z',
    coastalAnchor: { x: 786, y: 424 },
  },
  {
    id: 'koto_village',
    territoryId: 'crane_shore',
    name: '琴音の里',
    flowers: 2,
    printedDefense: 0,
    isCoastal: true,
    cx: 606,
    cy: 518,
    path: 'M528,412 L614,478 L718,496 L640,574 L518,546 Z',
    coastalAnchor: { x: 702, y: 552 },
  },

  // Eastern Isles (sea island territory)
  {
    id: 'tide_island',
    territoryId: 'eastern_isles',
    name: '潮騒の本島',
    flowers: 2,
    printedDefense: 0,
    isCoastal: true,
    cx: 892,
    cy: 266,
    path: 'M842,208 L938,200 L954,288 L884,312 L836,276 Z',
    coastalAnchor: { x: 822, y: 244 },
  },
  {
    id: 'coral_isle',
    territoryId: 'eastern_isles',
    name: '珊瑚の離れ島',
    flowers: 2,
    printedDefense: 0,
    isCoastal: true,
    cx: 888,
    cy: 386,
    path: 'M846,336 L934,340 L942,424 L852,438 L832,386 Z',
    coastalAnchor: { x: 820, y: 388 },
  },

  // Crab Coast (south)
  {
    id: 'forge_valley',
    territoryId: 'crab_coast',
    name: '鍛冶の谷',
    flowers: 1,
    printedDefense: 0,
    isCoastal: false,
    cx: 468,
    cy: 504,
    path: 'M424,492 L528,412 L518,546 L418,548 Z',
  },
  {
    id: 'wall_cape',
    territoryId: 'crab_coast',
    name: '城壁の岬',
    flowers: 1,
    printedDefense: 1,
    isCoastal: true,
    capitalClan: 'crab',
    cx: 334,
    cy: 572,
    path: 'M254,484 L308,522 L418,548 L404,614 L268,610 Z',
    coastalAnchor: { x: 334, y: 632 },
  },
  {
    id: 'white_bay',
    territoryId: 'crab_coast',
    name: '白波の浦',
    flowers: 2,
    printedDefense: 0,
    isCoastal: true,
    cx: 506,
    cy: 586,
    path: 'M418,548 L518,546 L608,582 L532,626 L404,614 Z',
    coastalAnchor: { x: 518, y: 634 },
  },

  // Shadowlands (south-west, single-province territories, 0 honor)
  {
    id: 'blighted_gate',
    territoryId: 'shadow_north',
    name: '朽ちた関門',
    flowers: 0,
    printedDefense: 1,
    isCoastal: false,
    cx: 172,
    cy: 478,
    path: 'M98,434 L152,438 L254,484 L238,526 L104,522 Z',
  },
  {
    id: 'abyss_crater',
    territoryId: 'shadow_south',
    name: '奈落の火口',
    flowers: 0,
    printedDefense: 2,
    isCoastal: true,
    cx: 178,
    cy: 574,
    path: 'M104,522 L238,526 L268,610 L118,616 L86,574 Z',
    coastalAnchor: { x: 84, y: 608 },
  },
];

export const PROVINCE_MAP: Record<string, ProvinceDef> = Object.fromEntries(
  PROVINCES.map((p) => [p.id, p])
);

const RAW_LAND_EDGES: ReadonlyArray<[string, string]> = [
  // Dragon Peaks internal & neighbors
  ['cloud_castle', 'jade_valley'],
  ['cloud_castle', 'frost_pass'],
  ['cloud_castle', 'gale_fort'],
  ['jade_valley', 'frost_pass'],
  ['jade_valley', 'quiet_woods'],
  ['jade_valley', 'valor_castle'],
  ['frost_pass', 'gale_fort'],
  ['frost_pass', 'gold_river'],
  ['frost_pass', 'valor_castle'],
  ['frost_pass', 'old_gate'],

  // Phoenix Woods internal & neighbors
  ['flame_shrine', 'quiet_woods'],
  ['flame_shrine', 'mist_shore'],
  ['quiet_woods', 'valor_castle'],
  ['quiet_woods', 'grain_plain'],
  ['quiet_woods', 'mist_shore'],
  ['mist_shore', 'grain_plain'],
  ['mist_shore', 'heron_palace'],

  // Unicorn Steppe internal & neighbors
  ['gale_fort', 'gold_river'],
  ['gale_fort', 'dusk_pasture'],
  ['gold_river', 'dusk_pasture'],
  ['gold_river', 'old_gate'],
  ['gold_river', 'shadow_keep'],
  ['gold_river', 'crimson_inn'],
  ['dusk_pasture', 'crimson_inn'],

  // Lion Plains internal & neighbors
  ['valor_castle', 'grain_plain'],
  ['valor_castle', 'old_gate'],
  ['valor_castle', 'sakura_garden'],
  ['grain_plain', 'sakura_garden'],
  ['grain_plain', 'emerald_city'],
  ['grain_plain', 'heron_palace'],
  ['old_gate', 'shadow_keep'],
  ['old_gate', 'sakura_garden'],
  ['old_gate', 'river_crossing'],

  // Scorpion Basin internal & neighbors
  ['shadow_keep', 'crimson_inn'],
  ['shadow_keep', 'bamboo_village'],
  ['shadow_keep', 'river_crossing'],
  ['crimson_inn', 'bamboo_village'],
  ['crimson_inn', 'blighted_gate'],
  ['bamboo_village', 'river_crossing'],
  ['bamboo_village', 'forge_valley'],
  ['bamboo_village', 'wall_cape'],
  ['bamboo_village', 'blighted_gate'],

  // Imperial Capital internal & neighbors
  ['sakura_garden', 'river_crossing'],
  ['sakura_garden', 'emerald_city'],
  ['river_crossing', 'emerald_city'],
  ['river_crossing', 'pearl_beach'],
  ['river_crossing', 'koto_village'],
  ['river_crossing', 'forge_valley'],
  ['emerald_city', 'heron_palace'],
  ['emerald_city', 'pearl_beach'],

  // Crane Shore internal & neighbors
  ['heron_palace', 'pearl_beach'],
  ['pearl_beach', 'koto_village'],
  ['koto_village', 'forge_valley'],
  ['koto_village', 'white_bay'],

  // Eastern Isles internal
  ['tide_island', 'coral_isle'],

  // Crab Coast internal & neighbors
  ['forge_valley', 'wall_cape'],
  ['forge_valley', 'white_bay'],
  ['wall_cape', 'white_bay'],
  ['wall_cape', 'blighted_gate'],
  ['wall_cape', 'abyss_crater'],

  // Shadowlands internal
  ['blighted_gate', 'abyss_crater'],
];

export const BORDERS: readonly BorderDef[] = [
  ...RAW_LAND_EDGES.map(([a, b]) => {
    const pa = PROVINCE_MAP[a]!;
    const pb = PROVINCE_MAP[b]!;
    const [first, second] = a < b ? [a, b] : [b, a];
    return {
      id: `land:${first}:${second}`,
      kind: 'land' as const,
      provinceA: first,
      provinceB: second,
      x: Math.round((pa.cx + pb.cx) / 2),
      y: Math.round((pa.cy + pb.cy) / 2),
    };
  }),
  ...PROVINCES.filter((p) => p.isCoastal && p.coastalAnchor).map((p) => ({
    id: `sea:${p.id}`,
    kind: 'coastal' as const,
    provinceA: p.id,
    x: p.coastalAnchor!.x,
    y: p.coastalAnchor!.y,
  })),
];

export const BORDER_MAP: Record<string, BorderDef> = Object.fromEntries(
  BORDERS.map((b) => [b.id, b])
);

export function getLandNeighbors(provinceId: string): string[] {
  const out: string[] = [];
  for (const b of BORDERS) {
    if (b.kind !== 'land' || !b.provinceB) continue;
    if (b.provinceA === provinceId) out.push(b.provinceB);
    else if (b.provinceB === provinceId) out.push(b.provinceA);
  }
  return out;
}

export function getBordersOfProvince(provinceId: string): BorderDef[] {
  return BORDERS.filter((b) => b.provinceA === provinceId || b.provinceB === provinceId);
}

/**
 * 22 Territory Cards (2 per territory, 1 randomly selected per match).
 */
export const TERRITORY_CARDS: readonly TerritoryCardDef[] = [
  // Dragon Peaks
  { id: 'tc_dragon_1', territoryId: 'dragon_peaks', name: '仙山の聖域', shortDesc: '任意の非封鎖州1つに「聖域」（敵からの攻撃不可）を置く', isShadowlands: false, effect: 'place_shrine', needsProvince: 'any_non_locked' },
  { id: 'tc_dragon_2', territoryId: 'dragon_peaks', name: '山頂の修行', shortDesc: '捨て札の戦闘トークンをランダムに2枚山札へ戻す', isShadowlands: false, effect: 'recall_discard_2' },
  // Phoenix Woods
  { id: 'tc_phoenix_1', territoryId: 'phoenix_woods', name: '霊光の加護', shortDesc: '「加護 +2」トークン1枚を即座に手札へ加える', isShadowlands: false, effect: 'grant_blessing_draw' },
  { id: 'tc_phoenix_2', territoryId: 'phoenix_woods', name: '松林の瑞兆', shortDesc: '任意の非封鎖州1つに「名誉 +2」印を置く', isShadowlands: false, effect: 'place_honor2', needsProvince: 'any_non_locked' },
  // Unicorn Steppe
  { id: 'tc_unicorn_1', territoryId: 'unicorn_steppe', name: '平原の進軍', shortDesc: '無主の非封鎖州1つを支配下に置く', isShadowlands: false, effect: 'claim_empty_province', needsProvince: 'empty' },
  { id: 'tc_unicorn_2', territoryId: 'unicorn_steppe', name: '斥候隊の増派', shortDesc: '斥候札を1枚補充する', isShadowlands: false, effect: 'grant_scout' },
  // Lion Plains
  { id: 'tc_lion_1', territoryId: 'lion_plains', name: '名誉の決戦場', shortDesc: '任意の非封鎖州に「戦場」（襲撃・外交不可）を置く', isShadowlands: false, effect: 'place_battlefield', needsProvince: 'any_non_locked' },
  { id: 'tc_lion_2', territoryId: 'lion_plains', name: '軍勢の再編', shortDesc: '捨て札の戦闘トークンをランダムに2枚山札へ戻す', isShadowlands: false, effect: 'recall_discard_2' },
  // Imperial Capital
  { id: 'tc_imperial_1', territoryId: 'imperial_capital', name: '帝の恩寵', shortDesc: '任意の非封鎖州1つに「名誉 +3」印を置く', isShadowlands: false, effect: 'place_honor3', needsProvince: 'any_non_locked' },
  { id: 'tc_imperial_2', territoryId: 'imperial_capital', name: '錦の御旗', shortDesc: '敵の表向き支配トークンを1枚取り除く', isShadowlands: false, effect: 'remove_enemy_faceup', needsProvince: 'enemy_faceup' },
  // Scorpion Basin
  { id: 'tc_scorpion_1', territoryId: 'scorpion_basin', name: '影の諜報網', shortDesc: '斥候札を1枚補充する', isShadowlands: false, effect: 'grant_scout' },
  { id: 'tc_scorpion_2', territoryId: 'scorpion_basin', name: '離間の計', shortDesc: '敵の表向き支配トークンを1枚取り除く', isShadowlands: false, effect: 'remove_enemy_faceup', needsProvince: 'enemy_faceup' },
  // Crane Shore
  { id: 'tc_crane_1', territoryId: 'crane_shore', name: '内陸の開港', shortDesc: '内陸の非封鎖州1つに「港」（沿岸化）を置く', isShadowlands: false, effect: 'place_harbor', needsProvince: 'landlocked_non_locked' },
  { id: 'tc_crane_2', territoryId: 'crane_shore', name: '茶会の誉れ', shortDesc: '任意の非封鎖州1つに「名誉 +2」印を置く', isShadowlands: false, effect: 'place_honor2', needsProvince: 'any_non_locked' },
  // Eastern Isles
  { id: 'tc_isles_1', territoryId: 'eastern_isles', name: '海運の交易路', shortDesc: '任意の非封鎖州1つに「防衛+1・名誉+1」印を置く', isShadowlands: false, effect: 'place_def1_hon1', needsProvince: 'any_non_locked' },
  { id: 'tc_isles_2', territoryId: 'eastern_isles', name: '潮流の奇襲', shortDesc: '無主の非封鎖州1つを支配下に置く', isShadowlands: false, effect: 'claim_empty_province', needsProvince: 'empty' },
  // Crab Coast
  { id: 'tc_crab_1', territoryId: 'crab_coast', name: '堅城の築造', shortDesc: '自領1つに「防衛+2・名誉+1」印を置く', isShadowlands: false, effect: 'place_def2_hon1', needsProvince: 'own' },
  { id: 'tc_crab_2', territoryId: 'crab_coast', name: '防波堤の強化', shortDesc: '自領最大2州に表向き支配トークンを各1枚追加する', isShadowlands: false, effect: 'fortify_two', needsProvince: 'own' },
  // Shadowlands North (played during PLACEMENT, requires sacrifice!)
  { id: 'tc_shnorth_1', territoryId: 'shadow_north', name: '禁術・影の電撃', shortDesc: '配置時：自領の表向き1枚を払うか代償なしで敵の裏向き駒1枚を除外', isShadowlands: true, effect: 'shadow_north_blitz' },
  { id: 'tc_shnorth_2', territoryId: 'shadow_north', name: '闇の取引', shortDesc: '配置時：自領1州の防衛を犠牲にし、敵の表向き支配1枚を除去', isShadowlands: true, effect: 'shadow_north_corrupt', needsProvince: 'enemy_faceup' },
  // Shadowlands South (played during PLACEMENT, requires sacrifice!)
  { id: 'tc_shsouth_1', territoryId: 'shadow_south', name: '奈落の業火', shortDesc: '配置時：指定州（非焦土）の敵駒を1枚撃破する', isShadowlands: true, effect: 'shadow_south_purge' },
  { id: 'tc_shsouth_2', territoryId: 'shadow_south', name: '鬼神の加護', shortDesc: '配置時：手札に強力な「加護 +3」トークンを1枚呼び寄せる', isShadowlands: true, effect: 'shadow_south_oni' },
];

export const TERRITORY_CARD_MAP: Record<string, TerritoryCardDef> = Object.fromEntries(
  TERRITORY_CARDS.map((c) => [c.id, c])
);

/**
 * 12 Secret Objective Cards (2 dealt per seat, pick 1).
 */
export const SECRET_OBJECTIVES: readonly SecretObjectiveDef[] = [
  { id: 'obj_imperial', name: '帝都の守護者', shortDesc: '「翡翠の都」の全非焦土州を支配する', honor: 9, kind: 'control_imperial_capital' },
  { id: 'obj_isles', name: '潮騒の覇者', shortDesc: '「潮騒の群島」を支配する', honor: 6, kind: 'control_eastern_isles' },
  { id: 'obj_two_terr', name: '二国統一', shortDesc: '通常地方（影の地除く）を2つ以上支配する', honor: 8, kind: 'control_two_territories' },
  { id: 'obj_most_prov', name: '天下布武', shortDesc: '全プレイヤー中で最も多くの州を支配する（同数可）', honor: 8, kind: 'control_most_provinces' },
  { id: 'obj_elite', name: '少数精鋭', shortDesc: '支配州5以下で、その花の合計が10以上', honor: 7, kind: 'control_fewest_provinces_high_flowers' },
  { id: 'obj_coastal', name: '制海権', shortDesc: '沿岸州（港化含む）を4州以上支配する', honor: 7, kind: 'control_coastal_four' },
  { id: 'obj_landlocked', name: '内陸の盟主', shortDesc: '内陸州を5州以上支配する', honor: 7, kind: 'control_landlocked_five' },
  { id: 'obj_faceup', name: '鉄壁の誉れ', shortDesc: '盤上の表向き支配トークンが5枚以上（影の地除く）', honor: 8, kind: 'faceup_tokens_five' },
  { id: 'obj_capitals', name: '三城攻略', shortDesc: '本拠地（城印のある州）を3州以上支配する', honor: 9, kind: 'control_three_capitals' },
  { id: 'obj_shadow', name: '闇の監視者', shortDesc: '「影の地・北門」と「影の地・深淵」の両方を支配する', honor: 7, kind: 'control_shadowlands_both' },
  { id: 'obj_ne', name: '北東の覇業', shortDesc: '「雲嶺の山岳」または「霊峰の松林」のいずれか一方を完全支配', honor: 6, kind: 'control_north_east_pair', targetTerritories: ['dragon_peaks', 'phoenix_woods'] },
  { id: 'obj_sw', name: '南西の覇業', shortDesc: '「霧隠れの盆地」または「鉄壁の湾岸」のいずれか一方を完全支配', honor: 6, kind: 'control_south_west_pair', targetTerritories: ['scorpion_basin', 'crab_coast'] },
];

export const NEUTRAL_INITIATIVE_CARDS: readonly InitiativeCardDef[] = [
  { id: 'init_empire', kind: 'neutral', rule: 'most_territory_cards', name: '帝国興隆', desc: '未消費の地方札が最も多い氏族が先手' },
  { id: 'init_gov', kind: 'neutral', rule: 'most_provinces', name: '統治の達人', desc: '支配している州が最も多い氏族が先手' },
  { id: 'init_tactics', kind: 'neutral', rule: 'most_control_tokens', name: '戦術の達人', desc: '盤上の支配トークン総数（表＋裏）が最も多い氏族が先手' },
];

export function buildClanCombatDeck(clanId: ClanId): CombatToken[] {
  const prefix = clanId;
  const tokens: CombatToken[] = [];
  let idx = 1;
  const push = (kind: CombatToken['kind'], strength: number, count: number, isClanSpecial = false) => {
    for (let i = 0; i < count; i++) {
      tokens.push({ id: `${prefix}_${kind}_${strength}_${idx++}`, kind, strength, ...(isClanSpecial ? { isClanSpecial: true } : {}) });
    }
  };
  // Base 26 tokens: 1 bluff + 14 army + 4 navy + 3 shinobi + 2 blessing + 1 diplomacy + 1 raid
  push('bluff', 0, 1);
  push('army', 1, 4);
  push('army', 2, 4);
  push('army', 3, 3);
  push('army', 4, 2);
  push('army', 5, 1);
  push('navy', 1, 2);
  push('navy', 2, 2);
  push('shinobi', 1, 2);
  push('shinobi', 2, 1);
  push('blessing', 1, 1);
  push('blessing', 2, 1);
  push('diplomacy', 0, 1);
  push('raid', 0, 1);

  // +1 clan-specific token = 27 total per clan (189 total across 7 clans)
  const sp = CLAN_MAP[clanId].specialToken;
  push(sp.kind, sp.strength, 1, true);
  return tokens;
}

export function getTokenShortLabel(token: CombatToken): string {
  switch (token.kind) {
    case 'army':
      return `陸 ${token.strength}`;
    case 'navy':
      return `海 ${token.strength}`;
    case 'shinobi':
      return `忍 ${token.strength}`;
    case 'blessing':
      return `加 +${token.strength}`;
    case 'diplomacy':
      return '外交';
    case 'raid':
      return '襲撃';
    case 'bluff':
      return 'おとり';
  }
}

export function getTokenKindName(kind: CombatToken['kind']): string {
  switch (kind) {
    case 'army':
      return '陸軍';
    case 'navy':
      return '海軍';
    case 'shinobi':
      return '忍び';
    case 'blessing':
      return '加護';
    case 'diplomacy':
      return '外交';
    case 'raid':
      return '襲撃';
    case 'bluff':
      return 'おとり';
  }
}

export const REGION_CHIPS = [
  { key: 'all', label: '全体', viewBox: '0 0 1000 660' },
  { key: 'north', label: '北部', viewBox: '130 30 700 280' },
  { key: 'west', label: '西部', viewBox: '35 120 460 390' },
  { key: 'center', label: '中央', viewBox: '290 150 470 360' },
  { key: 'east', label: '東部', viewBox: '510 150 475 430' },
  { key: 'south', label: '南部', viewBox: '60 370 670 285' },
] as const;

export const MOBILE_DEFAULT_VIEWBOX = '42 42 925 598';
