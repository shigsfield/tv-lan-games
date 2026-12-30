import {
  ALL_DIRECTIONS,
  chebyshevDist,
  coordKey,
  getResourceTier,
  getSector,
  isMined,
  isValidTorpedoTarget,
  isValidWater,
  listAllValidWaterCells,
  mineRingForRound,
  moveCoord,
  pushInwardFromMines,
  TORPEDO_DIRECT_SCORE,
  TORPEDO_NEAR_SCORE,
} from '../shared/constants';
import type {
  Coord,
  LeaderSectorPing,
  PersonalIntelEntry,
  PublicMoveRecord,
  PublicTacticalRecord,
  SeatId,
} from '../shared/types';

export interface DeductionInput {
  targetSeat: SeatId;
  publicMoves: readonly PublicMoveRecord[];
  tacticalLog: readonly PublicTacticalRecord[];
  leaderSectorPings: readonly LeaderSectorPing[];
  currentRound: number;
  currentMineRing: number;
  personalIntel?: readonly PersonalIntelEntry[];
}

export interface ExtendedIntelEntry extends PersonalIntelEntry {
  tacticalIndex?: number;
}

/**
 * Pure honest trajectory deduction engine shared by the phone Deduction Overlay
 * and AI bots. Reconstructs the exact set of reachable water cells consistent
 * with every public vector, island constraint, seabed resource ping, torpedo
 * result, minefield shrink, leader ping, and viewer-private sonar scans.
 */
export function deduceCandidateCells(input: DeductionInput): Coord[] {
  const {
    targetSeat,
    publicMoves,
    tacticalLog,
    leaderSectorPings,
    currentRound,
    currentMineRing,
    personalIntel = [],
  } = input;

  // Initial possible deploy cells (Round 0: mineRing=0, non-core open water)
  let candidates = new Map<string, Coord>();
  for (const c of listAllValidWaterCells(0, true)) {
    candidates.set(coordKey(c), c);
  }

  const maxRound = Math.max(
    currentRound,
    ...publicMoves.map((m) => m.round),
    ...tacticalLog.map((t) => t.round),
    0
  );

  // Build lookup of private sonar intel keyed by round
  const sonarByRound = new Map<number, ExtendedIntelEntry[]>();
  for (const entry of personalIntel as readonly ExtendedIntelEntry[]) {
    if (entry.kind !== 'SONAR_RESULT' || !entry.center) continue;
    const arr = sonarByRound.get(entry.round) ?? [];
    arr.push(entry);
    sonarByRound.set(entry.round, arr);
  }

  const keepValidOrFallback = (next: Map<string, Coord>, fallbackRing: number) => {
    if (next.size > 0) {
      candidates = next;
    } else {
      const fb = new Map<string, Coord>();
      for (const c of listAllValidWaterCells(fallbackRing, false)) {
        fb.set(coordKey(c), c);
      }
      candidates = fb;
    }
  };

  for (let r = 1; r <= maxRound; r++) {
    const prevRing = mineRingForRound(Math.max(1, r - 1));
    const ring = mineRingForRound(r);
    const roundMoves = publicMoves.filter((m) => m.round === r);

    // 1. Check minefield shrink at start of round r (when ring increases)
    if (ring > prevRing) {
      const hadMineReboot = roundMoves.some((m) => m.direction === 'REBOOT');
      const hadMineEvade = roundMoves.some((m) => m.mineEvaded);

      if (hadMineReboot) {
        // Mine damage caused an emergency reboot to a random valid non-core water cell
        const rebootSet = new Map<string, Coord>();
        for (const c of listAllValidWaterCells(ring, true)) {
          rebootSet.set(coordKey(c), c);
        }
        candidates = rebootSet;
      } else if (hadMineEvade) {
        const pushed = new Map<string, Coord>();
        for (const c of candidates.values()) {
          if (isMined(c, ring)) {
            const p = pushInwardFromMines(c, ring);
            pushed.set(coordKey(p), p);
          }
        }
        keepValidOrFallback(pushed, ring);
      } else {
        const stayed = new Map<string, Coord>();
        for (const c of candidates.values()) {
          if (!isMined(c, ring) && isValidWater(c, ring)) {
            stayed.set(coordKey(c), c);
          }
        }
        keepValidOrFallback(stayed, ring);
      }
    }

    // 2. Apply navigation move(s) for round r (excluding mine REBOOT handled above)
    for (const rec of roundMoves) {
      if (rec.direction === 'REBOOT') continue;
      const next = new Map<string, Coord>();
      if (rec.direction === 'SILENT') {
        for (const c of candidates.values()) {
          for (const d of ALL_DIRECTIONS) {
            const nc = moveCoord(c, d);
            if (!isValidWater(nc, ring)) continue;
            if (getResourceTier(nc) !== rec.resourcePing) continue;
            next.set(coordKey(nc), nc);
          }
        }
      } else {
        for (const c of candidates.values()) {
          const nc = moveCoord(c, rec.direction);
          if (!isValidWater(nc, ring)) continue;
          if (getResourceTier(nc) !== rec.resourcePing) continue;
          next.set(coordKey(nc), nc);
        }
      }
      keepValidOrFallback(next, ring);
    }

    // 3. Apply tactical events in chronological order for round r
    const roundTac = tacticalLog
      .map((t, idx) => ({ t, idx }))
      .filter(({ t }) => t.round === r);

    const roundSonars = sonarByRound.get(r) ?? [];

    for (const { t: tac, idx } of roundTac) {
      // Apply exact sonar observation if viewer recorded one at this tactical index
      for (const s of roundSonars) {
        if (s.tacticalIndex === idx && s.center) {
          const detected = (s.detectedSeats ?? []).includes(targetSeat);
          const filtered = new Map<string, Coord>();
          for (const c of candidates.values()) {
            const inBox = chebyshevDist(c, s.center) <= 1;
            if (detected ? inBox : !inBox) {
              filtered.set(coordKey(c), c);
            }
          }
          keepValidOrFallback(filtered, ring);
        }
      }

      if (tac.kind === 'TORPEDO' && tac.target) {
        const target = tac.target;
        // Shooter must be within valid torpedo launch range of target
        if (tac.seatId === targetSeat) {
          const shooterSet = new Map<string, Coord>();
          for (const c of candidates.values()) {
            if (isValidTorpedoTarget(c, target, ring).ok) {
              shooterSet.set(coordKey(c), c);
            }
          }
          keepValidOrFallback(shooterSet, ring);
        } else {
          // Non-shooter: narrow by torpedo verdict (DIRECT / NEAR / MISS / SUNK)
          const hit = tac.hits?.find((h) => h.targetSeat === targetSeat);
          if (hit?.sunk) {
            const rebootSet = new Map<string, Coord>();
            for (const c of listAllValidWaterCells(ring, true)) {
              if (chebyshevDist(c, target) >= 2) {
                rebootSet.set(coordKey(c), c);
              }
            }
            keepValidOrFallback(rebootSet, ring);
          } else if (hit?.impact === 'DIRECT') {
            if (isValidWater(target, ring)) {
              candidates = new Map([[coordKey(target), target]]);
            }
          } else if (hit?.impact === 'NEAR') {
            const nearSet = new Map<string, Coord>();
            for (const c of candidates.values()) {
              if (chebyshevDist(c, target) === 1) {
                nearSet.set(coordKey(c), c);
              }
            }
            keepValidOrFallback(nearSet, ring);
          } else {
            const missSet = new Map<string, Coord>();
            for (const c of candidates.values()) {
              if (chebyshevDist(c, target) > 1) {
                missSet.set(coordKey(c), c);
              }
            }
            keepValidOrFallback(missSet, ring);
          }
        }
      }
    }

    // Apply any sonar intel without explicit tacticalIndex (e.g., demo/legacy)
    for (const s of roundSonars) {
      if (s.tacticalIndex === undefined && s.center) {
        const detected = (s.detectedSeats ?? []).includes(targetSeat);
        const filtered = new Map<string, Coord>();
        for (const c of candidates.values()) {
          const inBox = chebyshevDist(c, s.center) <= 1;
          if (detected ? inBox : !inBox) {
            filtered.set(coordKey(c), c);
          }
        }
        keepValidOrFallback(filtered, ring);
      }
    }

    // 4. Apply end-of-round leader sector ping if issued for targetSeat
    for (const ping of leaderSectorPings) {
      if (ping.round === r && ping.seatId === targetSeat) {
        const secSet = new Map<string, Coord>();
        for (const c of candidates.values()) {
          if (getSector(c) === ping.sector) {
            secSet.set(coordKey(c), c);
          }
        }
        keepValidOrFallback(secSet, ring);
      }
    }
  }

  // Final safety filter to currentMineRing water cells
  const finalCells = [...candidates.values()].filter((c) => isValidWater(c, currentMineRing));
  if (finalCells.length > 0) {
    finalCells.sort((a, b) => a.y - b.y || a.x - b.x);
    return finalCells;
  }
  return listAllValidWaterCells(currentMineRing, false);
}

