import { randomUUID } from 'node:crypto';
import { LIMITS } from '../shared/limits.js';
import type { Job, JobKind, JobProgress, JobResult } from '../shared/types.js';
import { AppError, EngineError } from './errors.js';

type Task = (
  signal: AbortSignal,
  progress: (progress: JobProgress) => void,
  id: string,
) => Promise<JobResult>;

// Short internal engine work (for example, option discovery) shares the same
// admission rules as jobs but is not exposed as a job record.
type ActiveKind = JobKind | 'probe';

interface ActiveEntry {
  controller: AbortController;
  kind: ActiveKind;
  done: Promise<void>;
}

export class JobManager {
  private jobs = new Map<string, Job>();
  private active = new Map<string, ActiveEntry>();

  constructor(private readonly reportError: (error: unknown) => void = () => undefined) {}

  private prune(forAdmission = false): void {
    for (const [id, job] of this.jobs) {
      if (
        !this.active.has(id) &&
        job.finishedAt &&
        Date.now() - Date.parse(job.finishedAt) > LIMITS.jobTtlMs
      )
        this.jobs.delete(id);
    }
    while (this.jobs.size > LIMITS.maxJobs - (forAdmission ? 1 : 0)) {
      const oldest = [...this.jobs.keys()].find((id) => !this.active.has(id));
      if (!oldest) break;
      this.jobs.delete(oldest);
    }
  }

  /** Enforces the two-slot limit and benchmark isolation in both directions. */
  private admit(kind: ActiveKind): void {
    this.prune(true);
    if (this.active.size >= 2)
      throw new AppError(
        429,
        'Both engine slots are busy. Stop a running job or try again shortly.',
      );
    const benchmarkRunning = [...this.active.values()].some((entry) => entry.kind === 'benchmark');
    if ((kind === 'benchmark' && this.active.size > 0) || benchmarkRunning) {
      throw new AppError(
        409,
        'Benchmarks run in isolation. Wait for the current engine job to finish.',
      );
    }
  }

  /**
   * Registers cancellable work with a hard deadline. The body must never throw:
   * it records its own outcome, and the deadline only aborts the signal.
   */
  private track(
    id: string,
    kind: ActiveKind,
    timeoutMs: number,
    body: (signal: AbortSignal, timedOut: () => boolean) => Promise<void>,
  ): void {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(
        new EngineError(`Job exceeded its ${Math.round(timeoutMs / 1000)}-second safety limit.`),
      );
    }, timeoutMs);
    const done = Promise.resolve()
      .then(() => body(controller.signal, () => timedOut))
      .finally(() => {
        clearTimeout(timer);
        this.active.delete(id);
      });
    this.active.set(id, { controller, kind, done });
  }

  create(kind: JobKind, task: Task, timeoutMs: number = LIMITS.jobTimeoutMs): Job {
    this.admit(kind);
    const job: Job = {
      id: randomUUID(),
      kind,
      status: 'running',
      createdAt: new Date().toISOString(),
      progress: { completed: 0, total: 1, message: 'Starting engine...' },
    };
    this.jobs.set(job.id, job);
    this.track(job.id, kind, timeoutMs, async (signal, timedOut) => {
      try {
        const result = await task(
          signal,
          (progress) => {
            if (job.status === 'running') job.progress = progress;
          },
          job.id,
        );
        signal.throwIfAborted();
        job.result = result;
        job.status = 'completed';
        job.progress = { ...job.progress, completed: job.progress.total, message: 'Complete' };
      } catch (error) {
        if (signal.aborted && !timedOut()) job.status = 'cancelled';
        else {
          job.status = 'failed';
          job.error =
            error instanceof EngineError || error instanceof AppError
              ? error.message
              : 'The engine job failed. Check the server logs.';
          this.reportError(error);
        }
      } finally {
        job.finishedAt = new Date().toISOString();
      }
    });
    return job;
  }

  /**
   * Runs short engine work under the same admission rules as jobs. Errors from
   * the task propagate unchanged; admission failures are AppErrors thrown here.
   */
  async exclusive<T>(
    task: (signal: AbortSignal) => Promise<T>,
    timeoutMs = LIMITS.probeTimeoutMs,
  ): Promise<T> {
    this.admit('probe');
    const id = randomUUID();
    const box: { outcome?: { ok: true; value: T } | { ok: false; error: unknown } } = {};
    this.track(id, 'probe', timeoutMs, async (signal) => {
      try {
        box.outcome = { ok: true, value: await task(signal) };
      } catch (error) {
        box.outcome = { ok: false, error };
      }
    });
    await this.active.get(id)?.done;
    const outcome = box.outcome;
    if (!outcome) throw new EngineError('Engine work ended without a result.');
    if (!outcome.ok) throw outcome.error;
    return outcome.value;
  }

  get(id: string): Job {
    this.prune();
    const job = this.jobs.get(id);
    if (!job)
      throw new AppError(
        404,
        'Job not found. Finished jobs expire after 30 minutes or server restart.',
      );
    return job;
  }

  async cancel(id: string): Promise<Job> {
    const job = this.get(id);
    const active = this.active.get(id);
    if (active) {
      job.status = 'cancelled';
      active.controller.abort(new EngineError('Search cancelled.'));
      await active.done;
    }
    return job;
  }

  async close(): Promise<void> {
    for (const { controller } of this.active.values())
      controller.abort(new EngineError('Server is shutting down.'));
    await Promise.all([...this.active.values()].map(({ done }) => done));
  }
}
