import { describe, expect, it } from 'vitest';
import { eloEstimate, eloFromScore, scoreFromElo, sprt } from '../../src/shared/sprt';

describe('Elo estimation', () => {
  it('maps scores to Elo and back symmetrically', () => {
    expect(scoreFromElo(0)).toBeCloseTo(0.5, 10);
    expect(eloFromScore(0.5)).toBeCloseTo(0, 10);
    expect(eloFromScore(scoreFromElo(120))).toBeCloseTo(120, 6);
  });

  it('reports no Elo for an empty, perfect, or hopeless score', () => {
    expect(eloEstimate({ wins: 0, draws: 0, losses: 0 })).toBeNull();
    expect(eloEstimate({ wins: 10, draws: 0, losses: 0 })?.elo).toBeNull();
    expect(eloEstimate({ wins: 0, draws: 0, losses: 10 })?.elo).toBeNull();
  });

  it('estimates a positive difference with a symmetric-looking interval', () => {
    const estimate = eloEstimate({ wins: 60, draws: 20, losses: 20 });
    // (60 wins + 20 draws / 2) / 100 games.
    expect(estimate?.score).toBeCloseTo(0.7, 5);
    expect(estimate?.elo).toBeGreaterThan(0);
    expect(estimate!.low!).toBeLessThan(estimate!.elo!);
    expect(estimate!.high!).toBeGreaterThan(estimate!.elo!);
  });

  it('is exactly even for an equal record', () => {
    expect(eloEstimate({ wins: 30, draws: 0, losses: 30 })?.elo).toBe(0);
  });
});

describe('sequential probability ratio test', () => {
  const options = { elo0: 0, elo1: 10, alpha: 0.05, beta: 0.05 };

  it('does not decide an empty or evenly matched record', () => {
    expect(sprt({ wins: 0, draws: 0, losses: 0 }, options).decision).toBe('continue');
    const even = sprt({ wins: 200, draws: 0, losses: 200 }, options);
    expect(Math.abs(even.llr)).toBeLessThan(1);
    expect(even.decision).toBe('continue');
  });

  it('accepts H1 for a clearly stronger engine and H0 for a clearly weaker one', () => {
    expect(sprt({ wins: 4_000, draws: 2_000, losses: 2_000 }, options).decision).toBe('accept-h1');
    expect(sprt({ wins: 2_000, draws: 2_000, losses: 4_000 }, options).decision).toBe('accept-h0');
  });

  it('keeps the log-likelihood ratio signed and the bounds ordered', () => {
    const result = sprt({ wins: 600, draws: 200, losses: 200 }, options);
    expect(result.llr).toBeGreaterThan(0);
    expect(result.lowerBound).toBeLessThan(0);
    expect(result.upperBound).toBeGreaterThan(0);
    expect(sprt({ wins: 200, draws: 200, losses: 600 }, options).llr).toBeLessThan(0);
  });

  it('rejects invalid hypotheses and error rates', () => {
    expect(() => sprt({ wins: 1, draws: 0, losses: 0 }, { ...options, elo0: 5, elo1: 5 })).toThrow(
      'elo0 < elo1',
    );
    expect(() => sprt({ wins: 1, draws: 0, losses: 0 }, { ...options, alpha: 0.6 })).toThrow(
      'error rates',
    );
  });
});
