// T042/T053: a stand-in for the gateway's Socket.IO namespace `/conversation` in the Playwright
// smoke tests (the REST routes are mocked with page.route). Any token is accepted, every
// session can be joined, and each learner message gets a short scripted reply in pieces.
// "long story" → a slow reply that `turn:cancel` stops; "trigger:blocked" → LLM_BLOCKED;
// "trigger:sad" → a comforting reply (the partner looks concerned);
// `turn:audio` → `turn:transcript` (MOCK_TRANSCRIPT) then the same scripted reply (feature 004);
// `voice !== false` adds `reply:sentence` / `reply:audio` (a silent WAV clip of 0.7 s per sentence,
// feature 004 T056); a message containing "trigger:no-audio" gets `audioBase64: null` for its
// second sentence; sessions in ROOM_SESSIONS send turn events to every tab of the session;
// `GET /__repeat?session=ID&count=N` → the next N recordings of that session are "not understood":
// `turn:repeat` (a spoken clip, `attempts` counting up) instead of a transcript and a reply;
// `GET /__mode?session=ID&mode=fluency_first` → that session sends no correction cards (feature 012);
// `session:end` → `session:ended` (42 s, 1 turn); `GET /__drop?session=ID&ms=N` → cuts that
// session's sockets and refuses its joins for N ms (a lost network, T077);
// sessions whose id starts with 9c0 are guided (feature 009): `mc:state` on join and after every reply, the
// stages of the plan move as on the server, `mc:advance` skips the warm-up or asks for the host's turn;
// `GET /__plan?session=ID&role=tutor&length=5&endsInSec=N&skipped=1&skewSec=30` sets the plan before the page opens;
// `&clipMs=8000` makes each sentence of a reply to a text last that long.
//   node e2e/support/mock-conversation-gateway.mjs   (port 3101)
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

import { Server } from 'socket.io';

const PORT = Number(process.env.MOCK_GATEWAY_PORT ?? 3101);
export const MOCK_REPLY = 'Nice to meet you! What do you like to do on weekends?';
export const MOCK_TRANSCRIPT = 'Hello Sam, I would like to practise speaking.';
const MOCK_SAD_REPLY = "I'm so sorry to hear that. Do you want to talk about it?";
export const MOCK_REPEAT = "Sorry, I didn't catch that. Could you say it again?";
export const MOCK_CLOSER =
  "I'm having trouble hearing you. Try moving closer to the microphone, or type your message instead.";
export const MOCK_LONG_REPLY =
  'Once upon a time, a young traveller arrived in a small town by the sea. ' +
  'Every morning she walked to the market and talked to the fishermen. What would you do next?';

/** Sessions whose turn events go to the whole room (two tabs on one conversation, T044). */
const ROOM_SESSIONS = new Set(['a1000000-0000-4000-8000-0000000000f1']);

