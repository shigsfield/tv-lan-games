import { ARTIST_ORDER, ARTISTS, getCumulativeArtistValue } from '../shared/constants';
import type { ArtistId, AuthoritativeGameState, BotPersona, GameAction } from '../shared/types';
import { getCurrentResponderSeat, getDoubleCandidateCards } from '../engine/reducer';

function estimateCardUnitValue(
  state: AuthoritativeGameState,
  artistId: ArtistId,
  handCountForArtist: number,
  persona: BotPersona
): number {
  const seasonIdx = state.seasonIndex;
  const pastCumulative = getCumulativeArtistValue(state.artistSeasonValues, artistId, seasonIdx - 1);
  const currentPlayed = state.seasonArtistCounts[artistId];

  // Rank artists based on current played count + a fraction of our own hand holdings
  const projectedScores = ARTIST_ORDER.map((a) => {
    const bonus = a === artistId ? handCountForArtist * 0.65 : 0;
    return {
      artistId: a,
      score: state.seasonArtistCounts[a] + bonus,
      tie: ARTISTS[a].tiePriority,
    };
  }).sort((a, b) => b.score - a.score || a.tie - b.tie);

  const rankIdx = projectedScores.findIndex((x) => x.artistId === artistId);
  let probTop = 0.25;
  let expectedAdded = 10;

  if (rankIdx === 0) {
    probTop = currentPlayed >= 3 ? 0.92 : 0.72;
    expectedAdded = 28;
  } else if (rankIdx === 1) {
    probTop = currentPlayed >= 2 ? 0.78 : 0.56;
    expectedAdded = 19;
  } else if (rankIdx === 2) {
    probTop = currentPlayed >= 2 ? 0.58 : 0.38;
    expectedAdded = 11;
  } else {
    probTop = 0.2;
    expectedAdded = 8;
  }

  let est = probTop * (pastCumulative + expectedAdded);

  // If the season is already early and artist has 0 cards, discount slightly
  if (currentPlayed === 0) {
    est *= 0.8;
  }
  // Persona appetite
  if (persona === 'aggressive') est *= 1.18;
  if (persona === 'conservative') est *= 0.82;
  if (persona === 'trend') {
    est *= pastCumulative > 0 ? 1.12 : 0.92;
  }

  return Math.max(4, Math.round(est));
}

function estimateLotValue(state: AuthoritativeGameState, seatIndex: number, persona: BotPersona): number {
  const auction = state.auction;
  const player = state.players[seatIndex];
  if (!auction || !player) return 0;

  const artistId = auction.primaryCard.artistId;
  const countInHand = player.hand.filter((c) => c.artistId === artistId).length;
  const unit = estimateCardUnitValue(state, artistId, countInHand, persona);
  const lotSize = auction.secondCard ? 2 : 1;
  return unit * lotSize;
}

