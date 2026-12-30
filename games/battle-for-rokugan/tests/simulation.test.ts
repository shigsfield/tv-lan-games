import { describe, expect, it } from 'vitest';
import { chooseBotAction } from '../src/bot/botPlayer';
import { CLAN_LIST } from '../src/shared/constants';
import { applyAction, createInitialState, transitionFromTurnOrderRoll } from '../src/engine/reducer';
import type { SeatId } from '../src/shared/types';

describe('Full-game automated AI bot simulation', () => {
  it('completes 30 full 2/3/4/5-player matches across all 7 clans with zero deadlocks', () => {
    const counts = [2, 3, 4, 5];
    for (let matchIdx = 0; matchIdx < 30; matchIdx++) {
      const playerCount = counts[matchIdx % counts.length]!;
      let state = createInitialState(1000 + matchIdx * 97);

      for (let s = 0; s < playerCount; s++) {
        const clan = CLAN_LIST[(matchIdx + s) % CLAN_LIST.length]!.id;
        const addRes = applyAction(state, null, {
          type: 'ADD_BOT',
          actionId: `m${matchIdx}_bot_${s}`,
          clanId: clan,
        });
        expect(addRes.error).toBeUndefined();
        state = addRes.state;
      }

      state = applyAction(state, null, { type: 'START_MATCH', actionId: `m${matchIdx}_start` }).state;
      state = transitionFromTurnOrderRoll(state);

      let safetySteps = 0;
      while (state.phase !== 'FINALE' && safetySteps < 600) {
        safetySteps++;
        let actor: SeatId | null = null;
        if (state.phase === 'SETUP_CHOICE') {
          actor =
            state.activeSeats.find((s) => {
              const p = state.players[s]!;
              return !p.secretObjective || p.setupPicksRemaining > 0;
            }) ?? null;
        } else {
          actor = state.currentTurnSeat;
        }
        expect(actor).not.toBeNull();
        const act = chooseBotAction(state, actor!);
        expect(act).not.toBeNull();
        const res = applyAction(state, actor!, act!);
        expect(res.error, `Match ${matchIdx} step ${safetySteps} phase ${state.phase}: ${res.error}`).toBeUndefined();
        state = res.state;
      }

      expect(state.phase, `Match ${matchIdx} did not finish within 600 steps`).toBe('FINALE');
      expect(state.round).toBe(5);
      expect(state.finaleScores).toHaveLength(playerCount);
      for (const row of state.finaleScores) {
        expect(row.totalHonor).toBe(
          row.flowerHonor + row.faceupHonor + row.territoryHonor + row.objectiveHonor
        );
        expect(row.honorHistory.length).toBeGreaterThanOrEqual(5);
      }
    }
  });
});