/** A silent mono 8 kHz 16-bit WAV of `ms` milliseconds, as base64: a clip every browser decodes. */
export function silentWav(ms = 700) {
  const samples = Math.round((8000 * ms) / 1000);
  const data = samples * 2;
  const buffer = Buffer.alloc(44 + data);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + data, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(16000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(data, 40);
  return buffer.toString('base64');
}
const CLIP = silentWav();

/** A 220 Hz sine-wave WAV clip so Web Audio AnalyserNode reads real loudness for avatar lip sync. */
export function toneWav(ms = 900, freq = 220, amplitude = 0.5) {
  const sampleRate = 8000;
  const samples = Math.round((sampleRate * ms) / 1000);
  const data = samples * 2;
  const buffer = Buffer.alloc(44 + data);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + data, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(data, 40);
  for (let i = 0; i < samples; i += 1) {
    const value = Math.round(32767 * amplitude * Math.sin((2 * Math.PI * freq * i) / sampleRate));
    buffer.writeInt16LE(value, 44 + i * 2);
  }
  return buffer.toString('base64');
}
const TONE_CLIP = toneWav();

/** The sentences of a scripted reply (a sentence ends at "!", "?" or "." before a capital). */
const sentencesOf = (text) => text.split(/(?<=[.!?])\s+(?=[A-Z])/);

/** Sessions whose network is "down" until the given time (parallel tests share this process). */
const downUntil = new Map();
const isDown = (sessionId) => Date.now() < (downUntil.get(sessionId) ?? 0);

/** Sessions whose next recordings are "not understood" (T060), and the misses so far. */
const repeatBudget = new Map();
const misses = new Map();
/** Topic sessions configured via `/__vocab?session=ID&words=...&total=N`: tracks matched words and broadcasts to room. */
const vocabSessions = new Map();

/** Feature 012: sessions in Fluency First (`/__mode?session=ID&mode=fluency_first`): no cards are sent. */
const fluencySessions = new Set();

/** Feature 009: guided sessions (id starts with 9c0) and their plans, as the server keeps them. */
const GUIDED_SESSION = /^9c0/;
const STAGES = ['greeting', 'warmup', 'main', 'feedback', 'closing'];
const WRAP_UP_MS = 60_000;
const plans = new Map();
const toneSessions = new Set();
const thinkDelays = new Map();
const clips = new Map();

const uploadCounts = new Map();

/** Test controls: `/__drop` cuts a session's network, `/__repeat` makes recordings "not understood", `/__vocab` enables scripted vocab ticks. */
const controls = {
  '/__drop': (params) => {
    const sessionId = params.get('session') ?? '';
    downUntil.set(sessionId, Date.now() + Number(params.get('ms') ?? '5000'));
    // A lost transport (not a server-side disconnect), so the client reconnects by itself.
    for (const socket of io.of('/conversation').sockets.values()) {
      if (socket.rooms.has(`session:${sessionId}`)) socket.conn.close();
    }
    return 'dropped';
  },
  '/__repeat': (params) => {
    repeatBudget.set(params.get('session') ?? '', Number(params.get('count') ?? '1'));
    misses.set(params.get('session') ?? '', 0);
    return 'ok';
  },
  '/__mode': (params) => {
    const sessionId = params.get('session') ?? '';
    if (params.get('mode') === 'fluency_first') fluencySessions.add(sessionId);
    else fluencySessions.delete(sessionId);
    return 'ok';
  },
  '/__vocab': (params) => {
    const sessionId = params.get('session') ?? '';
    const words = (params.get('words') ?? '')
      .split(',')
      .map((w) => w.trim())
      .filter(Boolean);
    const total = Number(params.get('total') ?? String(words.length));
    vocabSessions.set(sessionId, { words, total, used: new Set() });
    return 'ok';
  },
  '/__plan': (params) => {
    const sessionId = params.get('session') ?? '';
    plans.set(sessionId, newPlan(Object.fromEntries(params)));
    if (params.get('tone') === '1') toneSessions.add(sessionId);
    else toneSessions.delete(sessionId);
    if (params.has('thinkMs')) thinkDelays.set(sessionId, Number(params.get('thinkMs')));
    else thinkDelays.delete(sessionId);
    if (params.has('clipMs')) clips.set(sessionId, silentWav(Number(params.get('clipMs'))));
    else clips.delete(sessionId);
    return 'ok';
  },
  '/__tone': (params) => {
    const sessionId = params.get('session') ?? '';
    if (params.get('on') === '1') toneSessions.add(sessionId);
    else toneSessions.delete(sessionId);
    return 'ok';
  },
  '/__host': (params) => String(hostCalls.get(params.get('session') ?? '') ?? 0),
  '/__uploads': (params) => String(uploadCounts.get(params.get('session') ?? '') ?? 0),
};

/** A fresh plan: greeting, 10 minutes (or `length`), the partner role. */
function newPlan(over = {}) {
  const lengthMin = Number(over.length ?? 10);
  const startedAt = Date.now();
  const endsAt = over.endsInSec
    ? startedAt + Number(over.endsInSec) * 1000
    : startedAt + lengthMin * 60_000;
  return {
    lengthMin,
    role: over.role ?? 'partner',
    stage: 'greeting',
    stageIndex: 0,
    stageTurns: 0,
    stageStartedAt: startedAt,
    startedAt,
    endsAt,
    warmupSkipped: over.skipped === '1',
    skewMs: Number(over.skewSec ?? 0) * 1000,
    practice: null,
  };
}

const guidedPlan = (sessionId) => {
  if (!plans.has(sessionId)) plans.set(sessionId, newPlan());
  return plans.get(sessionId);
};

/** Where the stage goes next on a turn, by the server's rule (warm-up of two replies, then main, ...). */
const EXITS = {
  greeting: (plan) => (plan.warmupSkipped ? 'main' : 'warmup'),
  warmup: (plan, wrapUp) => {
    if (wrapUp) return 'feedback';
    return plan.warmupSkipped || plan.stageTurns >= 2 ? 'main' : null;
  },
  main: (plan, wrapUp) => (wrapUp ? 'feedback' : null),
  feedback: (plan) => (plan.stageTurns >= 1 ? 'closing' : null),
};

/** The server's rule for the stage a turn runs in: forwards only, as many steps as apply. */
function settle(plan, now) {
  const wrapUp = now >= plan.endsAt - WRAP_UP_MS;
  for (let step = 0; step < STAGES.length; step++) {
    const next = EXITS[plan.stage]?.(plan, wrapUp) ?? null;
    if (!next) return;
    plan.stage = next;
    plan.stageIndex = STAGES.indexOf(next);
    plan.stageTurns = 0;
    plan.stageStartedAt = now;
  }
}

/** The host turn that is due now, by the mock's clock. */
function hostTurnDueOf(plan, now) {
  if ((plan.stage === 'warmup' || plan.stage === 'main') && now >= plan.endsAt - WRAP_UP_MS) {
    return 'feedback';
  }
  return plan.stage === 'feedback' && plan.stageTurns >= 1 ? 'closing' : null;
}

/** `mc:state` as the gateway sends it: the plan in the wire shape, and the service's time. */
function mcState(sessionId) {
  const plan = guidedPlan(sessionId);
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  return {
    sessionId,
    serverNow: iso(now + plan.skewMs),
    plan: {
      lengthMin: plan.lengthMin,
      role: plan.role,
      stage: plan.stage,
      stageIndex: plan.stageIndex,
      stageTurns: plan.stageTurns,
      stageStartedAt: iso(plan.stageStartedAt),
      startedAt: iso(plan.startedAt),
      endsAt: iso(plan.endsAt),
      warmupSkipped: plan.warmupSkipped,
      hostTurnDue: hostTurnDueOf(plan, now),
      practice: plan.practice,
    },
  };
}

/** A reply that was stored: the stage it ran in is settled first, then it is counted. */
function countGuidedReply(sessionId) {
  const plan = guidedPlan(sessionId);
  settle(plan, Date.now());
  plan.stageTurns += 1;
  if (plan.stage === 'closing') plan.practice = 'I went to school yesterday.';
  return plan;
}

const httpServer = createServer((req, res) => {
  if (req.url === '/health') return res.writeHead(200).end('ok');
  const url = new URL(req.url ?? '/', 'http://x');
  const control = controls[url.pathname];
  if (!control) return res.writeHead(404).end();
  return res.writeHead(200).end(control(url.searchParams));
});
const io = new Server(httpServer, {
  cors: { origin: 'http://127.0.0.1:3100', credentials: true },
});
const seqs = new Map();

const message = (sessionId, author, content, extra = {}) => {
  const seq = (seqs.get(sessionId) ?? 1) + 1;
  seqs.set(sessionId, seq);
  return {
    id: randomUUID(),
    seq,
    author,
    content,
    state: 'complete',
    createdAt: new Date().toISOString(),
    hasRecording: false,
    audioDurationMs: author === 'learner' ? 1200 : null,
    ...extra,
  };
};

const running = new Map();

/** A "not understood" recording (T060): a notice with a spoken clip, true when it was sent. */
function askToRepeat(socket, sessionId, voice) {
  const left = repeatBudget.get(sessionId) ?? 0;
  if (left <= 0) return false;
  repeatBudget.set(sessionId, left - 1);
  const attempts = (misses.get(sessionId) ?? 0) + 1;
  misses.set(sessionId, attempts);
  socket.emit('turn:repeat', {
    text: attempts >= 3 ? MOCK_CLOSER : MOCK_REPEAT,
    audioBase64: voice === false ? null : CLIP,
    mime: 'audio/wav',
    attempts,
  });
  return true;
}

function emitScriptedVocab(room, sessionId, text) {
  const config = vocabSessions.get(sessionId);
  if (!config) return;
  const lower = text.toLowerCase();
  const newlyUsed = config.words.filter((word) => {
    if (config.used.has(word)) return false;
    if (!lower.includes(word.toLowerCase())) return false;
    config.used.add(word);
    return true;
  });
  if (newlyUsed.length > 0) room.emit('vocab:used', { sessionId, words: newlyUsed });
}

/**
 * Streams the reply word by word. With `speech`, each sentence is announced and its clip sent as
 * soon as its last word has been written, as speech-svc does while the model is still writing.
 */
/**
 * Feature 012: a message that says "Yesterday I go" gets one correction card, sent after the reply
 * text and before `reply:done` like the real stream; "She don't like" gets two; any other none.
 * Feature 016: "Yesterday I go to the market" is a mistake the learner made before.
 */
function scriptedCorrections(sessionId, learner) {
  const card = (n, wrong, corrected, natural, category) => ({
    id: randomUUID(),
    messageId: learner.id,
    kind: 'grammar',
    category,
    said: learner.content,
    wrong,
    corrected,
    natural,
    explanationVi: `Giải thích ${n}: dùng đúng dạng của từ.`,
    dismissed: false,
  });
  if (fluencySessions.has(sessionId)) return null; // Fluency First never interrupts
  if (learner.content.includes('Yesterday I go to school')) {
    // Accuracy First: four mistakes, three cards in sentence order and one more saved.
    return {
      sessionId,
      messageId: learner.id,
      hiddenCount: 1,
      doubts: [],
      cards: [
        card(1, 'I go', 'Yesterday I went to school.', 'I went to school yesterday.', 'tense'),
        card(2, 'i see', 'I saw his friend.', 'I saw his friend there.', 'tense'),
        card(3, 'he friend', 'his friend', 'I saw his friend.', 'pronoun'),
      ],
    };
  }
  if (learner.content.includes('Yesterday I go to the shop')) {
    return {
      sessionId,
      messageId: learner.id,
      hiddenCount: 0,
      doubts: [],
      cards: [
        card(1, 'I go', 'Yesterday I went to the shop.', 'I went to the shop.', 'tense'),
        card(2, 'a apple', 'an apple', 'I bought an apple.', 'article'),
      ],
    };
  }
  if (learner.content.includes('for doing sport')) {
    // Accuracy First: no mistake is certain, one place is worth a second look.
    return {
      sessionId,
      messageId: learner.id,
      hiddenCount: 0,
      cards: [],
      doubts: ['for doing sport'],
    };
  }
  if (learner.content.includes('Yesterday I go')) {
    return {
      sessionId,
      messageId: learner.id,
      hiddenCount: 0,
      doubts: [],
      cards: [
        card(
          1,
          'I go',
          'Yesterday I went to the supermarket.',
          'I went grocery shopping yesterday.',
          'tense',
        ),
      ].map((one) =>
        learner.content.includes('to the market')
          ? {
              ...one,
              earlier: {
                said: 'Last week I meet my friend.',
                corrected: 'Last week I met my friend.',
                at: '2026-12-01T08:00:00.000Z',
              },
            }
          : one,
      ),
    };
  }
  return null;
}

/** Feature 006: the open question after a watched video, and the cards already asked about. */
const MOCK_FOLLOW_UP = 'What surprised you most about it?';
const followedUp = new Set();

/** Feature 006: sessions whose partner just offered a video (the next "yes" gets the cards). */
const offeredVideo = new Set();

const videoCard = (n, title, durationSec) => ({
  id: randomUUID(),
  videoId: `mockVideo${n}`,
  title,
  channel: 'Street Food Hanoi',
  durationSec,
  thumbnailUrl: `https://i.ytimg.com/vi/mockVideo${n}/hqdefault.jpg`,
  hasCaptions: n % 2 === 1,
  followedUp: false,
});

/**
 * Feature 006: "I wonder what it looks like when people make pho" gets an offer and no cards; a
 * "yes" after an offer gets two cards between "Great choice!" and the line about them; anything
 * else is an ordinary reply. Cards are sent before the line about them, like the real stream.
 */
function scriptedVideo(sessionId, text) {
  if (/\bwonder\b.*\bpho\b/i.test(text)) {
    offeredVideo.add(sessionId);
    return {
      reply: 'That sounds fun! Would you like to watch a short video about how pho is made?',
      offer: 'how pho is made',
    };
  }
  if (offeredVideo.has(sessionId) && /^\s*yes\b/i.test(text)) {
    offeredVideo.delete(sessionId);
    return {
      reply: 'Great choice! Here are some videos for you. Watch one, then tell me what you think!',
      splitAfter: 'Great choice! ',
      cards: [
        videoCard(1, 'How Vietnamese pho is made', 412),
        videoCard(2, 'A pho kitchen in Hanoi', 275),
      ],
    };
  }
  offeredVideo.delete(sessionId);
  return null;
}

/** Feature 007: the photo cards the mock "finds" (the page asks the two photo hosts for their pictures). */
const photoCard = (n, subject, alt) => ({
  id: randomUUID(),
  kind: 'stock',
  provider: 'unsplash',
  url: `https://images.unsplash.com/mock-${n}?w=1080`,
  thumbUrl: `https://images.unsplash.com/mock-${n}?w=400`,
  width: 1200,
  height: 800,
  alt,
  photographer: 'Lan Pham',
  photographerUrl: 'https://unsplash.com/@lanpham?utm_source=echolingo&utm_medium=referral',
  pageUrl: `https://unsplash.com/photos/mock-${n}?utm_source=echolingo&utm_medium=referral`,
  subject,
  kept: true,
});

/** Feature 007: how many other photos of the beach each session was given (two exist, then none). */
const anotherGiven = new Map();

/** "Another picture": a new photo twice, then the partner says there are no more. */
function scriptedAnother(sessionId) {
  const given = (anotherGiven.get(sessionId) ?? 0) + 1;
  anotherGiven.set(sessionId, given);
  if (given > 2) {
    return { reply: "That's all the photos I have of this. Would you like to see something else?" };
  }
  return {
    reply: 'Sure! Here is another one. What is different?',
    splitAfter: 'Sure! ',
    images: [photoCard(1 + given, 'My Khe beach', `Another view of the beach, number ${given}`)],
  };
}

/**
 * Feature 007: "I want to visit Da Nang" gets one photo, "famous places in Paris" three, between the
 * first words and the line about them, like the real stream; "nothing-found" gets a calm line and no
 * card; anything else is an ordinary reply.
 */
function scriptedImages(sessionId, text) {
  if (/\banother (?:one|picture|photo|image)\b/i.test(text)) return scriptedAnother(sessionId);
  if (/\bda nang\b/i.test(text)) {
    return {
      reply: 'Let me show you a picture! Here is My Khe beach. What can you see?',
      splitAfter: 'Let me show you a picture! ',
      images: [photoCard(1, 'My Khe beach', 'Waves on a sandy beach')],
    };
  }
  if (/famous places in paris/i.test(text)) {
    return {
      reply: 'Here are some famous places! Which of these would you like to visit first? Why?',
      splitAfter: 'Here are some famous places! ',
      images: [
        photoCard(1, 'Eiffel Tower', 'A tall iron tower at sunset'),
        photoCard(2, 'Louvre', 'A glass pyramid in front of a palace'),
        photoCard(3, 'Arc de Triomphe', 'A stone arch at the end of a wide street'),
      ],
    };
  }
  if (/nothing-found/i.test(text)) {
    return {
      reply: "I couldn't find a good photo for that, sorry. Shall we keep talking about it?",
    };
  }
  return null;
}

/** Feature 007: sessions whose id starts with 1a9e are Image talks (the page never says its mode to the mock). */
const IMAGE_TALK_SESSION = /^1a9e/;
/** Where each Image talk stands: the step and how many questions of it were asked (the opener asked one). */
const talkState = new Map();
const TALK_QUESTIONS = {
  1: ['What else can you see in the picture?', 'Can you tell me more about the people there?'],
  2: ['What do you think is happening here? What happened just before?', 'What will happen next?'],
  3: [
    'What do you think about this picture? Have you seen something like it?',
    'Is there a place like this near your home?',
  ],
  4: ['Well done! Would you like another picture, or shall we stop here?', 'Shall we stop here?'],
};

/** The server's rule (research R8): two questions per step, the closing stays, "advance" jumps. */
function nextTalkState({ step, asked }, advance) {
  if (step === 4) return { step, asked: asked + 1 };
  if (advance || asked >= 2) return { step: step + 1, asked: 1 };
  return { step, asked: asked + 1 };
}

/** One reply of an Image talk: the question of the step, or another picture (back to step 1). */
function scriptedImageTalk(sessionId, text, advance) {
  if (!IMAGE_TALK_SESSION.test(sessionId)) return null;
  const before = talkState.get(sessionId) ?? { step: 1, asked: 1 };
  const another = scriptedImages(sessionId, text);
  if (another?.images) {
    talkState.set(sessionId, { step: 1, asked: 1 });
    return { ...another, imageStep: 1 };
  }
  const state = nextTalkState(before, advance);
  talkState.set(sessionId, state);
  const asks = TALK_QUESTIONS[state.step];
  return { reply: another?.reply ?? asks[state.asked >= 2 ? 1 : 0], imageStep: state.step };
}

/** The video offer or cards, else the picture cards, a message calls for; null for an ordinary reply. */
function scriptedExtras(sessionId, text, advance = false) {
  return (
    scriptedImageTalk(sessionId, text, advance) ??
    scriptedVideo(sessionId, text) ??
    scriptedImages(sessionId, text)
  );
}

/** What a scripted reply has sent so far (words written, sentences spoken, cards out). */
function newProgress() {
  return { written: '', spoken: 0, videosSent: false };
}

/** Sends the cards once the text before them is written. */
function sendVideosAt(room, sessionId, video, progress) {
  if (progress.videosSent || !(video?.cards || video?.images)) return;
  if (progress.written.length < video.splitAfter.length) return;
  progress.videosSent = true;
  if (video.cards) room.emit('reply:videos', { sessionId, cards: video.cards });
  if (video.images) room.emit('reply:images', { sessionId, cards: video.images });
}

/** Announces a finished sentence and sends its clip (as speech-svc does while the model writes). */
function speakSentenceAt(room, sentences, speech, progress) {
  const sentence = sentences[progress.spoken];
  if (!speech || !sentence || !progress.written.trimEnd().endsWith(sentence)) return;
  const index = progress.spoken;
  room.emit('reply:sentence', { index, text: sentence });
  room.emit('reply:audio', {
    index,
    audioBase64:
      speech.silentIndex === index ? null : speech.tone ? TONE_CLIP : (speech.clip ?? CLIP),
    mime: 'audio/wav',
  });
  progress.spoken += 1;
}

/** Feature 009: counts a reply of a guided session and sends its plan; true for a guided session. */
function announceGuidedReply(room, sessionId) {
  if (!GUIDED_SESSION.test(sessionId)) return false;
  countGuidedReply(sessionId);
  room.emit('mc:state', mcState(sessionId));
  return true;
}

/** The closing reply ends the session by itself. */
function endGuidedIfClosing(room, sessionId) {
  if (guidedPlan(sessionId).stage === 'closing') endGuidedSession(room, sessionId);
}

/** The cards, offer and step a scripted reply stores on its message. */
const extrasOf = (video) => ({
  videos: video?.cards ?? [],
  videoOffer: video?.offer ?? null,
  images: video?.images ?? [],
  imageStep: video?.imageStep ?? null,
});

/** The last events of a reply: the stored message. */
function finishReply(room, sessionId, text, video) {
  const guided = announceGuidedReply(room, sessionId);
  room.emit('reply:done', {
    sessionId,
    message: message(sessionId, 'partner', text, extrasOf(video)),
    state: 'complete',
    turnCount: 1,
  });
  if (guided) endGuidedIfClosing(room, sessionId);
}

/** The closing reply ended the session: every tab is told, then the report is announced. */
function endGuidedSession(room, sessionId) {
  room.emit('session:ended', { sessionId, durationSec: 590, turnCount: 3 });
  setTimeout(() => room.emit('report:ready', { sessionId }), 250);
}

async function streamReply(
  room,
  sessionId,
  text,
  delayMs,
  stopped,
  speech = null,
  corrections = null,
  video = null,
) {
  const sentences = sentencesOf(text);
  const progress = newProgress();
  // Feature 012: the cards do not wait for the reply.
  if (corrections) room.emit('reply:corrections', corrections);
  for (const word of text.split(/(?<= )/)) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (stopped()) return;
    room.emit('reply:delta', { sessionId, text: word });
    progress.written += word;
    sendVideosAt(room, sessionId, video, progress);
    speakSentenceAt(room, sentences, speech, progress);
  }
  finishReply(room, sessionId, text, video);
}

