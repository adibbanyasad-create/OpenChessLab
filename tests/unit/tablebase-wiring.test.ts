import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UciEngine } from '../../src/server/uci';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ocl-syzygy-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function engineWith(mode: string, log: string, tablebasePath?: string) {
  return new UciEngine({
    id: 'syzygy-fixture',
    name: 'Syzygy fixture',
    description: 'Protocol fixture, not a chess engine',
    kind: 'native',
    command: process.execPath,
    args: [resolve('tests/fixtures/uci-syzygy.mjs'), mode, log],
    tablebasePath,
  });
}

const request = { depth: 4, threads: 1, hash: 16, multiPv: 1 };

describe('Syzygy tablebase wiring', () => {
  it('sends the server-owned SyzygyPath to an engine that advertises it', async () => {
    const log = join(dir, 'commands.log');
    const engine = engineWith('syzygy', log, '/srv/tablebases');
    try {
      await engine.start(request, new AbortController().signal);
    } finally {
      await engine.close();
    }
    const commands = (await readFile(log, 'utf8')).split('\n');
    expect(commands).toContain('setoption name SyzygyPath value /srv/tablebases');
  });

  it('does not send SyzygyPath when no tablebase directory is configured', async () => {
    const log = join(dir, 'commands.log');
    const engine = engineWith('syzygy', log);
    try {
      await engine.start(request, new AbortController().signal);
    } finally {
      await engine.close();
    }
    const commands = (await readFile(log, 'utf8')).split('\n');
    expect(commands.some((line) => line.includes('SyzygyPath'))).toBe(false);
  });

  it('warns instead of silently ignoring an engine without tablebase support', async () => {
    const log = join(dir, 'commands.log');
    const engine = engineWith('plain', log, '/srv/tablebases');
    try {
      await engine.start(request, new AbortController().signal);
    } finally {
      await engine.close();
    }
    const commands = (await readFile(log, 'utf8')).split('\n');
    expect(commands.some((line) => line.includes('SyzygyPath'))).toBe(false);
    expect(engine['warnings'].join(' ')).toContain('does not advertise SyzygyPath');
  });
});
