import { describe, expect, it } from 'vitest';
import { chooseBotAction, chooseSafeFallbackAction } from '../src/bot/botPlayer';
import { applyAction, createInitialState } from '../src/engine/reducer';
import type { BotPersona, CourseId } from '../src/shared/types';

const PERSONAS: BotPersona[] = ['racer', 'tactician', 'careful'];

describe('60-match full AI Bot completion simulation', () => {
  it('completes 60 matches across 2..6 seats and both courses with zero deadlocks', () => {
    let completed = 0;

    for (let matchIdx = 0; matchIdx < 60; matchIdx++) {
      const seatCount = 2 + (matchIdx % 5); // 2..6
      const courseId: CourseId = matchIdx % 2 === 0 ? 'standard' : 'corridor';
      const maxRounds = ([6, 8, 10] as const)[matchIdx % 3]!;
      let state = createInitialState(1000 + matchIdx * 17);

      const cfgRes = applyAction(state, { type: 'CONFIGURE', courseId, maxRounds });
      expect(cfgRes.error).toBeUndefined();
      state = cfgRes.state;

      for (let s = 0; s < seatCount; s++) {
        const persona = PERSONAS[(matchIdx + s) % PERSONAS.length]!;
        const addRes = applyAction(state, { type: 'ADD_BOT', seatIndex: s, persona });
        expect(addRes.error).toBeUndefined();
        state = addRes.state;
      }

      state = applyAction(state, { type: 'START_MATCH', skipBriefing: true }).state;
      expect(state.phase).toBe('TURN_ORDER_ROLL');

      state = applyAction(state, { type: 'COMPLETE_ROLL' }).state;
      expect(state.phase).toBe('DIRECTIVE_SELECT');

      let steps = 0;
      while (state.phase !== 'FINALE' && steps < 400) {
        steps++;
        let progressed = false;

        if (state.phase === 'DIRECTIVE_SELECT') {
          for (const seat of state.turnOrder) {
            if (state.players[seat]!.secretDirective === null) {
              const act = chooseBotAction(state, seat) ?? chooseSafeFallbackAction(state, seat);
              expect(act).not.toBeNull();
              const res = applyAction(state, act!);
              expect(res.error).toBeUndefined();
              state = res.state;
              progressed = true;
              break;
            }
          }
        } else if (state.phase === 'PROGRAMMING') {
          for (const seat of state.turnOrder) {
            if (!state.players[seat]!.submittedProgram) {
              const act = chooseBotAction(state, seat) ?? chooseSafeFallbackAction(state, seat);
              expect(act).not.toBeNull();
              const res = applyAction(state, act!);
              expect(res.error).toBeUndefined();
              state = res.state;
              progressed = true;
              break;
            }
          }
        }
        expect(progressed).toBe(true);
      }

      expect(state.phase).toBe('FINALE');
      expect(state.rankings).toHaveLength(seatCount);
      for (const r of state.rankings) {
        const sum = r.flagPoints + r.directivePoints + r.energyPoints + r.tacticalPoints + r.rebootPenalty;
        expect(sum).toBe(r.totalScore);
      }
      completed++;
    }

    expect(completed).toBe(60);
  });
});