const UPLOAD_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const UPLOAD_PLACEHOLDER = '(The learner shared a photo.)';

function roomFor(sessionId, socket) {
  return ROOM_SESSIONS.has(sessionId) ||
    vocabSessions.has(sessionId) ||
    GUIDED_SESSION.test(sessionId)
    ? io.of('/conversation').to(`session:${sessionId}`)
    : socket;
}

function uploadErrorCode(image, mime) {
  const bytes = image ? (image.byteLength ?? image.length ?? 0) : 0;
  if (bytes === 0) return { code: 'IMAGE_UNREADABLE', message: 'empty' };
  if (!UPLOAD_MIMES.has(mime)) return { code: 'IMAGE_UNSUPPORTED', message: 'unsupported' };
  return null;
}

/** Feature 007: an uploaded learner photo, validated for size/mime, then answered as a turn. */
async function handleImageUpload(socket, { sessionId, image, mime, text, voice }) {
  uploadCounts.set(sessionId, (uploadCounts.get(sessionId) ?? 0) + 1);
  const problem = uploadErrorCode(image, mime);
  if (problem) return socket.emit('error', { ...problem, sessionId });
  if (IMAGE_TALK_SESSION.test(sessionId)) talkState.set(sessionId, { step: 1, asked: 0 });
  const room = roomFor(sessionId, socket);
  const content = text || UPLOAD_PLACEHOLDER;
  const learner = message(sessionId, 'learner', content, {
    images: [{ id: randomUUID(), kind: 'upload', kept: false }],
  });
  room.emit('turn:accepted', { message: learner });
  const turn = { stopped: false };
  running.set(socket.id, turn);
  const video = scriptedImageTalk(sessionId, content, false);
  await streamReply(
    room,
    sessionId,
    video?.reply ?? MOCK_REPLY,
    30,
    () => turn.stopped,
    voice === false ? null : { silentIndex: -1 },
    null,
    video,
  );
  running.delete(socket.id);
}

