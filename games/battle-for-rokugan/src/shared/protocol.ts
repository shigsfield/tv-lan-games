import { z } from 'zod';

const idStr = z.string().min(1).max(64);
const actionIdStr = z.string().min(4).max(64);

export const clanIdSchema = z.enum([
  'crab',
  'crane',
  'dragon',
  'lion',
  'phoenix',
  'scorpion',
  'unicorn',
]);

export const seatIdSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);

export const botPersonalitySchema = z.enum(['fortress', 'trickster', 'warlord']);

export const joinSeatSchema = z.object({
  seatId: seatIdSchema,
  name: z.string().trim().min(1).max(16),
  clanId: clanIdSchema.optional(),
});

export const reclaimPinSchema = z.object({
  seatId: seatIdSchema,
  pin: z.string().regex(/^\d{4}$/),
});

export const actionPayloadSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('SELECT_CLAN'), actionId: actionIdStr, clanId: clanIdSchema }),
  z.object({
    type: z.literal('ADD_BOT'),
    actionId: actionIdStr,
    clanId: clanIdSchema.optional(),
    personality: botPersonalitySchema.optional(),
  }),
  z.object({ type: z.literal('REMOVE_BOT'), actionId: actionIdStr, seatId: seatIdSchema }),
  z.object({ type: z.literal('START_MATCH'), actionId: actionIdStr }),
  z.object({ type: z.literal('CHOOSE_SECRET_OBJECTIVE'), actionId: actionIdStr, objectiveId: idStr }),
  z.object({ type: z.literal('PICK_SETUP_PROVINCE'), actionId: actionIdStr, provinceId: idStr }),
  z.object({ type: z.literal('DRAGON_RETURN_TOKEN'), actionId: actionIdStr, tokenId: idStr }),
  z.object({
    type: z.literal('PLAY_TERRITORY_CARD'),
    actionId: actionIdStr,
    cardId: idStr,
    targetProvinceId: idStr.optional(),
    targetSeat: seatIdSchema.optional(),
  }),
  z.object({ type: z.literal('PASS_TERRITORY_PHASE'), actionId: actionIdStr }),
  z.object({ type: z.literal('USE_SCOUT'), actionId: actionIdStr, placedTokenId: idStr }),
  z.object({ type: z.literal('USE_SHUGENJA'), actionId: actionIdStr, placedTokenId: idStr }),
  z.object({
    type: z.literal('USE_FIRST_PLAYER_CARD'),
    actionId: actionIdStr,
    targetPlacedTokenId: idStr,
    mode: z.enum(['peek', 'discard']),
  }),
  z.object({ type: z.literal('USE_SCORPION_PEEK'), actionId: actionIdStr, placedTokenId: idStr }),
  z.object({
    type: z.literal('USE_PHOENIX_SWAP'),
    actionId: actionIdStr,
    handTokenId: idStr,
    placedTokenId: idStr,
  }),
  z.object({
    type: z.literal('USE_SHADOWLANDS_CARD'),
    actionId: actionIdStr,
    cardId: idStr,
    targetProvinceId: idStr.optional(),
    targetPlacedTokenId: idStr.optional(),
  }),
  z.object({
    type: z.literal('PLACE_COMBAT_TOKEN'),
    actionId: actionIdStr,
    tokenId: idStr,
    placement: z.enum(['border', 'province']),
    targetId: idStr,
    attackTargetProvinceId: idStr.optional(),
    blessingTokenId: idStr.optional(),
    allowFeint: z.boolean().optional(),
  }),
  z.object({ type: z.literal('ADVANCE_FINALE'), actionId: actionIdStr }),
  z.object({ type: z.literal('RETURN_TO_LOBBY'), actionId: actionIdStr }),
  z.object({ type: z.literal('REMATCH'), actionId: actionIdStr }),
]);

export const socketAuthSchema = z.object({
  role: z.enum(['host', 'client']),
  token: z.string().max(128).optional(),
});

export type ValidatedAction = z.infer<typeof actionPayloadSchema>;
