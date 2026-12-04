#!/usr/bin/env node
// `npm start` of the web client: runs `next start` and rewrites its output as JSON log lines
// (scripts/log-line.mjs). Signals are passed on so Docker stops the server cleanly.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import readline from 'node:readline';

import { toLogRecord } from './log-line.mjs';

const require = createRequire(import.meta.url);
const nextBin = require.resolve('next/dist/bin/next');
const port = process.env.PORT || '3000';

const child = spawn(process.execPath, [nextBin, 'start', '--port', port], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: process.env,
});

for (const [stream, target] of [
  ['stdout', process.stdout],
  ['stderr', process.stderr],
]) {
  readline.createInterface({ input: child[stream] }).on('line', (line) => {
    const record = toLogRecord(line, stream);
    if (record) target.write(`${JSON.stringify(record)}\n`);
  });
}

for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
