import {
  BORDERS,
  CLAN_MAP,
  PROVINCES,
  PROVINCE_MAP,
  TERRITORY_CARD_MAP,
  getLandNeighbors,
} from '../shared/constants';
import type { ActionPayload, CombatToken, GameState, SeatId } from '../shared/types';
import {
  getControlledProvinceIds,
  getPlacementDisabledReason,
  isProvinceBlocked,
} from '../engine/reducer';

function mkActionId(tag: string, state: GameState, seatId: SeatId): string {
  return `bot_${tag}_${seatId}_${state.version}_${state.placementSeq}`;
}

/**
 * Deterministic smart fallback / AI bot action generator for every playable phase.
 */
export function chooseBotAction(state: GameState, seatId: SeatId): ActionPayload | null {
  const p = state.players[seatId];
  if (!p) return null;
  const personality = p.botPersonality ?? 'warlord';

  if (state.phase === 'SETUP_CHOICE') {
    if (!p.secretObjective && p.secretObjectiveOptions.length > 0) {
      // Pick easiest/highest value objective
      const sorted = [...p.secretObjectiveOptions].sort((a, b) => b.honor - a.honor);
      return {
        type: 'CHOOSE_SECRET_OBJECTIVE',
        actionId: mkActionId('obj', state, seatId),
        objectiveId: sorted[0]!.id,
      };
    }
    if (p.setupPicksRemaining > 0) {
      const homeTerr = CLAN_MAP[p.clanId].homeTerritoryId;
      const owned = getControlledProvinceIds(state, seatId);
      const empty = PROVINCES.filter((pr) => state.provinces[pr.id]?.ownerSeat === null);
      if (empty.length === 0) return null;
      const scored = empty.map((pr) => {
        let score = pr.flowers * 3;
        if (pr.territoryId === homeTerr) score += 8;
        if (getLandNeighbors(pr.id).some((n) => owned.includes(n))) score += 4;
        if (pr.capitalClan === p.clanId) score += 5;
        if (pr.printedDefense > 0) score += 2;
        if (pr.territoryId === 'shadow_north' || pr.territoryId === 'shadow_south') score -= 6;
        return { id: pr.id, score };
      });
      scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
      return {
        type: 'PICK_SETUP_PROVINCE',
        actionId: mkActionId('setup', state, seatId),
        provinceId: scored[0]!.id,
      };
    }
    return null;
  }

  if (state.phase === 'UPKEEP_DRAGON' && state.currentTurnSeat === seatId) {
    const nonBluff = p.hand.filter((t) => t.kind !== 'bluff');
    if (nonBluff.length === 0) return null;
    // Return weakest army/navy 1
    nonBluff.sort((a, b) => {
      const val = (t: CombatToken) =>
        t.kind === 'diplomacy' || t.kind === 'raid' ? 5 : t.kind === 'shinobi' ? t.strength + 2 : t.kind === 'blessing' ? t.strength + 1.5 : t.strength;
      return val(a) - val(b);
    });
    return {
      type: 'DRAGON_RETURN_TOKEN',
      actionId: mkActionId('drag', state, seatId),
      tokenId: nonBluff[0]!.id,
    };
  }

  if (state.phase === 'UPKEEP_TERRITORY' && state.currentTurnSeat === seatId) {
    const playable = p.territoryCardIds
      .map((id) => TERRITORY_CARD_MAP[id])
      .filter((c): c is NonNullable<typeof c> => Boolean(c && !c.isShadowlands));
    for (const card of playable) {
      if (card.needsProvince === 'own') {
        const own = getControlledProvinceIds(state, seatId).find((pid) => !isProvinceBlocked(state, pid));
        if (own) return { type: 'PLAY_TERRITORY_CARD', actionId: mkActionId('tc', state, seatId), cardId: card.id, targetProvinceId: own };
      } else if (card.needsProvince === 'empty') {
        const emp = PROVINCES.find((pr) => state.provinces[pr.id]?.ownerSeat === null && !isProvinceBlocked(state, pr.id));
        if (emp) return { type: 'PLAY_TERRITORY_CARD', actionId: mkActionId('tc', state, seatId), cardId: card.id, targetProvinceId: emp.id };
      } else if (card.needsProvince === 'landlocked_non_locked') {
        const ll = PROVINCES.find((pr) => !pr.isCoastal && !isProvinceBlocked(state, pr.id) && state.provinces[pr.id]?.specialToken !== 'harbor');
        if (ll) return { type: 'PLAY_TERRITORY_CARD', actionId: mkActionId('tc', state, seatId), cardId: card.id, targetProvinceId: ll.id };
      } else if (card.needsProvince === 'enemy_faceup') {
        const ef = PROVINCES.find((pr) => {
          const ps = state.provinces[pr.id]!;
          return ps.ownerSeat !== null && ps.ownerSeat !== seatId && ps.faceupTokens > 0;
        });
        if (ef) return { type: 'PLAY_TERRITORY_CARD', actionId: mkActionId('tc', state, seatId), cardId: card.id, targetProvinceId: ef.id };
      } else if (card.needsProvince === 'any_non_locked') {
        const ownBest = getControlledProvinceIds(state, seatId)
          .filter((pid) => !isProvinceBlocked(state, pid))
          .sort((a, b) => (PROVINCE_MAP[b]?.flowers ?? 0) - (PROVINCE_MAP[a]?.flowers ?? 0))[0];
        if (ownBest) return { type: 'PLAY_TERRITORY_CARD', actionId: mkActionId('tc', state, seatId), cardId: card.id, targetProvinceId: ownBest };
      } else {
        return { type: 'PLAY_TERRITORY_CARD', actionId: mkActionId('tc', state, seatId), cardId: card.id };
      }
    }
    return { type: 'PASS_TERRITORY_PHASE', actionId: mkActionId('pass', state, seatId) };
  }

  if (state.phase === 'PLACEMENT' && state.currentTurnSeat === seatId) {
    // Optional Shugenja on high-value rounds (R3..R5) against enemy border/province token
    if (p.shugenjaCards > 0 && state.round >= 3) {
      const target = state.placedTokens.find(
        (pt) => pt.ownerSeat !== seatId && !pt.revealed && !pt.blessing && pt.placement === 'border'
      );
      if (target && (state.placementTurnsTakenBySeat[seatId] ?? 0) >= 2) {
        return { type: 'USE_SHUGENJA', actionId: mkActionId('shu', state, seatId), placedTokenId: target.id };
      }
    }
    // Optional Scorpion peek
    if (p.clanId === 'scorpion' && !p.clanAbilityUsedThisRound) {
      const un = state.placedTokens.find(
        (pt) => pt.ownerSeat !== seatId && !pt.revealed && !pt.blessing && !p.scoutedTokenIds.includes(pt.id)
      );
      if (un) return { type: 'USE_SCORPION_PEEK', actionId: mkActionId('scp', state, seatId), placedTokenId: un.id };
    }
    // Optional Scout on R2+
    if (p.scoutCards > 0 && state.round >= 2 && (state.placementTurnsTakenBySeat[seatId] ?? 0) >= 2) {
      const un = state.placedTokens.find(
        (pt) => pt.ownerSeat !== seatId && !pt.revealed && !pt.blessing && !p.scoutedTokenIds.includes(pt.id)
      );
      if (un) return { type: 'USE_SCOUT', actionId: mkActionId('sct', state, seatId), placedTokenId: un.id };
    }

    // Build scored candidate placements
    interface Candidate {
      action: ActionPayload;
      score: number;
    }
    const candidates: Candidate[] = [];
    const ownProvs = getControlledProvinceIds(state, seatId).filter((pid) => !isProvinceBlocked(state, pid));
    const blessings = p.hand.filter((t) => t.kind === 'blessing');
    const usableBless = blessings[0]?.id;

    for (const token of p.hand) {
      if (token.kind === 'blessing') {
        for (const pt of state.placedTokens) {
          if (getPlacementDisabledReason(state, seatId, token, 'province', pt.id) === null) {
            const baseStr = pt.token.strength;
            candidates.push({
              score: 12 + baseStr * 2 + token.strength * 2,
              action: {
                type: 'PLACE_COMBAT_TOKEN',
                actionId: mkActionId('bls', state, seatId),
                tokenId: token.id,
                placement: 'province',
                targetId: pt.id,
              },
            });
          }
        }
        continue;
      }

      // Province center placements
      for (const pr of PROVINCES) {
        if (getPlacementDisabledReason(state, seatId, token, 'province', pr.id) === null) {
          const isOwn = state.provinces[pr.id]?.ownerSeat === seatId;
          let score = 0;
          if (token.kind === 'diplomacy' && isOwn) {
            score = 18 + pr.flowers * 4 + (pr.capitalClan === p.clanId ? 5 : 0);
          } else if (token.kind === 'raid' && !isOwn) {
            score = 10 + pr.flowers * 3 + (state.provinces[pr.id]?.ownerSeat !== null ? 6 : -5);
          } else if (token.kind === 'shinobi') {
            score = isOwn
              ? (personality === 'fortress' ? 14 : 9) + pr.flowers * 2
              : 14 + pr.flowers * 3 + (token.strength * 3) + (state.provinces[pr.id]?.ownerSeat === null ? 5 : 0);
          } else if (token.kind === 'bluff') {
            score = (p.clanId === 'lion' && isOwn ? 17 : 8) + pr.flowers;
          } else {
            // army/navy defense
            score = (personality === 'fortress' ? 13 : 9) + pr.flowers * 2 + (pr.capitalClan === p.clanId ? 3 : 0);
          }
          const attachBless =
            usableBless &&
            (token.kind === 'army' || token.kind === 'navy' || token.kind === 'shinobi') &&
            token.strength >= 3 &&
            score >= 16
              ? usableBless
              : undefined;
          candidates.push({
            score,
            action: {
              type: 'PLACE_COMBAT_TOKEN',
              actionId: mkActionId('pprov', state, seatId),
              tokenId: token.id,
              placement: 'province',
              targetId: pr.id,
              ...(attachBless ? { blessingTokenId: attachBless } : {}),
            },
          });
        }
      }

      // Border placements
      for (const b of BORDERS) {
        if (b.kind === 'land' && token.kind === 'army') {
          for (const target of [b.provinceA, b.provinceB!]) {
            if (getPlacementDisabledReason(state, seatId, token, 'border', b.id, target) === null) {
              const pDef = PROVINCE_MAP[target]!;
              const emptyBonus = state.provinces[target]?.ownerSeat === null ? 6 : 0;
              const score =
                (personality === 'warlord' ? 16 : 12) +
                pDef.flowers * 3 +
                token.strength * 2 +
                emptyBonus +
                (ownProvs.length <= 2 ? 4 : 0);
              const attachBless = usableBless && token.strength >= 4 ? usableBless : undefined;
              candidates.push({
                score,
                action: {
                  type: 'PLACE_COMBAT_TOKEN',
                  actionId: mkActionId('pbdr', state, seatId),
                  tokenId: token.id,
                  placement: 'border',
                  targetId: b.id,
                  attackTargetProvinceId: target,
                  ...(attachBless ? { blessingTokenId: attachBless } : {}),
                },
              });
            }
          }
        } else if (b.kind === 'coastal' && token.kind === 'navy') {
          if (getPlacementDisabledReason(state, seatId, token, 'border', b.id, b.provinceA) === null) {
            const pDef = PROVINCE_MAP[b.provinceA]!;
            const emptyBonus = state.provinces[b.provinceA]?.ownerSeat === null ? 5 : 0;
            const score = 13 + pDef.flowers * 3 + token.strength * 2 + emptyBonus;
            candidates.push({
              score,
              action: {
                type: 'PLACE_COMBAT_TOKEN',
                actionId: mkActionId('psea', state, seatId),
                tokenId: token.id,
                placement: 'border',
                targetId: b.id,
                attackTargetProvinceId: b.provinceA,
              },
            });
          }
        }
      }
    }

    if (candidates.length === 0) {
      // Absolute last-resort bluff feint on any non-blocked province
      const nonBluffOrBluff = p.hand[0];
      const safeProv = PROVINCES.find((pr) => !isProvinceBlocked(state, pr.id));
      if (nonBluffOrBluff && safeProv) {
        return {
          type: 'PLACE_COMBAT_TOKEN',
          actionId: mkActionId('fb', state, seatId),
          tokenId: nonBluffOrBluff.id,
          placement: 'province',
          targetId: safeProv.id,
          allowFeint: true,
        };
      }
      return null;
    }

    candidates.sort((a, b) => b.score - a.score);
    // Tiny deterministic spread among top 3 based on round/seq so matches feel lively
    const topSlice = candidates.slice(0, Math.min(3, candidates.length));
    const idx = (state.placementSeq + seatId) % topSlice.length;
    return topSlice[idx]!.action;
  }

  return null;
}
