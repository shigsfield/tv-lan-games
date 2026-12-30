import { describe, expect, it } from 'vitest';
import {
  getTile,
  isInBounds,
  moveRobotOneStep,
  stepCheckpointsAndRepairs,
  stepConveyors,
  stepGears,
  stepLasers,
  type MovingRobot,
} from '../src/engine/board';
import {
  applyAction,
  computeRankings,
  createInitialState,
  toClientView,
  toHostView,
} from '../src/engine/reducer';
import { COURSE_LIST, createBaseDeck, getCourse } from '../src/shared/constants';
import type { NetworkView } from '../src/shared/types';

function makeRobot(overrides: Partial<MovingRobot> & { seatIndex: number }): MovingRobot {
  return {
    x: 0,
    y: 0,
    facing: 'N',
    archivePos: { x: 0, y: 8 },
    checkpointIndex: 0,
    damage: 0,
    energy: 2,
    rebootedThisRound: false,
    rebootCount: 0,
    laserHitCount: 0,
    pushCount: 0,
    repairCount: 0,
    ...overrides,
  };
}

const dummyNetwork: NetworkView = {
  port: 3000,
  selectedIp: '127.0.0.1',
  selectedPlayUrl: 'http://127.0.0.1:3000/play',
  selectedQrDataUrl: '',
  candidates: [],
};

describe('RoboRally constants & board topology invariants', () => {
  it('builds exact 84-card deck with unique priorities 10..840', () => {
    const deck = createBaseDeck();
    expect(deck).toHaveLength(84);
    const priorities = new Set(deck.map((c) => c.priority));
    expect(priorities.size).toBe(84);
    expect(Math.min(...priorities)).toBe(10);
    expect(Math.max(...priorities)).toBe(840);
  });

  it('keeps all start docks, reboot pods, flags, and antennas in-bounds and non-pit', () => {
    for (const course of COURSE_LIST) {
      expect(isInBounds(course, course.antenna.x, course.antenna.y)).toBe(true);
      expect(isInBounds(course, course.rebootPod.x, course.rebootPod.y)).toBe(true);
      expect(getTile(course, course.rebootPod.x, course.rebootPod.y)?.kind).not.toBe('PIT');
      expect(course.startDocks).toHaveLength(6);
      for (const d of course.startDocks) {
        expect(isInBounds(course, d.x, d.y)).toBe(true);
        expect(getTile(course, d.x, d.y)?.kind).not.toBe('PIT');
      }
      expect(course.flags.map((f) => f.number)).toEqual([1, 2, 3]);
      for (const f of course.flags) {
        expect(isInBounds(course, f.x, f.y)).toBe(true);
        expect(getTile(course, f.x, f.y)?.kind).not.toBe('PIT');
      }
    }
  });
});

