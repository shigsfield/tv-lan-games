import {
  MAX_ENERGY,
  REBOOT_DAMAGE_THRESHOLD,
  REBOOT_RESET_DAMAGE,
  TOTAL_FLAGS,
} from '../shared/constants';
import type {
  Coord,
  CourseDef,
  Direction,
  GhostStep,
  LaserBeamSegment,
  ProgramCard,
  TileDef,
} from '../shared/types';

export const DIR_ORDER: readonly Direction[] = ['N', 'E', 'S', 'W'];

export const DIR_DELTA: Record<Direction, Coord> = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 },
};

export const DIR_LABEL_JP: Record<Direction, string> = {
  N: '北',
  E: '東',
  S: '南',
  W: '西',
};

export function oppositeDir(dir: Direction): Direction {
  switch (dir) {
    case 'N':
      return 'S';
    case 'E':
      return 'W';
    case 'S':
      return 'N';
    case 'W':
      return 'E';
  }
}

export function rotateDir(dir: Direction, stepsCW: number): Direction {
  const idx = DIR_ORDER.indexOf(dir);
  const next = (idx + stepsCW + 400) % 4;
  return DIR_ORDER[next]!;
}

export function isInBounds(course: CourseDef, x: number, y: number): boolean {
  return x >= 0 && x < course.width && y >= 0 && y < course.height;
}

export function getTile(course: CourseDef, x: number, y: number): TileDef | null {
  if (!isInBounds(course, x, y)) return null;
  return course.tiles[y]?.[x] ?? null;
}

/**
 * Symmetric wall check: a wall on either the source tile's outgoing edge
 * or the destination tile's incoming opposite edge blocks passage.
 */
export function isWallBetween(course: CourseDef, x: number, y: number, dir: Direction): boolean {
  const src = getTile(course, x, y);
  if (src?.walls?.includes(dir)) return true;
  const d = DIR_DELTA[dir];
  const nx = x + d.x;
  const ny = y + d.y;
  const dst = getTile(course, nx, ny);
  if (dst?.walls?.includes(oppositeDir(dir))) return true;
  return false;
}

export function manhattan(a: Coord, b: Coord): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function getFlagAt(course: CourseDef, x: number, y: number): number | null {
  const found = course.flags.find((f) => f.x === x && f.y === y);
  return found ? found.number : null;
}

export function getNextFlagCoord(course: CourseDef, checkpointIndex: number): Coord | null {
  const nextNum = checkpointIndex + 1;
  const found = course.flags.find((f) => f.number === nextNum);
  return found ? { x: found.x, y: found.y } : null;
}

export interface MovingRobot {
  seatIndex: number;
  x: number;
  y: number;
  facing: Direction;
  archivePos: Coord;
  checkpointIndex: number;
  damage: number;
  energy: number;
  rebootedThisRound: boolean;
  rebootCount: number;
  laserHitCount: number;
  pushCount: number;
  repairCount: number;
}

export function isCellSafeForSpawn(course: CourseDef, x: number, y: number): boolean {
  const tile = getTile(course, x, y);
  if (!tile) return false;
  if (tile.kind === 'PIT') return false;
  if (x === course.antenna.x && y === course.antenna.y) return false;
  return true;
}