export function chooseBotAction(state: AuthoritativeGameState, seatIndex: number): GameAction | null {
  const player = state.players[seatIndex];
  if (!player || !player.occupied) return null;
  const persona: BotPersona = player.botPersona ?? 'conservative';

  switch (state.phase) {
    case 'PATRON_SELECT': {
      if (player.secretPatron !== null || player.patronCandidates.length === 0) return null;
      const pick =
        persona === 'aggressive'
          ? player.patronCandidates.find((id) => id === 'season_sweep' || id === 'master_dealer')
          : persona === 'trend'
          ? player.patronCandidates.find((id) => id === 'top_trend' || id === 'scarce_patron')
          : player.patronCandidates.find((id) => id === 'diverse_curator' || id === 'eye_for_value');
      return {
        type: 'CHOOSE_PATRON',
        seatIndex,
        patronId: pick ?? player.patronCandidates[0]!,
      };
    }

    case 'TURN_PLAY_CARD': {
      if (state.activeTurnSeat !== seatIndex || player.hand.length === 0) return null;

      // Prefer playing artists with high value or approaching 5th card when holding lots of them
      const scored = player.hand.map((card) => {
        const played = state.seasonArtistCounts[card.artistId];
        const seasonOwn = player.seasonPurchases.filter((p) => p.artistId === card.artistId).length;
        const pastVal = getCumulativeArtistValue(state.artistSeasonValues, card.artistId, state.seasonIndex - 1);
        let score = pastVal * 0.5 + played * 6 + seasonOwn * 10;

        // Avoid ending season early if holding 0 paintings of that artist
        if (played === 4 && seasonOwn === 0) score -= 28;
        if (played === 4 && seasonOwn >= 2) score += 35;

        // Prefer non-DOUBLE unless we can pair it ourselves
        if (card.auctionType === 'DOUBLE') {
          const hasPair = player.hand.some(
            (other) => other.id !== card.id && other.artistId === card.artistId && other.auctionType !== 'DOUBLE'
          );
          score += hasPair ? 14 : -10;
        }
        // Aggressive bots favor OPEN / DOUBLE
        if (persona === 'aggressive' && (card.auctionType === 'OPEN' || card.auctionType === 'DOUBLE')) {
          score += 8;
        }
        // Conservative bots favor FIXED_PRICE / SEALED
        if (persona === 'conservative' && (card.auctionType === 'FIXED_PRICE' || card.auctionType === 'SEALED')) {
          score += 6;
        }
        return { card, score };
      });

      scored.sort((a, b) => b.score - a.score);
      return {
        type: 'PLAY_CARD',
        seatIndex,
        cardId: scored[0]!.card.id,
      };
    }

    case 'DOUBLE_OFFER': {
      const a = state.auction;
      if (!a || getCurrentResponderSeat(state) !== seatIndex) return null;
      const candidates = getDoubleCandidateCards(player, a.primaryCard.artistId);
      if (candidates.length === 0) {
        return { type: 'DECLINE_DOUBLE_SECOND', seatIndex };
      }

      const artistId = a.primaryCard.artistId;
      const currentCount = state.seasonArtistCounts[artistId];
      const ownWon = player.seasonPurchases.filter((p) => p.artistId === artistId).length;
      if (currentCount === 4) {
        // Playing the 2nd card immediately ends the season without auctioning either card!
        if (ownWon >= 2) {
          return { type: 'OFFER_DOUBLE_SECOND', seatIndex, cardId: candidates[0]!.id };
        }
        return { type: 'DECLINE_DOUBLE_SECOND', seatIndex };
      }

      // Usually offer if we are original auctioneer or have aggressive/trend profile
      const wantOffer =
        seatIndex === a.originalAuctioneerSeat ||
        persona === 'aggressive' ||
        (persona === 'trend' && getCumulativeArtistValue(state.artistSeasonValues, artistId, state.seasonIndex - 1) > 0);
      if (wantOffer) {
        return { type: 'OFFER_DOUBLE_SECOND', seatIndex, cardId: candidates[0]!.id };
      }
      return { type: 'DECLINE_DOUBLE_SECOND', seatIndex };
    }

    case 'AUCTION_OPEN': {
      const a = state.auction;
      if (!a) return null;
      if (a.leaderSeat === seatIndex || a.passedSeats.includes(seatIndex)) return null;

      const isAuctioneer = seatIndex === a.auctioneerSeat;
      const est = estimateLotValue(state, seatIndex, persona);
      // Buying from yourself costs half as much in opportunity terms (you receive your own sale? No, self-buy pays bank!
      // Selling to others earns the entire bid as revenue, so auctioneer often stays disciplined.)
      const ceiling = isAuctioneer ? Math.floor(est * 0.55) : Math.floor(est * 0.85);
      const maxBid = Math.min(player.cash, ceiling);
      const step = a.currentBid < 20 ? 3 : 5;
      const nextBid = Math.min(player.cash, a.currentBid === 0 ? Math.max(2, Math.min(8, maxBid)) : a.currentBid + step);

      if (nextBid > a.currentBid && nextBid <= maxBid && player.cash >= nextBid) {
        return { type: 'BID_OPEN', seatIndex, amount: nextBid };
      }
      return { type: 'PASS_OPEN', seatIndex };
    }

    case 'AUCTION_ONCE_AROUND': {
      const a = state.auction;
      if (!a || getCurrentResponderSeat(state) !== seatIndex) return null;
      const est = estimateLotValue(state, seatIndex, persona);
      const isAuctioneer = seatIndex === a.auctioneerSeat;
      const ceiling = Math.min(player.cash, Math.floor(est * (isAuctioneer ? 0.6 : 0.86)));
      const nextBid = a.currentBid + (a.currentBid === 0 ? Math.min(6, Math.max(1, Math.floor(ceiling * 0.5))) : 2);

      if (nextBid > a.currentBid && nextBid <= ceiling && nextBid <= player.cash) {
        return { type: 'BID_ONCE', seatIndex, amount: nextBid };
      }
      return { type: 'PASS_ONCE', seatIndex };
    }

    case 'AUCTION_SEALED': {
      const a = state.auction;
      if (!a || a.sealedSubmittedSeats.includes(seatIndex)) return null;
      const est = estimateLotValue(state, seatIndex, persona);
      const isAuctioneer = seatIndex === a.auctioneerSeat;
      const ratio = isAuctioneer ? 0.45 : persona === 'aggressive' ? 0.72 : persona === 'trend' ? 0.64 : 0.55;
      const bid = Math.max(0, Math.min(player.cash, Math.round(est * ratio)));
      return { type: 'SUBMIT_SEALED_BID', seatIndex, amount: bid };
    }

    case 'AUCTION_FIXED_SET': {
      const a = state.auction;
      if (!a || a.auctioneerSeat !== seatIndex) return null;
      const est = estimateLotValue(state, seatIndex, persona);
      const desired = Math.max(1, Math.round(est * (persona === 'aggressive' ? 0.85 : 0.65)));
      const targetPrice = Math.min(player.cash, desired);
      return { type: 'SET_FIXED_PRICE', seatIndex, price: targetPrice };
    }

    case 'AUCTION_FIXED_OFFER': {
      const a = state.auction;
      if (!a || getCurrentResponderSeat(state) !== seatIndex) return null;
      const price = a.fixedPrice ?? 0;
      const est = estimateLotValue(state, seatIndex, persona);
      const accept = player.cash >= price && price <= Math.round(est * 0.88);
      return { type: 'RESPOND_FIXED_PRICE', seatIndex, accept };
    }

    default:
      return null;
  }
}

