import { z } from 'zod';
import { CHAIN_IDS, SECRET_GOAL_IDS, TOTAL_TILES } from './constants';

export const ChainIdSchema = z.enum([
  'todai',
  'fusha',
  'hansen',
  'onsen',
  'shinrin',
  'okan',
  'tenmon',
]);

export const SecretGoalIdSchema = z.enum([
  'diversified',
  'safe_leader',
  'budget_builder',
  'luxury_patron',
  'cash_reserve',
  'merger_maker',
]);

export const BotPersonalitySchema = z.enum(['balanced', 'aggressive', 'piggyback']);

export const SeatIndexSchema = z.number().int().min(0).max(5);

export const TileIdSchema = z.number().int().min(0).max(TOTAL_TILES - 1);

export const ActionIdSchema = z.string().min(4).max(64);

export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(12)
  .refine((s) => !/[\u0000-\u001f\u007f]/.test(s), '使用できない文字が含まれています');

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
    pin: z.string().regex(/^\d{4}$/, '4桁の数字を入力してください'),
  })
  .strict();

export const AddBotPayloadSchema = z
  .object({
    seatIndex: SeatIndexSchema,
    personality: BotPersonalitySchema,
  })
  .strict();

export const RemoveBotPayloadSchema = z
  .object({
    seatIndex: SeatIndexSchema,
  })
  .strict();

export const LobbyConfigurePayloadSchema = z
  .object({
    turnTimerSeconds: z.union([z.literal(0), z.literal(60), z.literal(90)]),
  })
  .strict();

export const SetDemoStepPayloadSchema = z
  .object({
    stepIndex: z.number().int().min(0).max(6),
  })
  .strict();

export const TvPresentationDonePayloadSchema = z
  .object({
    eventId: z.string().min(1).max(128),
  })
  .strict();

const PurchasesSchema = z
  .object(
    Object.fromEntries(CHAIN_IDS.map((id) => [id, z.number().int().min(0).max(3).optional()])) as Record<
      (typeof CHAIN_IDS)[number],
      z.ZodOptional<z.ZodNumber>
    >
  )
  .strict();

export const ClientActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('SELECT_GOAL'), goalId: SecretGoalIdSchema }).strict(),
  z.object({ type: z.literal('PLACE_TILE'), tileId: TileIdSchema }).strict(),
  z.object({ type: z.literal('PASS_NO_PLAYABLE_TILE') }).strict(),
  z.object({ type: z.literal('CHOOSE_FOUND_CHAIN'), chainId: ChainIdSchema }).strict(),
  z.object({ type: z.literal('MERGER_CHOOSE_SURVIVOR'), survivingChain: ChainIdSchema }).strict(),
  z
    .object({
      type: z.literal('DISPOSE_MERGER_STOCK'),
      tradePairs: z.number().int().min(0).max(12),
      sellCount: z.number().int().min(0).max(25),
    })
    .strict(),
  z
    .object({
      type: z.literal('BUY_STOCKS'),
      purchases: PurchasesSchema,
      declareEndGame: z.boolean().optional(),
    })
    .strict(),
]);

export const GameActionEnvelopeSchema = z
  .object({
    actionId: ActionIdSchema,
    action: ClientActionSchema,
  })
  .strict();

export const SelectLanIpPayloadSchema = z
  .object({
    ip: z.string().min(7).max(45),
  })
  .strict();

// Re-export check helper to guarantee all goal ids match schema
export const ALL_VALID_GOALS = new Set<string>(SECRET_GOAL_IDS);
export const ALL_VALID_CHAINS = new Set<string>(CHAIN_IDS);
