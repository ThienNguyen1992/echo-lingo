import type {
  AuthResponse,
  Me,
  PronunciationSoundStat,
  PronunciationSvcComponents,
} from '@echo-lingo/contracts';
import type { BrowserContext, Page } from '@playwright/test';

// Mocked gateway for the pronunciation screens (feature 008): REST is answered by page.route.

type Schemas = PronunciationSvcComponents['schemas'];

export const ORIGIN = 'http://127.0.0.1:3100';
export const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};

export const LEARNER: Me = {
  id: '7a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d',
  email: 'lan@example.com',
  emailVerified: true,
  hasPassword: true,
  linkedProviders: [],
  profile: {
    displayName: 'Lan',
    cefrLevel: 'B1',
    goals: ['travel'],
    preferredVoice: 'af_heart',
    speechRate: 'normal',
    saveRecordings: false,
    correctionMode: 'balanced',
    memoryEnabled: false,
    nativeLanguage: 'vi',
    avatarUrl: null,
    onboardingCompleted: true,
  },
};

export const CATEGORY: Schemas['PracticeCategory'] = {
  id: 'th-sounds',
  nameVi: 'Âm "th"',
  descriptionVi: 'Âm /θ/ và /ð/ không có trong tiếng Việt.',
  exampleSound: 'θ ð',
  tipVi: 'Đặt đầu lưỡi giữa hai hàm răng.',
  mouthVi: 'Lưỡi chạm nhẹ vào răng cửa trên.',
  illustration: 'th-sounds.svg',
  order: 2,
};

export const SENTENCE: Schemas['PracticeSentence'] = {
  id: 'th-sounds-01',
  category: 'th-sounds',
  text: 'I think this is the right path.',
  words: [
    { text: 'I', ipa: 'aɪ', focus: false },
    { text: 'think', ipa: 'θɪŋk', focus: true },
    { text: 'this', ipa: 'ðɪs', focus: true },
    { text: 'is', ipa: 'ɪz', focus: false },
    { text: 'the', ipa: 'ðə', focus: true },
    { text: 'right', ipa: 'raɪt', focus: false },
    { text: 'path', ipa: 'pæθ', focus: true },
  ],
  phones: ['aɪ', 'θ', 'ɪ', 'ŋ', 'k', 'ð', 'ɪ', 's'],
};

type PhoneStatus = 'ok' | 'wrong' | 'missing' | 'extra';
const phone = (expected: string, heard: string | null, status: PhoneStatus) => ({
  expected,
  heard,
  status,
});

const word = (
  index: number,
  text: string,
  rating: Schemas['WordResult']['rating'],
  score: number,
  phones: Schemas['PhoneResult'][] = [phone('a', 'a', 'ok')],
): Schemas['WordResult'] => ({
  index,
  text,
  rating,
  score,
  expected: phones.map((p) => p.expected).join(''),
  heard: phones.map((p) => p.heard ?? '').join(''),
  phones,
});

/** Three more sentences of the same group, so previous / next and the picker have something to do. */
export const SENTENCES: Schemas['PracticeSentence'][] = [
  SENTENCE,
  {
    id: 'th-sounds-02',
    category: 'th-sounds',
    text: 'Thank you for the three gifts.',
    words: [
      { text: 'Thank', ipa: 'θæŋk', focus: true },
      { text: 'you', ipa: 'juː', focus: false },
      { text: 'for', ipa: 'fɔːr', focus: false },
      { text: 'the', ipa: 'ðə', focus: true },
      { text: 'three', ipa: 'θriː', focus: true },
      { text: 'gifts', ipa: 'ɡɪfts', focus: false },
    ],
  },
  {
    id: 'th-sounds-03',
    category: 'th-sounds',
    text: 'My mother and father are there.',
    words: [
      { text: 'My', ipa: 'maɪ', focus: false },
      { text: 'mother', ipa: 'mʌðər', focus: true },
      { text: 'and', ipa: 'ænd', focus: false },
      { text: 'father', ipa: 'fɑːðər', focus: true },
      { text: 'are', ipa: 'ɑːr', focus: false },
      { text: 'there', ipa: 'ðɛr', focus: true },
    ],
  },
];

