import type {
  CourseDef,
  CourseId,
  DirectiveDef,
  DirectiveId,
  Direction,
  ProgramCard,
  ProgramCardKind,
  RobotMeta,
  TileDef,
} from './types';

export const MAX_SEATS = 6;
export const MIN_PLAYERS = 2;
export const BOARD_WIDTH = 12;
export const BOARD_HEIGHT = 10;
export const TOTAL_FLAGS = 3;
export const MAX_ENERGY = 8;
export const REBOOT_DAMAGE_THRESHOLD = 5;
export const REBOOT_RESET_DAMAGE = 2;
export const EMERGENCY_REPAIR_COST = 2;
export const EMERGENCY_REPAIR_HEAL = 2;
export const REGISTER_COUNT = 5;
export const MAX_HAND_SIZE = 9;

export const ROBOT_METAS: readonly RobotMeta[] = [
  { seatIndex: 0, name: 'ボルト', frameId: 'volt', frameDesc: '角型重装フレーム' },
  { seatIndex: 1, name: 'スパナ', frameId: 'spanner', frameDesc: '双腕メンテフレーム' },
  { seatIndex: 2, name: 'ギア', frameId: 'gear', frameDesc: '円筒ローターフレーム' },
  { seatIndex: 3, name: 'マグネ', frameId: 'magne', frameDesc: 'U字磁力フレーム' },
  { seatIndex: 4, name: 'ターボ', frameId: 'turbo', frameDesc: '流線ウィングフレーム' },
  { seatIndex: 5, name: 'プリズム', frameId: 'prism', frameDesc: '多面センサーフレーム' },
];

export const BOT_NAME_POOL = [
  'ボルトAI',
  'スパナAI',
  'ギアAI',
  'マグネAI',
  'ターボAI',
  'プリズムAI',
];

export const DIRECTIVE_DEFS: Record<DirectiveId, DirectiveDef> = {
  NO_REBOOT: {
    id: 'NO_REBOOT',
    name: '無傷操縦',
    conditionText: 'リブート0回で試合終了',
    bonus: 8,
  },
  ENERGY_HOARD: {
    id: 'ENERGY_HOARD',
    name: '省エネ蓄電',
    conditionText: '終了時にエネルギー5個以上保有',
    bonus: 8,
  },
  LASER_SNIPER: {
    id: 'LASER_SNIPER',
    name: '光学スナイパー',
    conditionText: '他機へのレーザー命中累計2回以上',
    bonus: 8,
  },
  FAST_CHECK: {
    id: 'FAST_CHECK',
    name: '高速チェック',
    conditionText: '第2旗以上に到達する',
    bonus: 8,
  },
  PUSH_MASTER: {
    id: 'PUSH_MASTER',
    name: '押し出し職人',
    conditionText: '他機を累計2回以上プッシュ移動させる',
    bonus: 8,
  },
  REPAIR_MASTER: {
    id: 'REPAIR_MASTER',
    name: '整備マスター',
    conditionText: '修理パッドか充電リペアを累計3回以上発動',
    bonus: 8,
  },
};

export const ALL_DIRECTIVE_IDS: readonly DirectiveId[] = [
  'NO_REBOOT',
  'ENERGY_HOARD',
  'LASER_SNIPER',
  'FAST_CHECK',
  'PUSH_MASTER',
  'REPAIR_MASTER',
];

export const FLAG_SCORE_TABLE: readonly number[] = [0, 15, 35, 60];

export const TIE_BREAK_RULES_JP: readonly string[] = [
  '① 全旗完走達成（第3旗到達者）',
  '② 総合スコアの高い順',
  '③ 到達チェックポイント旗数が多い順',
  '④ リブート回数が少ない順',
  '⑤ 残存エネルギーが多い順',
  '⑥ 優先アンテナ順（抽選順）',
];

export const CARD_INFO: Record<
  ProgramCardKind,
  { label: string; shortLabel: string; desc: string }
> = {
  MOVE_1: { label: '前進 1', shortLabel: '↑1', desc: '向いている方向に1マス進む' },
  MOVE_2: { label: '前進 2', shortLabel: '↑2', desc: '向いている方向に2マス進む' },
  MOVE_3: { label: '前進 3', shortLabel: '↑3', desc: '向いている方向に3マス進む' },
  BACK_1: { label: '後退 1', shortLabel: '↓1', desc: '向きを変えずに1マス下がる' },
  TURN_RIGHT: { label: '右回転', shortLabel: '↻90°', desc: 'その場で右に90度向きを変える' },
  TURN_LEFT: { label: '左回転', shortLabel: '↺90°', desc: 'その場で左に90度向きを変える' },
  U_TURN: { label: 'Uターン', shortLabel: '↻180°', desc: 'その場で真後ろを向く' },
  CHARGE_REPAIR: {
    label: '充電リペア',
    shortLabel: '⚡+1 修復',
    desc: '損傷を1回復し、エネルギーを1増やす',
  },
};

