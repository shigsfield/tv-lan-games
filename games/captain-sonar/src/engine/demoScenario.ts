import type { Coord, Direction, ResourceTier, SeatId, SectorId } from '../shared/types';

export interface DemoStep {
  step: number;
  title: string;
  roundLabel: string;
  narration: string;
  mineRing: number;
  showSubPositions: boolean;
  demoSubs: Array<{ seatId: SeatId; coord: Coord; label: string }>;
  candidateCells: Coord[];
  highlightSector?: SectorId;
  blastTarget?: Coord;
  sonarCenter?: Coord;
  resourceHighlight?: boolean;
  vectorBadges: Array<{ seatId: SeatId; text: string; ping: ResourceTier }>;
}

export const DEMO_STEPS: readonly DemoStep[] = [
  {
    step: 1,
    title: '① 位置秘匿の海：TVに駒は映らない',
    roundLabel: 'R0 初期潜伏',
    narration:
      '全プレイヤーは自分のスマホだけで初期座標（A1〜J10の海マス）を秘密裏に決定します。TVの大画面には潜水艦が1隻も映りません。',
    mineRing: 0,
    showSubPositions: false,
    demoSubs: [],
    candidateCells: [],
    vectorBadges: [
      { seatId: 0, text: '潜伏完了', ping: 'NONE' },
      { seatId: 1, text: '潜伏完了', ping: 'NONE' },
      { seatId: 2, text: '潜伏完了', ping: 'NONE' },
      { seatId: 3, text: '潜伏完了', ping: 'NONE' },
    ],
  },
  {
    step: 2,
    title: '② 移動方角と島パズルで位置を推理',
    roundLabel: 'R1〜R2 同時潜航',
    narration:
      'TVに出るのは「北・南・東・西」の移動履歴だけ。島や海域端には進入できないため、「東・北・東」と動ける場所は数マスに絞られます。',
    mineRing: 0,
    showSubPositions: false,
    demoSubs: [],
    candidateCells: [
      { x: 4, y: 4 },
      { x: 5, y: 4 },
      { x: 6, y: 4 },
    ],
    vectorBadges: [
      { seatId: 0, text: '→東 ↑北', ping: 'NONE' },
      { seatId: 1, text: '↓南 →東', ping: 'NONE' },
      { seatId: 2, text: '←西 ↑北', ping: 'NONE' },
      { seatId: 3, text: '↑北 →東', ping: 'NONE' },
    ],
  },
  {
    step: 3,
    title: '③ 中央「海底資源エリア」の駆け引き',
    roundLabel: 'R3 資源探知',
    narration:
      '中央コア（E5〜F6）に入ると毎ターン「+2点・+1EN」と超お得！ただし「コア反応あり」と全員に伝わるため一気に狙われます。',
    mineRing: 0,
    showSubPositions: false,
    demoSubs: [],
    candidateCells: [
      { x: 4, y: 4 },
      { x: 5, y: 4 },
      { x: 4, y: 5 },
      { x: 5, y: 5 },
    ],
    resourceHighlight: true,
    vectorBadges: [
      { seatId: 0, text: '→東（コア反応!）', ping: 'CORE' },
      { seatId: 1, text: '↑北（外周反応）', ping: 'RING' },
      { seatId: 2, text: '→東', ping: 'NONE' },
      { seatId: 3, text: '↓南', ping: 'NONE' },
    ],
  },
  {
    step: 4,
    title: '④ 無音潜航で方角を伏せる',
    roundLabel: 'R4 ステルス',
    narration:
      '2ENを払って「無音潜航」を選ぶと、TVには「？」だけ表示されます。絞られかけた敵の推理を一気に広げ直せます！',
    mineRing: 1,
    showSubPositions: false,
    demoSubs: [],
    candidateCells: [
      { x: 4, y: 3 },
      { x: 5, y: 3 },
      { x: 3, y: 4 },
      { x: 6, y: 4 },
      { x: 4, y: 5 },
      { x: 5, y: 5 },
    ],
    vectorBadges: [
      { seatId: 0, text: '？ 無音潜航', ping: 'NONE' },
      { seatId: 1, text: '→東', ping: 'RING' },
      { seatId: 2, text: '↑北', ping: 'NONE' },
      { seatId: 3, text: '←西', ping: 'NONE' },
    ],
  },
  {
    step: 5,
    title: '⑤ ソナー探査（3×3秘匿スキャン）',
    roundLabel: 'R4 戦術',
    narration:
      '2ENで選んだ中心の周囲3×3を探査！TVには「どの海域か」だけが出て、ヒットした艦名は本人のスマホにだけ秘匿通知されます。',
    mineRing: 1,
    showSubPositions: false,
    demoSubs: [],
    sonarCenter: { x: 5, y: 4 },
    highlightSector: 'NE',
    candidateCells: [
      { x: 5, y: 4 },
      { x: 5, y: 5 },
    ],
    vectorBadges: [
      { seatId: 0, text: '標的に接近', ping: 'NONE' },
      { seatId: 1, text: 'ソナー探査実施', ping: 'NONE' },
      { seatId: 2, text: '蓄電 +1EN', ping: 'NONE' },
      { seatId: 3, text: '蓄電 +1EN', ping: 'NONE' },
    ],
  },
  {
    step: 6,
    title: '⑥ 魚雷発射と水柱ジャッジ',
    roundLabel: 'R5 魚雷着弾',
    narration:
      '3ENで距離2〜5マスへ魚雷発射！TVで水柱が上がり、サーバーが直撃（2ダメージ・+5点）と至近弾（周囲1マス・1ダメージ・+2点）を自動判定します。',
    mineRing: 1,
    showSubPositions: true,
    demoSubs: [{ seatId: 0, coord: { x: 5, y: 4 }, label: '直撃!' }],
    candidateCells: [],
    blastTarget: { x: 5, y: 4 },
    highlightSector: 'NE',
    vectorBadges: [
      { seatId: 0, text: 'HP 4→2（生存）', ping: 'CORE' },
      { seatId: 1, text: '魚雷命中 +5点!', ping: 'NONE' },
      { seatId: 2, text: '応急修理準備', ping: 'NONE' },
      { seatId: 3, text: '包囲網形成', ping: 'NONE' },
    ],
  },
  {
    step: 7,
    title: '⑦ 機雷封鎖縮小 → 5段階結果開示',
    roundLabel: 'R7〜R8 決戦',
    narration:
      '第4・7ラウンドで外周が機雷封鎖されて中央決戦へ。HP0でも緊急再浮上で最後まで参加でき、全8ラウンド終了後に内訳と推移グラフで勝者を決めます！',
    mineRing: 2,
    showSubPositions: false,
    demoSubs: [],
    candidateCells: [],
    resourceHighlight: true,
    vectorBadges: [
      { seatId: 0, text: '核心戦へ', ping: 'CORE' },
      { seatId: 1, text: '逆転狙い', ping: 'RING' },
      { seatId: 2, text: '目標達成圏', ping: 'RING' },
      { seatId: 3, text: '最終砲撃準備', ping: 'NONE' },
    ],
  },
];

