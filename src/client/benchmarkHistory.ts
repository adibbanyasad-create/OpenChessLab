import { z } from 'zod';
import { LIMITS } from '../shared/limits';
import type { BenchmarkResult } from '../shared/types';

const KEY = 'ocl-benchmarks-v1';
// Unreadable data (corruption, or a newer format this build does not know) is kept
// here before the next save replaces the main key. It is never silently discarded.
const UNREADABLE_KEY = 'ocl-benchmarks-v1-unreadable';
const MAX_RUNS = 20;
const MAX_BYTES = 1_000_000;
const counter = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const metric = counter.nullable();
const score = z.discriminatedUnion('type', [
  z.object({ type: z.literal('cp'), value: z.number().int().min(-100_000).max(100_000) }).strict(),
  z
    .object({
      type: z.literal('mate'),
      value: z.number().int().min(-100_000).max(100_000),
      winner: z.enum(['w', 'b']),
    })
    .strict(),
]);

const comparisonSchema = z
  .object({
    meanCp: z.number().finite().nullable(),
    disagreementCp: z.number().int().nonnegative().max(200_000).nullable(),
    mateCount: z.number().int().nonnegative().max(32),
    missingScoreCount: z.number().int().nonnegative().max(32),
  })
  .strict();

const resultSchema: z.ZodType<BenchmarkResult> = z
  .object({
    id: z.uuid(),
    appVersion: z.string().min(1).max(64).optional(),
    createdAt: z.iso.datetime({ offset: true }),
    settings: z
      .object({
        depth: z.number().int().min(1).max(LIMITS.maxDepth),
        threads: z.number().int().min(1).max(LIMITS.maxThreads),
        hash: z.number().int().min(16).max(LIMITS.maxHash),
        multiPv: z.literal(1),
      })
      .strict(),
    rows: z
      .array(
        z
          .object({
            engineId: z.string().regex(/^[a-z0-9-]{1,64}$/),
            engineName: z.string().min(1).max(120),
            position: z.string().min(1).max(80),
            fen: z.string().min(15).max(150),
            depth: z.number().int().min(0).max(1024).nullable(),
            requestedDepth: z.number().int().min(1).max(24),
            depthLimited: z.boolean(),
            nodes: metric,
            nps: metric,
            engineTimeMs: metric,
            wallTimeMs: counter,
            score,
            bestMove: z
              .string()
              .regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/)
              .nullable(),
            effectiveOptions: z.record(z.string().min(1).max(64), counter),
            warnings: z.array(z.string().max(500)).max(20),
          })
          .strict(),
      )
      .min(1)
      .max(32),
    comparisons: z.record(z.string().min(15).max(150), comparisonSchema).optional(),
    suite: z
      .object({
        id: z.string().min(1).max(64),
        version: z.number().int().min(1).max(999),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
      })
      .strict()
      .optional(),
    environment: z
      .object({
        platform: z.string().min(1).max(32),
        arch: z.string().min(1).max(32),
        cpus: z.number().int().min(1).max(65_536),
        node: z.string().min(1).max(64),
      })
      .strict(),
  })
  .strict();

const historySchema = z
  .object({ version: z.literal(1), runs: z.array(resultSchema).max(MAX_RUNS) })
  .strict();
export interface BenchmarkHistory {
  runs: BenchmarkResult[];
  persistent: boolean;
  warning: string;
  /** True when stored data existed but could not be read, so it must be preserved. */
  unreadable?: boolean;
}
let current: BenchmarkHistory | undefined;
let unreadableRaw: string | undefined;

export function readBenchmarkHistory(): BenchmarkHistory {
  if (current) return current;
  let raw: string | null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    current = {
      runs: [],
      persistent: false,
      warning:
        'Saved history is unavailable or invalid. You can still run experiments and export their results.',
    };
    return current;
  }
  try {
    if (
      raw !== null &&
      (raw.length > MAX_BYTES || new TextEncoder().encode(raw).length > MAX_BYTES)
    )
      throw new Error('History is too large.');
    const runs = raw === null ? [] : historySchema.parse(JSON.parse(raw)).runs;
    current = { runs, persistent: true, warning: '' };
  } catch {
    // Keep the unreadable value so the next save cannot silently destroy it.
    unreadableRaw = raw ?? undefined;
    current = {
      runs: [],
      persistent: false,
      warning:
        'Saved history is unavailable or invalid. You can still run experiments and export their results.',
      unreadable: raw !== null,
    };
  }
  return current;
}

/** Keeps unreadable stored data in a separate key before it is replaced. */
function preserveUnreadable(): void {
  if (unreadableRaw === undefined) return;
  try {
    if (localStorage.getItem(UNREADABLE_KEY) === null)
      localStorage.setItem(UNREADABLE_KEY, unreadableRaw);
    unreadableRaw = undefined;
  } catch {
    /* If the backup cannot be written, the save below proceeds and the warning explains it. */
  }
}

export function saveBenchmarkRun(result: BenchmarkResult): BenchmarkHistory {
  const validated = resultSchema.parse(result);
  const existing = readBenchmarkHistory().runs;
  const sameRun = existing.find((run) => run.id === validated.id);
  if (sameRun && JSON.stringify(sameRun) === JSON.stringify(validated)) {
    return readBenchmarkHistory();
  }
  const runs = [validated, ...existing.filter((run) => run.id !== validated.id)].slice(0, MAX_RUNS);
  current = { runs, persistent: false, warning: '' };
  try {
    const serialized = JSON.stringify({ version: 1, runs });
    if (new TextEncoder().encode(serialized).length > MAX_BYTES)
      throw new Error('History is too large.');
    preserveUnreadable();
    localStorage.setItem(KEY, serialized);
    current.persistent = true;
  } catch {
    current.warning =
      'Browser storage is unavailable or full. These results are kept for this session only; export them before reloading.';
  }
  return current;
}

export function clearBenchmarkHistory(): BenchmarkHistory {
  try {
    localStorage.removeItem(KEY);
    unreadableRaw = undefined;
    current = { runs: [], persistent: true, warning: '' };
  } catch {
    current = {
      ...readBenchmarkHistory(),
      persistent: false,
      warning:
        "Could not clear saved history. Use your browser's site-data settings to remove stored results.",
    };
  }
  return current;
}
