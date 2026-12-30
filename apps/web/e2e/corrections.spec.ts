import type { AuthResponse, Me, SessionDetail } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { pressEnterToSend } from './support/talk-room';

// T026 (feature 012, US1): the correction card appears under the learner's message, with its four
// lines; a correct message gets none; the card is still there after a reload. REST is mocked with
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

const OPEN_SESSION: SessionDetail = {
  id: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c21',
  mode: 'free',
  status: 'open',
  cefrLevel: 'B1',
  startedAt: '2026-12-05T08:00:00.000Z',
  endedAt: null,
  durationSec: null,
  turnCount: 0,
  topicTitle: null,
  topicKind: null,
  targetWords: null,
  imageTheme: null,
  topic: null,
  usedWords: [],
  messages: [
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e21',
      seq: 1,
      author: 'partner',
      content: "Hi, I'm Sam!",
    },
  ],
};

/** A session already stored with one card on the learner's message (what a reload reads). */
const STORED_SESSION: SessionDetail = {
  ...OPEN_SESSION,
  id: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c22',
  turnCount: 1,
  messages: [
    ...OPEN_SESSION.messages,
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e22',
      seq: 2,
      author: 'learner',
      content: SAID,
      corrections: [
        {
          id: '9d1e2f3a-4b5c-4d6e-8f70-0a1b2c3d4e5f',
          messageId: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e22',
          kind: 'grammar',
          category: 'tense',
          said: SAID,
          wrong: 'I go',
          corrected: 'Yesterday I went to the supermarket.',
          natural: 'I went grocery shopping yesterday.',
          explanationVi: 'Dùng quá khứ đơn khi nói về việc đã xảy ra.',
          dismissed: false,
        },
      ],
    },
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e23',
      seq: 3,
      author: 'partner',
      content: 'Oh, nice! What did you buy?',
    },
  ],
};

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function signedInLearner(
  page: Page,
  context: BrowserContext,
  extraSessions: SessionDetail[] = [],
  mode: Me['profile']['correctionMode'] = 'balanced',
): Promise<void> {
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
      const user = { ...LEARNER, profile: { ...LEARNER.profile, correctionMode: mode } };
      const body: AuthResponse = { accessToken: 'token', user };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    for (const session of [OPEN_SESSION, STORED_SESSION, ...extraSessions]) {
      if (pathname === `/api/sessions/${session.id}`) {
        return route.fulfill({ status: 200, headers: CORS, json: session });
      }
    }
    if (req.method() === 'POST' && pathname.endsWith('/dismiss')) {
      dismissCalls.push(pathname);
      return route.fulfill({ status: 204, headers: CORS });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
}

/** The dismiss calls the page made (T040: "this is not a mistake"). */
const dismissCalls: string[] = [];

async function send(page: Page, text: string): Promise<void> {
  const box = page.getByLabel('Tin nhắn của bạn');
  await expect(box).toBeVisible();
  await expect(page.getByText('Đang kết nối…')).toBeHidden();
  await box.fill(text);
  await pressEnterToSend(page);
}

test('a mistake that matters shows a four-line card under the learner message', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${OPEN_SESSION.id}`);
  await send(page, SAID);

  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  const learner = messages.locator('[data-author="learner"]').last();
  const card = learner.getByTestId('correction-card');
  await expect(card).toBeVisible();

  await expect(card.getByText('Bạn nói', { exact: true })).toBeVisible();
  await expect(card.getByText('Đúng là', { exact: true })).toBeVisible();
  await expect(card.getByText('Tự nhiên hơn', { exact: true })).toBeVisible();
  await expect(card.getByText('Vì sao', { exact: true })).toBeVisible();
  await expect(card.locator('[data-line="said"]')).toHaveText(SAID);
  await expect(card.getByTestId('wrong-part')).toHaveText('I go');
  await expect(card.locator('[data-line="corrected"]')).toHaveText(
    'Yesterday I went to the supermarket.',
  );
  await expect(card.locator('[data-line="natural"]')).toHaveText(
    'I went grocery shopping yesterday.',
  );
  await expect(card.locator('[data-line="why"]')).toContainText('Giải thích');

  // English lines are marked English, the explanation Vietnamese.
  await expect(card.locator('[data-line="corrected"]')).toHaveAttribute('lang', 'en');
  await expect(card.locator('[data-line="why"]')).toHaveAttribute('lang', 'vi');
  // The card belongs to the learner message, not the partner's reply.
  await expect(
    messages.locator('[data-author="partner"]').getByTestId('correction-card'),
  ).toHaveCount(0);
});

test('the composer is free as soon as the reply is done, with the card on screen', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${OPEN_SESSION.id}`);
  await send(page, SAID);
  await expect(page.getByTestId('correction-card')).toBeVisible();
  const box = page.getByLabel('Tin nhắn của bạn');
  await expect(box).toBeEnabled();
  await box.fill('I like music.');
  await expect(page.getByRole('button', { name: 'Gửi' })).toBeEnabled();
});

