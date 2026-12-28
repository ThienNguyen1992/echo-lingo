import { CUSTOM_SENTENCE_MAX_LENGTH } from '@echo-lingo/contracts';
import type { AuthResponse, CorrectionMode, Me, SessionDetail } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page, Route } from '@playwright/test';

import { pressSpeak } from './support/talk-room';

// T052 (feature 012, US6): "Nói lại" on a card: the corrected sentence is recorded with Chrome's
// fake microphone and scored by the (mocked) pronunciation service. REST is mocked with
// page.route; Socket.IO goes to e2e/support/mock-conversation-gateway.mjs.

const ORIGIN = 'http://127.0.0.1:3100';
const MOCK_SOCKET = 'http://127.0.0.1:3101';
const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST, PATCH',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};

const LEARNER: Me = {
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
    saveRecordings: true,
    correctionMode: 'balanced',
    memoryEnabled: false,
    nativeLanguage: 'vi',
    avatarUrl: null,
    onboardingCompleted: true,
  },
};

const SAID = 'Yesterday I go to the supermarket.';
const CORRECTED = 'Yesterday I went to the supermarket.';
const baseMessage = {
  state: 'complete' as const,
  createdAt: '2026-12-05T08:00:01.000Z',
  hasRecording: false,
  audioDurationMs: null,
  corrections: [],
  videos: [],
  videoOffer: null,
  images: [],
  imageStep: null,
};

const SESSION: SessionDetail = {
  id: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c41',
  mode: 'free',
  status: 'open',
  cefrLevel: 'B1',
  startedAt: '2026-12-05T08:00:00.000Z',
  endedAt: null,
  durationSec: null,
  turnCount: 1,
  topicTitle: null,
  topicKind: null,
  targetWords: null,
  imageTheme: null,
  topic: null,
  usedWords: [],
  messages: [
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e41',
      seq: 1,
      author: 'partner',
      content: "Hi, I'm Sam!",
    },
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e42',
      seq: 2,
      author: 'learner',
      content: SAID,
      corrections: [
        {
          id: '9d1e2f3a-4b5c-4d6e-8f70-0a1b2c3d4e41',
          messageId: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e42',
          kind: 'grammar',
          category: 'tense',
          said: SAID,
          wrong: 'I go',
          corrected: CORRECTED,
          natural: 'I went grocery shopping yesterday.',
          explanationVi: 'Dùng quá khứ đơn khi nói về việc đã xảy ra.',
          dismissed: false,
        },
      ],
    },
  ],
};

const WORDS = ['Yesterday', 'I', 'went', 'to', 'the', 'supermarket'];
const word = (text: string, index: number, rating: 'good' | 'wrong') => ({
  index,
  text,
  rating,
  score: rating === 'good' ? 96 : 30,
  expected: text.toLowerCase(),
  heard: text.toLowerCase(),
  phones: [],
});

const answer = (over: Record<string, unknown> = {}) => ({
  sentenceId: 'custom',
  quality: 'ok',
  reasons: [],
  overall: 87,
  accuracy: 88,
  fluency: 85,
  prosody: 80,
  words: WORDS.map((text, i) => word(text, i, i === 5 ? 'wrong' : 'good')),
  hints: [],
  pitch: { learner: [], reference: null },
  durationSec: 2.1,
  timingsMs: { decode: 5, assess: 40, reference: 0 },
  matchesSentence: true,
  ...over,
});

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

interface Calls {
  posted: { text: string | null; bytes: number }[];
}

type Next = () => Record<string, unknown> | number;

/** Records the call (the sentence sent and the size) and answers it with `next()`. */
async function answerRecording(route: Route, calls: Calls, next: Next): Promise<void> {
  const raw = route.request().postDataBuffer();
  const text = /name="text"\r\n\r\n([^\r]*)/.exec(raw?.toString('latin1') ?? '')?.[1] ?? null;
  calls.posted.push({ text, bytes: raw?.length ?? 0 });
  const reply = next();
  if (typeof reply === 'number') {
    return route.fulfill({ status: reply, headers: CORS, json: { code: 'X', message: 'x' } });
  }
  return route.fulfill({ status: 200, headers: CORS, json: reply });
}

/** The conversation, with another corrected sentence on its card. */
const sessionWith = (corrected: string): SessionDetail => ({
  ...SESSION,
  messages: SESSION.messages.map((message) => ({
    ...message,
    corrections: message.corrections.map((card) => ({ ...card, corrected })),
  })),
});

