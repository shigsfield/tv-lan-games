import { describe, expect, it } from 'vitest';
import { chooseBotAction } from '../src/bot/botPlayer';
import { applyAction, createInitialState, getDecisionSeatIndex } from '../src/engine/reducer';
import { BOT_PERSONAS } from '../src/shared/constants';

function runFullBotMatch(playerCount: number, seed: number) {
  let s = createInitialState(seed);
  for (let i = 0; i < playerCount; i++) {
    const r = applyAction(s, {
      type: 'ADD_BOT',
      seatIndex: i,
      persona: BOT_PERSONAS[i % BOT_PERSONAS.length]!.id,
    });
    expect(r.error).toBeUndefined();
    s = r.state;
  }

  const start = applyAction(s, { type: 'START_MATCH', skipBriefing: true });
  expect(start.error).toBeUndefined();
  s = start.state;
  s = applyAction(s, { type: 'COMPLETE_ROLL' }).state;

  // Simultaneous PATRON_SELECT
  for (const seat of s.turnOrder) {
    const act = chooseBotAction(s, seat);
    expect(act).not.toBeNull();
    const res = applyAction(s, act!);
    expect(res.error).toBeUndefined();
    s = res.state;
  }

  let steps = 0;
  while (s.phase !== 'FINALE' && steps < 2500) {
    steps++;
    const seat = getDecisionSeatIndex(s);
    expect(seat).not.toBeNull();
    const act = chooseBotAction(s, seat!);
    expect(act).not.toBeNull();
    const res = applyAction(s, act!);
    expect(res.error).toBeUndefined();
    s = res.state;

    // Verify exact accounting identity & non-negative cash at every step
    for (const idx of s.turnOrder) {
      const p = s.players[idx]!;
      expect(p.cash).toBeGreaterThanOrEqual(0);
      expect(p.cash).toBe(
        p.initialCash + p.subsidyTotal + p.salesIncomeTotal - p.purchaseSpendTotal + p.paintingPayoutTotal
      );
    }
  }

  expect(s.phase).toBe('FINALE');
  expect(s.finale).not.toBeNull();
  expect(s.seasonSettlements.length).toBe(4);
  expect(s.netWorthHistory.length).toBeGreaterThanOrEqual(6);
  expect(s.finale!.rankings.length).toBe(playerCount);
}

describe('AI Bot full-game completion & accounting invariant simulations', () => {
  it('completes the exact 5-bot seed 270 regression case without stalling', () => {
    runFullBotMatch(5, 270);
  });

  it('completes 60 full 3/4/5-player AI matches with zero deadlocks and exact cash conservation', () => {
    let seed = 1001;
    for (const playerCount of [3, 4, 5]) {
      for (let m = 0; m < 20; m++) {
        runFullBotMatch(playerCount, seed++);
      }
    }
  });
});