test('a correct message gets no card', async ({ page, context }) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${OPEN_SESSION.id}`);
  await send(page, 'I like music.');

  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  await expect(messages.locator('[data-author="learner"]').last()).toHaveText(/I like music\./);
  await expect(
    messages.locator('[data-author="partner"]').getByText(/What do you like to do on weekends\?/),
  ).toBeVisible();
  await expect(page.getByTestId('correction-card')).toHaveCount(0);
});

test('the card is still under the message after a reload', async ({ page, context }) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${STORED_SESSION.id}`);

  const learner = page.getByRole('list', { name: 'Tin nhắn' }).locator('[data-author="learner"]');
  const card = learner.getByTestId('correction-card');
  await expect(card).toBeVisible();
  await expect(card.locator('[data-line="said"]')).toHaveText(SAID);
  await expect(card.getByTestId('wrong-part')).toHaveText('I go');

  await page.reload();
  await expect(learner.getByTestId('correction-card')).toHaveCount(1);
  await expect(
    learner.getByTestId('correction-card').locator('[data-line="corrected"]'),
  ).toHaveText('Yesterday I went to the supermarket.');
});

// T036 (feature 016, US3): the learner's own earlier sentence with the same problem.
const EARLIER = {
  said: 'Last week I meet my friend.',
  corrected: 'Last week I met my friend.',
  at: '2026-12-01T08:00:00.000Z',
};

test('a mistake made before shows the earlier sentence under the card; a new one does not', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${OPEN_SESSION.id}`);
  await send(page, SAID);
  await expect(page.getByTestId('correction-card')).toHaveCount(1);
  await expect(page.getByText('Lỗi này bạn từng mắc')).toHaveCount(0);

  await send(page, 'Yesterday I go to the market.');
  const cards = page.getByTestId('correction-card');
  await expect(cards).toHaveCount(2);
  const earlier = cards.last().getByTestId('earlier-mistake');
  await expect(earlier).toContainText('Lỗi này bạn từng mắc');
  await expect(earlier.locator('time')).toContainText('1/12/26');
  await expect(earlier.getByText(EARLIER.said)).toHaveAttribute('lang', 'en');
  await expect(earlier.getByText(EARLIER.corrected)).toHaveAttribute('lang', 'en');
  await expect(cards.first().getByTestId('earlier-mistake')).toHaveCount(0);
});

test('the earlier sentence is still on the card after a reload', async ({ page, context }) => {
  const again: SessionDetail = {
    ...STORED_SESSION,
    id: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c25',
    messages: STORED_SESSION.messages.map((message) => ({
      ...message,
      corrections: message.corrections.map((card) => ({ ...card, earlier: EARLIER })),
    })),
  };
  await signedInLearner(page, context, [again]);
  await page.goto(`/talk/${again.id}`);
  await expect(page.getByTestId('earlier-mistake')).toContainText(EARLIER.said);
  await page.reload();
  await expect(page.getByTestId('earlier-mistake')).toContainText(EARLIER.corrected);
});

test('Fluency First shows no card, even for a mistake that changes the meaning', async ({
  page,
  context,
}) => {
  const fluent: SessionDetail = { ...OPEN_SESSION, id: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c24' };
  await signedInLearner(page, context, [fluent], 'fluency_first');
  await fetch(`http://127.0.0.1:3101/__mode?session=${fluent.id}&mode=fluency_first`);
  await page.goto(`/talk/${fluent.id}`);
  await expect(page.getByRole('button', { name: /Sửa lỗi: Ưu tiên trôi chảy/ })).toBeVisible();
  await send(page, SAID);

  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  await expect(messages.locator('[data-author="learner"]').last()).toContainText(SAID);
  await expect(
    messages.locator('[data-author="partner"]').getByText(/What do you like to do on weekends\?/),
  ).toBeVisible();
  await expect(page.getByTestId('correction-card')).toHaveCount(0);
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});

