export const LIMITS = {
  pgnBytes: 256_000,
  gamePlies: 400,
  fenCounter: 1_000_000,
  reviewPlies: 200,
  maxDepth: 24,
  reviewDepth: 14,
  maxThreads: 4,
  maxHash: 512,
  maxPositions: 8,
  jobTtlMs: 30 * 60_000,
  jobTimeoutMs: 5 * 60_000,
  // Option discovery is a short handshake; it must never hold an engine slot for long.
  probeTimeoutMs: 20_000,
  maxJobs: 100,
  // Review cost is bounded per position by the fixed 1.5 s movetime in tasks.ts plus
  // process and handshake overhead. The deadline scales with the game length instead
  // of a single fixed limit, so maximum-length reviews are not cut off mid-game.
  reviewPositionBudgetMs: 2_500,
  reviewBaseBudgetMs: 60_000,
  maxMatchGames: 200,
  maxMatchPlies: 400,
  matchMoveTimeMinMs: 10,
  matchMoveTimeMaxMs: 5_000,
  // Total worst-case engine time (games x plies x movetime) a single match may request.
  maxMatchBudgetMs: 2 * 60 * 60_000,
  maxOpeningFens: 16,
  maxReportedWarnings: 50,
} as const;

/** Deadline for a review: fixed overhead plus a budget for every analysed position. */
export function reviewTimeoutMs(positions: number): number {
  return LIMITS.reviewBaseBudgetMs + positions * LIMITS.reviewPositionBudgetMs;
}

/** Deadline for a match: its worst-case engine time plus a fixed margin for startup. */
export function matchTimeoutMs(budgetMs: number): number {
  return budgetMs + 60_000;
}
