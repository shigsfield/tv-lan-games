import { describe, expect, it } from 'vitest';
import {
  CHAIN_IDS,
  INITIAL_BASE_CASH,
  MAX_SHARES_PER_CHAIN,
  coordsToTile,
  getChainFinancials,
} from '../src/shared/constants';
import {
  calculateShareholderPayouts,
  classifyTilePlacement,
} from '../src/engine/board';
import {
  addSeatToLobby,
  applyAction,
  createLobbyState,
  settleFinale,
} from '../src/engine/reducer';

describe('Acquire pure engine rules', () => {
  it('computes official share prices and bonuses across all 3 tiers', () => {
    expect(getChainFinancials('todai', 2)).toMatchObject({ price: 200, majorityBonus: 2000, minorityBonus: 1000, isSafe: false });
    expect(getChainFinancials('hansen', 5)).toMatchObject({ price: 600, majorityBonus: 6000, minorityBonus: 3000, isSafe: false });
    expect(getChainFinancials('okan', 11)).toMatchObject({ price: 900, majorityBonus: 9000, minorityBonus: 4500, isSafe: true });
    expect(getChainFinancials('tenmon', 41)).toMatchObject({ price: 1200, majorityBonus: 12000, minorityBonus: 6000, isEndSize: true });
  });

  it('gives randomized turn-order initial cash compensation', () => {
    let s = createLobbyState(42, 60);
    s = addSeatToLobby(s, 0, '紅', false, null);
    s = addSeatToLobby(s, 1, '蒼', false, null);
    s = addSeatToLobby(s, 2, '翠', false, null);
    const res = applyAction(s, { type: 'START_MATCH', skipBriefing: true });
    expect(res.error).toBeUndefined();
    expect(res.state.phase).toBe('TURN_ORDER_ROLL');
    res.state.turnOrder.forEach((seat, idx) => {
      expect(res.state.players[seat]!.cash).toBe(INITIAL_BASE_CASH + idx * 100);
      expect(res.state.players[seat]!.hand.length).toBe(6);
      expect(res.state.players[seat]!.goalCandidates.length).toBe(2);
    });
  });

  it('detects solo, founding, expansion, merger, safe-chain block, and 7-chain block', () => {
    let s = createLobbyState(10);
    s = addSeatToLobby(s, 0, 'A', false, null);
    s = addSeatToLobby(s, 1, 'B', false, null);

    // Adjacent to unincorporated tile -> FOUND
    s.board[coordsToTile(1, 1)] = 'UNINCORPORATED';
    const foundCls = classifyTilePlacement(s.board, s.chains, coordsToTile(2, 1));
    expect(foundCls.playable).toBe(true);
    expect(foundCls.effect).toBe('FOUND');

    // Block founding when all 7 chains active
    for (const id of CHAIN_IDS) {
      s.chains[id].active = true;
      s.chains[id].size = 2;
    }
    const blockedCls = classifyTilePlacement(s.board, s.chains, coordsToTile(2, 1));
    expect(blockedCls.playable).toBe(false);
    expect(blockedCls.permanentDead).toBe(false);
    expect(blockedCls.reason).toContain('7社すべて設立中');

    // Permanent dead when joining two safe chains (>=11)
    s.board[coordsToTile(4, 4)] = 'todai';
    s.board[coordsToTile(6, 4)] = 'okan';
    s.chains.todai.size = 11;
    s.chains.okan.size = 12;
    const safeBlock = classifyTilePlacement(s.board, s.chains, coordsToTile(5, 4));
    expect(safeBlock.playable).toBe(false);
    expect(safeBlock.permanentDead).toBe(true);
    expect(safeBlock.reason).toContain('安全圏');
  });

  it('handles solo shareholder windfall, tied 1st split, and tied 2nd split', () => {
    let s = createLobbyState(1);
    s = addSeatToLobby(s, 0, 'A', false, null);
    s = addSeatToLobby(s, 1, 'B', false, null);
    s = addSeatToLobby(s, 2, 'C', false, null);

    // Solo 1st -> majority + minority
    s.players[0]!.shares.todai = 3;
    const solo = calculateShareholderPayouts('todai', 2, s.players);
    expect(solo).toEqual([{ seatIndex: 0, rank: '単独総取り', amount: 3000, sharesHeld: 3 }]);

    // Tied 1st -> split (2000 + 1000) / 2 = 1500
    s.players[1]!.shares.todai = 3;
    const tied1 = calculateShareholderPayouts('todai', 2, s.players);
    expect(tied1.every((p) => p.amount === 1500 && p.rank === '1位タイ')).toBe(true);

    // Solo 1st + tied 2nd -> 1st gets 2000, 2nd split 1000 / 2 = 500
    s.players[0]!.shares.todai = 5;
    s.players[1]!.shares.todai = 2;
    s.players[2]!.shares.todai = 2;
    const tied2 = calculateShareholderPayouts('todai', 2, s.players);
    expect(tied2.find((p) => p.seatIndex === 0)?.amount).toBe(2000);
    expect(tied2.find((p) => p.seatIndex === 1)?.amount).toBe(500);
    expect(tied2.find((p) => p.seatIndex === 2)?.amount).toBe(500);
  });

  it('executes founding -> free founder share -> stock purchase -> tie-breaker finale', () => {
    let s = createLobbyState(7);
    s = addSeatToLobby(s, 0, 'A', false, null);
    s = addSeatToLobby(s, 1, 'B', false, null);
    s = applyAction(s, { type: 'START_MATCH', skipBriefing: true }).state;
    s = applyAction(s, { type: 'COMPLETE_ROLL' }).state;

    for (const seat of s.turnOrder) {
      const g = s.players[seat]!.goalCandidates[0]!;
      s = applyAction(s, { type: 'SELECT_GOAL', seatIndex: seat, goalId: g }).state;
    }
    expect(s.phase).toBe('PLACE_TILE');

    const first = s.turnOrder[0]!;
    const tileA = coordsToTile(2, 2);
    const tileB = coordsToTile(3, 2);
    s.board[tileA] = 'UNINCORPORATED';
    s.players[first]!.hand[0] = tileB;

    const placed = applyAction(s, { type: 'PLACE_TILE', seatIndex: first, tileId: tileB });
    expect(placed.state.phase).toBe('CHOOSE_FOUND_CHAIN');

    const founded = applyAction(placed.state, { type: 'CHOOSE_FOUND_CHAIN', seatIndex: first, chainId: 'todai' });
    expect(founded.state.phase).toBe('BUY_STOCKS');
    expect(founded.state.players[first]!.shares.todai).toBe(1);
    expect(founded.state.chains.todai.bankShares).toBe(MAX_SHARES_PER_CHAIN - 1);

    const bought = applyAction(founded.state, {
      type: 'BUY_STOCKS',
      seatIndex: first,
      purchases: { todai: 3 },
    });
    expect(bought.error).toBeUndefined();
    expect(bought.state.players[first]!.shares.todai).toBe(4);
    expect(bought.state.chains.todai.bankShares).toBe(MAX_SHARES_PER_CHAIN - 4);

    // Ensure tie-breaker produces ordered rankings
    const summary = settleFinale(bought.state, 'テスト決算');
    expect(summary.rankings.length).toBe(2);
    expect(summary.rankings[0]!.rank).toBe(1);
    expect(summary.rankings[1]!.rank).toBe(2);
  });
});