export const FINAL_CATEGORY: Schemas['PracticeCategory'] = {
  id: 'final-consonants',
  nameVi: 'Âm cuối',
  descriptionVi: 'Luyện đọc rõ âm cuối như /t/, /k/, /s/.',
  exampleSound: '/t/ /k/ /s/',
  tipVi: 'Khép lưỡi hoặc môi vào đúng vị trí của âm cuối rồi bật nhẹ hơi ra.',
  mouthVi: 'Lưỡi hoặc môi chạm đúng chỗ rồi bật hơi.',
  illustration: 'final-consonants.svg',
  order: 1,
};

const pair = (n: number, a: [string, string, string], b: [string, string, string]) => ({
  id: `th-sounds-pair-0${n}`,
  category: 'th-sounds',
  a: { text: a[0], ipa: a[1], meaningVi: a[2] },
  b: { text: b[0], ipa: b[1], meaningVi: b[2] },
});

/** Minimal pairs of "Hear and choose": three for the th group, none for the final-consonants one. */
export const PAIRS: Schemas['MinimalPair'][] = [
  pair(1, ['think', 'θɪŋk', 'nghĩ'], ['sink', 'sɪŋk', 'bồn rửa']),
  pair(2, ['thank', 'θæŋk', 'cảm ơn'], ['sank', 'sæŋk', 'đã chìm']),
  pair(3, ['three', 'θriː', 'số ba'], ['tree', 'triː', 'cái cây']),
];

/** A pitch line: `count` points, a swing of `swing` Hz around `centre`, the ends unvoiced. */
const contour = (count: number, centre: number, swing: number): Schemas['PitchPoint'][] =>
  Array.from({ length: count }, (_, i) => ({
    t: i / (count - 1),
    hz: i === 7 || i === 8 ? null : Math.round(centre + swing * Math.sin((i / count) * 6.28)),
  }));

export const SCORED: Schemas['AssessmentResult'] = {
  sentenceId: SENTENCE.id,
  quality: 'ok',
  reasons: [],
  overall: 72,
  accuracy: 68,
  fluency: 85,
  prosody: 55,
  words: [
    word(0, 'I', 'good', 95),
    word(1, 'think', 'wrong', 20, [
      phone('θ', 't', 'wrong'),
      phone('ɪ', 'ɪ', 'ok'),
      phone('ŋ', 'ŋ', 'ok'),
      phone('k', 'k', 'ok'),
    ]),
    word(2, 'this', 'understandable', 62, [
      phone('ð', 'd', 'wrong'),
      phone('ɪ', 'ɪ', 'ok'),
      phone('s', 's', 'ok'),
    ]),
    word(3, 'is', 'good', 90),
    word(4, 'the', 'good', 88),
    word(5, 'right', 'wrong', 30, [
      phone('r', 'r', 'ok'),
      phone('aɪ', 'aɪ', 'ok'),
      phone('t', null, 'missing'),
    ]),
    word(6, 'path', 'missing', 0, [
      phone('p', null, 'missing'),
      phone('æ', null, 'missing'),
      phone('θ', null, 'missing'),
    ]),
  ],
  hints: [
    {
      group: 'th-sounds',
      severity: 1,
      wordIndexes: [1, 2],
      messageVi: 'Từ *think*: /θ/ nghe như /t/. Từ *this*: /ð/ nghe như /d/.',
      titleVi: 'Âm th',
    },
    {
      group: 'final-consonants',
      severity: 2,
      wordIndexes: [5],
      messageVi: 'Từ *right*: âm cuối /t/ chưa được phát ra.',
      titleVi: 'Âm cuối',
    },
  ],
  pitch: { learner: contour(30, 120, 20), reference: contour(40, 210, 55) },
  durationSec: 3.1,
  timingsMs: { decode: 12, assess: 340, reference: 0 },
};