const replyTo = (text, slow) => {
  if (text.includes('trigger:sad')) return MOCK_SAD_REPLY;
  return slow ? MOCK_LONG_REPLY : MOCK_REPLY;
};

async function handleTextTurn(socket, { sessionId, text, voice, advanceStep }) {
  const room = roomFor(sessionId, socket);
  const learner = message(sessionId, 'learner', text);
  room.emit('turn:accepted', { message: learner });
  emitScriptedVocab(room, sessionId, text);
  if (text.includes('trigger:blocked')) {
    return room.emit('error', { code: 'LLM_BLOCKED', message: 'blocked', sessionId });
  }
  const turn = { stopped: false };
  running.set(socket.id, turn);
  const slow = text.toLowerCase().includes('long story');
  const thinkMs = thinkDelays.get(sessionId) ?? 0;
  if (thinkMs > 0) await new Promise((resolve) => setTimeout(resolve, thinkMs));
  const video = scriptedExtras(sessionId, text, advanceStep === true);
  await streamReply(
    room,
    sessionId,
    video?.reply ?? replyTo(text, slow),
    slow ? 250 : 30,
    () => turn.stopped,
    voice === false
      ? null
      : {
          silentIndex: text.includes('trigger:no-audio') ? 1 : -1,
          tone: toneSessions.has(sessionId),
          clip: clips.get(sessionId),
        },
    scriptedCorrections(sessionId, learner),
    video,
  );
  running.delete(socket.id);
}

