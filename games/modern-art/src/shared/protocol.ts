import { z } from 'zod';
import { MAX_SEATS } from './constants';

export const SeatIndexSchema = z.number().int().min(0).max(MAX_SEATS - 1);

export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(12);

export const PinSchema = z.string().regex(/^\d{4}$/);

export const BotPersonaSchema = z.enum(['conservative', 'aggressive', 'trend']);

export const PatronPolicyIdSchema = z.enum([
  'scarce_patron',
  'diverse_curator',
  'season_sweep',
  'master_dealer',
  'eye_for_value',
  'top_trend',
]);

export const ClaimSeatPayloadSchema = z
  .object({
    seatIndex: SeatIndexSchema,
    displayName: DisplayNameSchema,
  })
  .strict();

export const ReleaseSeatPayloadSchema = z.object({}).strict();

export const ReclaimPinPayloadSchema = z
  .object({
    seatIndex: SeatIndexSchema,
    pin: PinSchema,
  })
  .strict();

export const AddBotPayloadSchema = z
  .object({
    seatIndex: SeatIndexSchema.optional(),
    persona: BotPersonaSchema.optional(),
  })
  .strict();

export const RemoveBotPayloadSchema = z
  .object({
    seatIndex: SeatIndexSchema,
  })
  .strict();

export const FillBotsPayloadSchema = z
  .object({
    targetCount: z.number().int().min(3).max(MAX_SEATS).optional(),
  })
  .strict();

export const LobbyConfigurePayloadSchema = z
  .object({
    turnTimerSeconds: z.number().int().min(0).max(180).optional(),
    openGavelSeconds: z.number().int().min(5).max(30).optional(),
  })
  .strict();

export const StartMatchPayloadSchema = z
  .object({
    skipBriefing: z.boolean().optional(),
  })
  .strict();

export const SetDemoStepPayloadSchema = z
  .object({
    step: z.number().int().min(0).max(6),
  })
  .strict();

export const TvPresentationDonePayloadSchema = z
  .object({
    eventId: z.string().min(1).max(120),
  })
  .strict();

export const SelectLanIpPayloadSchema = z
  .object({
    ip: z.string().min(7).max(45),
  })
  .strict();

const ClientActionSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('CHOOSE_PATRON'),
      patronId: PatronPolicyIdSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal('PLAY_CARD'),
      cardId: z.string().min(1).max(64),
    })
    .strict(),
  z
    .object({
      type: z.literal('OFFER_DOUBLE_SECOND'),
      cardId: z.string().min(1).max(64),
    })
    .strict(),
  z
    .object({
      type: z.literal('DECLINE_DOUBLE_SECOND'),
    })
    .strict(),
  z
    .object({
      type: z.literal('BID_OPEN'),
      amount: z.number().int().min(1).max(9999),
    })
    .strict(),
  z
    .object({
      type: z.literal('PASS_OPEN'),
    })
    .strict(),
  z
    .object({
      type: z.literal('BID_ONCE'),
      amount: z.number().int().min(1).max(9999),
    })
    .strict(),
  z
    .object({
      type: z.literal('PASS_ONCE'),
    })
    .strict(),
  z
    .object({
      type: z.literal('SUBMIT_SEALED_BID'),
      amount: z.number().int().min(0).max(9999),
    })
    .strict(),
  z
    .object({
      type: z.literal('SET_FIXED_PRICE'),
      price: z.number().int().min(0).max(9999),
    })
    .strict(),
  z
    .object({
      type: z.literal('RESPOND_FIXED_PRICE'),
      accept: z.boolean(),
    })
    .strict(),
]);

export const GameActionEnvelopeSchema = z
  .object({
    actionId: z.string().min(1).max(120),
    action: ClientActionSchema,
  })
  .strict();

export type ClientGameActionPayload = z.infer<typeof ClientActionSchema>;
