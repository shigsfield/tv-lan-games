import { CLAN_MAP, PROVINCES } from '../shared/constants';
import type { ClanId, ProvinceState, PublicPlacedToken, SeatId } from '../shared/types';

export interface RuleSlide {
  id: string;
  tag: string;
  title: string;
  points: string[];
  accent: 'green' | 'blue' | 'yellow' | 'coral' | 'purple';
}

export const RULE_SLIDES: readonly RuleSlide[] = [
  {
    id: 'goal',
    tag: '勝利条件',
    title: '5ラウンドで最も高い「名誉」を目指す',
    points: [
      '支配している州の「花の数」が基本の名誉点',
      '1つの地方（2〜3州）を全支配すると +5名誉（影の地は0点）',
      '防衛成功で増える「表向き支配トークン」1枚につき +1名誉',
      '試合開始時に選ぶ「秘密目標」を達成すればボーナス加点！',
    ],
    accent: 'yellow',
  },
  {
    id: 'core',
    tag: '駆け引きの核',
    title: '伏せ駒の読み合いと「おとり」の心理戦',
    points: [
      '毎ラウンド6枚の戦闘駒から5枚を裏向きで配置（1枚は温存）',
      '国境の陸軍・海境の海軍・どこへでも飛ぶ忍びで攻防',
      '「おとり」で敵の主力を誘い出し、温存した駒を次ラウンドへ！',
      '「加護」は表向きで駒に重ね、斥候・修験者・氏族能力を無効化',
    ],
    accent: 'blue',
  },
  {
    id: 'flow',
    tag: 'ラウンド進行',
    title: '準備 → 配置（5手） → 一斉解決',
    points: [
      '準備：先手札の公開・戦闘駒の補充・地方札の発動',
      '配置：手番順に1枚ずつ伏せ配置。斥候・修験者・先手札も使用可',
      '解決：公開 → おとり除去 → 襲撃（焦土）→ 外交（平和）→ 合戦',
      '合戦に勝てば占領！防衛成功・無攻撃防衛なら表向き支配+1',
    ],
    accent: 'green',
  },
  {
    id: 'end',
    tag: '終了・同点判定',
    title: '全5ラウンド終了後に内訳を段階開示',
    points: [
      '影の地（北門・深淵）は強力だが名誉0点のハイリスク地帯',
      '領地が0になっても「浪人」としてどこへでも進軍可能（脱落なし）',
      '同点時は ①支配地方数 → ②支配州数 → ③表向き支配数 → ④勝利数',
    ],
    accent: 'purple',
  },
];

export interface DemoStep {
  step: number;
  roundLabel: string;
  title: string;
  caption: string;
  tip: string;
  highlightProvinces: string[];
  highlightBorders: string[];
  provinces: Record<string, ProvinceState>;
  tokens: PublicPlacedToken[];
  clans: Record<number, ClanId>;
  scores: Array<{ seat: SeatId; name: string; clanId: ClanId; honor: number }>;
}

function baseProvinces(overrides: Record<string, Partial<ProvinceState>>): Record<string, ProvinceState> {
  const out: Record<string, ProvinceState> = {};
  for (const p of PROVINCES) {
    out[p.id] = { ownerSeat: null, faceupTokens: 0, specialToken: null };
  }
  // Balanced starting map between Seat 0 (Lion), Seat 1 (Crane), Seat 2 (Scorpion)
  out['valor_castle'] = { ownerSeat: 0, faceupTokens: 0, specialToken: null };
  out['grain_plain'] = { ownerSeat: 0, faceupTokens: 0, specialToken: null };
  out['sakura_garden'] = { ownerSeat: 0, faceupTokens: 0, specialToken: null };
  out['heron_palace'] = { ownerSeat: 1, faceupTokens: 0, specialToken: null };
  out['pearl_beach'] = { ownerSeat: 1, faceupTokens: 0, specialToken: null };
  out['emerald_city'] = { ownerSeat: 1, faceupTokens: 0, specialToken: null };
  out['shadow_keep'] = { ownerSeat: 2, faceupTokens: 0, specialToken: null };
  out['river_crossing'] = { ownerSeat: 2, faceupTokens: 0, specialToken: null };
  out['crimson_inn'] = { ownerSeat: 2, faceupTokens: 0, specialToken: null };

  for (const [k, v] of Object.entries(overrides)) {
    out[k] = { ...out[k]!, ...v };
  }
  return out;
}

