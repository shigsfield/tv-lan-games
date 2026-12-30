import { TOTAL_TILES, coordsToTile, type ChainId, type TileId } from '../shared/constants';
import type { CellValue } from '../shared/types';

export interface DemoStep {
  index: number;
  roundLabel: string;
  title: string;
  subtitle: string;
  board: CellValue[];
  highlightTile: TileId | null;
  highlightChain: ChainId | null;
  todaiPrice: number;
  okanPrice: number;
  redCash: number;
  redShares: string;
  blueCash: number;
  blueShares: string;
}

function makeBoard(placements: Array<[number, number, CellValue]>): CellValue[] {
  const b = Array<CellValue>(TOTAL_TILES).fill('EMPTY');
  for (const [col, row, val] of placements) {
    b[coordsToTile(col, row)] = val;
  }
  return b;
}

export const DEMO_STEPS: readonly DemoStep[] = [
  {
    index: 0,
    roundLabel: '導入',
    title: '街に建物を建て、株で資産を増やす',
    subtitle: '紅（●）と蒼（▲）は各6,000Gからスタート。まず紅が「2-3」に最初の建物を建てます。まだどのホテルにも属していません。',
    board: makeBoard([[1, 2, 'UNINCORPORATED']]),
    highlightTile: coordsToTile(1, 2),
    highlightChain: null,
    todaiPrice: 0,
    okanPrice: 0,
    redCash: 6000,
    redShares: 'なし',
    blueCash: 6100,
    blueShares: 'なし',
  },
  {
    index: 1,
    roundLabel: '1巡目・設立',
    title: '隣接させるとホテルを設立！創業株+1',
    subtitle: '紅が隣の「3-3」に配置し「灯台ホテル（手頃）」を設立。創業者ボーナスとして無償で灯台株を1枚もらえます。',
    board: makeBoard([
      [1, 2, 'todai'],
      [2, 2, 'todai'],
    ]),
    highlightTile: coordsToTile(2, 2),
    highlightChain: 'todai',
    todaiPrice: 200,
    okanPrice: 0,
    redCash: 6000,
    redShares: '灯台×1',
    blueCash: 6100,
    blueShares: 'なし',
  },
  {
    index: 2,
    roundLabel: '1巡目・株式購入',
    title: '手番の最後に最大3株まで購入',
    subtitle: '紅は灯台株を200G×3枚＝600Gで購入。合計4株で筆頭株主の座を固めました。',
    board: makeBoard([
      [1, 2, 'todai'],
      [2, 2, 'todai'],
    ]),
    highlightTile: null,
    highlightChain: 'todai',
    todaiPrice: 200,
    okanPrice: 0,
    redCash: 5400,
    redShares: '灯台×4',
    blueCash: 6100,
    blueShares: 'なし',
  },
  {
    index: 3,
    roundLabel: '2巡目・競争と相乗り',
    title: 'ライバル設立＆他社の株にも相乗り',
    subtitle: '蒼が高級チェーン「王冠ホテル」を設立（創業株+1）し、さらに灯台株を2枚買って第2位株主のポジションを狙います。',
    board: makeBoard([
      [1, 2, 'todai'],
      [2, 2, 'todai'],
      [4, 2, 'okan'],
      [5, 2, 'okan'],
    ]),
    highlightTile: coordsToTile(4, 2),
    highlightChain: 'okan',
    todaiPrice: 200,
    okanPrice: 400,
    redCash: 5400,
    redShares: '灯台×4',
    blueCash: 5700,
    blueShares: '王冠×1・灯台×2',
  },
  {
    index: 4,
    roundLabel: '3巡目・拡大で株価上昇',
    title: '区画が増えると株価とボーナスが急上昇',
    subtitle: '灯台ホテルが4区画に拡大し株価は200G→400Gへ倍増！王冠ホテルも3区画（500G）に成長し、合併の緊張が高まります。',
    board: makeBoard([
      [1, 2, 'todai'],
      [2, 2, 'todai'],
      [1, 3, 'todai'],
      [2, 3, 'todai'],
      [4, 2, 'okan'],
      [5, 2, 'okan'],
      [4, 3, 'okan'],
    ]),
    highlightTile: coordsToTile(2, 3),
    highlightChain: 'todai',
    todaiPrice: 400,
    okanPrice: 500,
    redCash: 5400,
    redShares: '灯台×4',
    blueCash: 5700,
    blueShares: '王冠×1・灯台×2',
  },
  {
    index: 5,
    roundLabel: '4巡目・合併発生！',
    title: '2社をつなぐと吸収合併＆大ボーナス支給',
    subtitle: '「4-3」を置くと、大きい灯台（4区画）が王冠（3区画）を吸収！王冠筆頭株主の蒼に1位＋2位総取りボーナス7,500Gが一括支給されます。',
    board: makeBoard([
      [1, 2, 'todai'],
      [2, 2, 'todai'],
      [1, 3, 'todai'],
      [2, 3, 'todai'],
      [3, 2, 'todai'],
      [4, 2, 'okan'],
      [5, 2, 'okan'],
      [4, 3, 'okan'],
    ]),
    highlightTile: coordsToTile(3, 2),
    highlightChain: 'todai',
    todaiPrice: 400,
    okanPrice: 500,
    redCash: 5400,
    redShares: '灯台×4',
    blueCash: 13200,
    blueShares: '王冠×1・灯台×2',
  },
  {
    index: 6,
    roundLabel: '5巡目・株の整理と決着へ',
    title: '吸収株は「交換・売却・保持」から自由選択',
    subtitle: '吸収された王冠株は500Gで売却したり、2株→灯台1株へ交換可能。11区画以上の「安全圏」は合併されず、全員安全圏か41区画誕生で決算できます！',
    board: makeBoard([
      [1, 2, 'todai'],
      [2, 2, 'todai'],
      [1, 3, 'todai'],
      [2, 3, 'todai'],
      [3, 2, 'todai'],
      [4, 2, 'todai'],
      [5, 2, 'todai'],
      [4, 3, 'todai'],
    ]),
    highlightTile: null,
    highlightChain: 'todai',
    todaiPrice: 600,
    okanPrice: 0,
    redCash: 5400,
    redShares: '灯台×4',
    blueCash: 13700,
    blueShares: '灯台×2',
  },
];
