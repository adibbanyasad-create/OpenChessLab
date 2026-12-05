import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_POSITION } from '../../src/shared/chess';
import type { BenchmarkResult } from '../../src/shared/types';

const KEY = 'ocl-benchmarks-v1';
const BACKUP = 'ocl-benchmarks-v1-unreadable';
const run: BenchmarkResult = {
  id: '00000000-0000-4000-8000-000000000001',
  createdAt: '2026-11-25T00:00:00.000Z',
  settings: { depth: 8, threads: 1, hash: 16, multiPv: 1 },
  environment: { platform: 'linux', arch: 'x64', cpus: 2, node: 'v22.23.1' },
  rows: [
    {
      engineId: 'fixture',
      engineName: 'Fixture',
      position: 'Start',
      fen: DEFAULT_POSITION,
      depth: 8,
      requestedDepth: 8,
      depthLimited: false,
      nodes: 1,
      nps: 1,
      engineTimeMs: 1,
      wallTimeMs: 1,
      score: { type: 'cp', value: 0 },
      bestMove: 'e2e4',
      effectiveOptions: {},
      warnings: [],
    },
  ],
};

let storage: Map<string, string>;
beforeEach(() => {
  vi.resetModules();
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('benchmark history with unreadable stored data', () => {
  it('keeps unreadable data under a backup key before the next save replaces it', async () => {
    storage.set(KEY, '{"version":2,"runs":[],"future":true}');
    const history = await import('../../src/client/benchmarkHistory');
    const state = history.readBenchmarkHistory();
    expect(state.unreadable).toBe(true);
    expect(state.persistent).toBe(false);
    history.saveBenchmarkRun(run);
    expect(storage.get(BACKUP)).toBe('{"version":2,"runs":[],"future":true}');
    expect(JSON.parse(storage.get(KEY)!).runs).toHaveLength(1);
  });

  it('never overwrites an existing backup', async () => {
    storage.set(KEY, 'corrupt-new');
    storage.set(BACKUP, 'corrupt-original');
    const history = await import('../../src/client/benchmarkHistory');
    history.readBenchmarkHistory();
    history.saveBenchmarkRun(run);
    expect(storage.get(BACKUP)).toBe('corrupt-original');
  });

  it('does not claim unreadable data when nothing was stored', async () => {
    const history = await import('../../src/client/benchmarkHistory');
    expect(history.readBenchmarkHistory()).toEqual({ runs: [], persistent: true, warning: '' });
  });
});
