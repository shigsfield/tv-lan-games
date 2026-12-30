import { describe, expect, it } from 'vitest';
import {
  ARTIST_ORDER,
  ARTISTS,
  DEAL_TABLE,
  GALLERY_ZERO_SUBSIDY,
  createFullDeck,
  emptyArtistCounts,
} from '../src/shared/constants';
import { chooseBotAction } from '../src/bot/botPlayer';
import { applyAction, createInitialState } from '../src/engine/reducer';
import type { PaintingCard } from '../src/shared/types';

function makeStartedGame(playerCount: number, seed = 42) {
  let state = createInitialState(seed);
  for (let i = 0; i < playerCount; i++) {
    const r = applyAction(state, { type: 'CLAIM_SEAT', seatIndex: i, displayName: `P${i + 1}` });
    expect(r.error).toBeUndefined();
    state = r.state;
  }
  const start = applyAction(state, { type: 'START_MATCH', skipBriefing: true });
  expect(start.error).toBeUndefined();
  state = start.state;
  const roll = applyAction(state, { type: 'COMPLETE_ROLL' });
  expect(roll.error).toBeUndefined();
  state = roll.state;
  for (const seat of state.turnOrder) {
    const pid = state.players[seat]!.patronCandidates[0]!;
    const ch = applyAction(state, { type: 'CHOOSE_PATRON', seatIndex: seat, patronId: pid });
    expect(ch.error).toBeUndefined();
    state = ch.state;
  }
  return state;
}