/** Opens the conversation; each recording is answered by `next()` (an object, or a status code). */
async function openCard(
  page: Page,
  context: BrowserContext,
  next: Next,
  corrected = CORRECTED,
  correctionMode: CorrectionMode = 'balanced',
): Promise<Calls> {
  const calls: Calls = { posted: [] };
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('http://gateway.test/socket.io/**', async (route) => {
    const url = route.request().url().replace('http://gateway.test', MOCK_SOCKET);
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/api/auth/refresh') {
      const user = { ...LEARNER, profile: { ...LEARNER.profile, correctionMode } };
      const body: AuthResponse = { accessToken: 'token', user };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (pathname === `/api/sessions/${SESSION.id}`) {
      return route.fulfill({ status: 200, headers: CORS, json: sessionWith(corrected) });
    }
    if (pathname === '/api/pronunciation/assess/custom' && req.method() === 'POST') {
      return answerRecording(route, calls, next);
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  await page.goto(`/talk/${SESSION.id}`);
  await expect(page.getByTestId('correction-card')).toBeVisible();
  return calls;
}

/** Presses record, lets the fake microphone run for a moment, and presses stop. */
async function recordOnce(page: Page): Promise<void> {
  const panel = page.getByTestId('say-again-panel');
  await panel.getByRole('button', { name: /^(Ghi âm|Thử lại)$/ }).click();
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(900);
  await panel.getByRole('button', { name: 'Dừng và chấm điểm' }).click();
}

test('saying the corrected sentence is confirmed with a score and coloured words', async ({
  page,
  context,
}) => {
  const calls = await openCard(page, context, () => answer());
  await page.getByRole('button', { name: 'Nói lại' }).click();
  const panel = page.getByTestId('say-again-panel');
  await expect(panel).toContainText(CORRECTED);

  await recordOnce(page);

  const result = panel.getByTestId('say-again-answer');
  await expect(result).toHaveAttribute('data-kind', 'confirmed');
  await expect(result).toContainText('Đúng rồi');
  await expect(result).toContainText('87/100');
  await expect(result).toContainText('Tốt');
  // The words of feature 008: each with a rating, the wrong one marked.
  await expect(panel.locator('[data-rating="good"]')).toHaveCount(5);
  await expect(panel.locator('[data-rating="wrong"]')).toHaveCount(1);
  expect(calls.posted).toHaveLength(1);
  expect(calls.posted[0]?.text).toBe(CORRECTED);
  expect(calls.posted[0]?.bytes).toBeGreaterThan(1000);
  // The card itself is as it was.
  await expect(page.getByTestId('correction-card').locator('[data-line="said"]')).toHaveText(SAID);
});

test('a different sentence gets no score, and the learner can try again', async ({
  page,
  context,
}) => {
  let n = 0;
  const calls = await openCard(page, context, () =>
    ++n === 1 ? answer({ matchesSentence: false }) : answer(),
  );
  await page.getByRole('button', { name: 'Nói lại' }).click();
  await recordOnce(page);

  const panel = page.getByTestId('say-again-panel');
  const refused = panel.getByTestId('say-again-answer');
  await expect(refused).toHaveAttribute('data-kind', 'different');
  await expect(refused).toContainText('một câu khác');
  await expect(panel).not.toContainText('/100');
  await expect(panel.locator('[data-rating]')).toHaveCount(0);

  await recordOnce(page); // the button now says "Thử lại"
  await expect(panel.getByTestId('say-again-answer')).toHaveAttribute('data-kind', 'confirmed');
  expect(calls.posted).toHaveLength(2);
});

test('silence asks to record again and shows no score', async ({ page, context }) => {
  await openCard(page, context, () =>
    answer({
      quality: 'unusable',
      reasons: ['silent'],
      overall: null,
      accuracy: null,
      fluency: null,
      prosody: null,
      words: [],
      matchesSentence: false,
    }),
  );
  await page.getByRole('button', { name: 'Nói lại' }).click();
  await recordOnce(page);
  const result = page.getByTestId('say-again-answer');
  await expect(result).toHaveAttribute('data-kind', 'unusable');
  await expect(page.getByTestId('say-again-panel')).not.toContainText('/100');
});

test('a failed scoring shows a notice, keeps the conversation, and can be closed', async ({
  page,
  context,
}) => {
  await openCard(page, context, () => 503);
  await page.getByRole('button', { name: 'Nói lại' }).click();
  await recordOnce(page);
  await expect(page.getByTestId('say-again-notice')).toContainText('chưa sẵn sàng');
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await page.getByTestId('say-again-panel').getByRole('button', { name: 'Đóng' }).click();
  await expect(page.getByTestId('say-again-panel')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Nói lại' })).toBeVisible();
  await expect(page.getByTestId('correction-card')).toBeVisible();
});

test('a refused microphone shows the message and the conversation goes on', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  });
  await openCard(page, context, () => answer());
  await page.getByRole('button', { name: 'Nói lại' }).click();
  await page
    .getByTestId('say-again-panel')
    .getByRole('button', { name: /^Ghi âm$/ })
    .click();
  await expect(page.getByTestId('say-again-notice')).toContainText('chặn micro');
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});

test('a browser that cannot record has no "Nói lại" button', async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
  });
  await openCard(page, context, () => answer());
  await expect(page.getByRole('button', { name: 'Nói lại' })).toHaveCount(0);
  await expect(page.getByTestId('correction-card')).toBeVisible();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});