export function createBaseDeck(): ProgramCard[] {
  // Exact 84-card deck with unique priorities 10..840
  const spec: Array<{ kind: ProgramCardKind; count: number; basePriority: number; step: number }> = [
    { kind: 'U_TURN', count: 6, basePriority: 10, step: 10 }, // 10..60
    { kind: 'TURN_LEFT', count: 14, basePriority: 70, step: 10 }, // 70..200
    { kind: 'TURN_RIGHT', count: 14, basePriority: 210, step: 10 }, // 210..340
    { kind: 'BACK_1', count: 6, basePriority: 350, step: 10 }, // 350..400
    { kind: 'CHARGE_REPAIR', count: 6, basePriority: 410, step: 10 }, // 410..460
    { kind: 'MOVE_1', count: 18, basePriority: 470, step: 10 }, // 470..640
    { kind: 'MOVE_2', count: 12, basePriority: 650, step: 10 }, // 650..760
    { kind: 'MOVE_3', count: 8, basePriority: 770, step: 10 }, // 770..840
  ];

  const cards: ProgramCard[] = [];
  let seq = 1;
  for (const s of spec) {
    const info = CARD_INFO[s.kind];
    for (let i = 0; i < s.count; i++) {
      cards.push({
        id: `c${seq}`,
        kind: s.kind,
        label: info.label,
        shortLabel: info.shortLabel,
        priority: s.basePriority + i * s.step,
      });
      seq++;
    }
  }
  return cards;
}

export function getStartingEnergyByOrderIndex(orderIndex: number): number {
  if (orderIndex <= 1) return 2;
  if (orderIndex <= 3) return 3;
  return 4;
}

function emptyGrid(): TileDef[][] {
  return Array.from({ length: BOARD_HEIGHT }, () =>
    Array.from({ length: BOARD_WIDTH }, () => ({ kind: 'FLOOR' as const }))
  );
}

function setTile(grid: TileDef[][], x: number, y: number, tile: Partial<TileDef>): void {
  const cell = grid[y]?.[x];
  if (!cell) return;
  Object.assign(cell, tile);
}

function addWall(grid: TileDef[][], x: number, y: number, dir: Direction): void {
  const cell = grid[y]?.[x];
  if (!cell) return;
  const list = cell.walls ?? [];
  if (!list.includes(dir)) {
    cell.walls = [...list, dir];
  }
}

function buildStandardCourse(): CourseDef {
  const grid = emptyGrid();

  // Conveyors forming a helpful factory loop around center
  setTile(grid, 2, 7, { kind: 'CONVEYOR_1', dir: 'N' });
  setTile(grid, 2, 6, { kind: 'CONVEYOR_1', dir: 'N' });
  setTile(grid, 2, 5, { kind: 'CONVEYOR_1', dir: 'E', turnDir: 'CW' });

  setTile(grid, 5, 6, { kind: 'CONVEYOR_2', dir: 'N' });
  setTile(grid, 5, 5, { kind: 'CONVEYOR_2', dir: 'N' });
  setTile(grid, 5, 4, { kind: 'CONVEYOR_2', dir: 'E', turnDir: 'CW' });
  setTile(grid, 6, 4, { kind: 'CONVEYOR_2', dir: 'E' });
  setTile(grid, 7, 4, { kind: 'CONVEYOR_2', dir: 'E' });
  setTile(grid, 8, 4, { kind: 'CONVEYOR_2', dir: 'N', turnDir: 'CCW' });

  setTile(grid, 10, 6, { kind: 'CONVEYOR_1', dir: 'N' });
  setTile(grid, 10, 5, { kind: 'CONVEYOR_1', dir: 'N' });
  setTile(grid, 10, 4, { kind: 'CONVEYOR_1', dir: 'N' });
  setTile(grid, 10, 3, { kind: 'CONVEYOR_1', dir: 'W', turnDir: 'CCW' });

  setTile(grid, 6, 1, { kind: 'CONVEYOR_1', dir: 'W' });
  setTile(grid, 5, 1, { kind: 'CONVEYOR_1', dir: 'W' });
  setTile(grid, 4, 1, { kind: 'CONVEYOR_1', dir: 'W' });
  setTile(grid, 3, 1, { kind: 'CONVEYOR_1', dir: 'W' });

  // Rotation gears
  setTile(grid, 4, 6, { kind: 'GEAR_CW' });
  setTile(grid, 7, 2, { kind: 'GEAR_CCW' });
  setTile(grid, 1, 3, { kind: 'GEAR_CW' });

  // Pits (well-spaced so clear paths always exist)
  setTile(grid, 0, 5, { kind: 'PIT' });
  setTile(grid, 6, 6, { kind: 'PIT' });
  setTile(grid, 9, 1, { kind: 'PIT' });

  // Repair / battery pads
  setTile(grid, 4, 2, { kind: 'REPAIR' });
  setTile(grid, 8, 6, { kind: 'REPAIR' });

  // Walls and wall laser corridors
  addWall(grid, 3, 7, 'N');
  addWall(grid, 7, 5, 'E');
  addWall(grid, 4, 4, 'W');
  addWall(grid, 6, 2, 'N');
  addWall(grid, 2, 2, 'E');

  // Two wall lasers firing across mid-lanes
  setTile(grid, 0, 3, { walls: ['W'], wallLaser: 'E' });
  addWall(grid, 4, 3, 'E');
  setTile(grid, 11, 5, { walls: ['E'], wallLaser: 'W' });
  addWall(grid, 7, 5, 'E');

  return {
    id: 'standard',
    name: 'スタンダード工場',
    shortDesc: 'バランスの良い王道レイアウト（全3旗）',
    width: BOARD_WIDTH,
    height: BOARD_HEIGHT,
    antenna: { x: 0, y: 9 },
    startDocks: [
      { x: 1, y: 9 },
      { x: 3, y: 9 },
      { x: 5, y: 9 },
      { x: 6, y: 9 },
      { x: 8, y: 9 },
      { x: 10, y: 9 },
    ],
    rebootPod: { x: 0, y: 8 },
    flags: [
      { number: 1, x: 3, y: 5 },
      { number: 2, x: 9, y: 3 },
      { number: 3, x: 2, y: 1 },
    ],
    tiles: grid,
  };
}