export function findFreeRespawnCell(
  course: CourseDef,
  preferred: Coord,
  robots: MovingRobot[],
  ignoreSeat: number
): Coord {
  const occupied = (x: number, y: number) =>
    robots.some((r) => r.seatIndex !== ignoreSeat && r.x === x && r.y === y);

  const candidates: Coord[] = [preferred, course.rebootPod, ...course.startDocks];
  for (const c of candidates) {
    if (isCellSafeForSpawn(course, c.x, c.y) && !occupied(c.x, c.y)) {
      return { x: c.x, y: c.y };
    }
  }
  // BFS fallback around preferred cell
  const queue: Coord[] = [preferred];
  const visited = new Set<string>([`${preferred.x},${preferred.y}`]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (isCellSafeForSpawn(course, cur.x, cur.y) && !occupied(cur.x, cur.y)) {
      return cur;
    }
    for (const dir of DIR_ORDER) {
      const d = DIR_DELTA[dir];
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      const key = `${nx},${ny}`;
      if (isInBounds(course, nx, ny) && !visited.has(key)) {
        visited.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return { x: course.rebootPod.x, y: course.rebootPod.y };
}

export function triggerReboot(
  course: CourseDef,
  robot: MovingRobot,
  allRobots: MovingRobot[]
): Coord {
  const dest = findFreeRespawnCell(course, robot.archivePos, allRobots, robot.seatIndex);
  robot.x = dest.x;
  robot.y = dest.y;
  robot.facing = 'N';
  robot.damage = REBOOT_RESET_DAMAGE;
  robot.rebootedThisRound = true;
  robot.rebootCount += 1;
  return dest;
}

export interface StepMoveResult {
  moved: boolean;
  pushedSeats: number[];
  rebootedSeats: number[];
  highlights: Coord[];
}

/**
 * Moves a robot 1 cell in `dir`, recursively pushing any obstructing chain of robots.
 * Returns false if blocked by a wall or the priority antenna.
 */
export function moveRobotOneStep(
  course: CourseDef,
  mover: MovingRobot,
  dir: Direction,
  allRobots: MovingRobot[]
): StepMoveResult {
  const pushedSeats: number[] = [];
  const rebootedSeats: number[] = [];
  const highlights: Coord[] = [];

  if (isWallBetween(course, mover.x, mover.y, dir)) {
    return { moved: false, pushedSeats, rebootedSeats, highlights };
  }

  const d = DIR_DELTA[dir];
  const tx = mover.x + d.x;
  const ty = mover.y + d.y;

  // Priority antenna is solid
  if (tx === course.antenna.x && ty === course.antenna.y) {
    return { moved: false, pushedSeats, rebootedSeats, highlights };
  }

  // Check if moving off-board (only if in bounds first)
  if (!isInBounds(course, tx, ty)) {
    highlights.push({ x: mover.x, y: mover.y });
    const pod = triggerReboot(course, mover, allRobots);
    rebootedSeats.push(mover.seatIndex);
    highlights.push(pod);
    return { moved: true, pushedSeats, rebootedSeats, highlights };
  }

  // Check push chain
  const chain: MovingRobot[] = [mover];
  let cx = tx;
  let cy = ty;
  while (true) {
    const blocker = allRobots.find((r) => r.x === cx && r.y === cy);
    if (!blocker) break;
    if (isWallBetween(course, blocker.x, blocker.y, dir)) {
      return { moved: false, pushedSeats, rebootedSeats, highlights };
    }
    const nx = blocker.x + d.x;
    const ny = blocker.y + d.y;
    if (nx === course.antenna.x && ny === course.antenna.y) {
      return { moved: false, pushedSeats, rebootedSeats, highlights };
    }
    chain.push(blocker);
    if (!isInBounds(course, nx, ny)) break;
    cx = nx;
    cy = ny;
  }

  // Move from tail to head so positions stay cleanly vacated; defer respawns until
  // every robot in the chain occupies its final destination.
  const pendingReboots: MovingRobot[] = [];
  for (let i = chain.length - 1; i >= 0; i--) {
    const bot = chain[i]!;
    const nx = bot.x + d.x;
    const ny = bot.y + d.y;
    if (i > 0) {
      pushedSeats.push(bot.seatIndex);
      mover.pushCount += 1;
    }
    if (!isInBounds(course, nx, ny)) {
      highlights.push({ x: bot.x, y: bot.y });
      bot.x = -1;
      bot.y = -1;
      pendingReboots.push(bot);
    } else {
      bot.x = nx;
      bot.y = ny;
      highlights.push({ x: nx, y: ny });
      const tile = getTile(course, nx, ny);
      if (tile?.kind === 'PIT') {
        bot.x = -1;
        bot.y = -1;
        pendingReboots.push(bot);
      }
    }
  }

  for (const bot of pendingReboots) {
    const pod = triggerReboot(course, bot, allRobots);
    rebootedSeats.push(bot.seatIndex);
    highlights.push(pod);
  }

  return { moved: true, pushedSeats, rebootedSeats, highlights };
}

export interface ConveyorStepResult {
  movedSeats: number[];
  rebootedSeats: number[];
  highlights: Coord[];
}

export function stepConveyors(
  course: CourseDef,
  allRobots: MovingRobot[],
  expressOnly: boolean
): ConveyorStepResult {
  const movedSeats: number[] = [];
  const rebootedSeats: number[] = [];
  const highlights: Coord[] = [];

  // Calculate intended moves
  const intents = new Map<number, { nx: number; ny: number; dir: Direction; srcDir?: Direction }>();
  for (const r of allRobots) {
    if (r.rebootedThisRound) continue;
    const tile = getTile(course, r.x, r.y);
    if (!tile) continue;
    const eligible = expressOnly
      ? tile.kind === 'CONVEYOR_2' && Boolean(tile.dir)
      : (tile.kind === 'CONVEYOR_1' || tile.kind === 'CONVEYOR_2') && Boolean(tile.dir);
    if (!eligible || !tile.dir) continue;
    if (isWallBetween(course, r.x, r.y, tile.dir)) continue;
    const d = DIR_DELTA[tile.dir];
    const nx = r.x + d.x;
    const ny = r.y + d.y;
    if (nx === course.antenna.x && ny === course.antenna.y) continue;
    intents.set(r.seatIndex, { nx, ny, dir: tile.dir, srcDir: tile.dir });
  }

  // Cancel conflicting moves (two robots targeting same cell)
  const destCount = new Map<string, number>();
  for (const it of intents.values()) {
    const key = `${it.nx},${it.ny}`;
    destCount.set(key, (destCount.get(key) ?? 0) + 1);
  }
  for (const [seat, it] of Array.from(intents.entries())) {
    const key = `${it.nx},${it.ny}`;
    if ((destCount.get(key) ?? 0) > 1 && isInBounds(course, it.nx, it.ny)) {
      intents.delete(seat);
    }
  }

  // Iteratively cancel moves blocked by stationary robots (robots with no intent)
  let changed = true;
  while (changed) {
    changed = false;
    for (const [seat, it] of Array.from(intents.entries())) {
      if (!isInBounds(course, it.nx, it.ny)) continue;
      const occupant = allRobots.find((r) => r.x === it.nx && r.y === it.ny);
      if (occupant && !intents.has(occupant.seatIndex)) {
        intents.delete(seat);
        changed = true;
      }
    }
  }

  // Apply non-conflicting moves first; defer respawns so falling robots cannot
  // reclaim cells that other moving robots are entering this step.
  const pendingReboots: MovingRobot[] = [];
  for (const r of allRobots) {
    const it = intents.get(r.seatIndex);
    if (!it) continue;
    movedSeats.push(r.seatIndex);
    if (!isInBounds(course, it.nx, it.ny)) {
      highlights.push({ x: r.x, y: r.y });
      r.x = -1;
      r.y = -1;
      pendingReboots.push(r);
      continue;
    }
    r.x = it.nx;
    r.y = it.ny;
    highlights.push({ x: it.nx, y: it.ny });
    const dstTile = getTile(course, it.nx, it.ny);
    if (dstTile?.kind === 'PIT') {
      r.x = -1;
      r.y = -1;
      pendingReboots.push(r);
      continue;
    }
    // Rotate robot if stepping onto a turning conveyor entering from a perpendicular direction
    if (
      dstTile &&
      (dstTile.kind === 'CONVEYOR_1' || dstTile.kind === 'CONVEYOR_2') &&
      dstTile.dir &&
      it.srcDir &&
      dstTile.dir !== it.srcDir
    ) {
      const cw = rotateDir(it.srcDir, 1) === dstTile.dir;
      const ccw = rotateDir(it.srcDir, -1) === dstTile.dir;
      if (cw) r.facing = rotateDir(r.facing, 1);
      else if (ccw) r.facing = rotateDir(r.facing, -1);
    }
  }

  for (const r of pendingReboots) {
    const pod = triggerReboot(course, r, allRobots);
    rebootedSeats.push(r.seatIndex);
    highlights.push(pod);
  }

  return { movedSeats, rebootedSeats, highlights };
}

export function stepGears(course: CourseDef, allRobots: MovingRobot[]): number[] {
  const rotated: number[] = [];
  for (const r of allRobots) {
    if (r.rebootedThisRound) continue;
    const tile = getTile(course, r.x, r.y);
    if (!tile) continue;
    if (tile.kind === 'GEAR_CW') {
      r.facing = rotateDir(r.facing, 1);
      rotated.push(r.seatIndex);
    } else if (tile.kind === 'GEAR_CCW') {
      r.facing = rotateDir(r.facing, -1);
      rotated.push(r.seatIndex);
    }
  }
  return rotated;
}

function traceLaserBeam(
  course: CourseDef,
  startX: number,
  startY: number,
  dir: Direction,
  allRobots: MovingRobot[],
  sourceSeat: number | null,
  includeStartCell: boolean
): { endX: number; endY: number; hitRobot: MovingRobot | null } {
  const d = DIR_DELTA[dir];
  let cx = startX;
  let cy = startY;

  if (includeStartCell) {
    const startHit = allRobots.find(
      (r) => !r.rebootedThisRound && r.seatIndex !== sourceSeat && r.x === cx && r.y === cy
    );
    if (startHit) {
      return { endX: cx, endY: cy, hitRobot: startHit };
    }
  }

  for (let step = 0; step < Math.max(course.width, course.height) + 2; step++) {
    if (isWallBetween(course, cx, cy, dir)) {
      return { endX: cx, endY: cy, hitRobot: null };
    }
    const nx = cx + d.x;
    const ny = cy + d.y;
    if (!isInBounds(course, nx, ny)) {
      return { endX: cx, endY: cy, hitRobot: null };
    }
    if (nx === course.antenna.x && ny === course.antenna.y) {
      return { endX: cx, endY: cy, hitRobot: null };
    }
    cx = nx;
    cy = ny;
    const hit = allRobots.find(
      (r) => !r.rebootedThisRound && r.seatIndex !== sourceSeat && r.x === cx && r.y === cy
    );
    if (hit) {
      return { endX: cx, endY: cy, hitRobot: hit };
    }
  }

  return { endX: cx, endY: cy, hitRobot: null };
}

export interface LaserStepResult {
  beams: LaserBeamSegment[];
  rebootedSeats: number[];
  highlights: Coord[];
}

export function stepLasers(course: CourseDef, allRobots: MovingRobot[]): LaserStepResult {
  const beams: LaserBeamSegment[] = [];
  const rebootedSeats: number[] = [];
  const highlights: Coord[] = [];
  const pendingDamage = new Map<number, number>();

  // Determine strict leader (highest checkpointIndex > 0) for catch-up laser bounty
  let maxCp = 0;
  let leaderSeat: number | null = null;
  let tied = false;
  for (const r of allRobots) {
    if (r.checkpointIndex > maxCp) {
      maxCp = r.checkpointIndex;
      leaderSeat = r.seatIndex;
      tied = false;
    } else if (r.checkpointIndex === maxCp && maxCp > 0) {
      tied = true;
    }
  }
  const strictLeaderSeat = maxCp > 0 && !tied ? leaderSeat : null;

  // Wall lasers
  for (let y = 0; y < course.height; y++) {
    for (let x = 0; x < course.width; x++) {
      const tile = course.tiles[y]?.[x];
      if (!tile?.wallLaser) continue;
      const traced = traceLaserBeam(course, x, y, tile.wallLaser, allRobots, null, true);
      beams.push({
        fromX: x,
        fromY: y,
        toX: traced.endX,
        toY: traced.endY,
        sourceKind: 'wall',
        sourceSeat: null,
        hitSeat: traced.hitRobot ? traced.hitRobot.seatIndex : null,
        leaderBounty: false,
      });
      if (traced.hitRobot) {
        pendingDamage.set(
          traced.hitRobot.seatIndex,
          (pendingDamage.get(traced.hitRobot.seatIndex) ?? 0) + 1
        );
        highlights.push({ x: traced.endX, y: traced.endY });
      }
    }
  }

  // Robot front lasers
  for (const shooter of allRobots) {
    if (shooter.rebootedThisRound) continue;
    const traced = traceLaserBeam(course, shooter.x, shooter.y, shooter.facing, allRobots, shooter.seatIndex, false);
    const hasBeamTravel = traced.endX !== shooter.x || traced.endY !== shooter.y || traced.hitRobot !== null;
    if (!hasBeamTravel) continue;
    const bounty = Boolean(
      traced.hitRobot && strictLeaderSeat !== null && traced.hitRobot.seatIndex === strictLeaderSeat
    );
    beams.push({
      fromX: shooter.x,
      fromY: shooter.y,
      toX: traced.endX,
      toY: traced.endY,
      sourceKind: 'robot',
      sourceSeat: shooter.seatIndex,
      hitSeat: traced.hitRobot ? traced.hitRobot.seatIndex : null,
      leaderBounty: bounty,
    });
    if (traced.hitRobot) {
      shooter.laserHitCount += 1;
      if (bounty) {
        shooter.energy = Math.min(MAX_ENERGY, shooter.energy + 1);
      }
      pendingDamage.set(
        traced.hitRobot.seatIndex,
        (pendingDamage.get(traced.hitRobot.seatIndex) ?? 0) + 1
      );
      highlights.push({ x: traced.endX, y: traced.endY });
    }
  }

  // Apply accumulated laser damage & park all rebooting robots before respawning
  // so simultaneous reboots (e.g. swapped archives) cannot overlap or block each other.
  const pendingReboots: MovingRobot[] = [];
  for (const r of allRobots) {
    const dmg = pendingDamage.get(r.seatIndex) ?? 0;
    if (dmg <= 0 || r.rebootedThisRound) continue;
    r.damage += dmg;
    if (r.damage >= REBOOT_DAMAGE_THRESHOLD) {
      r.x = -1;
      r.y = -1;
      pendingReboots.push(r);
    }
  }
  for (const r of pendingReboots) {
    const pod = triggerReboot(course, r, allRobots);
    rebootedSeats.push(r.seatIndex);
    highlights.push(pod);
  }

  return { beams, rebootedSeats, highlights };
}

export interface CheckpointsResult {
  capturedSeats: number[];
  repairedSeats: number[];
  winnerByFullClear: number | null;
  highlights: Coord[];
}

export function stepCheckpointsAndRepairs(
  course: CourseDef,
  allRobots: MovingRobot[]
): CheckpointsResult {
  const capturedSeats: number[] = [];
  const repairedSeats: number[] = [];
  const highlights: Coord[] = [];
  let winnerByFullClear: number | null = null;

  for (const r of allRobots) {
    if (r.rebootedThisRound) continue;
    const flagNum = getFlagAt(course, r.x, r.y);
    if (flagNum !== null) {
      if (flagNum === r.checkpointIndex + 1) {
        r.checkpointIndex = flagNum;
        r.archivePos = { x: r.x, y: r.y };
        r.energy = Math.min(MAX_ENERGY, r.energy + 1);
        capturedSeats.push(r.seatIndex);
        highlights.push({ x: r.x, y: r.y });
        if (r.checkpointIndex >= TOTAL_FLAGS && winnerByFullClear === null) {
          winnerByFullClear = r.seatIndex;
        }
      }
      if (r.damage > 0) {
        r.damage = Math.max(0, r.damage - 1);
        r.repairCount += 1;
        repairedSeats.push(r.seatIndex);
      }
      continue;
    }

    const tile = getTile(course, r.x, r.y);
    if (tile?.kind === 'REPAIR') {
      r.damage = Math.max(0, r.damage - 1);
      r.energy = Math.min(MAX_ENERGY, r.energy + 1);
      r.repairCount += 1;
      repairedSeats.push(r.seatIndex);
      highlights.push({ x: r.x, y: r.y });
    }
  }

  return { capturedSeats, repairedSeats, winnerByFullClear, highlights };
}

/**
 * Predicts a single player's path across queued register cards (ignoring other robots)
 * so the smartphone controller can show a live ghost route preview on the factory map.
 */
export function simulateGhostPath(
  course: CourseDef,
  startRobot: Pick<
    MovingRobot,
    'seatIndex' | 'x' | 'y' | 'facing' | 'archivePos' | 'checkpointIndex' | 'damage' | 'energy'
  >,
  cards: ProgramCard[]
): GhostStep[] {
  const sim: MovingRobot = {
    ...startRobot,
    archivePos: { ...startRobot.archivePos },
    rebootedThisRound: false,
    rebootCount: 0,
    laserHitCount: 0,
    pushCount: 0,
    repairCount: 0,
  };
  const steps: GhostStep[] = [];
  const all = [sim];

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i]!;
    if (!sim.rebootedThisRound) {
      switch (card.kind) {
        case 'MOVE_1':
          moveRobotOneStep(course, sim, sim.facing, all);
          break;
        case 'MOVE_2':
          for (let s = 0; s < 2 && !sim.rebootedThisRound; s++) {
            moveRobotOneStep(course, sim, sim.facing, all);
          }
          break;
        case 'MOVE_3':
          for (let s = 0; s < 3 && !sim.rebootedThisRound; s++) {
            moveRobotOneStep(course, sim, sim.facing, all);
          }
          break;
        case 'BACK_1':
          moveRobotOneStep(course, sim, oppositeDir(sim.facing), all);
          break;
        case 'TURN_RIGHT':
          sim.facing = rotateDir(sim.facing, 1);
          break;
        case 'TURN_LEFT':
          sim.facing = rotateDir(sim.facing, -1);
          break;
        case 'U_TURN':
          sim.facing = rotateDir(sim.facing, 2);
          break;
        case 'CHARGE_REPAIR':
          sim.damage = Math.max(0, sim.damage - 1);
          sim.energy = Math.min(MAX_ENERGY, sim.energy + 1);
          break;
      }
      if (!sim.rebootedThisRound) {
        stepConveyors(course, all, true);
        stepConveyors(course, all, false);
        stepGears(course, all);
      }
    }
    let hitFlag: number | null = null;
    if (!sim.rebootedThisRound) {
      const f = getFlagAt(course, sim.x, sim.y);
      if (f === sim.checkpointIndex + 1) {
        sim.checkpointIndex = f;
        hitFlag = f;
      }
    }
    steps.push({
      registerNumber: i + 1,
      x: sim.x,
      y: sim.y,
      facing: sim.facing,
      rebooted: sim.rebootedThisRound,
      hitFlag,
    });
  }
  return steps;
}