/**
 * Computes expected combat value of firing a torpedo at targetCoord given
 * each opponent's deduced candidate coordinate set.
 */
export function scoreTorpedoExpectedValue(
  targetCoord: Coord,
  enemyCandidateSets: ReadonlyArray<{ seatId: SeatId; candidates: readonly Coord[]; hp: number }>
): { expectedScore: number; hitProbability: number; maxSingleTargetProb: number } {
  let expectedScore = 0;
  let missAllProb = 1;
  let maxSingleTargetProb = 0;

  for (const enemy of enemyCandidateSets) {
    const total = enemy.candidates.length;
    if (total === 0) continue;
    let direct = 0;
    let near = 0;
    for (const c of enemy.candidates) {
      const cheb = chebyshevDist(c, targetCoord);
      if (cheb === 0) direct++;
      else if (cheb === 1) near++;
    }
    const pDirect = direct / total;
    const pNear = near / total;
    const pAny = pDirect + pNear;
    const sinkBonus = enemy.hp <= 2 ? pDirect * 3 : enemy.hp === 1 ? pAny * 3 : 0;
    expectedScore += pDirect * TORPEDO_DIRECT_SCORE + pNear * TORPEDO_NEAR_SCORE + sinkBonus;
    missAllProb *= 1 - pAny;
    if (pAny > maxSingleTargetProb) maxSingleTargetProb = pAny;
  }

  return {
    expectedScore,
    hitProbability: 1 - missAllProb,
    maxSingleTargetProb,
  };
}