export const ALL_GOOD: Schemas['AssessmentResult'] = {
  ...SCORED,
  overall: 94,
  accuracy: 94,
  fluency: 92,
  prosody: 90,
  words: SENTENCE.words.map((w, i) => word(i, w.text, 'good', 95)),
  hints: [],
};

export const NO_MODEL: Schemas['AssessmentResult'] = {
  ...SCORED,
  pitch: { learner: contour(30, 120, 20), reference: null },
};

export const NO_PITCH: Schemas['AssessmentResult'] = {
  ...SCORED,
  pitch: {
    learner: Array.from({ length: 5 }, (_, t) => ({ t: t / 4, hz: null })),
    reference: SCORED.pitch.reference,
  },
};

export const UNUSABLE: Schemas['AssessmentResult'] = {
  ...SCORED,
  quality: 'unusable',
  reasons: ['silent'],
  overall: null,
  accuracy: null,
  fluency: null,
  prosody: null,
  words: [],
};

export const WARNING: Schemas['AssessmentResult'] = {
  ...SCORED,
  quality: 'warning',
  reasons: ['noisy'],
};

export const CUSTOM_SCORED: Schemas['CustomAssessmentResult'] = {
  ...SCORED,
  sentenceId: 'custom',
  pitch: { learner: SCORED.pitch.learner, reference: null },
  matchesSentence: true,
};

/** What a listener might hear instead of the word said wrong. */
export const MISHEARD: NonNullable<Schemas['AssessmentResult']['misheard']> = [
  { wordIndex: 1, said: 'think', saidVi: 'nghĩ', heardAs: 'sink', heardAsVi: 'bồn rửa, chìm' },
];

export const SOUNDS: Schemas['Sound'][] = [
  {
    id: 'th-voiceless',
    symbol: 'θ',
    kind: 'consonant',
    examples: ['think', 'three', 'path'],
    howVi: 'Đặt đầu lưỡi giữa hai hàm răng rồi thổi hơi ra.',
    vnTrapVi: 'Hay đọc thành /t/ hoặc /s/.',
    groupId: 'th-sounds',
  },
  {
    id: 'ee',
    symbol: 'i',
    kind: 'vowel',
    examples: ['see', 'sheep', 'eat'],
    howVi: 'Môi kéo sang hai bên.',
    vnTrapVi: 'Hay đọc ngắn.',
    groupId: null,
  },
];

