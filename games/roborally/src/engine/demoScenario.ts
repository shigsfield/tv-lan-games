import type { Coord, LaserBeamSegment, PublicPlayerView } from '../shared/types';

export interface DemoStepView {
  step: number;
  roundLabel: string;
  title: string;
  narration: string;
  callout: string;
  robots: PublicPlayerView[];
  laserBeams: LaserBeamSegment[];
  highlights: Coord[];
}

function makeDemoRobot(
  seatIndex: number,
  displayName: string,
  x: number,
  y: number,
  facing: 'N' | 'E' | 'S' | 'W',
  checkpointIndex: number,
  damage: number,
  energy: number,
  rebootedThisRound = false
): PublicPlayerView {
  return {
    seatIndex,
    occupied: true,
    isBot: true,
    botPersona: 'racer',
    displayName,
    connected: true,
    x,
    y,
    facing,
    archivePos: { x: 1 + seatIndex * 2, y: 9 },
    checkpointIndex,
    damage,
    energy,
    rebootedThisRound,
    rebootCount: rebootedThisRound ? 1 : 0,
    laserHitCount: 0,
    pushCount: 0,
    repairCount: 0,
    hasSelectedDirective: true,
    submittedProgram: true,
    handCount: 9 - damage,
  };
}

export const DEMO_STEPS: readonly DemoStepView[] = [
  {
    step: 0,
    roundLabel: 'ラウンド 1 / 開始配置',
    title: 'スタートドックから第1旗を目指す',
    narration:
      '全機が南側ドックから北を向いて出発します。手元のスマホで「前進」「回転」「充電リペア」などのカードから5枚を並べて同時に提出します。',
    callout: '目標は「旗1 → 旗2 → 旗3」の順番どおりの到達！',
    robots: [
      makeDemoRobot(0, 'ボルトAI', 1, 9, 'N', 0, 0, 2),
      makeDemoRobot(1, 'スパナAI', 3, 9, 'N', 0, 0, 2),
      makeDemoRobot(2, 'ギアAI', 5, 9, 'N', 0, 0, 3),
    ],
    laserBeams: [],
    highlights: [{ x: 3, y: 5 }],
  },
  {
    step: 1,
    roundLabel: 'ラウンド 1 / レジスター 2',
    title: '優先数値の高い順にカードを実行',
    narration:
      '全員が同時に公開し、右上の優先数値が大きい順に動きます。ボルトAIが「前進2」、スパナAIは「前進3」で一気に第1旗の手前へ！',
    callout: '同じ方向に進むと前のロボットを押し出せます',
    robots: [
      makeDemoRobot(0, 'ボルトAI', 2, 7, 'N', 0, 0, 2),
      makeDemoRobot(1, 'スパナAI', 3, 6, 'N', 0, 0, 2),
      makeDemoRobot(2, 'ギアAI', 5, 6, 'N', 0, 0, 3),
    ],
    laserBeams: [],
    highlights: [
      { x: 2, y: 7 },
      { x: 3, y: 6 },
      { x: 5, y: 6 },
    ],
  },
  {
    step: 2,
    roundLabel: 'ラウンド 1 / 工場ギミック稼働',
    title: 'コンベア＆回転ギアがロボットを運ぶ',
    narration:
      'カードの実行が終わるたびに工場の床が動きます。急行コンベアは2マス運び、ギアは向きを90度回します。ボルトAIはコンベアに乗って第1旗へ近づきました。',
    callout: '床の動きを計算してカードを組むのがコツ！',
    robots: [
      makeDemoRobot(0, 'ボルトAI', 2, 5, 'E', 0, 0, 2),
      makeDemoRobot(1, 'スパナAI', 3, 5, 'N', 1, 0, 3),
      makeDemoRobot(2, 'ギアAI', 5, 4, 'E', 0, 0, 3),
    ],
    laserBeams: [],
    highlights: [
      { x: 2, y: 5 },
      { x: 3, y: 5 },
      { x: 5, y: 4 },
    ],
  },
  {
    step: 3,
    roundLabel: 'ラウンド 2 / レーザー＆先頭ボーナス',
    title: 'ロボットの正面レーザーと先頭牽制',
    narration:
      '各レジスターの終わりに、全ロボットの正面からレーザーが発射されます。トップ走行中のスパナAIに当てたボルトAIは、追いつきボーナスとしてエネルギーを+1獲得！',
    callout: '損傷が5になると再起動（途中脱落はありません）',
    robots: [
      makeDemoRobot(0, 'ボルトAI', 2, 5, 'E', 0, 0, 3),
      makeDemoRobot(1, 'スパナAI', 4, 5, 'E', 1, 2, 3),
      makeDemoRobot(2, 'ギアAI', 8, 4, 'N', 0, 0, 3),
    ],
    laserBeams: [
      {
        fromX: 2,
        fromY: 5,
        toX: 4,
        toY: 5,
        sourceKind: 'robot',
        sourceSeat: 0,
        hitSeat: 1,
        leaderBounty: true,
      },
    ],
    highlights: [{ x: 4, y: 5 }],
  },
  {
    step: 4,
    roundLabel: 'ラウンド 2 / リブート＆緊急修理',
    title: 'ピットに落ちても安全に再起動で復帰',
    narration:
      'ギアAIがピットに落下しましたが、脱落はしません。記録されたチェックポイントやスタートドックに損傷2で復帰します。手元のエネルギー2個で「緊急修理」を使えば損傷を2回復できます。',
    callout: 'エネルギーは回復にも終盤の得点にも効きます',
    robots: [
      makeDemoRobot(0, 'ボルトAI', 3, 5, 'E', 1, 0, 4),
      makeDemoRobot(1, 'スパナAI', 6, 3, 'E', 1, 1, 2),
      makeDemoRobot(2, 'ギアAI', 0, 8, 'N', 0, 2, 3, true),
    ],
    laserBeams: [],
    highlights: [
      { x: 0, y: 8 },
      { x: 3, y: 5 },
    ],
  },
  {
    step: 5,
    roundLabel: 'ラウンド 3 / チェックポイント＆決着',
    title: '旗到達・秘密指令・スコア推移で決着',
    narration:
      '誰かが第3旗へ到達するか、最終ラウンド終了でフィナーレです。旗到達点に加えて「秘密指令（+8点）」「残存エネルギー」「戦術点」「リブート損耗」を段階開示し、スコア推移グラフで逆転劇を振り返れます。',
    callout: 'さあ、ロボットにプログラムを送りましょう！',
    robots: [
      makeDemoRobot(0, 'ボルトAI', 9, 3, 'N', 2, 0, 5),
      makeDemoRobot(1, 'スパナAI', 2, 1, 'W', 3, 1, 3),
      makeDemoRobot(2, 'ギアAI', 4, 2, 'E', 1, 0, 4),
    ],
    laserBeams: [],
    highlights: [
      { x: 2, y: 1 },
      { x: 9, y: 3 },
      { x: 4, y: 2 },
    ],
  },
];