describe('Modern Art constants & pure reducer', () => {
  it('builds the exact canonical 70-card deck across 5 scarcity-ordered artists', () => {
    const deck = createFullDeck();
    expect(deck.length).toBe(70);
    const expectedTotals: Record<string, number> = {
      tsukikage: 12,
      sunahara: 13,
      kazami: 14,
      morino: 15,
      hoshino: 16,
    };
    const byType: Record<string, number> = {};
    for (const a of ARTIST_ORDER) {
      const cards = deck.filter((c) => c.artistId === a);
      expect(cards.length).toBe(expectedTotals[a]);
      expect(cards.length).toBe(ARTISTS[a].cardCount);
      for (const c of cards) {
        byType[c.auctionType] = (byType[c.auctionType] ?? 0) + 1;
      }
    }
    expect(byType.OPEN).toBe(16);
    expect(byType.ONCE_AROUND).toBe(15);
    expect(byType.SEALED).toBe(14);
    expect(byType.FIXED_PRICE).toBe(13);
    expect(byType.DOUBLE).toBe(12);
    expect(DEAL_TABLE[3]).toEqual([10, 6, 6, 0]);
    expect(DEAL_TABLE[4]).toEqual([9, 4, 4, 0]);
    expect(DEAL_TABLE[5]).toEqual([8, 3, 3, 0]);
  });

  it('rejects starting with fewer than 3 players and compensates turn order cash', () => {
    let s = createInitialState(1);
    s = applyAction(s, { type: 'CLAIM_SEAT', seatIndex: 0, displayName: 'A' }).state;
    s = applyAction(s, { type: 'CLAIM_SEAT', seatIndex: 1, displayName: 'B' }).state;
    const tooFew = applyAction(s, { type: 'START_MATCH', skipBriefing: true });
    expect(tooFew.error).toContain('あと1人');

    const started = makeStartedGame(4, 99);
    const cashes = started.turnOrder.map((seat) => started.players[seat]!.initialCash);
    expect(cashes).toEqual([100, 102, 104, 106]);
  });

  it('resolves SEALED bid ties in favor of the auctioneer then clockwise order', () => {
    let s = makeStartedGame(3, 7);
    const auctioneer = s.activeTurnSeat!;
    const card: PaintingCard = {
      id: 'test-sealed-1',
      artistId: 'tsukikage',
      auctionType: 'SEALED',
      title: '月影《テスト》',
      serial: 1,
    };
    s.players[auctioneer]!.hand[0] = card;
    s = applyAction(s, { type: 'PLAY_CARD', seatIndex: auctioneer, cardId: card.id }).state;
    expect(s.phase).toBe('AUCTION_SEALED');

    // Everyone bids 20G -> auctioneer MUST win tie and pay bank 20G
    const initialAuctioneerCash = s.players[auctioneer]!.cash;
    for (const seat of s.turnOrder) {
      const r = applyAction(s, { type: 'SUBMIT_SEALED_BID', seatIndex: seat, amount: 20 });
      expect(r.error).toBeUndefined();
      s = r.state;
    }
    expect(s.players[auctioneer]!.cash).toBe(initialAuctioneerCash - 20);
    expect(s.players[auctioneer]!.seasonPurchases.length).toBe(1);
  });

  it('enforces 5th card immediate season end on DOUBLE 2nd card (neither card auctioned)', () => {
    let s = makeStartedGame(3, 12);
    const p0 = s.activeTurnSeat!;
    const p1 = s.turnOrder[(s.turnOrder.indexOf(p0) + 1) % 3]!;
    const dbl: PaintingCard = {
      id: 'test-dbl-1',
      artistId: 'tsukikage',
      auctionType: 'DOUBLE',
      title: '月影《ダブル》',
      serial: 99,
    };
    const second: PaintingCard = {
      id: 'test-open-5th',
      artistId: 'tsukikage',
      auctionType: 'OPEN',
      title: '月影《5枚目》',
      serial: 100,
    };
    s.seasonArtistCounts = { ...emptyArtistCounts(), tsukikage: 3, sunahara: 2 };
    s.players[p0]!.hand[0] = dbl;
    s.players[p1]!.hand[0] = second;

    s = applyAction(s, { type: 'PLAY_CARD', seatIndex: p0, cardId: dbl.id }).state;
    expect(s.phase).toBe('DOUBLE_OFFER');
    // p0 declines, p1 offers 5th card -> immediate season end, neither card awarded!
    s = applyAction(s, { type: 'DECLINE_DOUBLE_SECOND', seatIndex: p0 }).state;
    const endRes = applyAction(s, { type: 'OFFER_DOUBLE_SECOND', seatIndex: p1, cardId: second.id });
    expect(endRes.error).toBeUndefined();
    s = endRes.state;

    expect(s.seasonIndex).toBe(1);
    expect(s.seasonSettlements.length).toBe(1);
    // Scarcity: tsukikage (+30) > sunahara (+20)
    expect(s.artistSeasonValues[0]!.tsukikage).toBe(30);
    expect(s.artistSeasonValues[0]!.sunahara).toBe(20);
    // Every player had 0 paintings -> everyone receives +8G gallery subsidy
    for (const seat of s.turnOrder) {
      expect(s.players[seat]!.subsidyTotal).toBe(GALLERY_ZERO_SUBSIDY);
      expect(s.players[seat]!.totalPaintingsWon).toBe(0);
    }
    // Next season starter is clockwise after p1 (who played the 5th card)
    const expectedNext = s.turnOrder[(s.turnOrder.indexOf(p1) + 1) % 3]!;
    expect(s.activeTurnSeat).toBe(expectedNext);
  });

  it('handles DOUBLE decline all around by awarding the single card to auctioneer for 0G', () => {
    let s = makeStartedGame(3, 21);
    const p0 = s.activeTurnSeat!;
    const dbl: PaintingCard = {
      id: 'dbl-alone',
      artistId: 'kazami',
      auctionType: 'DOUBLE',
      title: '風見《単独ダブル》',
      serial: 77,
    };
    s.players[p0]!.hand[0] = dbl;
    s = applyAction(s, { type: 'PLAY_CARD', seatIndex: p0, cardId: dbl.id }).state;
    for (let i = 0; i < 3; i++) {
      const responder = s.turnOrder[(s.turnOrder.indexOf(p0) + i) % 3]!;
      s = applyAction(s, { type: 'DECLINE_DOUBLE_SECOND', seatIndex: responder }).state;
    }
    expect(s.players[p0]!.seasonPurchases.map((c) => c.id)).toContain('dbl-alone');
    expect(s.players[p0]!.purchaseSpendTotal).toBe(0);
  });

  it('handles FIXED_PRICE self-buy when everyone declines (pays bank)', () => {
    let s = makeStartedGame(3, 33);
    const p0 = s.activeTurnSeat!;
    const card: PaintingCard = {
      id: 'fixed-test',
      artistId: 'morino',
      auctionType: 'FIXED_PRICE',
      title: '森野《指値》',
      serial: 55,
    };
    s.players[p0]!.hand[0] = card;
    const beforeCash = s.players[p0]!.cash;
    s = applyAction(s, { type: 'PLAY_CARD', seatIndex: p0, cardId: card.id }).state;
    s = applyAction(s, { type: 'SET_FIXED_PRICE', seatIndex: p0, price: 15 }).state;
    const p1 = s.turnOrder[(s.turnOrder.indexOf(p0) + 1) % 3]!;
    const p2 = s.turnOrder[(s.turnOrder.indexOf(p0) + 2) % 3]!;
    s = applyAction(s, { type: 'RESPOND_FIXED_PRICE', seatIndex: p1, accept: false }).state;
    s = applyAction(s, { type: 'RESPOND_FIXED_PRICE', seatIndex: p2, accept: false }).state;
    expect(s.players[p0]!.cash).toBe(beforeCash - 15);
    expect(s.players[p0]!.salesIncomeTotal).toBe(0);
    expect(s.players[p0]!.seasonPurchases.map((c) => c.id)).toContain('fixed-test');
  });

  it('allows a zero-cash bot to set a 0G fixed price without stalling', () => {
    let s = makeStartedGame(3, 55);
    const p0 = s.activeTurnSeat!;
    s.players[p0]!.isBot = true;
    s.players[p0]!.botPersona = 'aggressive';
    s.players[p0]!.cash = 0;
    const card: PaintingCard = {
      id: 'fixed-zero-bot',
      artistId: 'tsukikage',
      auctionType: 'FIXED_PRICE',
      title: '月影《無一文指値》',
      serial: 88,
    };
    s.players[p0]!.hand[0] = card;
    s = applyAction(s, { type: 'PLAY_CARD', seatIndex: p0, cardId: card.id }).state;
    expect(s.phase).toBe('AUCTION_FIXED_SET');

    const botAction = chooseBotAction(s, p0);
    expect(botAction).toEqual({ type: 'SET_FIXED_PRICE', seatIndex: p0, price: 0 });
    const res = applyAction(s, botAction!);
    expect(res.error).toBeUndefined();
    expect(res.state.phase).toBe('AUCTION_FIXED_OFFER');
    expect(res.state.auction?.fixedPrice).toBe(0);
  });
});
