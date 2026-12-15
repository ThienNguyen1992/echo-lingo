#!/usr/bin/env node
// T088 (feature 008, SC-002): how long scoring takes and how much memory the service uses, over a
// folder of recordings. Run the service first (`ASSESSOR_ENGINE=openpronounce`, the real engine),
// then from the repository root:
//
//   node scripts/measure-pronunciation.mjs --clips <folder> [--url http://localhost:8002] [--pid <service pid>]
//
// Each clip is named `<sentenceId>.<ext>` or `<sentenceId>__<note>.<ext>`; the sentence id decides
// what the service scores it against. The recordings stay where they are (outside the repository)
// and are only read. `--pid` is the process that holds the models (on Windows the python.exe child
// of uvicorn, not the launcher); its peak memory is reported.
// It talks to the service directly with a throw-away learner id, so no real progress is touched
// (user-svc skips an attempt of a learner that does not exist).
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import {
  gigabytes,
  parseClipName,
  rowOf,
  seconds,
  summariseRows,
} from './measure-pronunciation-lib.mjs';

/** Peak resident memory of a process in bytes, or null when it cannot be read here. */
export function peakMemory(pid) {
  try {
    if (process.platform === 'linux') {
      const status = readFileSync(`/proc/${pid}/status`, 'utf8');
      const kb = /VmHWM:\s+(\d+) kB/.exec(status)?.[1];
      return kb ? Number(kb) * 1024 : null;
    }
    if (process.platform === 'win32') {
      const out = execFileSync(
        'powershell',
        ['-NoProfile', '-Command', `(Get-Process -Id ${Number(pid)}).PeakWorkingSet64`],
        { encoding: 'utf8' },
      );
      return Number(out.trim()) || null;
    }
    const rss = execFileSync('ps', ['-o', 'rss=', '-p', String(Number(pid))], { encoding: 'utf8' });
    return Number(rss.trim()) * 1024 || null;
  } catch {
    return null;
  }
}

async function score(url, userId, clip, bytes) {
  const form = new FormData();
  form.append('audio', new Blob([bytes], { type: clip.type }), 'clip');
  form.append('sentenceId', clip.sentenceId);
  const started = performance.now();
  try {
    const res = await fetch(new URL('/assess', url), {
      method: 'POST',
      headers: { 'x-user-id': userId },
      body: form,
    });
    const wallMs = Math.round(performance.now() - started);
    return { wallMs, answer: res.ok ? await res.json() : null, status: res.status };
  } catch {
    return { wallMs: Math.round(performance.now() - started), answer: null, status: 0 };
  }
}

function print(rows, summary, peak) {
  console.log(
    'file'.padEnd(46),
    'quality'.padEnd(9),
    'score',
    'decode',
    'assess',
    'model ',
    'total',
  );
  for (const row of rows) {
    console.log(
      row.file.padEnd(46),
      row.quality.padEnd(9),
      String(row.overall ?? '-').padStart(5),
      seconds(row.decodeMs).padStart(6),
      seconds(row.assessMs).padStart(6),
      seconds(row.referenceMs).padStart(6),
      seconds(row.wallMs).padStart(6),
    );
  }
  console.log('\nper call (min / median / p95 / max):');
  for (const [name, label] of [
    ['decodeMs', 'decode'],
    ['assessMs', 'assess'],
    ['referenceMs', 'model line'],
    ['wallMs', 'whole call'],
  ]) {
    const s = summary[name];
    if (s) {
      console.log(
        `  ${label.padEnd(11)}`,
        [s.min, s.median, s.p95, s.max].map(seconds).join(' / '),
      );
    }
  }
  console.log(`\n${rows.length} clips, ${summary.unusable} unusable, ${summary.failed} failed`);
  if (peak !== undefined) console.log(`peak memory of the service: ${gigabytes(peak)}`);
}

async function main() {
  const { values } = parseArgs({
    options: {
      clips: { type: 'string' },
      url: { type: 'string', default: process.env.PRONUNCIATION_URL ?? 'http://localhost:8002' },
      pid: { type: 'string' },
    },
  });
  if (!values.clips) {
    console.error(
      'usage: node scripts/measure-pronunciation.mjs --clips <folder> [--url ...] [--pid ...]',
    );
    process.exit(2);
  }
  const files = readdirSync(values.clips).sort();
  const userId = randomUUID();
  const rows = [];
  for (const file of files) {
    const clip = parseClipName(file);
    if (!clip) continue;
    const { wallMs, answer } = await score(
      values.url,
      userId,
      clip,
      readFileSync(join(values.clips, file)),
    );
    rows.push(rowOf(clip, file, wallMs, answer));
  }
  if (rows.length === 0) {
    console.error(`no clips named <sentenceId>[__note].<wav|webm|ogg|mp3|m4a> in ${values.clips}`);
    process.exit(2);
  }
  print(rows, summariseRows(rows), values.pid ? peakMemory(values.pid) : undefined);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
