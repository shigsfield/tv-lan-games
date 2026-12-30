import {
  ALL_DIRECTIONS,
  chebyshevDist,
  getResourceTier,
  isValidTorpedoTarget,
  isValidWater,
  listAllValidWaterCells,
  manhattanDist,
  mineRingForRound,
  moveCoord,
  REPAIR_COST,
  SILENT_COST,
  SONAR_COST,
  TORPEDO_COST,
} from '../shared/constants';
import type { ActionPayload, Coord, Direction, GameState, SeatId } from '../shared/types';
import { deduceCandidateCells, scoreTorpedoExpectedValue } from '../engine/deduction';
import { nextInt } from '../engine/prng';
import { toClientView } from '../engine/reducer';

let botSeq = 1;
function makeBotActionId(seatId: SeatId, round: number): string {
  return `bot_${seatId}_r${round}_${botSeq++}`;
}

/**
 * Honest AI Bot: strictly consumes `toClientView(state, seatId)` + `deduceCandidateCells()`.
 * It NEVER reads rival `pos`, `trail`, or `intelLog`.
 */
export function chooseBotAction(state: GameState, seatId: SeatId): ActionPayload | null {
  const view = toClientView(state, seatId, null);
  const self = view.self;
  const me = view.players.find((p) => p.seatId === seatId);
  if (!self || !me) return null;

  const persona = me.botPersona;
  const rngSeed = (state.rngState ^ (seatId * 2654435761) ^ (state.version * 40503)) >>> 0;

  if (view.phase === 'DEPLOY' && !self.deployConfirmed) {
    const valid = listAllValidWaterCells(0, true);
    const preferred = valid.filter((c) => {
      const distCenter = manhattanDist(c, { x: 4.5, y: 4.5 });
      if (persona === 'stealth') return distCenter >= 2 && distCenter <= 4;
      if (persona === 'bomber') return distCenter >= 2.5 && distCenter <= 5;
      return distCenter >= 3 && distCenter <= 5.5;
    });
    const pool = preferred.length > 0 ? preferred : valid;
    const pick = nextInt(rngSeed, pool.length);
    const coord = pool[pick.value] ?? valid[0]!;
    return {
      actionId: makeBotActionId(seatId, view.round),
      type: 'SUBMIT_DEPLOY',
      coord,
    };
  }

  if (view.phase === 'NAVIGATION' && !self.moveConfirmed && self.pos) {
    const myPos = self.pos;
    const nextRoundRing = mineRingForRound(view.round + 1);

    // Estimate how exposed I look to rivals (honest self-deduction using only my public history)
    const myPublicCandidates = deduceCandidateCells({
      targetSeat: seatId,
      publicMoves: me.publicMoves,
      tacticalLog: view.tacticalLog,
      leaderSectorPings: view.leaderSectorPings,
      currentRound: view.round,
      currentMineRing: view.mineRing,
    });

    let bestScore = -999;
    let bestDir: Direction = 'N';
    let bestSilent = false;

    for (const dir of ALL_DIRECTIONS) {
      const dest = moveCoord(myPos, dir);
      if (!isValidWater(dest, view.mineRing)) continue;

      const tier = getResourceTier(dest);
      const distToCenter = Math.hypot(dest.x - 4.5, dest.y - 4.5);
      const dangerNextMine = nextRoundRing > view.mineRing && !isValidWater(dest, nextRoundRing);
      const recentlyVisited = self.trail.slice(-3).some((t) => t.x === dest.x && t.y === dest.y);

      let score = 0;
      if (tier === 'CORE') score += persona === 'stealth' ? 4.2 : 3.0;
      else if (tier === 'RING') score += persona === 'stealth' ? 2.4 : 1.7;
      score += Math.max(0, 3.0 - distToCenter * 0.55);
      if (dangerNextMine) score -= 5.0;
      if (recentlyVisited) score -= 0.7;

      // Tiny deterministic tie-break jitter
      const jitter = ((rngSeed + dir.charCodeAt(0) * 13) % 100) / 250;
      score += jitter;

      if (score > bestScore) {
        bestScore = score;
        bestDir = dir;
        bestSilent = false;
      }

      // Consider Silent Running if affordable and exposed or rich in energy
      if (self.energy >= SILENT_COST) {
        const shouldStealth =
          (myPublicCandidates.length <= 3 && self.energy >= 2) ||
          (persona === 'stealth' && self.energy >= 4) ||
          self.energy >= 5;
        if (shouldStealth) {
          const sScore = score + (myPublicCandidates.length <= 2 ? 2.8 : 1.0) - (self.energy <= 2 ? 1.5 : 0);
          if (sScore > bestScore) {
            bestScore = sScore;
            bestDir = dir;
            bestSilent = true;
          }
        }
      }
    }

    return {
      actionId: makeBotActionId(seatId, view.round),
      type: 'SUBMIT_MOVE',
      direction: bestDir,
      silent: bestSilent,
    };
  }

  if (view.phase === 'TACTICAL' && view.currentTurnSeat === seatId && self.pos) {
    const myPos = self.pos;
    const enemies = view.activeSeats
      .filter((s) => s !== seatId)
      .map((s) => {
        const ep = view.players.find((p) => p.seatId === s)!;
        const candidates = deduceCandidateCells({
          targetSeat: s,
          publicMoves: ep.publicMoves,
          tacticalLog: view.tacticalLog,
          leaderSectorPings: view.leaderSectorPings,
          currentRound: view.round,
          currentMineRing: view.mineRing,
          personalIntel: self.intelLog,
        });
        return { seatId: s, hp: ep.hp, candidates };
      });

    // 1. Emergency repair when low HP
    if (self.hp <= 2 && self.energy >= REPAIR_COST) {
      return {
        actionId: makeBotActionId(seatId, view.round),
        type: 'SUBMIT_TACTICAL',
        tactical: { kind: 'REPAIR' },
      };
    }

    // 2. Evaluate best torpedo target across legal water cells
    if (self.energy >= TORPEDO_COST) {
      let bestTarget: Coord | null = null;
      let bestEv = 0;
      let bestProb = 0;

      for (const c of listAllValidWaterCells(view.mineRing, false)) {
        if (!isValidTorpedoTarget(myPos, c, view.mineRing).ok) continue;
        const ev = scoreTorpedoExpectedValue(c, enemies);
        if (ev.expectedScore > bestEv) {
          bestEv = ev.expectedScore;
          bestProb = ev.hitProbability;
          bestTarget = c;
        }
      }

      const fireThreshold = persona === 'bomber' ? 0.55 : persona === 'tracker' ? 0.85 : 0.7;
      if (bestTarget && (bestEv >= fireThreshold || (self.energy >= 5 && bestProb > 0.15) || (view.round >= view.maxRounds - 1 && bestProb > 0.1))) {
        return {
          actionId: makeBotActionId(seatId, view.round),
          type: 'SUBMIT_TACTICAL',
          tactical: { kind: 'TORPEDO', target: bestTarget },
        };
      }
    }

    // 3. Evaluate Sonar scan to split dense candidate clusters
    const shouldConsiderSonar =
      self.energy >= SONAR_COST &&
      enemies.some((e) => e.candidates.length >= 2 && e.candidates.length <= 28) &&
      (persona === 'tracker' || self.energy >= 3);

    if (shouldConsiderSonar) {
      let bestSonar: Coord | null = null;
      let bestGain = 0;
      for (const c of listAllValidWaterCells(view.mineRing, false)) {
        let gain = 0;
        for (const e of enemies) {
          const hits = e.candidates.filter((ec) => chebyshevDist(ec, c) <= 1).length;
          if (hits > 0 && hits < e.candidates.length) {
            const p = hits / e.candidates.length;
            // Information value peaks around 50% split and small candidate counts
            gain += (1 - Math.abs(p - 0.5) * 1.8) * (10 / Math.max(3, e.candidates.length));
          }
        }
        if (gain > bestGain) {
          bestGain = gain;
          bestSonar = c;
        }
      }
      if (bestSonar && bestGain > 0.35) {
        return {
          actionId: makeBotActionId(seatId, view.round),
          type: 'SUBMIT_TACTICAL',
          tactical: { kind: 'SONAR', target: bestSonar },
        };
      }
    }

    // 4. Otherwise charge battery (+1 EN)
    return {
      actionId: makeBotActionId(seatId, view.round),
      type: 'SUBMIT_TACTICAL',
      tactical: { kind: 'CHARGE' },
    };
  }

  return null;
}
