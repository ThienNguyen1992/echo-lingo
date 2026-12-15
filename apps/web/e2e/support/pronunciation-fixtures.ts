import type { AuthResponse, Me, PronunciationSvcComponents } from '@echo-lingo/contracts';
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
};

const phone = (expected: string, heard: string | null, status: 'ok' | 'wrong' | 'missing') => ({
  expected,
  heard,
  status,
});

const word = (
  index: number,
  text: string,
  rating: Schemas['WordResult']['rating'],
  score: number,
): Schemas['WordResult'] => ({
  index,
  text,
  rating,
  score,
  expected: text,
  heard: text,
  phones: [phone('a', 'a', 'ok')],
});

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
    word(1, 'think', 'wrong', 20),
    word(2, 'this', 'understandable', 62),
    word(3, 'is', 'good', 90),
    word(4, 'the', 'good', 88),
    word(5, 'right', 'good', 92),
    word(6, 'path', 'missing', 0),
  ],
  hints: [],
  pitch: { learner: [], reference: null },
  durationSec: 3.1,
  timingsMs: { decode: 12, assess: 340, reference: 0 },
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
  tts: { text: string; speed: string }[];
  assess: number;
}

interface MockOptions {
  assessResult?: Schemas['AssessmentResult'];
  assessStatus?: number;
}

const REQUEST_ID = '9b2f6c1e-3d4a-4b5c-8d7e-0a1b2c3d4e5f';
const json = (status: number, body: unknown) => ({ status, headers: CORS, json: body });

function sentencesAnswer(category: string | null) {
  if (category !== CATEGORY.id) {
    return json(404, {
      code: 'CATEGORY_NOT_FOUND',
      message: 'unknown category',
      requestId: REQUEST_ID,
    });
  }
  return json(200, { category: CATEGORY.id, items: [SENTENCE] });
}

function assessAnswer(options: MockOptions) {
  const status = options.assessStatus ?? 200;
  if (status >= 400)
    return json(status, { code: 'ASSESS_BUSY', message: 'busy', requestId: REQUEST_ID });
  return json(200, options.assessResult ?? SCORED);
}

/** Answers the session, the practice lists, the model voice and the scoring call. */
export async function mockPronunciationGateway(
  page: Page,
  context: BrowserContext,
  options: MockOptions = {},
): Promise<GatewayCalls> {
  const calls: GatewayCalls = { tts: [], assess: 0 };
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname, searchParams } = new URL(req.url());
    const answers: Record<string, () => Parameters<typeof route.fulfill>[0]> = {
      '/api/auth/refresh': () => {
        const body: AuthResponse = { accessToken: 'token', user: LEARNER };
        return json(200, body);
      },
      '/api/pronunciation/practice/categories': () => json(200, { items: [CATEGORY] }),
      '/api/pronunciation/practice/sentences': () => sentencesAnswer(searchParams.get('category')),
      '/api/speech/tts': () => {
        const sent = req.postDataJSON() as { text: string; speed: string };
        calls.tts.push({ text: sent.text, speed: sent.speed });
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
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    return route.fulfill(answers[pathname]?.() ?? json(404, {}));
  });
  return calls;
}
