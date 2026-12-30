import { describe, expect, it } from 'vitest';
import { deduceCandidateCells } from '../src/engine/deduction';
import {
  applyAction,
  computeFinaleScores,
  createInitialState,
  seatJoinLobby,
  toClientView,
  toHostView,
  transitionFromTurnOrderRoll,
} from '../src/engine/reducer';
import {
  ALL_DIRECTIONS,
  ALL_SEATS,
  coordKey,
  getResourceTier,
  isValidWater,
  listAllValidWaterCells,
  moveCoord,
  REBOOT_PENALTY_SCORE,
  SILENT_COST,
  SINK_BONUS_SCORE,
  TORPEDO_COST,
  TORPEDO_DIRECT_SCORE,
} from '../src/shared/constants';
import type { SeatId } from '../src/shared/types';

function setup2PlayerMatch(seed = 101) {
  let state = createInitialState(seed);
  state = seatJoinLobby(state, 0, 'アルファ').state;
  state = seatJoinLobby(state, 1, 'ベータ').state;
  state = applyAction(state, null, { actionId: 'start', type: 'START_MATCH' }).state;
  state = transitionFromTurnOrderRoll(state);
  return state;
}

describe('Map topology invariants', () => {
  for (const mineRing of [0, 1, 2]) {
    it(`maintains 100% 4-connectivity and no dead-ends at mineRing=${mineRing}`, () => {
      const cells = listAllValidWaterCells(mineRing, false);
      expect(cells.length).toBeGreaterThan(20);
      const cellSet = new Set(cells.map(coordKey));

      // Min degree >= 2 (no dead-end traps)
      for (const c of cells) {
        const neighbors = ALL_DIRECTIONS.map((d) => moveCoord(c, d)).filter((n) => cellSet.has(coordKey(n)));
        expect(neighbors.length).toBeGreaterThanOrEqual(2);
      }

      // BFS connectivity check
      const visited = new Set<string>();
      const queue = [cells[0]!];
      visited.add(coordKey(cells[0]!));
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const d of ALL_DIRECTIONS) {
          const n = moveCoord(cur, d);
          const k = coordKey(n);
          if (cellSet.has(k) && !visited.has(k)) {
            visited.add(k);
            queue.push(n);
          }
        }
      }
      expect(visited.size).toBe(cells.length);
    });
  }

  it('keeps all 4 central core resource cells open water', () => {
    for (const x of [4, 5]) {
      for (const y of [4, 5]) {
        expect(isValidWater({ x, y }, 2)).toBe(true);
        expect(getResourceTier({ x, y })).toBe('CORE');
      }
    }
  });
});

