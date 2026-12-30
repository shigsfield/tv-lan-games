import { describe, expect, it } from 'vitest';
import { chooseBotAction } from '../src/bot/botPlayer';
import {
  applyAction,
  createInitialState,
  transitionFromTurnOrderRoll,
} from '../src/engine/reducer';
import { ALL_SEATS, BOT_PERSONA_CYCLE, MAX_ENERGY, MAX_HP } from '../src/shared/constants';

describe('Full 4-Bot autonomous game completion simulation', () => {
  it('completes 40 full 4-player matches with zero deadlocks, NaN, or rule violations', () => {
    for (let gameIdx = 0; gameIdx < 40; gameIdx++) {
      const seed = 1000 + gameIdx * 37;
      let state = createInitialState(seed);

      for (const s of ALL_SEATS) {
        const persona = BOT_PERSONA_CYCLE[(gameIdx + s) % BOT_PERSONA_CYCLE.length]!;
        const r = applyAction(state, null, {
          actionId: `sim_add_${gameIdx}_${s}`,
          type: 'ADD_BOT',
          seatId: s,
          persona,
        });
        expect(r.error).toBeUndefined();
        state = r.state;
      }

      const startRes = applyAction(state, null, { actionId: `sim_start_${gameIdx}`, type: 'START_MATCH' });
      expect(startRes.error).toBeUndefined();
      state = transitionFromTurnOrderRoll(startRes.state);

      let safetySteps = 0;
      while (state.phase !== 'FINALE' && safetySteps < 200) {
        safetySteps++;
        const pendingSeat =
          state.phase === 'DEPLOY'
            ? state.activeSeats.find((s) => !state.players[s]!.deployConfirmed)
            : state.phase === 'NAVIGATION'
              ? state.activeSeats.find((s) => !state.players[s]!.moveConfirmed)
              : state.phase === 'TACTICAL'
                ? state.currentTurnSeat ?? undefined
                : undefined;

        expect(pendingSeat).toBeDefined();
        const action = chooseBotAction(state, pendingSeat!);
        expect(action).not.toBeNull();
        const res = applyAction(state, pendingSeat!, action!);
        expect(res.error).toBeUndefined();
        state = res.state;

        // Sanity bounds
        for (const s of ALL_SEATS) {
          const p = state.players[s]!;
          expect(Number.isFinite(p.publicScore)).toBe(true);
          expect(p.energy).toBeGreaterThanOrEqual(0);
          expect(p.energy).toBeLessThanOrEqual(MAX_ENERGY);
          expect(p.hp).toBeGreaterThanOrEqual(1);
          expect(p.hp).toBeLessThanOrEqual(MAX_HP);
        }
      }

      expect(state.phase).toBe('FINALE');
      expect(state.finaleScores.length).toBe(4);
      expect(state.finaleScores[0]!.rank).toBe(1);
      for (const row of state.finaleScores) {
        expect(row.scoreHistory.length).toBe(state.maxRounds + 1);
        expect(Number.isFinite(row.totalScore)).toBe(true);
      }
    }
  });
});