export const RULES_SLIDES = [
  {
    title: '勝利条件',
    tag: '全8ラウンド個人戦',
    points: [
      '全8ラウンド終了時に「合計得点」がいちばん高い潜水艦の勝利です。',
      '得点＝魚雷命中（直撃+5／至近+2／再浮上+3）＋海底資源（コア+2／外周+1）＋秘密目標（+3〜4）−緊急再浮上（−2）。',
      '同点時は ①魚雷命中数 ②海底資源点 ③緊急再浮上の少なさ の順で決定します。',
    ],
  },
  {
    title: '位置秘匿 × 航路推理',
    tag: '全知審判サーバー',
    points: [
      '自分の真の座標を知っているのは「自分のスマホ」と「サーバー」だけ。TV画面に潜水艦は1隻も映りません。',
      '毎ラウンド全員同時に「北・南・東・西」へ1マス移動し、TVには移動方角の履歴だけが表示されます。',
      '島・機雷・資源反応と履歴を照らし合わせ、スマホの「推理ビュー」で敵の候補マスを絞り込みましょう。',
    ],
  },
  {
    title: 'エネルギーと駆け引き',
    tag: '毎手番の選択',
    points: [
      '通常潜航で +1 EN。無音潜航（2 EN）なら方角を「？」に伏せて移動できます。',
      '戦術フェーズでは 魚雷発射（3 EN・距離2〜5・周囲1マス爆風）、ソナー探査（2 EN・3×3秘匿スキャン）、応急修理（2 EN・HP+1）、蓄電（+1 EN）から1つ実行。',
      '中央コア（E5〜F6）は +2点＆+1 EN のボーナス付き！ただし資源反応が全員に公開されます。',
    ],
  },
  {
    title: '途中脱落なし＆逆転要素',
    tag: '最後まで全員主役',
    points: [
      'HPが0になっても脱落しません！−2点のペナルティで別海域へ「緊急再浮上（HP全回復）」して即復帰できます。',
      '第4・7ラウンドで外周海域が機雷封鎖され、戦場は自然と中央へ収束して膠着を防ぎます。',
      '第5ラウンド以降は「首位海域ピン」と「後方支援EN+1」が発生し、最後まで大逆転のチャンスがあります。',
    ],
  },
] as const;

export function demoDirectionLabel(d: Direction | 'SILENT'): string {
  if (d === 'SILENT') return '？';
  return d === 'N' ? '↑' : d === 'S' ? '↓' : d === 'E' ? '→' : '←';
}
