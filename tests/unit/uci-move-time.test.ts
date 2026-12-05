import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_POSITION } from '../../src/shared/chess';
import { LIMITS } from '../../src/shared/limits';
import { UciEngine } from '../../src/server/uci';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ocl-movetime-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

// The fixture answers the handshake but never searches, so each bestMove call is ended by an
// abort. The log records the exact `go` command that was sent.
async function sentGoCommands(moveTimeMs: number): Promise<string[]> {
  const log = join(dir, 'commands.log');
  const engine = new UciEngine({
    id: 'movetime-fixture',
    name: 'Move-time fixture',
    description: 'Protocol fixture, not a chess engine',
    kind: 'native',
    command: process.execPath,
    args: [resolve('tests/fixtures/uci-syzygy.mjs'), 'plain', log],
  });
  const controller = new AbortController();
  try {
    await engine.start({ depth: 4, threads: 1, hash: 16, multiPv: 1 }, controller.signal);
    const pending = engine.bestMove(DEFAULT_POSITION, controller.signal, moveTimeMs);
    setTimeout(() => controller.abort(), 200);
    await expect(pending).rejects.toThrow();
  } finally {
    await engine.close();
  }
  return (await readFile(log, 'utf8')).split('\n').filter((line) => line.startsWith('go '));
}

describe('bestMove move time is bounded at the point of use', () => {
  it('clamps an oversized move time to the configured maximum', async () => {
    expect(await sentGoCommands(10_000_000)).toEqual([`go movetime ${LIMITS.matchMoveTimeMaxMs}`]);
  });

  it('raises a zero or negative move time to one millisecond', async () => {
    expect(await sentGoCommands(0)).toEqual(['go movetime 1']);
  });

  it('rejects a non-numeric move time before anything is sent', async () => {
    const engine = new UciEngine({
      id: 'movetime-fixture',
      name: 'Move-time fixture',
      description: 'Protocol fixture, not a chess engine',
      kind: 'native',
      command: process.execPath,
      args: [resolve('tests/fixtures/uci-syzygy.mjs'), 'plain'],
    });
    const controller = new AbortController();
    try {
      await engine.start({ depth: 4, threads: 1, hash: 16, multiPv: 1 }, controller.signal);
      await expect(
        engine.bestMove(DEFAULT_POSITION, controller.signal, Number.NaN),
      ).rejects.toThrow('Move time must be a number.');
    } finally {
      await engine.close();
    }
  });
});

describe('the response timer is bounded at its sink', () => {
  it('refuses a non-finite or out-of-range timeout instead of arming the timer', async () => {
    const engine = new UciEngine({
      id: 'timer-fixture',
      name: 'Timer fixture',
      description: 'Protocol fixture, not a chess engine',
      kind: 'native',
      command: process.execPath,
      args: [resolve('tests/fixtures/uci-syzygy.mjs'), 'plain'],
    });
    const controller = new AbortController();
    try {
      await engine.start({ depth: 4, threads: 1, hash: 16, multiPv: 1 }, controller.signal);
      // setTimeout(NaN) would fire at once, so NaN must be refused, not armed.
      await expect(
        engine['waitFor'](() => false, 'noop', Number.NaN, controller.signal),
      ).rejects.toThrow('out of range');
      await expect(
        engine['waitFor'](() => false, 'noop', LIMITS.jobTimeoutMs + 1, controller.signal),
      ).rejects.toThrow('out of range');
      await expect(engine['waitFor'](() => false, 'noop', 0, controller.signal)).rejects.toThrow(
        'out of range',
      );
    } finally {
      await engine.close();
    }
  });
});