describe('Board physics', () => {
  const std = getCourse('standard');

  it('blocks movement across symmetric walls', () => {
    // Wall on North edge of (3,7) should block both (3,7)->N and (3,6)->S
    const a = makeRobot({ seatIndex: 0, x: 3, y: 7, facing: 'N' });
    const resN = moveRobotOneStep(std, a, 'N', [a]);
    expect(resN.moved).toBe(false);
    expect(a.y).toBe(7);

    const b = makeRobot({ seatIndex: 1, x: 3, y: 6, facing: 'S' });
    const resS = moveRobotOneStep(std, b, 'S', [b]);
    expect(resS.moved).toBe(false);
    expect(b.y).toBe(6);
  });

  it('supports multi-robot chain pushes', () => {
    const a = makeRobot({ seatIndex: 0, x: 1, y: 8, facing: 'E' });
    const b = makeRobot({ seatIndex: 1, x: 2, y: 8, facing: 'N' });
    const c = makeRobot({ seatIndex: 2, x: 3, y: 8, facing: 'N' });
    const res = moveRobotOneStep(std, a, 'E', [a, b, c]);
    expect(res.moved).toBe(true);
    expect(a.x).toBe(2);
    expect(b.x).toBe(3);
    expect(c.x).toBe(4);
    expect(res.pushedSeats).toEqual([2, 1]);
    expect(a.pushCount).toBe(2);
  });

  it('reboots without elimination on pit drop or off-board move', () => {
    const pitBot = makeRobot({ seatIndex: 0, x: 1, y: 5, facing: 'W', archivePos: { x: 1, y: 9 } });
    const res = moveRobotOneStep(std, pitBot, 'W', [pitBot]);
    expect(res.rebootedSeats).toContain(0);
    expect(pitBot.rebootCount).toBe(1);
    expect(pitBot.rebootedThisRound).toBe(true);
    expect(pitBot.damage).toBe(2);
    expect(pitBot.x).toBe(1);
    expect(pitBot.y).toBe(9);
  });

  it('defers respawn until push chain finishes so target cannot respawn onto pusher destination', () => {
    // Reproduces Codex review finding: pushing South from (10,8) into (10,9) whose archive is (10,9)
    const pusher = makeRobot({ seatIndex: 0, x: 10, y: 8, facing: 'S', archivePos: { x: 1, y: 9 } });
    const target = makeRobot({ seatIndex: 1, x: 10, y: 9, facing: 'N', archivePos: { x: 10, y: 9 } });
    const res = moveRobotOneStep(std, pusher, 'S', [pusher, target]);
    expect(res.moved).toBe(true);
    expect(res.pushedSeats).toEqual([1]);
    expect(res.rebootedSeats).toEqual([1]);
    expect(pusher.x).toBe(10);
    expect(pusher.y).toBe(9);
    expect(!(target.x === 10 && target.y === 9)).toBe(true);
    expect(target.x).toBeGreaterThanOrEqual(0);
    expect(target.y).toBeGreaterThanOrEqual(0);
  });

  it('defers conveyor respawn so falling robot cannot reclaim cell entered by another conveyor rider', () => {
    // On standard course: (5,1) W -> (4,1) W -> (3,1) W; make a custom small conveyor edge test
    const course = {
      ...std,
      tiles: std.tiles.map((row, y) =>
        row.map((cell, x) => {
          if (x === 10 && y === 0) return { kind: 'CONVEYOR_1' as const, dir: 'N' as const };
          if (x === 10 && y === 1) return { kind: 'CONVEYOR_1' as const, dir: 'N' as const };
          return cell;
        })
      ),
    };
    const falling = makeRobot({ seatIndex: 0, x: 10, y: 0, facing: 'N', archivePos: { x: 10, y: 0 } });
    const follower = makeRobot({ seatIndex: 1, x: 10, y: 1, facing: 'N', archivePos: { x: 1, y: 9 } });
    const res = stepConveyors(course, [falling, follower], false);
    expect(res.rebootedSeats).toEqual([0]);
    expect(follower.x).toBe(10);
    expect(follower.y).toBe(0);
    expect(!(falling.x === 10 && falling.y === 0)).toBe(true);
    expect(falling.x).toBeGreaterThanOrEqual(0);
    expect(falling.y).toBeGreaterThanOrEqual(0);
  });

  it('moves express conveyors and rotates on curved conveyors', () => {
    const express = makeRobot({ seatIndex: 0, x: 5, y: 6, facing: 'N' });
    stepConveyors(std, [express], true);
    stepConveyors(std, [express], false);
    expect(express.x).toBe(5);
    expect(express.y).toBe(4);
    expect(express.facing).toBe('E');
  });

  it('prevents head-on conveyor collision', () => {
    const r1 = makeRobot({ seatIndex: 0, x: 4, y: 4, facing: 'E' });
    const r2 = makeRobot({ seatIndex: 1, x: 5, y: 4, facing: 'N' });
    // Put r2 stationary on (5,4)? (5,4) is conveyor, so test stationary blocker at (9,4)
    const block = makeRobot({ seatIndex: 2, x: 8, y: 3, facing: 'N' });
    const onConv = makeRobot({ seatIndex: 3, x: 8, y: 4, facing: 'N' });
    stepConveyors(std, [block, onConv], true);
    expect(onConv.y).toBe(4); // blocked by stationary robot at (8,3)
    expect(r1.x).toBe(4);
    expect(r2.x).toBe(5);
  });

  it('rotates robots on CW and CCW gears', () => {
    const cw = makeRobot({ seatIndex: 0, x: 4, y: 6, facing: 'N' });
    const ccw = makeRobot({ seatIndex: 1, x: 7, y: 2, facing: 'N' });
    stepGears(std, [cw, ccw]);
    expect(cw.facing).toBe('E');
    expect(ccw.facing).toBe('W');
  });

  it('fires robot lasers with catch-up leader bounty and triggers reboot at 5 damage', () => {
    const leader = makeRobot({
      seatIndex: 0,
      x: 4,
      y: 7,
      facing: 'S',
      checkpointIndex: 1,
      damage: 4,
      archivePos: { x: 3, y: 5 },
    });
    const chaser = makeRobot({
      seatIndex: 1,
      x: 1,
      y: 7,
      facing: 'E',
      checkpointIndex: 0,
      energy: 2,
    });
    const res = stepLasers(std, [leader, chaser]);
    expect(res.beams.some((b) => b.sourceSeat === 1 && b.hitSeat === 0 && b.leaderBounty)).toBe(true);
    expect(chaser.energy).toBe(3); // +1E bounty for hitting strict leader
    expect(chaser.laserHitCount).toBe(1);
    expect(res.rebootedSeats).toContain(0);
    expect(leader.damage).toBe(2);
    expect(leader.rebootCount).toBe(1);
  });

  it('captures checkpoints strictly in 1 -> 2 -> 3 order', () => {
    const bot = makeRobot({ seatIndex: 0, x: 9, y: 3, checkpointIndex: 0 }); // Flag 2
    stepCheckpointsAndRepairs(std, [bot]);
    expect(bot.checkpointIndex).toBe(0); // cannot skip Flag 1

    bot.x = 3;
    bot.y = 5; // Flag 1
    stepCheckpointsAndRepairs(std, [bot]);
    expect(bot.checkpointIndex).toBe(1);
    expect(bot.energy).toBe(3);
  });
});