describe('Engine rules, secrecy, deduction, and scoring', () => {
  it('enforces deploy restrictions (no islands, no core)', () => {
    const state = setup2PlayerMatch();
    const islandRes = applyAction(state, 0, {
      actionId: 'd_isle',
      type: 'SUBMIT_DEPLOY',
      coord: { x: 2, y: 4 },
    });
    expect(islandRes.error).toContain('灯台島');

    const coreRes = applyAction(state, 0, {
      actionId: 'd_core',
      type: 'SUBMIT_DEPLOY',
      coord: { x: 4, y: 4 },
    });
    expect(coreRes.error).toContain('中央コア');
  });

  it('handles simultaneous moves, silent running energy math, and seabed core bonus', () => {
    let state = setup2PlayerMatch(42);
    // Force seat 0 to have energy 4 for silent test
    state.players[0]!.energy = 4;
    state.players[1]!.energy = 3;

    // Seat 0 deploys at (3,4) -> moving East enters CORE (4,4)!
    state = applyAction(state, 0, { actionId: 'd0', type: 'SUBMIT_DEPLOY', coord: { x: 3, y: 4 } }).state;
    // Seat 1 deploys at (3,0) -> moving South enters (3,1) which is island (灯台外礁) -> must reject
    state = applyAction(state, 1, { actionId: 'd1', type: 'SUBMIT_DEPLOY', coord: { x: 3, y: 0 } }).state;
    expect(state.phase).toBe('NAVIGATION');

    const blockedMove = applyAction(state, 1, {
      actionId: 'bad_mv',
      type: 'SUBMIT_MOVE',
      direction: 'S',
      silent: false,
    });
    expect(blockedMove.error).toContain('灯台外礁');

    // Seat 0 moves East into CORE with SILENT running
    state = applyAction(state, 0, {
      actionId: 'mv0',
      type: 'SUBMIT_MOVE',
      direction: 'E',
      silent: true,
    }).state;
    // Seat 1 moves East normally
    state = applyAction(state, 1, {
      actionId: 'mv1',
      type: 'SUBMIT_MOVE',
      direction: 'E',
      silent: false,
    }).state;

    expect(state.phase).toBe('TACTICAL');
    expect(state.players[0]!.pos).toEqual({ x: 4, y: 4 });
    expect(state.players[0]!.resourceScore).toBe(2);
    // Started 4, -2 silent +1 core = 3
    expect(state.players[0]!.energy).toBe(4 - SILENT_COST + 1);
    expect(state.players[0]!.publicMoves[0]?.direction).toBe('SILENT');
    expect(state.players[0]!.publicMoves[0]?.resourcePing).toBe('CORE');

    expect(state.players[1]!.pos).toEqual({ x: 4, y: 0 });
    expect(state.players[1]!.energy).toBe(4);
    expect(state.players[1]!.publicMoves[0]?.direction).toBe('E');
  });

  it('never leaks secret positions, trails, sonar centers, or objectives in HostView / ClientView', () => {
    let state = setup2PlayerMatch(7);
    state = applyAction(state, 0, { actionId: 'd0', type: 'SUBMIT_DEPLOY', coord: { x: 2, y: 2 } }).state;
    state = applyAction(state, 1, { actionId: 'd1', type: 'SUBMIT_DEPLOY', coord: { x: 5, y: 3 } }).state;
    state = applyAction(state, 0, { actionId: 'm0', type: 'SUBMIT_MOVE', direction: 'E', silent: false }).state;
    state = applyAction(state, 1, { actionId: 'm1', type: 'SUBMIT_MOVE', direction: 'S', silent: false }).state;

    // Give acting seat sonar energy & scan (4,4)
    const actor = state.currentTurnSeat!;
    state.players[actor]!.energy = 5;
    state = applyAction(state, actor, {
      actionId: 'tac_sonar',
      type: 'SUBMIT_TACTICAL',
      tactical: { kind: 'SONAR', target: { x: 4, y: 4 } },
    }).state;

    const host = toHostView(state, ['http://192.168.0.10:3000/play'], null);
    const hostJson = JSON.stringify(host);
    expect(hostJson).not.toContain('"pos"');
    expect(hostJson).not.toContain('"trail"');
    expect(hostJson).not.toContain('"intelLog"');
    expect(hostJson).not.toContain('"secretObjective"');
    expect(hostJson).not.toContain('"pendingMove"');
    expect(hostJson).not.toContain('"reclaimPins"');
    // Public SONAR record omits exact target coord
    expect(host.tacticalLog[0]?.kind).toBe('SONAR');
    expect(host.tacticalLog[0]?.target).toBeUndefined();
    expect(host.tacticalLog[0]?.sonarSector).toBeDefined();

    const other: SeatId = actor === 0 ? 1 : 0;
    const otherView = toClientView(state, other, null);
    const actorView = toClientView(state, actor, null);
    expect(actorView.self?.intelLog.length).toBe(1);
    expect(otherView.self?.intelLog.length).toBe(0);
    for (const pv of otherView.players) {
      expect('pos' in pv).toBe(false);
      expect('trail' in pv).toBe(false);
      expect('intelLog' in pv).toBe(false);
    }
  });

  it('resolves torpedo direct hit, emergency reboot without elimination, and accurate deduction', () => {
    let state = setup2PlayerMatch(99);
    state = applyAction(state, 0, { actionId: 'd0', type: 'SUBMIT_DEPLOY', coord: { x: 3, y: 2 } }).state;
    state = applyAction(state, 1, { actionId: 'd1', type: 'SUBMIT_DEPLOY', coord: { x: 5, y: 4 } }).state;
    state.players[0]!.pos = { x: 3, y: 2 };
    state.players[1]!.pos = { x: 5, y: 4 };
    state.players[0]!.energy = 5;
    state.players[1]!.hp = 2; // Will trigger emergency reboot on direct hit!
    state.phase = 'TACTICAL';
    state.currentTurnSeat = 0;
    state.tacticalOrder = [0, 1];
    state.round = 1;

    // Manhattan dist from (3,2) to (5,4) = 4, Chebyshev = 2 -> legal!
    state = applyAction(state, 0, {
      actionId: 'torp1',
      type: 'SUBMIT_TACTICAL',
      tactical: { kind: 'TORPEDO', target: { x: 5, y: 4 } },
    }).state;

    expect(state.players[0]!.energy).toBe(5 - TORPEDO_COST);
    expect(state.players[0]!.combatScore).toBe(TORPEDO_DIRECT_SCORE);
    expect(state.players[0]!.sinkBonusScore).toBe(SINK_BONUS_SCORE);
    expect(state.players[0]!.sinkCount).toBe(1);

    // Victim rebooted (not eliminated!) with full HP and -2 penalty
    expect(state.players[1]!.hp).toBe(4);
    expect(state.players[1]!.rebootCount).toBe(1);
    expect(state.players[1]!.repairPenalty).toBe(REBOOT_PENALTY_SCORE);
    expect(state.players[1]!.pos).not.toEqual({ x: 5, y: 4 });
    expect(state.players[1]!.intelLog[0]?.kind).toBe('REBOOT_POS');

    // Deduction for rebooted target must include their new secret position
    const cands = deduceCandidateCells({
      targetSeat: 1,
      publicMoves: state.players[1]!.publicMoves,
      tacticalLog: state.tacticalLog,
      leaderSectorPings: state.leaderSectorPings,
      currentRound: state.round,
      currentMineRing: state.mineRing,
    });
    expect(cands.some((c) => coordKey(c) === coordKey(state.players[1]!.pos!))).toBe(true);
  });

  it('preserves full tacticalLog and SONAR tacticalIndex beyond 24 entries in ClientView deduction', () => {
    const state = setup2PlayerMatch(777);
    state.round = 7;
    state.mineRing = 2;
    state.players[0]!.pos = { x: 2, y: 2 };
    state.players[1]!.pos = { x: 5, y: 5 };
    // Simulate 25 prior tactical actions (exceeds the old slice(-24) cap)
    for (let i = 0; i < 25; i++) {
      state.tacticalLog.push({
        round: 1 + Math.floor(i / 4),
        seatId: (i % 2) as SeatId,
        kind: 'CHARGE',
      });
    }
    // Add a SONAR hit at absolute index 25 pointing at (5,5) detecting seat 1
    state.tacticalLog.push({
      round: 7,
      seatId: 0,
      kind: 'SONAR',
      sonarSector: 'SE',
    });
    state.players[0]!.intelLog.push({
      id: 'sonar_idx_25',
      round: 7,
      kind: 'SONAR_RESULT',
      center: { x: 5, y: 5 },
      detectedSeats: [1],
      message: 'F6周辺で反応',
      ...({ tacticalIndex: 25 } as Record<string, unknown>),
    } as typeof state.players[0]['intelLog'][number]);

    const clientView = toClientView(state, 0, null);
    expect(clientView.tacticalLog.length).toBe(26);
    expect(clientView.tacticalLog.length).toBe(state.tacticalLog.length);

    const directCands = deduceCandidateCells({
      targetSeat: 1,
      publicMoves: state.players[1]!.publicMoves,
      tacticalLog: state.tacticalLog,
      leaderSectorPings: state.leaderSectorPings,
      currentRound: state.round,
      currentMineRing: state.mineRing,
      personalIntel: state.players[0]!.intelLog,
    });
    const viewCands = deduceCandidateCells({
      targetSeat: 1,
      publicMoves: clientView.players.find((p) => p.seatId === 1)!.publicMoves,
      tacticalLog: clientView.tacticalLog,
      leaderSectorPings: clientView.leaderSectorPings,
      currentRound: clientView.round,
      currentMineRing: clientView.mineRing,
      personalIntel: clientView.self!.intelLog,
    });

    expect(viewCands).toEqual(directCands);
    expect(viewCands.length).toBeLessThanOrEqual(9);
  });

  it('applies 4-tier tie-breaker in finale scores', () => {
    const state = setup2PlayerMatch(123);
    state.round = 8;
    state.players[0]!.resourceScore = 2;
    state.players[0]!.combatScore = 6;
    state.players[0]!.publicScore = 8;
    state.players[0]!.hitCount = 2;
    state.players[0]!.secretObjective = 'PRECISION_ACE'; // met -> +4 => 12

    state.players[1]!.resourceScore = 6;
    state.players[1]!.combatScore = 2;
    state.players[1]!.publicScore = 8;
    state.players[1]!.hitCount = 1;
    state.players[1]!.secretObjective = 'DEEP_MINER';
    state.players[1]!.resourceTicks = 3; // met -> +4 => 12

    const rows = computeFinaleScores(state);
    expect(rows[0]!.seatId).toBe(0); // Wins tie-breaker on hitCount (2 vs 1)
    expect(rows[0]!.tieBreakReason).toContain('魚雷命中数');
    expect(ALL_SEATS.length).toBe(4);
  });
});
