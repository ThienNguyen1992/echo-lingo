#!/usr/bin/env node
// `npm start` of the web client: runs the Next server and rewrites its output as JSON log lines
// (scripts/log-line.mjs). Signals are passed on so Docker stops the server cleanly.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

import { toLogRecord } from './log-line.mjs';

// The Docker image holds Next's standalone server (next.config.ts); elsewhere `next start` runs.
const server = fileURLToPath(new URL('../server.js', import.meta.url));
let args = [server];
if (existsSync(server)) {
  // server.js does not load next.config.ts, so the check of the settings (FR-010) happens here.
  try {
    (await import('../env.config.ts')).validateWebEnv();
  } catch (error) {
    process.stderr.write(`${JSON.stringify(toLogRecord(error.message, 'stderr'))}\n`);
    process.exit(1);
  }
} else {
  const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next');
  args = [nextBin, 'start', '--port', process.env.PORT || '3000'];
}

const child = spawn(process.execPath, args, {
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
