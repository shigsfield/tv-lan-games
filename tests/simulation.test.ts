import { describe, expect, it } from 'vitest';
import { CHAIN_IDS, MAX_SHARES_PER_CHAIN, type BotPersonality } from '../src/shared/constants';
import { addSeatToLobby, applyAction, createLobbyState, getDecisionSeatIndex } from '../src/engine/reducer';
import { chooseBotAction } from '../src/bot/botPlayer';

describe('AI Bot full-game completion simulation (zero deadlocks, stock conservation)', () => {
  const personalities: BotPersonality[] = ['balanced', 'aggressive', 'piggyback'];

  it('completes 30 full matches across 2 to 6 AI players without deadlocks or stock leaks', () => {
    for (let gameIdx = 0; gameIdx < 30; gameIdx++) {
      const playerCount = 2 + (gameIdx % 5); // 2..6
      let state = createLobbyState(1000 + gameIdx * 97, 0);
      for (let seat = 0; seat < playerCount; seat++) {
        state = addSeatToLobby(
          state,
          seat,
          `Bot${seat}`,
          true,
          personalities[(seat + gameIdx) % personalities.length]!
        );
      }

      let res = applyAction(state, { type: 'START_MATCH', skipBriefing: true });
      expect(res.error).toBeUndefined();
      state = res.state;

      res = applyAction(state, { type: 'COMPLETE_ROLL' });
      expect(res.error).toBeUndefined();
      state = res.state;

      // Simultaneous secret goal selection
      for (const seat of state.turnOrder) {
        const act = chooseBotAction(state, seat);
        expect(act).not.toBeNull();
        const r = applyAction(state, act!);
        expect(r.error).toBeUndefined();
        state = r.state;
      }

      let steps = 0;
      while (state.phase !== 'FINALE' && steps < 600) {
        const decisionSeat = getDecisionSeatIndex(state);
        expect(decisionSeat).not.toBeNull();
        const act = chooseBotAction(state, decisionSeat!);
        expect(act).not.toBeNull();
        const next = applyAction(state, act!);
        if (next.error) {
          throw new Error(`Game ${gameIdx} step ${steps} phase ${state.phase} failed: ${next.error}`);
        }
        state = next.state;

        // Conservation invariant: bankShares + sum(player shares) === 25 for all 7 chains
        for (const chainId of CHAIN_IDS) {
          const heldTotal = Object.values(state.players).reduce(
            (sum, p) => sum + (p.shares[chainId] ?? 0),
            0
          );
          expect(state.chains[chainId].bankShares + heldTotal).toBe(MAX_SHARES_PER_CHAIN);
          expect(state.chains[chainId].bankShares).toBeGreaterThanOrEqual(0);
        }

        // Non-negative cash invariant
        for (const p of Object.values(state.players)) {
          expect(p.cash).toBeGreaterThanOrEqual(0);
        }
        steps += 1;
      }

      expect(state.phase).toBe('FINALE');
      expect(state.finale).not.toBeNull();
      expect(state.finale!.rankings.length).toBe(playerCount);
      expect(state.netWorthHistory.length).toBeGreaterThan(2);
    }
  });
});