const HOST_LINES = {
  feedback:
    'Time to wrap up! You did well today. One thing to practise: I went to school yesterday.',
  closing: 'Thank you for talking with me today. See you next time!',
};

/** Feature 009: `mc:advance`. A skip changes the plan for every tab; the host speaks only when it is due. */
async function handleAdvance(socket, { sessionId, action, voice }) {
  if (!GUIDED_SESSION.test(sessionId)) return;
  const room = roomFor(sessionId, socket);
  const plan = guidedPlan(sessionId);
  if (action === 'skip_warmup') {
    plan.warmupSkipped = true;
    return room.emit('mc:state', mcState(sessionId));
  }
  const due = hostTurnDueOf(plan, Date.now());
  if (!due) return socket.emit('error', { code: 'MC_NOT_DUE', message: 'not yet', sessionId });
  hostCalls.set(sessionId, (hostCalls.get(sessionId) ?? 0) + 1);
  const turn = { stopped: false };
  running.set(socket.id, turn);
  await streamReply(
    room,
    sessionId,
    HOST_LINES[due],
    30,
    () => turn.stopped,
    voice === false ? null : { silentIndex: -1 },
  );
  running.delete(socket.id);
}

/** How many host turns each guided session was given (a test reads it through `/__host`). */
const hostCalls = new Map();

