#!/usr/bin/env node
// T100 (feature 004): measures the voice conversation on the running stack.
//   SC-001  release of the speak button → first sound of the reply (≤ 3 s in 9 of 10 turns)
//   SC-002  release of the speak button → the learner's words shown (≤ 2 s in 9 of 10 turns)
//   SC-005  20 clearly spoken sentences → share of reference words recognised (≥ 90 %)
//   SC-006  10 silence/noise clips → 100 % "please repeat"; ≤ 1 of the 20 sentences wrongly repeated
// Two parts:
//   1. Browser (Playwright, Chrome's fake microphone): TURNS spoken turns through the real web
//      screen. The page is instrumented: the time of the button release, of the learner bubble and of
//      the first AudioBufferSourceNode.start(). MIC_WAV=<file.wav> feeds a recording as the
//      microphone; without it Chrome plays its built-in beep (fine for the fake recogniser, useless
//      for a real one: give a real recording of a sentence).
//   2. Gateway (Socket.IO): the 20 sentences (read aloud by the stack's own text-to-speech, so the
//      speaker is a synthetic voice, not a person) and 10 silence/noise clips are sent as turn:audio
//      and the transcripts are compared with the reference text.
// Stage timings from the service logs (`turn timings sttMs=… firstTokenMs=… firstAudioMs=…`) are added
// when SERVICE_LOGS_CMD prints them, e.g.
//   SERVICE_LOGS_CMD='wsl -d Ubuntu -e docker logs --since 10m echo-lingo-conversation-svc-1'
// Needs the whole stack (web on WEB_URL, gateway on GATEWAY_URL). Prints a JSON report (also to
// OUT=<file>); the figures go into docs/metrics.md.
/* global window, document, AudioBufferSourceNode -- these run inside the page (Playwright evaluate) */
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

import { chromium } from 'playwright';
import { io } from 'socket.io-client';

import { deleteAtExit } from './test-accounts.mjs';

const WEB = process.env.WEB_URL ?? 'http://localhost:3000';
const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:4000';
const TURNS = Number(process.env.TURNS ?? 10);
const MIC_WAV = process.env.MIC_WAV;
const OUT = process.env.OUT;
const RECOGNISING_LABEL = 'Đang nhận dạng giọng nói…'; // apps/web/src/lib/voice/mic-errors.ts
const HOLD_MS = Number(process.env.HOLD_MS ?? 2500); // how long the button is held (the length of MIC_WAV)

const SENTENCES = [
  'I usually wake up at seven and drink a cup of tea.',
  'My brother works in a small office near the river.',
  'Yesterday we walked to the market and bought some fresh fruit.',
  'She is learning to play the guitar on weekends.',
  'The weather was cold, so I wore a warm jacket.',
  'We are planning a trip to the mountains next month.',
  'I would like to practise speaking English every day.',
  'He missed the bus and arrived late to school.',
  'Can you tell me how to get to the train station?',
  'My favourite food is noodle soup with beef.',
  'They watched an interesting film about space last night.',
  'I have lived in this city for about five years.',
  'The teacher asked us to read the story aloud.',
  'It is difficult to find a quiet place to study.',
  'She always drinks a glass of water before breakfast.',
  'We had dinner with my grandparents on Sunday.',
  'He wants to buy a new phone because the old one is slow.',
  'I am going to cook rice and vegetables tonight.',
  'The children are playing football in the park.',
  'Please speak a little more slowly so I can understand.',
];

const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length
    ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]
    : null;
};

