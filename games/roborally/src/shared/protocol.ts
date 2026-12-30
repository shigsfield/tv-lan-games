import { z } from 'zod';

export const CourseIdSchema = z.enum(['standard', 'corridor']);
export const BotPersonaSchema = z.enum(['racer', 'tactician', 'careful']);
export const DirectiveIdSchema = z.enum([
  'NO_REBOOT',
  'ENERGY_HOARD',
  'LASER_SNIPER',
  'FAST_CHECK',
  'PUSH_MASTER',
  'REPAIR_MASTER',
]);

export const ClaimSeatPayloadSchema = z
  .object({
    seatIndex: z.number().int().min(0).max(5),
    displayName: z.string().trim().min(1).max(12),
  })
  .strict();

export const ReleaseSeatPayloadSchema = z.object({}).strict();

export const ReclaimPinPayloadSchema = z
  .object({
    seatIndex: z.number().int().min(0).max(5),
    pin: z.string().regex(/^\d{4}$/),
  })
  .strict();

export const AddBotPayloadSchema = z
  .object({
    seatIndex: z.number().int().min(0).max(5).optional(),
    persona: BotPersonaSchema.optional(),
  })
  .strict();

export const RemoveBotPayloadSchema = z
  .object({
    seatIndex: z.number().int().min(0).max(5),
  })
  .strict();

export const FillBotsPayloadSchema = z
  .object({
    targetCount: z.number().int().min(2).max(6).optional(),
  })
  .strict();

export const LobbyConfigurePayloadSchema = z
  .object({
    courseId: CourseIdSchema.optional(),
    maxRounds: z.union([z.literal(6), z.literal(8), z.literal(10)]).optional(),
    turnTimerSeconds: z
      .union([z.literal(0), z.literal(45), z.literal(60), z.literal(90)])
      .optional(),
  })
  .strict();

export const SetDemoStepPayloadSchema = z
  .object({
    step: z.number().int().min(0).max(5),
  })
  .strict();

export const StartMatchPayloadSchema = z
  .object({
    skipBriefing: z.boolean().optional(),
  })
  .strict();

export const SelectLanIpPayloadSchema = z
  .object({
    ip: z.string().trim().min(1).max(64),
  })
  .strict();

export const TvPresentationDonePayloadSchema = z
  .object({
    eventId: z.string().trim().min(1).max(64),
  })
  .strict();

export const ClientGameActionPayloadSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('SELECT_DIRECTIVE'),
      directiveId: DirectiveIdSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal('USE_EMERGENCY_REPAIR'),
    })
    .strict(),
  z
    .object({
      type: z.literal('SUBMIT_PROGRAM'),
      cardIds: z.tuple([
        z.string().min(1).max(20),
        z.string().min(1).max(20),
        z.string().min(1).max(20),
        z.string().min(1).max(20),
        z.string().min(1).max(20),
      ]),
    })
    .strict(),
]);

export type ClientGameActionPayload = z.infer<typeof ClientGameActionPayloadSchema>;

export const GameActionEnvelopeSchema = z
  .object({
    actionId: z.string().trim().min(1).max(64),
    action: ClientGameActionPayloadSchema,
  })
  .strict();
