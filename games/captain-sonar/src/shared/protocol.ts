import { z } from 'zod';
import { GRID_SIZE } from './constants';

export const seatIdSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);

export const botPersonaSchema = z.enum(['tracker', 'stealth', 'bomber']);

export const directionSchema = z.enum(['N', 'S', 'E', 'W']);

export const coordSchema = z
  .object({
    x: z.number().int().min(0).max(GRID_SIZE - 1),
    y: z.number().int().min(0).max(GRID_SIZE - 1),
  })
  .strict();

export const socketAuthSchema = z
  .object({
    role: z.enum(['host', 'client']).default('client'),
    token: z.string().max(128).optional(),
  })
  .strip();

export const joinSeatSchema = z
  .object({
    seatId: seatIdSchema,
    name: z.string().trim().min(1).max(16),
  })
  .strict();

export const reclaimPinSchema = z
  .object({
    seatId: seatIdSchema,
    pin: z.string().regex(/^\d{4}$/),
  })
  .strict();

export const revealPinSchema = z
  .object({
    seatId: seatIdSchema,
  })
  .strict();

const actionIdSchema = z.string().trim().min(1).max(80);

const tacticalSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('TORPEDO'), target: coordSchema }).strict(),
  z.object({ kind: z.literal('SONAR'), target: coordSchema }).strict(),
  z.object({ kind: z.literal('REPAIR') }).strict(),
  z.object({ kind: z.literal('CHARGE') }).strict(),
]);

export const actionPayloadSchema = z.discriminatedUnion('type', [
  z
    .object({
      actionId: actionIdSchema,
      type: z.literal('ADD_BOT'),
      seatId: seatIdSchema,
      persona: botPersonaSchema.optional(),
    })
    .strict(),
  z
    .object({
      actionId: actionIdSchema,
      type: z.literal('REMOVE_BOT'),
      seatId: seatIdSchema,
    })
    .strict(),
  z.object({ actionId: actionIdSchema, type: z.literal('START_MATCH') }).strict(),
  z.object({ actionId: actionIdSchema, type: z.literal('SUBMIT_DEPLOY'), coord: coordSchema }).strict(),
  z
    .object({
      actionId: actionIdSchema,
      type: z.literal('SUBMIT_MOVE'),
      direction: directionSchema,
      silent: z.boolean(),
    })
    .strict(),
  z
    .object({
      actionId: actionIdSchema,
      type: z.literal('SUBMIT_TACTICAL'),
      tactical: tacticalSchema,
    })
    .strict(),
  z.object({ actionId: actionIdSchema, type: z.literal('ADVANCE_FINALE') }).strict(),
  z.object({ actionId: actionIdSchema, type: z.literal('REMATCH') }).strict(),
  z.object({ actionId: actionIdSchema, type: z.literal('RETURN_TO_LOBBY') }).strict(),
]);