const DEMO_CLANS: Record<number, ClanId> = { 0: 'lion', 1: 'crane', 2: 'scorpion' };

export const DEMO_STEPS: readonly DemoStep[] = [
  {
    step: 1,
    roundLabel: '第1ラウンド・配置',
    title: '国境に伏せ駒を並べて牽制する',
    caption: '獅子・鶴・蠍が中央の「翡翠の帝都（花3）」と「桜花の御苑」を巡り、陸境へ裏向きに陸軍を配置します。',
    tip: '相手からは駒の種類や戦力が見えないため、どこが本気か読み合いになります。',
    highlightProvinces: ['emerald_city', 'sakura_garden'],
    highlightBorders: ['land:emerald_city:grain_plain', 'land:emerald_city:river_crossing'],
    clans: DEMO_CLANS,
    provinces: baseProvinces({}),
    tokens: [
      { id: 'd1', ownerSeat: 0, token: null, placement: 'border', targetId: 'land:emerald_city:grain_plain', attackTargetProvinceId: 'emerald_city', blessing: null, revealed: false, placedRound: 1, placedOrder: 1 },
      { id: 'd2', ownerSeat: 1, token: null, placement: 'province', targetId: 'emerald_city', blessing: null, revealed: false, placedRound: 1, placedOrder: 2 },
      { id: 'd3', ownerSeat: 2, token: null, placement: 'border', targetId: 'land:emerald_city:river_crossing', attackTargetProvinceId: 'emerald_city', blessing: null, revealed: false, placedRound: 1, placedOrder: 3 },
    ],
    scores: [
      { seat: 0, name: '獅子AI', clanId: 'lion', honor: 5 },
      { seat: 1, name: '鶴AI', clanId: 'crane', honor: 6 },
      { seat: 2, name: '蠍AI', clanId: 'scorpion', honor: 5 },
    ],
  },
  {
    step: 2,
    roundLabel: '第1ラウンド・心理戦',
    title: 'おとり配置と「加護」の盾',
    caption: '獅子は本拠地を守るふりでおとりを中央に置き（獅子能力で防衛+2！）、さらに帝都への攻撃駒に「加護+2」を表向きで重ねます。',
    tip: '加護が乗った駒は、斥候・修験者・他氏の能力を一切受け付けません。',
    highlightProvinces: ['valor_castle', 'emerald_city'],
    highlightBorders: ['land:emerald_city:grain_plain'],
    clans: DEMO_CLANS,
    provinces: baseProvinces({}),
    tokens: [
      { id: 'd1', ownerSeat: 0, token: { id: 'dt1', kind: 'army', strength: 4 }, placement: 'border', targetId: 'land:emerald_city:grain_plain', attackTargetProvinceId: 'emerald_city', blessing: { id: 'db1', kind: 'blessing', strength: 2 }, revealed: false, placedRound: 1, placedOrder: 1 },
      { id: 'd2', ownerSeat: 1, token: null, placement: 'province', targetId: 'emerald_city', blessing: null, revealed: false, placedRound: 1, placedOrder: 2 },
      { id: 'd3', ownerSeat: 2, token: null, placement: 'border', targetId: 'land:emerald_city:river_crossing', attackTargetProvinceId: 'emerald_city', blessing: null, revealed: false, placedRound: 1, placedOrder: 3 },
      { id: 'd4', ownerSeat: 0, token: { id: 'dt4', kind: 'bluff', strength: 0 }, placement: 'province', targetId: 'valor_castle', blessing: null, revealed: false, placedRound: 1, placedOrder: 4 },
    ],
    scores: [
      { seat: 0, name: '獅子AI', clanId: 'lion', honor: 5 },
      { seat: 1, name: '鶴AI', clanId: 'crane', honor: 6 },
      { seat: 2, name: '蠍AI', clanId: 'scorpion', honor: 5 },
    ],
  },
  {
    step: 3,
    roundLabel: '第1ラウンド・情報戦',
    title: '斥候で覗き、修験者で討つ',
    caption: '鶴は「斥候札」で蠍の伏せ駒を覗き見！正体が「忍び2」や主力だと判明したら、切り札の「修験者札」で解決前に除去できます。',
    tip: '修験者札は1試合に1枚だけ。ここぞの場面で使うのがコツです。',
    highlightProvinces: ['emerald_city', 'river_crossing'],
    highlightBorders: ['land:emerald_city:river_crossing'],
    clans: DEMO_CLANS,
    provinces: baseProvinces({}),
    tokens: [
      { id: 'd1', ownerSeat: 0, token: { id: 'dt1', kind: 'army', strength: 4 }, placement: 'border', targetId: 'land:emerald_city:grain_plain', attackTargetProvinceId: 'emerald_city', blessing: { id: 'db1', kind: 'blessing', strength: 2 }, revealed: false, placedRound: 1, placedOrder: 1 },
      { id: 'd2', ownerSeat: 1, token: { id: 'dt2', kind: 'army', strength: 3 }, placement: 'province', targetId: 'emerald_city', blessing: null, revealed: false, placedRound: 1, placedOrder: 2 },
      { id: 'd3', ownerSeat: 2, token: { id: 'dt3', kind: 'army', strength: 5 }, placement: 'border', targetId: 'land:emerald_city:river_crossing', attackTargetProvinceId: 'emerald_city', blessing: null, revealed: false, scouted: true, placedRound: 1, placedOrder: 3 },
      { id: 'd5', ownerSeat: 2, token: null, placement: 'province', targetId: 'sakura_garden', blessing: null, revealed: false, placedRound: 1, placedOrder: 5 },
    ],
    scores: [
      { seat: 0, name: '獅子AI', clanId: 'lion', honor: 5 },
      { seat: 1, name: '鶴AI', clanId: 'crane', honor: 6 },
      { seat: 2, name: '蠍AI', clanId: 'scorpion', honor: 5 },
    ],
  },
  {
    step: 4,
    roundLabel: '第1ラウンド・解決①',
    title: '一斉公開！襲撃は外交より先に発動',
    caption: '鶴が修験者で蠍の陸軍5を除去後、全駒を一斉公開！もし「襲撃」と「外交」が同じ州にあれば、必ず襲撃（焦土化）が先に処理されます。',
    tip: '焦土になった州は支配不可になりますが、他の残った州だけで地方制圧できます。',
    highlightProvinces: ['sakura_garden', 'emerald_city'],
    highlightBorders: ['land:emerald_city:grain_plain'],
    clans: DEMO_CLANS,
    provinces: baseProvinces({
      sakura_garden: { ownerSeat: null, faceupTokens: 0, specialToken: 'scorched' },
    }),
    tokens: [
      { id: 'd1', ownerSeat: 0, token: { id: 'dt1', kind: 'army', strength: 4 }, placement: 'border', targetId: 'land:emerald_city:grain_plain', attackTargetProvinceId: 'emerald_city', blessing: { id: 'db1', kind: 'blessing', strength: 2 }, revealed: true, placedRound: 1, placedOrder: 1 },
      { id: 'd2', ownerSeat: 1, token: { id: 'dt2', kind: 'army', strength: 3 }, placement: 'province', targetId: 'emerald_city', blessing: null, revealed: true, placedRound: 1, placedOrder: 2 },
    ],
    scores: [
      { seat: 0, name: '獅子AI', clanId: 'lion', honor: 3 },
      { seat: 1, name: '鶴AI', clanId: 'crane', honor: 6 },
      { seat: 2, name: '蠍AI', clanId: 'scorpion', honor: 5 },
    ],
  },
  {
    step: 5,
    roundLabel: '第1ラウンド・解決②',
    title: '合戦結果！帝都が陥落、白鷺の宮は平和へ',
    caption: '獅子は陸軍4＋加護2＝戦力6で鶴（戦力3＋城砦1＝4）を撃破し帝都を占領！一方、鶴は白鷺の宮に「外交」を成功させ永久の平和印を置きました。',
    tip: '平和印の州は以後攻撃されず、名誉を安定して守り抜けます。',
    highlightProvinces: ['emerald_city', 'heron_palace'],
    highlightBorders: [],
    clans: DEMO_CLANS,
    provinces: baseProvinces({
      sakura_garden: { ownerSeat: null, faceupTokens: 0, specialToken: 'scorched' },
      emerald_city: { ownerSeat: 0, faceupTokens: 0, specialToken: null },
      heron_palace: { ownerSeat: 1, faceupTokens: 0, specialToken: 'peace' },
    }),
    tokens: [],
    scores: [
      { seat: 0, name: '獅子AI', clanId: 'lion', honor: 6 },
      { seat: 1, name: '鶴AI', clanId: 'crane', honor: 3 },
      { seat: 2, name: '蠍AI', clanId: 'scorpion', honor: 5 },
    ],
  },
  {
    step: 6,
    roundLabel: '第2ラウンド・防衛成功',
    title: '防衛成功で「表向き支配トークン」が蓄積！',
    caption: '鶴が真珠の浜を守り抜き、表向き支配トークンを獲得（防衛+1・終了時名誉+1）。さらに蠍は「霧隠れの盆地」を全支配し地方札を入手しました！',
    tip: '蟹氏族なら表向き支配1枚につき防衛がなんと+2になります。',
    highlightProvinces: ['pearl_beach', 'bamboo_village'],
    highlightBorders: [],
    clans: DEMO_CLANS,
    provinces: baseProvinces({
      sakura_garden: { ownerSeat: null, faceupTokens: 0, specialToken: 'scorched' },
      emerald_city: { ownerSeat: 0, faceupTokens: 0, specialToken: null },
      heron_palace: { ownerSeat: 1, faceupTokens: 0, specialToken: 'peace' },
      pearl_beach: { ownerSeat: 1, faceupTokens: 1, specialToken: null },
      bamboo_village: { ownerSeat: 2, faceupTokens: 0, specialToken: null },
    }),
    tokens: [],
    scores: [
      { seat: 0, name: '獅子AI', clanId: 'lion', honor: 6 },
      { seat: 1, name: '鶴AI', clanId: 'crane', honor: 4 },
      { seat: 2, name: '蠍AI', clanId: 'scorpion', honor: 11 },
    ],
  },
  {
    step: 7,
    roundLabel: '終盤・決着イメージ',
    title: '秘密目標と地方ボーナスで逆転決着！',
    caption: '全5ラウンド終了後、花→表向き支配→地方制圧(+5)→秘密目標の順に内訳を開示します。それでは開戦の準備に入りましょう！',
    tip: `${CLAN_MAP.lion.name}・${CLAN_MAP.crane.name}・${CLAN_MAP.scorpion.name}ほか全7氏族から選択できます。`,
    highlightProvinces: ['emerald_city', 'pearl_beach', 'bamboo_village'],
    highlightBorders: [],
    clans: DEMO_CLANS,
    provinces: baseProvinces({
      sakura_garden: { ownerSeat: null, faceupTokens: 0, specialToken: 'scorched' },
      emerald_city: { ownerSeat: 0, faceupTokens: 1, specialToken: 'honor2' },
      heron_palace: { ownerSeat: 1, faceupTokens: 0, specialToken: 'peace' },
      pearl_beach: { ownerSeat: 1, faceupTokens: 2, specialToken: null },
      koto_village: { ownerSeat: 1, faceupTokens: 0, specialToken: null },
      bamboo_village: { ownerSeat: 2, faceupTokens: 1, specialToken: null },
    }),
    tokens: [],
    scores: [
      { seat: 0, name: '獅子AI', clanId: 'lion', honor: 17 },
      { seat: 1, name: '鶴AI', clanId: 'crane', honor: 18 },
      { seat: 2, name: '蠍AI', clanId: 'scorpion', honor: 12 },
    ],
  },
];