/** A silent mono 8 kHz WAV of 0.7 s, so the model reading plays in any browser. */
export function silentWav(): Buffer {
  const data = 11_200;
  const buffer = Buffer.alloc(44 + data);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + data, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(16_000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(data, 40);
  return buffer;
}

export interface GatewayCalls {
  tts: { text: string; speed: string; voice: string }[];
  assess: number;
  customAssess: { text: string | null }[];
}

interface MockOptions {
  /** The sentences of the group (default: the one sentence); [] is a group not written yet. */
  sentences?: Schemas['PracticeSentence'][];
  assessResult?: Schemas['AssessmentResult'];
  assessStatus?: number;
  customAssessResult?: Schemas['CustomAssessmentResult'];
  customAssessStatus?: number;
  /** The progress read: an answer body, or a status to fail with (default: 404, not there yet). */
  progress?: unknown;
  /** The learner's sound map; without it the read fails and the chart stays plain. */
  soundStats?: PronunciationSoundStat[];
  progressStatus?: number;
  /** The pairs of the th group (default: PAIRS); [] is a group that offers none. */
  pairs?: Schemas['MinimalPair'][];
  /** Status of the pairs call when it should fail (default: it works). */
  pairsStatus?: number;
  /** Status of the model voice call (default 200). */
  ttsStatus?: number;
}

const REQUEST_ID = '9b2f6c1e-3d4a-4b5c-8d7e-0a1b2c3d4e5f';
const json = (status: number, body: unknown) => ({ status, headers: CORS, json: body });

function sentencesAnswer(category: string | null, items: Schemas['PracticeSentence'][]) {
  if (category === null) return json(200, { category: null, items });
  if (category !== CATEGORY.id) {
    return json(404, {
      code: 'CATEGORY_NOT_FOUND',
      message: 'unknown category',
      requestId: REQUEST_ID,
    });
  }
  return json(200, { category: CATEGORY.id, items });
}

function pairsAnswer(category: string | null, options: MockOptions) {
  if (options.pairsStatus && options.pairsStatus >= 400) return json(options.pairsStatus, {});
  const all = options.pairs ?? PAIRS;
  if (category === null) return json(200, { items: all });
  if (category === FINAL_CATEGORY.id) return json(200, { items: [] });
  if (category !== CATEGORY.id) {
    return json(404, { code: 'CATEGORY_NOT_FOUND', message: 'no', requestId: REQUEST_ID });
  }
  return json(200, { items: all });
}

function assessAnswer(options: MockOptions) {
  const status = options.assessStatus ?? 200;
  if (status >= 400)
    return json(status, { code: 'ASSESS_BUSY', message: 'busy', requestId: REQUEST_ID });
  return json(200, options.assessResult ?? SCORED);
}

function customAssessAnswer(options: MockOptions) {
  const status = options.customAssessStatus ?? 200;
  if (status >= 400)
    return json(status, { code: 'ASSESS_BUSY', message: 'busy', requestId: REQUEST_ID });
  return json(200, options.customAssessResult ?? CUSTOM_SCORED);
}

function multipartText(raw: Buffer | null): string | null {
  return /name="text"\r\n\r\n([^\r]*)/.exec(raw?.toString('utf8') ?? '')?.[1] ?? null;
}

/** Answers the session, the practice lists, the model voice and the scoring call. */
export async function mockPronunciationGateway(
  page: Page,
  context: BrowserContext,
  options: MockOptions = {},
): Promise<GatewayCalls> {
  const calls: GatewayCalls = { tts: [], assess: 0, customAssess: [] };
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname, searchParams } = new URL(req.url());
    const answers: Record<string, () => Parameters<typeof route.fulfill>[0]> = {
      '/api/auth/refresh': () => {
        const body: AuthResponse = { accessToken: 'token', user: LEARNER };
        return json(200, body);
      },
      '/api/pronunciation/practice/categories': () =>
        json(200, { items: [FINAL_CATEGORY, CATEGORY] }),
      '/api/pronunciation/practice/sentences': () =>
        sentencesAnswer(searchParams.get('category'), options.sentences ?? [SENTENCE]),
      '/api/pronunciation/practice/sounds': () => json(200, { items: SOUNDS }),
      '/api/users/me/pronunciation-sounds': () =>
        options.soundStats === undefined
          ? json(404, { code: 'NOT_FOUND', message: 'no' })
          : json(200, { sounds: options.soundStats }),
      '/api/pronunciation/practice/pairs': () => pairsAnswer(searchParams.get('category'), options),
      '/api/users/me/pronunciation-progress': () =>
        options.progress === undefined
          ? json(options.progressStatus ?? 404, { code: 'NOT_FOUND', message: 'no' })
          : json(200, options.progress),
      '/api/speech/tts': () => {
        if (options.ttsStatus && options.ttsStatus >= 400) return json(options.ttsStatus, {});
        const sent = req.postDataJSON() as { text: string; speed: string; voice: string };
        calls.tts.push({ text: sent.text, speed: sent.speed, voice: sent.voice });
        return {
          status: 200,
          headers: { ...CORS, 'content-type': 'audio/wav' },
          body: silentWav(),
        };
      },
      '/api/pronunciation/assess': () => {
        calls.assess += 1;
        return assessAnswer(options);
      },
      '/api/pronunciation/assess/custom': () => {
        calls.customAssess.push({ text: multipartText(req.postDataBuffer()) });
        return customAssessAnswer(options);
      },
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    return route.fulfill(answers[pathname]?.() ?? json(404, {}));
  });
  return calls;
}
