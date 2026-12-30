import { emptyArtistCounts } from '../shared/constants';
import type { ArtistId, AuctionType } from '../shared/types';

export interface DemoStep {
  step: number;
  title: string;
  season: number;
  narration: string;
  tip: string;
  counts: Record<ArtistId, number>;
  values: Array<Record<ArtistId, number>>;
  highlightArtist: ArtistId | null;
  stageCardLabel: string;
  stageAuctionType: AuctionType | null;
  stageBidLabel: string;
}

export const DEMO_STEPS: readonly DemoStep[] = [
  {
    step: 0,
    title: '① 公開競り — 競り合いと売上',
    season: 1,
    narration:
      'たろうが希少な「月影（全12枚）」を【公開競り】で出品。はなこが18Gで落札すると、代金18Gは銀行ではなく出品者たろうの懐に入ります。',
    tip: '他の人に高く売ればそのまま現金収入！ ただし自分で落札した代金は銀行へ支払います。',
    counts: { tsukikage: 1, sunahara: 0, kazami: 0, morino: 0, hoshino: 0 },
    values: [emptyArtistCounts(), emptyArtistCounts(), emptyArtistCounts(), emptyArtistCounts()],
    highlightArtist: 'tsukikage',
    stageCardLabel: '月影 凛（1枚目）',
    stageAuctionType: 'OPEN',
    stageBidLabel: 'はなこが 18G で落札 → たろうに +18G',
  },
  {
    step: 1,
    title: '② 秘密入札 — 一斉公開と同額優先',
    season: 1,
    narration:
      '次は「砂原（全13枚）」の【秘密入札】。全員が金額を伏せて入力し、テレビ画面で一斉開票！ じろうとたろうが20Gで同額なら、主催者に近い方が勝ちます。',
    tip: '相場より安く拾うチャンス。同額のときは主催者が最優先、続いて時計回り順です。',
    counts: { tsukikage: 1, sunahara: 2, kazami: 0, morino: 0, hoshino: 0 },
    values: [emptyArtistCounts(), emptyArtistCounts(), emptyArtistCounts(), emptyArtistCounts()],
    highlightArtist: 'sunahara',
    stageCardLabel: '砂原 朔（2枚目）',
    stageAuctionType: 'SEALED',
    stageBidLabel: '開票：じろう 20G / たろう 20G（同額優先）',
  },
  {
    step: 2,
    title: '③ 指値販売 — 定価設定の駆け引き',
    season: 1,
    narration:
      'はなこが「森野」に定価25Gを設定して【指値販売】。左隣から順に買うか断るかを選びます。全員断ると、はなこ自身が25Gを銀行へ支払って引き取ります。',
    tip: '高すぎると自分が買い取る羽目になり、安すぎると相手に安く渡してしまいます。',
    counts: { tsukikage: 1, sunahara: 2, kazami: 1, morino: 2, hoshino: 0 },
    values: [emptyArtistCounts(), emptyArtistCounts(), emptyArtistCounts(), emptyArtistCounts()],
    highlightArtist: 'morino',
    stageCardLabel: '森野 樹（定価 25G）',
    stageAuctionType: 'FIXED_PRICE',
    stageBidLabel: '左隣から順に「買う / 断る」を選択',
  },
  {
    step: 3,
    title: '④ ダブル出品 — 相乗りで主催権が移動',
    season: 1,
    narration:
      '「月影」の【ダブル出品】に、別のプレイヤーがもう1枚の「月影（一巡競り）」を重ねました！ 主催権はその人へ移り、2枚セットが一巡競りで競売されます。',
    tip: 'ダブルに便乗すれば、売り上げ総取り＋人気作家の出品数を一気に加速できます。',
    counts: { tsukikage: 3, sunahara: 2, kazami: 1, morino: 2, hoshino: 1 },
    values: [emptyArtistCounts(), emptyArtistCounts(), emptyArtistCounts(), emptyArtistCounts()],
    highlightArtist: 'tsukikage',
    stageCardLabel: '月影 凛（2枚セット）',
    stageAuctionType: 'DOUBLE',
    stageBidLabel: '主催権が移動 → 2枚まとめて一巡競り！',
  },
  {
    step: 4,
    title: '⑤ 5枚目でシーズン即終了！',
    season: 1,
    narration:
      '「月影」の5枚目が出た瞬間、その5枚目は競売せずシーズン1が即終了！ 枚数順に 1位 月影(+30G)・2位 砂原(+20G)・3位 森野(+10G) が確定します。',
    tip: '枚数が同率のときは左（希少な作家：月影→砂原→風見→森野→星野）が上位になります！',
    counts: { tsukikage: 5, sunahara: 2, kazami: 1, morino: 2, hoshino: 1 },
    values: [
      { tsukikage: 30, sunahara: 20, kazami: 0, morino: 10, hoshino: 0 },
      emptyArtistCounts(),
      emptyArtistCounts(),
      emptyArtistCounts(),
    ],
    highlightArtist: 'tsukikage',
    stageCardLabel: '月影 凛（5枚目・終了）',
    stageAuctionType: null,
    stageBidLabel: '5枚目は競売なし → 全作品を換金＆落札0枚へ+8G助成',
  },
  {
    step: 5,
    title: '⑥ シーズン2 — 累積価値で相場が高騰',
    season: 2,
    narration:
      'シーズン2で「月影」が再び1位(+30G)に入ると、S1と合算して1枚 60G の超高値に！ ただしシーズン2でトップ3から漏れた作家はその季だけ 0G になります。',
    tip: '過去シーズンの価値タイル＋今季の価値タイルが合算されるのがモダンアート最大の醍醐味です。',
    counts: { tsukikage: 4, sunahara: 3, kazami: 5, morino: 1, hoshino: 0 },
    values: [
      { tsukikage: 30, sunahara: 20, kazami: 0, morino: 10, hoshino: 0 },
      { tsukikage: 20, sunahara: 10, kazami: 30, morino: 0, hoshino: 0 },
      emptyArtistCounts(),
      emptyArtistCounts(),
    ],
    highlightArtist: 'tsukikage',
    stageCardLabel: '月影 累計50G / 風見 累計30G',
    stageAuctionType: null,
    stageBidLabel: '同じ1枚でもシーズンが進むほど大化け！',
  },
  {
    step: 6,
    title: '⑦ 最終決算 — 秘密のパトロン方針で逆転',
    season: 4,
    narration:
      '全4シーズン終了後、最初に選んだ「秘密のパトロン方針」を公開。達成者は +25G を獲得し、最終総資産の推移グラフとともに勝者が決まります！',
    tip: '同点時：①総資産 → ②価値付き落札数 → ③他者への売却益 → ④後手番優先。',
    counts: { tsukikage: 5, sunahara: 3, kazami: 2, morino: 2, hoshino: 1 },
    values: [
      { tsukikage: 30, sunahara: 20, kazami: 0, morino: 10, hoshino: 0 },
      { tsukikage: 20, sunahara: 10, kazami: 30, morino: 0, hoshino: 0 },
      { tsukikage: 30, sunahara: 20, kazami: 10, morino: 0, hoshino: 0 },
      { tsukikage: 30, sunahara: 0, kazami: 20, morino: 10, hoshino: 0 },
    ],
    highlightArtist: 'tsukikage',
    stageCardLabel: '最終決算・パトロン方針公開',
    stageAuctionType: null,
    stageBidLabel: '現金 ＋ 絵画換金 ＋ 秘密方針(+25G) で優勝決定！',
  },
];