async function handleAudioTurn(socket, { sessionId, audio, voice }) {
  if (!audio || audio.length === 0) {
    return socket.emit('error', { code: 'AUDIO_INVALID', message: 'empty', sessionId });
  }
  await new Promise((resolve) => setTimeout(resolve, 150));
  if (askToRepeat(socket, sessionId, voice)) return;
  misses.set(sessionId, 0);
  socket.emit('turn:transcript', { text: MOCK_TRANSCRIPT });
  await new Promise((resolve) => setTimeout(resolve, thinkDelays.get(sessionId) ?? 150));
  const room = roomFor(sessionId, socket);
  room.emit('turn:accepted', { message: message(sessionId, 'learner', MOCK_TRANSCRIPT) });
  if (vocabSessions.has(sessionId)) {
    emitScriptedVocab(
      io.of('/conversation').to(`session:${sessionId}`),
      sessionId,
      MOCK_TRANSCRIPT,
    );
  }
  const turn = { stopped: false };
  running.set(socket.id, turn);
  await streamReply(
    room,
    sessionId,
    MOCK_REPLY,
    30,
    () => turn.stopped,
    voice === false ? null : { silentIndex: -1, tone: toneSessions.has(sessionId) },
  );
  running.delete(socket.id);
}

io.of('/conversation').on('connection', (socket) => {
  socket.on('session:join', ({ sessionId }, ack) => {
    if (isDown(sessionId)) return socket.conn.close();
    socket.join(`session:${sessionId}`);
    if (GUIDED_SESSION.test(sessionId)) socket.emit('mc:state', mcState(sessionId));
    ack?.({ ok: true });
  });
  socket.on('mc:advance', (payload) => handleAdvance(socket, payload));
  socket.on('turn:text', (payload) => handleTextTurn(socket, payload));
  // Feature 006: a watched video gets one open question, once per card (no learner message).
  socket.on('video:watched', async ({ sessionId, messageId, videoId, voice }) => {
    const key = `${messageId}:${videoId}`;
    if (followedUp.has(key)) {
      return socket.emit('error', { code: 'FOLLOW_UP_DONE', message: 'done', sessionId });
    }
    followedUp.add(key);
    const turn = { stopped: false };
    running.set(socket.id, turn);
    await streamReply(
      socket,
      sessionId,
      MOCK_FOLLOW_UP,
      30,
      () => turn.stopped,
      voice === false ? null : { silentIndex: -1 },
    );
    running.delete(socket.id);
  });
  socket.on('turn:audio', (payload) => handleAudioTurn(socket, payload));
  socket.on('image:upload', (payload) => handleImageUpload(socket, payload));
  socket.on('session:end', ({ sessionId }) => {
    const turn = running.get(socket.id);
    if (turn) turn.stopped = true;
    running.delete(socket.id);
    const vocab = vocabSessions.get(sessionId);
    const room = vocab ? io.of('/conversation').to(`session:${sessionId}`) : socket;
    room.emit('session:ended', {
      sessionId,
      durationSec: 42,
      turnCount: 1,
      ...(vocab ? { targetWords: { used: vocab.used.size, total: vocab.total } } : {}),
    });
    // Feature 010 (FB-27): notify the learner shortly after session end that the report is ready.
    setTimeout(() => {
      room.emit('report:ready', { sessionId });
    }, 250);
  });
  socket.on('turn:cancel', ({ sessionId }) => {
    const turn = running.get(socket.id);
    if (!turn) return;
    turn.stopped = true;
    running.delete(socket.id);
    socket.emit('reply:done', { sessionId, message: null, state: 'stopped', turnCount: 0 });
  });
});

httpServer.listen(PORT, '127.0.0.1', () => {
  console.log(`mock conversation gateway on http://127.0.0.1:${PORT}`);
});