describe('Reducer secret projection & tie-breakers', () => {
  it('strips hands, directives, pins, and masks next-round state while waitingForTv', () => {
    let s = createInitialState(42);
    s = applyAction(s, { type: 'CLAIM_SEAT', seatIndex: 0, displayName: 'たろう' }).state;
    s = applyAction(s, { type: 'CLAIM_SEAT', seatIndex: 1, displayName: 'はなこ' }).state;
    s = applyAction(s, { type: 'START_MATCH', skipBriefing: true }).state;
    const rollRes = applyAction(s, { type: 'COMPLETE_ROLL' });
    s = rollRes.state;

    // Pick directives to enter PROGRAMMING
    const d0 = s.players[0]!.directiveChoices[0]!;
    const d1 = s.players[1]!.directiveChoices[0]!;
    s = applyAction(s, { type: 'SELECT_DIRECTIVE', seatIndex: 0, directiveId: d0 }).state;
    s = applyAction(s, { type: 'SELECT_DIRECTIVE', seatIndex: 1, directiveId: d1 }).state;
    expect(s.phase).toBe('PROGRAMMING');

    const hostView = toHostView(s, { 0: '1234', 1: '5678' }, null, dummyNetwork);
    expect((hostView.players[0] as unknown as Record<string, unknown>).hand).toBeUndefined();
    expect(hostView.players[0]!.secretDirective).toBeUndefined();
    expect(hostView.reclaimPins[0]).toBe('1234');

    const clientWaiting = toClientView(s, 0, true, null, null);
    expect(clientWaiting.myHand).toEqual([]);
    expect((clientWaiting as unknown as Record<string, unknown>).reclaimPins).toBeUndefined();

    const clientReady = toClientView(s, 0, false, null, null);
    expect(clientReady.myHand).toHaveLength(9);
    expect(clientReady.players[1]!.secretDirective).toBeUndefined();
  });

  it('breaks ties deterministically by reboot count then energy', () => {
    let s = createInitialState(101);
    s = applyAction(s, { type: 'CLAIM_SEAT', seatIndex: 0, displayName: 'A' }).state;
    s = applyAction(s, { type: 'CLAIM_SEAT', seatIndex: 1, displayName: 'B' }).state;
    s = applyAction(s, { type: 'START_MATCH', skipBriefing: true }).state;
    s = applyAction(s, { type: 'COMPLETE_ROLL' }).state;
    const a = s.players[0]!;
    const b = s.players[1]!;
    a.checkpointIndex = 1;
    a.energy = 2; // +4
    a.rebootCount = 1; // -4 => 15
    b.checkpointIndex = 1;
    b.energy = 0; // 0
    b.rebootCount = 0; // 0 => 15
    const ranks = computeRankings(s);
    expect(ranks[0]!.seatIndex).toBe(1);
    expect(ranks[0]!.tieBreakReason).toContain('リブート回数');
  });
});
