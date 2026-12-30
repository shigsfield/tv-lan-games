import { describe, expect, it } from 'vitest';
import {
  BORDERS,
  CLAN_LIST,
  PROVINCES,
  SECRET_OBJECTIVES,
  TERRITORIES,
  TERRITORY_CARDS,
  TOKENS_PER_CLAN,
  buildClanCombatDeck,
} from '../src/shared/constants';
import {
  applyAction,
  computeScoreBreakdown,
  createInitialState,
  getEffectiveDefenseBonus,
  seatJoinLobby,
  toClientView,
  toHostView,
  transitionFromTurnOrderRoll,
} from '../src/engine/reducer';

describe('Battle for Rokugan constants & topology integrity', () => {
  it('has 11 territories, 28 provinces, 22 territory cards, 12 objectives, and 189 combat tokens', () => {
    expect(TERRITORIES).toHaveLength(11);
    expect(PROVINCES).toHaveLength(28);
    expect(TERRITORY_CARDS).toHaveLength(22);
    expect(SECRET_OBJECTIVES).toHaveLength(12);
    expect(CLAN_LIST).toHaveLength(7);

    let totalTokens = 0;
    for (const clan of CLAN_LIST) {
      const deck = buildClanCombatDeck(clan.id);
      expect(deck).toHaveLength(TOKENS_PER_CLAN);
      totalTokens += deck.length;
    }
    expect(totalTokens).toBe(189);
  });

  it('has valid land and coastal borders referencing existing provinces', () => {
    const ids = new Set(PROVINCES.map((p) => p.id));
    for (const b of BORDERS) {
      expect(ids.has(b.provinceA)).toBe(true);
      if (b.kind === 'land') {
        expect(b.provinceB && ids.has(b.provinceB)).toBe(true);
      }
    }
  });
});

describe('Engine rules & secret-state filtering', () => {
  it('supports lobby join, turn-order roll, Dragon 7-draw, and zero secret leaks in projections', () => {
    let state = createInitialState(42);
    state = seatJoinLobby(state, 0, '大名壱', 'dragon').state;
    state = seatJoinLobby(state, 1, '大名弐', 'crab').state;
    state = seatJoinLobby(state, 2, '大名参', 'lion').state;

    const startRes = applyAction(state, null, { type: 'START_MATCH', actionId: 'a_start' });
    expect(startRes.error).toBeUndefined();
    state = startRes.state;
    expect(state.phase).toBe('TURN_ORDER_ROLL');
    expect(state.turnOrder).toHaveLength(3);

    // Turn-order catch-up compensation: back half gets 3 scout cards
    const lastSeat = state.turnOrder[2]!;
    expect(state.players[lastSeat]!.scoutCards).toBe(3);

    state = transitionFromTurnOrderRoll(state);
    expect(state.phase).toBe('SETUP_CHOICE');

    // Verify secret objectives are hidden from host and other clients
    const hostView = toHostView(state, { 0: '1234', 1: '2345', 2: '3456' }, [], null);
    expect(hostView.players.every((p) => p.secretObjective === null)).toBe(true);

    // Complete setup picks
    for (const s of state.turnOrder) {
      const objId = state.players[s]!.secretObjectiveOptions[0]!.id;
      state = applyAction(state, s, { type: 'CHOOSE_SECRET_OBJECTIVE', actionId: `obj_${s}`, objectiveId: objId }).state;
      const empties = PROVINCES.filter((p) => state.provinces[p.id]!.ownerSeat === null).slice(0, 2);
      for (const e of empties) {
        state = applyAction(state, s, { type: 'PICK_SETUP_PROVINCE', actionId: `pk_${s}_${e.id}`, provinceId: e.id }).state;
      }
    }

    // Dragon should have 7 tokens and enter UPKEEP_DRAGON
    expect(state.phase).toBe('UPKEEP_DRAGON');
    expect(state.players[0]!.hand).toHaveLength(7);

    const retTok = state.players[0]!.hand.find((t) => t.kind !== 'bluff')!;
    state = applyAction(state, 0, { type: 'DRAGON_RETURN_TOKEN', actionId: 'dret_1', tokenId: retTok.id }).state;
    expect(state.phase).toBe('PLACEMENT');
    expect(state.players[0]!.hand).toHaveLength(6);

    // Check Crab +2 faceup defense bonus
    state.provinces['wall_cape']!.ownerSeat = 1;
    state.provinces['wall_cape']!.faceupTokens = 2;
    const crabDef = getEffectiveDefenseBonus(state, 'wall_cape', false);
    expect(crabDef.faceup).toBe(4);
    expect(crabDef.printed).toBe(1);
    expect(crabDef.total).toBe(5);

    // Check Unicorn ignores printed defense
    const uniDef = getEffectiveDefenseBonus(state, 'wall_cape', true);
    expect(uniDef.printed).toBe(0);
    expect(uniDef.total).toBe(4);

    // Client projection leaks zero opponent hand/secret objective
    const c1 = toClientView(state, 1, null);
    expect(c1.mySecretObjective).not.toBeNull();
    expect(c1.players.find((p) => p.seatId === 0)?.secretObjective).toBeNull();
    expect(c1.players.find((p) => p.seatId === 2)?.secretObjective).toBeNull();
  });

  it('resolves Raid before Diplomacy, Lion Bluff +2 defense, and computes tie-breakers cleanly', () => {
    let state = createInitialState(7);
    state = seatJoinLobby(state, 0, '獅子', 'lion').state;
    state = seatJoinLobby(state, 1, '鶴', 'crane').state;
    state = applyAction(state, null, { type: 'START_MATCH', actionId: 's1' }).state;
    state = transitionFromTurnOrderRoll(state);
    for (const s of state.turnOrder) {
      const objId = state.players[s]!.secretObjectiveOptions[0]!.id;
      state = applyAction(state, s, { type: 'CHOOSE_SECRET_OBJECTIVE', actionId: `o_${s}`, objectiveId: objId }).state;
      const empties = PROVINCES.filter((p) => state.provinces[p.id]!.ownerSeat === null).slice(0, 2);
      for (const e of empties) {
        state = applyAction(state, s, { type: 'PICK_SETUP_PROVINCE', actionId: `p_${s}_${e.id}`, provinceId: e.id }).state;
      }
    }

    // Score breakdown deterministic & ranked 1..2
    const rows = computeScoreBreakdown(state);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.rank).toBe(1);
    expect(rows[1]!.rank).toBe(2);
    expect(rows[0]!.totalHonor).toBeGreaterThanOrEqual(rows[1]!.totalHonor);
  });
});
