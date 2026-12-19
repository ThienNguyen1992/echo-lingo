import { readFileSync, writeFileSync } from 'node:fs';

import { GATEWAY, connect, registerLearner, startSession } from './corrections-stack.mjs';
import { replaceSection } from './eval-corrections-lib.mjs';
import {
  CACHED_LIMIT_MS,
  FRESH_LIMIT_MS,
  countRepeats,
  judgeSc005,
  judgeSc006,
  measureUsageDelta,
  renderSection,
  summariseTries,
} from './measure-images-lib.mjs';

const MEDIA_URL = process.env.MEDIA_SVC_URL ?? 'http://localhost:4003';
const TRIES = Number(process.env.TRIES ?? 10);
const DELAY_MS = Number(process.env.TURN_DELAY_MS ?? 0);
const OUT = process.env.OUT ?? 'docs/metrics.md';
const SHOULD_WRITE = process.env.WRITE === '1';

const THEMES = [
  'Tokyo night markets',
  'Mekong floating boats',
  'Paris iron tower',
  'Kyoto bamboo path',
  'Hanoi street noodles',
  'Lisbon yellow trams',
  'Iceland northern sky',
  'Venice quiet canals',
  'Seoul cozy bakeries',
  'Oaxaca colorful ceramic',
];

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

/** Sends one turn and records latency until `reply:images` (or failure) plus returned card ids. */
function sendImageTurn(socket, sessionId, text, timeoutMs = 20_000) {
  return new Promise((resolve) => {
    const start = performance.now();
    let imagesMs = null;
    let cardIds = [];
    const timer = setTimeout(() => {
      cleanup();
      resolve({ ok: false, cards: cardIds.length, imagesMs, cardIds });
    }, timeoutMs);
    const onImages = (payload) => {
      if (payload?.sessionId !== sessionId) return;
      const cards = payload.cards ?? [];
      if (cards.length > 0 && imagesMs === null) {
        imagesMs = performance.now() - start;
        cardIds = cards.map((card) => `${card.provider ?? 'stock'}:${card.id}`);
      }
    };
    const onDone = (payload) => {
      if (payload?.sessionId !== sessionId) return;
      cleanup();
      resolve({ ok: true, cards: cardIds.length, imagesMs, cardIds });
    };
    const onErr = (payload) => {
      if (payload?.sessionId && payload.sessionId !== sessionId) return;
      cleanup();
      resolve({ ok: false, cards: cardIds.length, imagesMs, cardIds });
    };
    function cleanup() {
      clearTimeout(timer);
      socket.off('reply:images', onImages);
      socket.off('reply:done', onDone);
      socket.off('reply:error', onErr);
      socket.off('error', onErr);
    }
    socket.on('reply:images', onImages);
    socket.on('reply:done', onDone);
    socket.on('reply:error', onErr);
    socket.on('error', onErr);
    socket.emit('turn:text', { sessionId, text, voice: false });
  });
}

async function runSeries(token, prompts) {
  const results = [];
  for (const prompt of prompts) {
    const session = await startSession(token);
    const socket = await connect(token, session.id);
    try {
      results.push(await sendImageTurn(socket, session.id, prompt));
    } finally {
      socket.disconnect();
    }
    await sleep(DELAY_MS);
  }
  return results;
}

async function measureAnotherRepeats(token, subject) {
  const session = await startSession(token);
  const socket = await connect(token, session.id);
  const ids = [];
  try {
    const first = await sendImageTurn(socket, session.id, `Can you show me a photo of ${subject}?`);
    ids.push(...first.cardIds);
    const second = await sendImageTurn(socket, session.id, 'Show me another picture please.');
    ids.push(...second.cardIds);
  } finally {
    socket.disconnect();
  }
  return ids;
}

async function main() {
  const { token } = await registerLearner({ prefix: 'measure-img' });
  const freshPrompts = Array.from({ length: TRIES }, (_, i) => {
    const theme = THEMES[i % THEMES.length];
    return `Can you show me a photo of ${theme}?`;
  });
  const freshRun = await measureUsageDelta(MEDIA_URL, () => runSeries(token, freshPrompts));
  const repeatPrompt = `Can you show me a photo of ${THEMES[0]}?`;
  const cachedPrompts = Array.from({ length: TRIES }, () => repeatPrompt);
  const cachedRun = await measureUsageDelta(MEDIA_URL, () => runSeries(token, cachedPrompts));
  const anotherIds = await measureAnotherRepeats(token, THEMES[0]);

  const fresh = summariseTries(freshRun.result, FRESH_LIMIT_MS);
  const cached = summariseTries(cachedRun.result, CACHED_LIMIT_MS);
  const repeats = countRepeats([anotherIds]);
  const sc005 = judgeSc005(fresh, cached);
  const sc006 = judgeSc006({
    cachedTries: cached.tries,
    deltaSearches: cachedRun.deltaSearches,
    repeats,
  });

  const section = renderSection({
    date: new Date().toISOString().slice(0, 10),
    model: process.env.MODEL_LABEL ?? GATEWAY,
    fresh,
    cached,
    deltaSearches: cachedRun.deltaSearches,
    deltaCacheHits: cachedRun.deltaCacheHits,
    repeats,
    sc005,
    sc006,
  });
  console.log(section);
  if (SHOULD_WRITE) {
    const current = readFileSync(OUT, 'utf8');
    writeFileSync(OUT, replaceSection(current, section), 'utf8');
  }
  process.exitCode = sc005 && sc006 ? 0 : 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