export const RULE_SLIDES = [
  {
    title: '勝利条件',
    body: '全4シーズン終了時に「手元の現金」が一番多い人が優勝です。最後に秘密のパトロン方針（+25G）も加算されます。',
    highlights: ['手番順の初期資金補正：100G〜108G', '落札0枚だった季は +8G の助成金', '同点時：総資産 → 価値付き枚数 → 売却益 → 後手番'],
  },
  {
    title: '5人の現代作家と希少順',
    body: '左の作家ほどカード枚数が少なく希少です。シーズン終了時に枚数が同じなら、左（希少な作家）が上位になります。',
    highlights: ['月影（12枚・最優先）→ 砂原（13枚）→ 風見（14枚）', '森野（15枚）→ 星野（16枚）', '色ではなくモチーフの形で見分けます'],
  },
  {
    title: '5種類の競売方式',
    body: 'カードを1枚出すと、書かれた方式で競売が始まります。他の人に売れば代金があなたの収入、自己買取は銀行払い。',
    highlights: ['公開：自由入札 ／ 一巡：1回ずつ入札（主催者が最後）', '秘密：全員伏せて同時公開（同額は主催者優先）', '指値：定価提示 ／ ダブル：同作家の2枚目を重ねて2枚組'],
  },
  {
    title: 'シーズン終了と累積価値',
    body: '同じ作家の5枚目が出た瞬間、その5枚目は競売せずにシーズン即終了！ 上位3作家に +30G / +20G / +10G が累積します。',
    highlights: ['今季トップ3に入った作家だけ「過去＋今季の合計額」で換金', 'トップ3外の作家はその季だけ 0G', 'シーズン4が終わると秘密のパトロン方針（+25G）を開示'],
  },
] as const;