function buildCorridorCourse(): CourseDef {
  const grid = emptyGrid();

  // Central express conveyor river running east & west
  for (let x = 2; x <= 9; x++) {
    setTile(grid, x, 5, { kind: 'CONVEYOR_2', dir: 'E' });
  }
  for (let x = 9; x >= 2; x--) {
    setTile(grid, x, 3, { kind: 'CONVEYOR_2', dir: 'W' });
  }
  // Vertical connectors
  setTile(grid, 1, 7, { kind: 'CONVEYOR_1', dir: 'N' });
  setTile(grid, 1, 6, { kind: 'CONVEYOR_1', dir: 'N' });
  setTile(grid, 10, 5, { kind: 'CONVEYOR_1', dir: 'N', turnDir: 'CCW' });
  setTile(grid, 10, 4, { kind: 'CONVEYOR_1', dir: 'N' });
  setTile(grid, 1, 3, { kind: 'CONVEYOR_1', dir: 'N', turnDir: 'CW' });
  setTile(grid, 1, 2, { kind: 'CONVEYOR_1', dir: 'N' });

  // Gears at key intersections
  setTile(grid, 4, 4, { kind: 'GEAR_CW' });
  setTile(grid, 7, 4, { kind: 'GEAR_CCW' });
  setTile(grid, 5, 1, { kind: 'GEAR_CW' });
  setTile(grid, 8, 7, { kind: 'GEAR_CCW' });

  // Strategic pits
  setTile(grid, 3, 6, { kind: 'PIT' });
  setTile(grid, 8, 2, { kind: 'PIT' });
  setTile(grid, 5, 4, { kind: 'PIT' });

  // Repair / battery pads
  setTile(grid, 2, 4, { kind: 'REPAIR' });
  setTile(grid, 9, 4, { kind: 'REPAIR' });
  setTile(grid, 6, 7, { kind: 'REPAIR' });

  // Walls and laser lines
  addWall(grid, 4, 6, 'E');
  addWall(grid, 7, 2, 'W');
  addWall(grid, 2, 1, 'S');
  addWall(grid, 9, 6, 'N');
  setTile(grid, 11, 2, { walls: ['E'], wallLaser: 'W' });
  addWall(grid, 7, 2, 'W');
  setTile(grid, 0, 6, { walls: ['W'], wallLaser: 'E' });
  addWall(grid, 3, 6, 'W');

  return {
    id: 'corridor',
    name: 'クロスコンベア回廊',
    shortDesc: '急行コンベアが交差するテクニカル工場（全3旗）',
    width: BOARD_WIDTH,
    height: BOARD_HEIGHT,
    antenna: { x: 5, y: 9 },
    startDocks: [
      { x: 0, y: 9 },
      { x: 2, y: 9 },
      { x: 4, y: 9 },
      { x: 7, y: 9 },
      { x: 9, y: 9 },
      { x: 11, y: 9 },
    ],
    rebootPod: { x: 6, y: 9 },
    flags: [
      { number: 1, x: 9, y: 6 },
      { number: 2, x: 2, y: 2 },
      { number: 3, x: 10, y: 1 },
    ],
    tiles: grid,
  };
}

export const COURSES: Record<CourseId, CourseDef> = {
  standard: buildStandardCourse(),
  corridor: buildCorridorCourse(),
};

export const COURSE_LIST: readonly CourseDef[] = [COURSES.standard, COURSES.corridor];

export function getCourse(courseId: CourseId): CourseDef {
  return COURSES[courseId] ?? COURSES.standard;
}