/**
 * Safe fallback action used when a human player's turn timer expires so matches never stall.
 */
export function chooseSafeFallbackAction(state: AuthoritativeGameState, seatIndex: number): GameAction | null {
  const player = state.players[seatIndex];
  if (!player) return null;
  switch (state.phase) {
    case 'PATRON_SELECT':
      if (player.secretPatron === null && player.patronCandidates[0]) {
        return { type: 'CHOOSE_PATRON', seatIndex, patronId: player.patronCandidates[0] };
      }
      return null;
    case 'TURN_PLAY_CARD':
      if (state.activeTurnSeat === seatIndex && player.hand[0]) {
        return { type: 'PLAY_CARD', seatIndex, cardId: player.hand[0].id };
      }
      return null;
    case 'DOUBLE_OFFER':
      return { type: 'DECLINE_DOUBLE_SECOND', seatIndex };
    case 'AUCTION_OPEN':
      if (state.auction && state.auction.leaderSeat !== seatIndex) {
        return { type: 'PASS_OPEN', seatIndex };
      }
      return null;
    case 'AUCTION_ONCE_AROUND':
      return { type: 'PASS_ONCE', seatIndex };
    case 'AUCTION_SEALED':
      return { type: 'SUBMIT_SEALED_BID', seatIndex, amount: 0 };
    case 'AUCTION_FIXED_SET':
      return { type: 'SET_FIXED_PRICE', seatIndex, price: Math.min(player.cash, 10) };
    case 'AUCTION_FIXED_OFFER':
      return { type: 'RESPOND_FIXED_PRICE', seatIndex, accept: false };
    default:
      return null;
  }
}
