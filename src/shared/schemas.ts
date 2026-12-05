import { z } from 'zod';
import { LIMITS } from './limits.js';

export const fenSchema = z
  .string()
  .trim()
  .min(15)
  .max(150)
  .regex(/^[\x20-\x7e]+$/, 'FEN must be one line of printable ASCII.');
export const pgnSchema = z.string().trim().min(1, 'Paste a PGN game first.').max(LIMITS.pgnBytes);
export const engineIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9-]+$/);
const customOptionValue = z.union([
  z.number().int().min(-1_000_000_000).max(1_000_000_000),
  z.boolean(),
  z
    .string()
    .trim()
    .min(1)
    .max(256)
    .regex(/^[^\r\n\0]*$/),
]);
const customOptionsSchema = z
  .record(
    z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[^\r\n\0]*$/),
    customOptionValue,
  )
  .refine((options) => Object.keys(options).length <= 32, 'At most 32 custom UCI options.')
  .optional();
const settingsShape = {
  depth: z.number().int().min(1).max(LIMITS.maxDepth).default(14),
  threads: z.number().int().min(1).max(LIMITS.maxThreads).default(1),
  hash: z.number().int().min(16).max(LIMITS.maxHash).default(64),
  multiPv: z.number().int().min(1).max(5).default(3),
  options: customOptionsSchema,
};

export const analysisSchema = z
  .object({
    fen: fenSchema,
    engineId: engineIdSchema.default('stockfish-lite'),
    ...settingsShape,
  })
  .strict();

export const reviewSchema = z
  .object({
    pgn: pgnSchema,
    engineId: engineIdSchema.default('stockfish-lite'),
    ...settingsShape,
    depth: z.number().int().min(1).max(LIMITS.reviewDepth).default(10),
    multiPv: z.literal(1).default(1),
  })
  .strict();

export const benchmarkSchema = z
  .object({
    engineIds: z
      .array(engineIdSchema)
      .min(1)
      .max(4)
      .refine((ids) => new Set(ids).size === ids.length, 'Engine IDs must be unique.'),
    positions: z
      .array(z.object({ name: z.string().trim().min(1).max(80), fen: fenSchema }).strict())
      .min(1)
      .max(LIMITS.maxPositions),
    ...settingsShape,
    multiPv: z.literal(1).default(1),
  })
  .strict();

export type AnalysisRequest = z.infer<typeof analysisSchema>;
export type ReviewRequest = z.infer<typeof reviewSchema>;
export type BenchmarkRequest = z.infer<typeof benchmarkSchema>;

export const matchSchema = z
  .object({
    engineA: engineIdSchema,
    engineB: engineIdSchema,
    games: z.number().int().min(1).max(LIMITS.maxMatchGames).default(10),
    moveTimeMs: z
      .number()
      .int()
      .min(LIMITS.matchMoveTimeMinMs)
      .max(LIMITS.matchMoveTimeMaxMs)
      .default(100),
    maxPlies: z.number().int().min(20).max(LIMITS.maxMatchPlies).default(300),
    openings: z.array(fenSchema).max(LIMITS.maxOpeningFens).default([]),
    useBook: z.boolean().default(false),
    threads: z.number().int().min(1).max(LIMITS.maxThreads).default(1),
    hash: z.number().int().min(16).max(LIMITS.maxHash).default(16),
    sprt: z
      .object({
        elo0: z.number().min(-200).max(200),
        elo1: z.number().min(-200).max(200),
        alpha: z.number().min(0.001).max(0.25).default(0.05),
        beta: z.number().min(0.001).max(0.25).default(0.05),
      })
      .strict()
      .refine((value) => value.elo0 < value.elo1, 'elo0 must be lower than elo1.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => value.games * value.maxPlies * value.moveTimeMs <= LIMITS.maxMatchBudgetMs,
    'This match could exceed the two-hour engine-time budget. Reduce games, plies, or move time.',
  );

export const variationsSchema = z.object({ pgn: pgnSchema }).strict();

export type MatchInput = z.infer<typeof matchSchema>;
