import { afterEach, describe, expect, it, vi } from 'vitest';

// Minimal hook runtime: effects run immediately and state setters are no-ops. The
// test only exercises the worker lifecycle, not rendering.
vi.mock('react', () => ({
  useState: (initial: unknown) => [
    typeof initial === 'function' ? (initial as () => unknown)() : initial,
    () => undefined,
  ],
  useRef: (value: unknown) => ({ current: value }),
  useCallback: (fn: unknown) => fn,
  useEffect: (effect: () => void) => {
    effect();
  },
}));

type Listener = (event: unknown) => void;
class FakeWorker {
  static instances: FakeWorker[] = [];
  private listeners = new Map<string, Listener[]>();
  terminated = false;
  posted: unknown[] = [];
  constructor() {
    FakeWorker.instances.push(this);
  }
  addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  postMessage(message: unknown) {
    this.posted.push(message);
  }
  terminate() {
    this.terminated = true;
  }
  emit(type: string, event: unknown) {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWorker.instances = [];
  vi.resetModules();
});

describe('offline engine worker recovery', () => {
  it('replaces a failed worker and disables offline analysis only after repeated failures', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { useOfflineJob, isOfflineEngineAvailable } =
      await import('../../src/client/offlineEngine');
    const job = useOfflineJob();
    const request = {
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      depth: 4,
      multiPv: 1,
    };

    const first = job.run(request);
    expect(FakeWorker.instances).toHaveLength(1);
    FakeWorker.instances[0]!.emit('error', new Event('error'));
    await expect(first).resolves.toBeUndefined();
    expect(FakeWorker.instances[0]!.terminated).toBe(true);
    expect(isOfflineEngineAvailable()).toBe(true);

    // A single transient failure does not block the next search: a new worker starts.
    void job.run(request);
    expect(FakeWorker.instances).toHaveLength(2);
    FakeWorker.instances[1]!.emit('error', new Event('error'));
    void job.run(request);
    FakeWorker.instances[2]!.emit('error', new Event('error'));
    expect(isOfflineEngineAvailable()).toBe(false);
  });
});
