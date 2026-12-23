import type { AuthResponse, Me, SessionDetail } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { pressEnterToSend } from './support/talk-room';

// T042 (feature 003, US1): start Free talk → the opener → send a message → the reply appears.
// REST is mocked with page.route; Socket.IO goes to e2e/support/mock-conversation-gateway.mjs.

const ORIGIN = 'http://127.0.0.1:3100';
const MOCK_SOCKET = 'http://127.0.0.1:3101';
const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST',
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

const OPENER = "Hi, I'm Sam! It's nice to meet you. How's your day going so far?";
const SESSION: SessionDetail = {
  id: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11',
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
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e12',
      seq: 1,
      author: 'partner',
      content: OPENER,
      state: 'complete',
      createdAt: '2026-12-05T08:00:01.000Z',
      hasRecording: false,
      audioDurationMs: null,
      corrections: [],
      videos: [],
      videoOffer: null,
      images: [],
      imageStep: null,
    },
  ],
};

const ENDED_SESSION: SessionDetail = {
  ...SESSION,
  id: '9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f',
  status: 'ended',
  endedAt: '2026-12-05T08:05:42.000Z',
  durationSec: 342,
  turnCount: 3,
};

// Its own session: the drop only cuts this one, the other tests share the mock gateway.
const DROP_SESSION: SessionDetail = { ...SESSION, id: '3e8a1b2c-5d4f-4a7b-9c0d-1e2f3a4b5c6d' };

// Socket.IO long-polls stay open: drop them quietly when a test ends.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function signedInLearner(page: Page, context: BrowserContext): Promise<{ created: number }> {
  const seen = { created: 0 };
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  // Socket.IO (long polling): forwarded to the mock gateway. The websocket upgrade to
  // gateway.test fails and the client stays on polling, which is enough for this test.
  await page.route('http://gateway.test/socket.io/**', async (route) => {
    const url = route.request().url().replace('http://gateway.test', MOCK_SOCKET);
    const response = await route.fetch({ url });
    await route.fulfill({ response });
  });
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/api/auth/refresh') {
      const body: AuthResponse = { accessToken: 'token', user: LEARNER };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (pathname === '/api/sessions' && req.method() === 'POST') {
      seen.created++;
      expect(req.postDataJSON()).toEqual({ mode: 'free', lengthMin: 10 });
      return route.fulfill({ status: 201, headers: CORS, json: SESSION });
    }
    if (pathname === `/api/sessions/${SESSION.id}`) {
      return route.fulfill({ status: 200, headers: CORS, json: SESSION });
    }
    if (pathname === `/api/sessions/${DROP_SESSION.id}`) {
      return route.fulfill({ status: 200, headers: CORS, json: DROP_SESSION });
    }
    if (pathname === `/api/sessions/${ENDED_SESSION.id}`) {
      return route.fulfill({ status: 200, headers: CORS, json: ENDED_SESSION });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  return seen;
}

test('start Free talk → opener → send → the reply appears', async ({ page, context }) => {
  const gateway = await signedInLearner(page, context);
  await page.goto('/talk');
  await page.getByRole('button', { name: 'Bắt đầu' }).click();
  await expect(page).toHaveURL(new RegExp(`/talk/${SESSION.id}$`));
  expect(gateway.created).toBe(1);

  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  await expect(messages.getByText(OPENER)).toBeVisible();

  const box = page.getByLabel('Tin nhắn của bạn');
  const send = page.getByRole('button', { name: 'Gửi' });
  await expect(send).toBeDisabled();
  await expect(page.getByText('Đang kết nối…')).toBeHidden();
  await box.fill('Hello Sam, I am Lan');
  await pressEnterToSend(page);

  await expect(messages.locator('[data-author="learner"]')).toHaveText(/Hello Sam, I am Lan/);
  await expect(
    messages.locator('[data-author="partner"]').getByText(/What do you like to do on weekends\?/),
  ).toBeVisible();
  await expect(box).toHaveValue('');
  await expect(box).toBeEnabled();
});