test('"Đây không phải lỗi" greys the card and is sent once (US5)', async ({ page, context }) => {
  dismissCalls.length = 0;
  await signedInLearner(page, context);
  await page.goto(`/talk/${STORED_SESSION.id}`);
  const card = page.getByTestId('correction-card');
  await expect(card).toHaveAttribute('data-dismissed', 'false');

  await card.getByRole('button', { name: 'Đây không phải lỗi' }).click();

  await expect(card).toHaveAttribute('data-dismissed', 'true');
  await expect(card.getByText('Đã đánh dấu: không phải lỗi.')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Đây không phải lỗi' })).toHaveCount(0);
  expect(dismissCalls).toEqual([
    `/api/sessions/${STORED_SESSION.id}/mistakes/9d1e2f3a-4b5c-4d6e-8f70-0a1b2c3d4e5f/dismiss`,
  ]);
});

// T046 (feature 012, US4): Accuracy First shows several cards under one message.
test('Accuracy First: two mistakes give two cards in the order of the sentence', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context, [], 'accuracy_first');
  await page.goto(`/talk/${OPEN_SESSION.id}`);
  await expect(page.getByRole('button', { name: /Sửa lỗi: Ưu tiên chính xác/ })).toBeVisible();
  await send(page, 'Yesterday I go to the shop and buy a apple.');

  const cards = page.getByTestId('correction-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0).getByTestId('wrong-part')).toHaveText('I go');
  await expect(cards.nth(1).getByTestId('wrong-part')).toHaveText('a apple');
  for (const n of [0, 1]) {
    await expect(cards.nth(n).locator('[data-line]')).toHaveCount(4);
  }
  await expect(page.getByTestId('hidden-cards')).toHaveCount(0);
});

test('Accuracy First: a place that is not certain is a nudge, not a card', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context, [], 'accuracy_first');
  await page.goto(`/talk/${OPEN_SESSION.id}`);
  await send(page, 'I go to the park for doing sport.');

  await expect(page.getByRole('complementary', { name: 'Chỗ nên xem lại' })).toContainText(
    'for doing sport',
  );
  await expect(page.getByTestId('correction-card')).toHaveCount(0);
});

test('Accuracy First: four mistakes show three cards and say one more was saved', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context, [], 'accuracy_first');
  await page.goto(`/talk/${OPEN_SESSION.id}`);
  await send(page, 'Yesterday I go to school and I see he friend with a apple.');

  const cards = page.getByTestId('correction-card');
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0).getByTestId('wrong-part')).toHaveText('I go');
  await expect(cards.nth(2).getByTestId('wrong-part')).toHaveText('he friend');
  await expect(page.getByTestId('hidden-cards')).toHaveText('Còn 1 lỗi đã lưu');
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});

// T062 (feature 012): screenshots for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/corrections --workers=1 -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure('figure: a correction card under the learner message', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await signedInLearner(page, context);
  await page.goto(`/talk/${OPEN_SESSION.id}`);
  await send(page, SAID);
  const card = page.getByTestId('correction-card');
  await expect(card).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/012-card.png` });
});

figure('figure: three cards and the saved-mistakes line', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 1500 });
  await signedInLearner(page, context, [], 'accuracy_first');
  await page.goto(`/talk/${OPEN_SESSION.id}`);
  await send(page, 'Yesterday I go to school and I see he friend with a apple.');
  await expect(page.getByTestId('correction-card')).toHaveCount(3);
  await expect(page.getByTestId('hidden-cards')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/012-three-cards.png` });
});

figure('figure: a mistake made before', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await signedInLearner(page, context);
  await page.goto(`/talk/${OPEN_SESSION.id}`);
  await send(page, 'Yesterday I go to the market.');
  await expect(page.getByTestId('earlier-mistake')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/016-earlier-mistake.png` });
});
