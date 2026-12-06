import type { EloEstimate, SprtResult } from './types.js';

// Match statistics for engine gauntlets. Scores are from engine A's perspective:
// win = 1, draw = 0.5, loss = 0. These formulas are standard logistic Elo
// approximations; they ignore draw-rate modelling, and the SPRT below is a
// trinomial (per-game) approximation, not the paired-game pentanomial test.

export interface Outcomes {
  wins: number;
  draws: number;
  losses: number;
}

const OUTCOME_VALUES = [1, 0.5, 0] as const;
// Tiny pseudo-count keeps every outcome in the support so that any hypothesised
// mean in (0, 1) is feasible, even when a match has no draws or no losses yet.
const PSEUDO_COUNT = 1e-6;

export function scoreFromElo(elo: number): number {
  return 1 / (1 + 10 ** (-elo / 400));
}

export function eloFromScore(score: number): number | null {
  if (!Number.isFinite(score) || score <= 0 || score >= 1) return null;
  return -400 * Math.log10(1 / score - 1);
}

export function eloEstimate(outcomes: Outcomes): EloEstimate | null {
  const games = outcomes.wins + outcomes.draws + outcomes.losses;
  if (games === 0) return null;
  const score = (outcomes.wins + outcomes.draws / 2) / games;
  const variance =
    (outcomes.wins * (1 - score) ** 2 +
      outcomes.draws * (0.5 - score) ** 2 +
      outcomes.losses * score ** 2) /
    games;
  const standardError = Math.sqrt(variance / games);
  const bound = (value: number) => {
    const elo = eloFromScore(value);
    // "+ 0" turns a negative zero into a plain zero for stable output.
    return elo === null ? null : Math.round(elo * 10) / 10 + 0;
  };
  const elo = bound(score);
  return {
    elo,
    low: bound(score - 1.96 * standardError),
    high: bound(score + 1.96 * standardError),
    score: Math.round(score * 100_000) / 100_000,
  };
}

/**
 * Maximum-likelihood distribution over {win, draw, loss} whose mean equals
 * `mean`, computed by empirical likelihood (a one-dimensional bisection on the
 * Lagrange multiplier).
 */
function constrainedDistribution(counts: number[], mean: number): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  const frequencies = counts.map((count) => count / total);
  const deviations = OUTCOME_VALUES.map((value) => value - mean);
  // Feasible multipliers keep 1 + lambda * d_i positive for every outcome.
  const positive = Math.max(...deviations.filter((d) => d > 0));
  const negative = Math.min(...deviations.filter((d) => d < 0));
  let low = -1 / positive + 1e-12;
  let high = -1 / negative - 1e-12;
  const residual = (lambda: number) =>
    frequencies.reduce(
      (sum, f, i) => sum + (f * deviations[i]!) / (1 + lambda * deviations[i]!),
      0,
    );
  for (let step = 0; step < 200; step++) {
    const middle = (low + high) / 2;
    if (residual(middle) > 0) low = middle;
    else high = middle;
  }
  const lambda = (low + high) / 2;
  const weights = frequencies.map((f, i) => f / (1 + lambda * deviations[i]!));
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  return weights.map((weight) => weight / sum);
}

export function sprt(
  outcomes: Outcomes,
  options: { elo0: number; elo1: number; alpha: number; beta: number },
): SprtResult {
  const { elo0, elo1, alpha, beta } = options;
  if (!(elo0 < elo1)) throw new Error('SPRT requires elo0 < elo1.');
  if (!(alpha > 0 && alpha < 0.5 && beta > 0 && beta < 0.5))
    throw new Error('SPRT error rates must be between 0 and 0.5.');
  const counts = [outcomes.wins, outcomes.draws, outcomes.losses].map(
    (count) => count + PSEUDO_COUNT,
  );
  const s0 = scoreFromElo(elo0);
  const s1 = scoreFromElo(elo1);
  const q0 = constrainedDistribution(counts, s0);
  const q1 = constrainedDistribution(counts, s1);
  let llr = 0;
  for (let i = 0; i < counts.length; i++) {
    llr += counts[i]! * (Math.log(q1[i]!) - Math.log(q0[i]!));
  }
  const lowerBound = Math.log(beta / (1 - alpha));
  const upperBound = Math.log((1 - beta) / alpha);
  const games = outcomes.wins + outcomes.draws + outcomes.losses;
  const decision =
    games === 0
      ? 'continue'
      : llr >= upperBound
        ? 'accept-h1'
        : llr <= lowerBound
          ? 'accept-h0'
          : 'continue';
  return {
    elo0,
    elo1,
    alpha,
    beta,
    llr: Math.round(llr * 1000) / 1000,
    lowerBound: Math.round(lowerBound * 1000) / 1000,
    upperBound: Math.round(upperBound * 1000) / 1000,
    decision,
  };
}