test('the composer refuses more than 1,000 characters', async ({ page, context }) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${SESSION.id}`);
  await page.getByLabel('Tin nhắn của bạn').fill('a'.repeat(1001));
  await expect(page.getByText(/dài quá 1\.000 ký tự/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gửi' })).toBeDisabled();
});

test('Stop keeps the partial reply, marked "Đã dừng" (T053, US2)', async ({ page, context }) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${SESSION.id}`);
  const box = page.getByLabel('Tin nhắn của bạn');
  // The screen is open (the box exists) before "connecting" can be told apart from "not rendered yet".
  await expect(box).toBeVisible();
  await expect(page.getByText('Đang kết nối…')).toBeHidden();
  await box.fill('Tell me a long story');
  await pressEnterToSend(page);

  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  await expect(messages.locator('[data-author="partner"]').last()).toContainText('Once upon');
  await page.getByRole('button', { name: 'Dừng' }).click();

  const stopped = messages.locator('[data-author="partner"]').last();
  await expect(stopped.getByTestId('stopped-badge')).toHaveText('Đã dừng');
  await expect(stopped).not.toContainText('What would you do next?');
  await expect(page.getByRole('button', { name: 'Gửi' })).toBeVisible();
  await expect(box).toBeEnabled();
});

test('a failed reply shows a notice and keeps the learner message (T053)', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${SESSION.id}`);
  const box = page.getByLabel('Tin nhắn của bạn');
  // The screen is open (the box exists) before "connecting" can be told apart from "not rendered yet".
  await expect(box).toBeVisible();
  await expect(page.getByText('Đang kết nối…')).toBeHidden();
  await box.fill('hi trigger:blocked');
  await pressEnterToSend(page);

  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  await expect(messages.locator('[data-author="learner"]')).toHaveText(/hi trigger:blocked/);
  await expect(page.getByText(/không thể trả lời tin nhắn này/)).toBeVisible();
  await expect(box).toBeEnabled();
});

test('Kết thúc asks first; cancel keeps talking, confirm ends it read-only (T066, US4)', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${SESSION.id}`);
  const box = page.getByLabel('Tin nhắn của bạn');
  // The screen is open (the box exists) before "connecting" can be told apart from "not rendered yet".
  await expect(box).toBeVisible();
  await expect(page.getByText('Đang kết nối…')).toBeHidden();

  await page.getByRole('button', { name: 'Kết thúc' }).click();
  const dialog = page.getByRole('dialog', { name: 'Kết thúc cuộc trò chuyện?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Tiếp tục nói' }).click();
  await expect(dialog).toBeHidden();
  await expect(box).toBeEnabled();

  await page.getByRole('button', { name: 'Kết thúc' }).click();
  await dialog.getByRole('button', { name: 'Kết thúc' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Cuộc trò chuyện đã kết thúc · 42 giây · 1 lượt',
  );
  await expect(box).toBeHidden();
  await expect(page.getByRole('button', { name: 'Kết thúc' })).toBeHidden();
  await expect(page.getByRole('list', { name: 'Tin nhắn' }).getByText(OPENER)).toBeVisible();
});

test('an ended conversation opens read-only with its summary (T066)', async ({ page, context }) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${ENDED_SESSION.id}`);
  await expect(page.getByRole('list', { name: 'Tin nhắn' }).getByText(OPENER)).toBeVisible();
  await expect(
    page.getByText('Cuộc trò chuyện đã kết thúc · 5 phút 42 giây · 3 lượt'),
  ).toBeVisible();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Kết thúc' })).toBeHidden();
});

test('a dropped connection shows the banner, reconnects by itself and chat works (T077, US6)', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await signedInLearner(page, context);
  await page.goto(`/talk/${DROP_SESSION.id}`);
  const box = page.getByLabel('Tin nhắn của bạn');
  const banner = page.getByTestId('connection-banner');
  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  await expect(box).toBeEnabled(); // joined, so the drop below is a real disconnect
  await expect(banner).toBeHidden();

  // The network is gone for 6 s: the banner shows within 5 s and sending is off.
  await fetch(`${MOCK_SOCKET}/__drop?session=${DROP_SESSION.id}&ms=6000`);
  await expect(banner).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText('Đang kết nối…')).toBeVisible();
  await box.fill('typed while offline');
  await expect(page.getByRole('button', { name: 'Gửi' })).toBeDisabled();
  await box.fill('');

  // It comes back by itself, without a reload; the list is the stored one, nothing twice.
  await expect(banner).toBeHidden({ timeout: 30_000 });
  await expect(box).toBeEnabled();
  await expect(messages.getByText(OPENER)).toHaveCount(1);

  await box.fill('Hello again, Sam');
  await pressEnterToSend(page);
  await expect(
    messages.locator('[data-author="partner"]').getByText(/What do you like to do on weekends\?/),
  ).toBeVisible();
});
