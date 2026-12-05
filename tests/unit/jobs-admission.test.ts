import { afterEach, describe, expect, it, vi } from 'vitest';
import { JobManager } from '../../src/server/jobs';
import { EngineError } from '../../src/server/errors';
import { LIMITS, reviewTimeoutMs, matchTimeoutMs } from '../../src/shared/limits';
import type { ReviewResult } from '../../src/shared/types';

const pending = (signal: AbortSignal): Promise<ReviewResult> =>
  new Promise((_resolve, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });

afterEach(() => vi.useRealTimers());

describe('review deadlines', () => {
  it('gives the longest allowed review enough time for every position', () => {
    // Each position is searched for a fixed 1.5 s; a maximum-length game has one
    // more position than half-moves. The deadline must cover that worst case.
    const positions = LIMITS.reviewPlies + 1;
    expect(reviewTimeoutMs(positions)).toBeGreaterThan(positions * 1_500);
    expect(reviewTimeoutMs(positions)).toBeGreaterThan(LIMITS.jobTimeoutMs);
  });

  it('fails a review only when its own deadline passes', async () => {
    vi.useFakeTimers();
    const jobs = new JobManager();
    const job = jobs.create('review', pending, reviewTimeoutMs(201));
    await vi.advanceTimersByTimeAsync(LIMITS.jobTimeoutMs + 1);
    expect(jobs.get(job.id).status).toBe('running');
    await vi.advanceTimersByTimeAsync(reviewTimeoutMs(201));
    expect(jobs.get(job.id).status).toBe('failed');
    await jobs.close();
  });

  it('scales match deadlines from their engine-time budget', () => {
    expect(matchTimeoutMs(60_000)).toBe(120_000);
  });
});

describe('exclusive engine work', () => {
  it('counts an option probe against the two engine slots', async () => {
    const jobs = new JobManager();
    const held = jobs.create('analysis', pending);
    const probe = jobs.exclusive((signal) => pending(signal) as Promise<unknown>);
    expect(() => jobs.create('review', pending)).toThrow('Both engine slots');
    await jobs.cancel(held.id);
    await jobs.close();
    await expect(probe).rejects.toThrow();
  });

  it('refuses a probe while a benchmark is running and vice versa', async () => {
    const jobs = new JobManager();
    const benchmark = jobs.create('benchmark', pending);
    await expect(jobs.exclusive(async () => 'x')).rejects.toThrow('Benchmarks run in isolation');
    await jobs.cancel(benchmark.id);
    const probe = jobs.exclusive((signal) => pending(signal) as Promise<unknown>);
    expect(() => jobs.create('benchmark', pending)).toThrow('Benchmarks run in isolation');
    await jobs.close();
    await expect(probe).rejects.toThrow();
  });

  it('returns the task value and propagates its own errors unchanged', async () => {
    const jobs = new JobManager();
    await expect(jobs.exclusive(async () => 42)).resolves.toBe(42);
    await expect(
      jobs.exclusive(async () => {
        throw new EngineError('probe failed');
      }),
    ).rejects.toThrow('probe failed');
    await jobs.close();
  });
});
