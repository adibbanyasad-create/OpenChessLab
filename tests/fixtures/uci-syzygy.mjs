// Protocol fixture for tablebase wiring. Advertises SyzygyPath only when the mode is "syzygy",
// and appends every received command to the log file given as argv[3]. Not a chess engine.
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const mode = process.argv[2] ?? 'syzygy';
const logPath = process.argv[3];
const input = createInterface({ input: process.stdin });

input.on('line', (command) => {
  if (logPath) appendFileSync(logPath, `${command}\n`);
  if (command === 'uci') {
    process.stdout.write('id name Syzygy fixture\n');
    process.stdout.write('option name Threads type spin default 1 min 1 max 2\n');
    process.stdout.write('option name Hash type spin default 16 min 1 max 256\n');
    process.stdout.write('option name MultiPV type spin default 1 min 1 max 5\n');
    if (mode === 'syzygy') {
      process.stdout.write('option name SyzygyPath type string default <empty>\n');
    }
    process.stdout.write('uciok\n');
  } else if (command === 'isready') {
    process.stdout.write('readyok\n');
  } else if (command === 'quit') {
    process.exit(0);
  }
});