test('a sentence too long to be scored has no "Nói lại" button (T069)', async ({
  page,
  context,
}) => {
  const longest = `${'word '.repeat(39)}word.`;
  expect(longest).toHaveLength(CUSTOM_SENTENCE_MAX_LENGTH);
  await openCard(page, context, () => answer(), longest);
  await expect(page.getByRole('button', { name: 'Nói lại' })).toBeVisible();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await openCard(page, context, () => answer(), `${longest}.`);
  await expect(page.getByTestId('correction-card')).toContainText(`${longest}.`);
  await expect(page.getByRole('button', { name: 'Nói lại' })).toHaveCount(0);
});

// T062 (feature 012): screenshots for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/corrections --workers=1 -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure('figure: say it again, confirmed with coloured words', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 1000 });
  await openCard(page, context, () => answer());
  await page.getByRole('button', { name: 'Nói lại' }).click();
  await recordOnce(page);
  await expect(page.getByTestId('say-again-answer')).toHaveAttribute('data-kind', 'confirmed');
  await page.screenshot({ path: `${FIGURES}/012-say-again.png` });
});

// Accuracy First also covers pronunciation: the message just spoken is scored next to the reply.
const HEARD = 'Hello Sam, I would like to practise speaking.';

async function speakOnce(page: Page): Promise<void> {
  await pressSpeak(page);
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(900);
  await page.mouse.up();
  await expect(page.getByText(/What do you like to do on weekends\?/)).toBeVisible();
}

test('Accuracy First: the unclear word of a spoken message is named under it', async ({
  page,
  context,
}) => {
  const spoken = answer({
    words: [word('Hello', 0, 'good'), word('practise', 6, 'wrong')],
    hints: [
      {
        group: 'cluster',
        severity: 3,
        wordIndexes: [6],
        titleVi: 'Cụm phụ âm',
        messageVi: 'Đọc đủ cả âm /p/ và /r/.',
      },
    ],
  });
  const calls = await openCard(page, context, () => spoken, CORRECTED, 'accuracy_first');
  await speakOnce(page);

  const note = page.getByRole('complementary', { name: 'Gợi ý phát âm' });
  await expect(note).toContainText('practise');
  await expect(note).toContainText('Đọc đủ cả âm /p/ và /r/.');
  await expect(note).not.toContainText('Hello');
  expect(calls.posted).toHaveLength(1);
  expect(calls.posted[0]?.text).toBe(HEARD);
  expect(calls.posted[0]?.bytes).toBeGreaterThan(1000);
});

test('Accuracy First: a busy scorer leaves the conversation as it is', async ({
  page,
  context,
}) => {
  const calls = await openCard(page, context, () => 503, CORRECTED, 'accuracy_first');
  await speakOnce(page);
  await expect.poll(() => calls.posted.length).toBe(1);
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await expect(page.getByText(/Phát âm:|Từ cần phát âm/)).toHaveCount(0);
});

test('Balanced: a spoken message is not scored', async ({ page, context }) => {
  const calls = await openCard(page, context, () => answer());
  await speakOnce(page);
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  expect(calls.posted).toHaveLength(0);
});
