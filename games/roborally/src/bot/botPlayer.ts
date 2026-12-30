import {
  EMERGENCY_REPAIR_COST,
  REGISTER_COUNT,
  getCourse,
} from '../shared/constants';
import type {
  AuthoritativeGameState,
  DirectiveId,
  GameAction,
  PlayerState,
  ProgramCard,
} from '../shared/types';
import {
  getNextFlagCoord,
  manhattan,
  simulateGhostPath,
} from '../engine/board';

function evaluateProgramSequence(
  state: AuthoritativeGameState,
  player: PlayerState,
  cards: ProgramCard[]
): number {
  const course = getCourse(state.config.courseId);
  const steps = simulateGhostPath(course, player, cards);
  const last = steps[steps.length - 1];
  if (!last) return -9999;

  let score = 0;
  let flagsHit = 0;
  let reboots = 0;
  for (const s of steps) {
    if (s.rebooted) reboots++;
    if (s.hitFlag !== null) flagsHit++;
  }

  const nextFlag = getNextFlagCoord(course, player.checkpointIndex + flagsHit);
  score += flagsHit * 180;
  if (reboots > 0) {
    score -= player.botPersona === 'careful' ? 220 : 120;
  }

  if (nextFlag) {
    const dist = manhattan({ x: last.x, y: last.y }, nextFlag);
    score -= dist * (player.botPersona === 'racer' ? 14 : 10);
  } else {
    score += 300;
  }

  // Reward repair cards when damaged or holding energy directive
  const repairCards = cards.filter((c) => c.kind === 'CHARGE_REPAIR').length;
  if (player.damage >= 2) {
    score += repairCards * (player.botPersona === 'careful' ? 35 : 18);
  }
  if (player.secretDirective === 'ENERGY_HOARD') {
    score += repairCards * 20;
  }
  if (player.secretDirective === 'REPAIR_MASTER') {
    score += repairCards * 22;
  }

  // Tacticians mildly prefer higher priority cards to push/shoot first
  if (player.botPersona === 'tactician') {
    const avgPrio = cards.reduce((acc, c) => acc + c.priority, 0) / cards.length;
    score += avgPrio * 0.02;
  }

  return score;
}

function chooseBestDirective(player: PlayerState): DirectiveId {
  const choices = player.directiveChoices;
  if (player.botPersona === 'racer' && choices.includes('FAST_CHECK')) return 'FAST_CHECK';
  if (player.botPersona === 'careful' && choices.includes('NO_REBOOT')) return 'NO_REBOOT';
  if (player.botPersona === 'tactician' && choices.includes('LASER_SNIPER')) return 'LASER_SNIPER';
  return choices[0] ?? 'FAST_CHECK';
}

export function chooseSafeFallbackAction(
  state: AuthoritativeGameState,
  seatIndex: number
): GameAction | null {
  const player = state.players[seatIndex];
  if (!player || !player.occupied) return null;

  if (state.phase === 'DIRECTIVE_SELECT' && player.secretDirective === null) {
    const pick = player.directiveChoices[0];
    if (!pick) return null;
    return { type: 'SELECT_DIRECTIVE', seatIndex, directiveId: pick };
  }

  if (state.phase === 'PROGRAMMING' && !player.submittedProgram) {
    if (player.hand.length < REGISTER_COUNT) return null;
    const ids = player.hand.slice(0, REGISTER_COUNT).map((c) => c.id) as [
      string,
      string,
      string,
      string,
      string,
    ];
    return { type: 'SUBMIT_PROGRAM', seatIndex, cardIds: ids };
  }

  return null;
}

/**
 * Beam-search heuristic AI: evaluates candidate 5-card sequences against the
 * exact board physics (`simulateGhostPath`) including conveyors, gears, and pits.
 */
export function chooseBotAction(
  state: AuthoritativeGameState,
  seatIndex: number
): GameAction | null {
  const player = state.players[seatIndex];
  if (!player || !player.occupied) return null;

  if (state.phase === 'DIRECTIVE_SELECT' && player.secretDirective === null) {
    return {
      type: 'SELECT_DIRECTIVE',
      seatIndex,
      directiveId: chooseBestDirective(player),
    };
  }

  if (state.phase !== 'PROGRAMMING' || player.submittedProgram) return null;

  // Consider emergency repair when heavily damaged and able to pay
  const repairThreshold = player.botPersona === 'careful' ? 2 : 3;
  if (player.damage >= repairThreshold && player.energy >= EMERGENCY_REPAIR_COST) {
    return { type: 'USE_EMERGENCY_REPAIR', seatIndex };
  }

  if (player.hand.length < REGISTER_COUNT) return null;

  // Beam search across 5 register slots (fast even for 9-card hands)
  const BEAM_WIDTH = 28;
  interface BeamNode {
    pickedIndices: number[];
    cards: ProgramCard[];
    score: number;
  }

  let beam: BeamNode[] = [{ pickedIndices: [], cards: [], score: 0 }];
  for (let slot = 0; slot < REGISTER_COUNT; slot++) {
    const nextBeam: BeamNode[] = [];
    for (const node of beam) {
      for (let i = 0; i < player.hand.length; i++) {
        if (node.pickedIndices.includes(i)) continue;
        const card = player.hand[i]!;
        const cards = [...node.cards, card];
        const score = evaluateProgramSequence(state, player, cards);
        nextBeam.push({
          pickedIndices: [...node.pickedIndices, i],
          cards,
          score,
        });
      }
    }
    nextBeam.sort((a, b) => b.score - a.score);
    beam = nextBeam.slice(0, BEAM_WIDTH);
  }

  const best = beam[0];
  if (!best || best.cards.length !== REGISTER_COUNT) {
    return chooseSafeFallbackAction(state, seatIndex);
  }

  const cardIds = best.cards.map((c) => c.id) as [string, string, string, string, string];
  return { type: 'SUBMIT_PROGRAM', seatIndex, cardIds };
}