async function api(method, path, token, body) {
  const res = await fetch(new URL(path, GATEWAY), {
    method,
    headers: {
      origin: WEB,
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: res.status,
    json: await res
      .clone()
      .json()
      .catch(() => undefined),
    res,
  };
}

/** Words of a text, lower case, without punctuation. */
const words = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z' ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

/** Reference words found in the recognised text (each recognised word is used once). */
function matchedWords(reference, heard) {
  const pool = words(heard);
  let hits = 0;
  for (const word of words(reference)) {
    const at = pool.indexOf(word);
    if (at >= 0) {
      hits += 1;
      pool.splice(at, 1);
    }
  }
  return hits;
}

function wavSilenceOrNoise(noise) {
  const rate = 16_000;
  const samples = Buffer.alloc(rate * 2 * 2); // two seconds
  if (noise) {
    for (let i = 0; i < rate * 2; i++)
      samples.writeInt16LE(Math.round((Math.random() - 0.5) * 1200), i * 2);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + samples.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(samples.length, 40);
  return Buffer.concat([head, samples]);
}

async function signUp(label) {
  const email = `measure-${label}-${randomUUID()}@example.com`;
  const password = 'measure-password-123';
  const reg = await api('POST', '/api/auth/register', undefined, { email, password });
  const token = reg.json?.accessToken;
  deleteAtExit({ email, password, token });
  // Onboarding done, so the web app goes straight to the learner's screens.
  await api('PATCH', '/api/users/me', token, { cefrLevel: 'B1', goals: ['everyday_conversation'] });
  return { email, password, token };
}

// ---- 1. Browser turns (SC-001, SC-002) --------------------------------------------------------
async function browserTurns() {
  const learner = await signUp('web');
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  if (MIC_WAV) args.push(`--use-file-for-fake-audio-capture=${MIC_WAV}`);
  const browser = await chromium.launch({ args });
  const page = await (await browser.newContext({ permissions: ['microphone'] })).newPage();
  await page.addInitScript(() => {
    window.__firstSound = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) {
      window.__firstSound.push(performance.now());
      return start.apply(this, a);
    };
  });
  await page.goto(`${WEB}/login`);
  await page.getByLabel('Email').fill(learner.email);
  await page.getByLabel('Mật khẩu').fill(learner.password);
  await page.getByRole('button', { name: /Đăng nhập/ }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  await page.goto(`${WEB}/talk`);
  await page.getByRole('button', { name: 'Bắt đầu' }).first().click();
  await page.waitForURL(/\/talk\/.+/);
  await page.getByRole('button', { name: 'Giữ để nói' }).waitFor();

  const turns = [];
  for (let i = 0; i < TURNS; i++) {
    // The previous reply must be over (no sound, nothing being written) before this turn starts.
    await page.waitForTimeout(1000);
    await page.getByLabel('Tin nhắn của bạn').waitFor({ state: 'visible' });
    await page.waitForFunction(() => !document.querySelector('[data-speaking="true"]'), undefined, {
      timeout: 60_000,
    });
    await page.waitForTimeout(1500);
    const before = await page.locator('[data-author="learner"]').count();
    const box = await page.getByRole('button', { name: 'Giữ để nói' }).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(HOLD_MS);
    const releasedAt = await page.evaluate(() => performance.now());
    await page.mouse.up();
    // The learner's words: a new learner bubble that is not the "recognising…" placeholder.
    const bubble = await page
      .waitForFunction(
        ([n, placeholder, after]) => {
          const bubbles = [...document.querySelectorAll('[data-author="learner"]')];
          const last = bubbles[bubbles.length - 1];
          return bubbles.length > n &&
            !last.textContent.includes(placeholder) &&
            performance.now() >= after
            ? performance.now()
            : false;
        },
        [before, RECOGNISING_LABEL, releasedAt],
        { polling: 'raf', timeout: 20_000 },
      )
      .then((h) => h.jsonValue())
      .catch(() => null);
    // The first sound that starts after the release.
    const sound = await page
      .waitForFunction(
        (after) => window.__firstSound.find((t) => t >= after) ?? false,
        releasedAt,
        {
          polling: 'raf',
          timeout: 30_000,
        },
      )
      .then((h) => h.jsonValue())
      .catch(() => null);
    turns.push({
      transcriptMs: bubble === null ? null : Math.round(bubble - releasedAt),
      firstSoundMs: sound === null ? null : Math.round(sound - releasedAt),
    });
  }
  await browser.close();
  return turns;
}

// ---- 2. Gateway clips (SC-005, SC-006) --------------------------------------------------------
function once(socket, event, ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), ms);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

/** Sends one clip and answers what came back: a transcript, a repeat request, or nothing. */
async function sendClip(socket, sessionId, audio, mime) {
  const transcript = once(socket, 'turn:transcript', 20_000);
  const repeat = once(socket, 'turn:repeat', 20_000);
  socket.emit('turn:audio', { sessionId, audio, mime, voice: false });
  const first = await Promise.race([
    transcript.then((t) => t && { kind: 'transcript', text: t.text }),
    repeat.then((r) => r && { kind: 'repeat' }),
  ]);
  if (first?.kind === 'transcript') await once(socket, 'reply:done', 30_000); // keep turns apart
  return first ?? { kind: 'none' };
}

async function clips() {
  const learner = await signUp('clips');
  const session = await api('POST', '/api/sessions', learner.token, { mode: 'free' });
  const sessionId = session.json?.id;
  const socket = io(`${GATEWAY}/conversation`, {
    auth: { token: learner.token },
    transports: ['websocket'],
  });
  await once(socket, 'connect', 10_000);
  await socket.emitWithAck('session:join', { sessionId });

  const spoken = [];
  for (const sentence of SENTENCES) {
    const tts = await api('POST', '/api/speech/tts', learner.token, {
      text: sentence,
      voice: 'af_heart',
      speed: 'normal',
    });
    const ogg = Buffer.from(await tts.res.arrayBuffer());
    const answer = await sendClip(socket, sessionId, ogg, 'audio/ogg');
    const heard = answer.kind === 'transcript' ? answer.text : '';
    const total = words(sentence).length;
    spoken.push({
      sentence,
      heard,
      repeated: answer.kind === 'repeat',
      hits: matchedWords(sentence, heard),
      total,
    });
  }
  const quiet = [];
  for (let i = 0; i < 10; i++) {
    const answer = await sendClip(socket, sessionId, wavSilenceOrNoise(i % 2 === 1), 'audio/wav');
    quiet.push({
      kind: i % 2 === 1 ? 'noise' : 'silence',
      answer: answer.kind,
      heard: answer.text ?? '',
    });
  }
  socket.disconnect();
  return { spoken, quiet };
}

// ---- Report ------------------------------------------------------------------------------------
const turns = await browserTurns();
const { spoken, quiet } = await clips();

const within = (values, limit) => values.filter((v) => v !== null && v <= limit).length;
const transcriptMs = turns.map((t) => t.transcriptMs);
const firstSoundMs = turns.map((t) => t.firstSoundMs);
const hits = spoken.reduce((n, s) => n + s.hits, 0);
const total = spoken.reduce((n, s) => n + s.total, 0);

let stages = [];
if (process.env.SERVICE_LOGS_CMD) {
  try {
    const logs = execSync(process.env.SERVICE_LOGS_CMD, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    stages = [...logs.matchAll(/turn timings (.+)/g)].map((m) =>
      Object.fromEntries([...m[1].matchAll(/(\w+)=(\d+)/g)].map(([, k, v]) => [k, Number(v)])),
    );
  } catch (error) {
    console.error('could not read the service logs:', error.message);
  }
}

const report = {
  sc001: {
    turns: turns.length,
    within3s: within(firstSoundMs, 3000),
    median: percentile(
      firstSoundMs.filter((v) => v !== null),
      0.5,
    ),
    p90: percentile(
      firstSoundMs.filter((v) => v !== null),
      0.9,
    ),
    values: firstSoundMs,
  },
  sc002: {
    turns: turns.length,
    within2s: within(transcriptMs, 2000),
    median: percentile(
      transcriptMs.filter((v) => v !== null),
      0.5,
    ),
    p90: percentile(
      transcriptMs.filter((v) => v !== null),
      0.9,
    ),
    values: transcriptMs,
  },
  sc005: {
    sentences: spoken.length,
    wordsCorrect: hits,
    wordsTotal: total,
    percent: total ? Math.round((1000 * hits) / total) / 10 : null,
  },
  sc006: {
    quietClips: quiet.length,
    quietRepeated: quiet.filter((q) => q.answer === 'repeat').length,
    quietAnswered: quiet.filter((q) => q.answer === 'transcript').length,
    sentencesWronglyRepeated: spoken.filter((s) => s.repeated).length,
  },
  stages: {
    turns: stages.length,
    median: Object.fromEntries(
      ['sttMs', 'firstTokenMs', 'firstAudioMs'].map((k) => [
        k,
        percentile(stages.map((s) => s[k]).filter(Number.isFinite), 0.5),
      ]),
    ),
  },
  micWav: MIC_WAV ?? 'chrome beep',
  sentences: spoken,
  quiet,
};
const json = JSON.stringify(report, null, 2);
if (OUT) writeFileSync(OUT, json);
console.log(json);
