import type { AuthResponse, Me, SessionDetail } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

// T016 (feature 012, US2): the correction mode is Cân bằng by default, can be changed in the
// settings, before a session and in the chat header, and is kept after a reload. The gateway is
// mocked and keeps the profile in memory, like user-svc would; Socket.IO goes to the mock gateway.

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
      content: "Hi, I'm Sam! How's your day going so far?",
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

interface Gateway {
  patches: object[];
  /** Set to make the next save fail. */
  failNext: boolean;
}

/** A signed-in, onboarded learner whose profile the mock keeps (and loses nothing on reload). */
async function signedInLearner(page: Page, context: BrowserContext): Promise<Gateway> {
  let me: Me = structuredClone(LEARNER);
  const seen: Gateway = { patches: [], failNext: false };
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
      const body: AuthResponse = { accessToken: 'token', user: me };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (pathname === '/api/users/me' && req.method() === 'PATCH') {
      if (seen.failNext) {
        seen.failNext = false;
        return route.fulfill({
          status: 503,
          headers: CORS,
          json: { code: 'UPSTREAM_UNAVAILABLE' },
        });
      }
      const changes = req.postDataJSON() as Partial<Me['profile']>;
      seen.patches.push(changes);
      me = { ...me, profile: { ...me.profile, ...changes } };
      return route.fulfill({ status: 200, headers: CORS, json: me });
    }
    if (pathname === `/api/sessions/${SESSION.id}`) {
      return route.fulfill({ status: 200, headers: CORS, json: SESSION });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  return seen;
}

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('the default mode is Cân bằng and each mode says what it does', async ({ page, context }) => {
  await signedInLearner(page, context);
  await page.goto('/settings');

  const group = page.getByRole('group', { name: 'Cách sửa lỗi' });
  await expect(group.getByRole('radio', { name: 'Cân bằng' })).toBeChecked();
  await expect(group.getByRole('radio', { name: 'Ưu tiên trôi chảy' })).not.toBeChecked();
  await expect(group.getByRole('radio', { name: 'Ưu tiên chính xác' })).not.toBeChecked();
  await expect(group.getByText(/không ngắt lời/)).toBeVisible();
  await expect(group.getByText(/đổi nghĩa/)).toBeVisible();
  await expect(group.getByText(/từng lỗi/)).toBeVisible();
});

test('a mode chosen in the settings is saved and kept after a reload', async ({
  page,
  context,
}) => {
  const gateway = await signedInLearner(page, context);
  await page.goto('/settings');

  await page.getByRole('radio', { name: 'Ưu tiên chính xác' }).check();
  await expect(page.getByText('Đã lưu. Áp dụng từ lượt nói sau.')).toBeVisible();
  expect(gateway.patches).toEqual([{ correctionMode: 'accuracy_first' }]);

  await page.reload();
  await expect(page.getByRole('radio', { name: 'Ưu tiên chính xác' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Cân bằng' })).not.toBeChecked();
});

test('the mode can be chosen before starting a session, and is still there on the next visit', async ({
  page,
  context,
}) => {
  const gateway = await signedInLearner(page, context);
  await page.goto('/talk');

  await expect(page.getByRole('radio', { name: 'Cân bằng' })).toBeChecked();
  await page.getByRole('radio', { name: 'Ưu tiên trôi chảy' }).check();
  await expect(page.getByText('Đã lưu. Áp dụng từ lượt nói sau.')).toBeVisible();
  expect(gateway.patches).toEqual([{ correctionMode: 'fluency_first' }]);

  await page.reload();
  await expect(page.getByRole('radio', { name: 'Ưu tiên trôi chảy' })).toBeChecked();
});

test('the chat header always shows the mode and switches it during the session', async ({
  page,
  context,
}) => {
  const gateway = await signedInLearner(page, context);
  await page.goto(`/talk/${SESSION.id}`);

  const header = page.getByRole('button', { name: /Sửa lỗi: Cân bằng/ });
  await expect(header).toBeVisible();
  await header.click();
  await page
    .getByRole('group', { name: 'Cách sửa lỗi của bạn AI' })
    .getByRole('radio', { name: 'Ưu tiên chính xác' })
    .check();

  await expect(page.getByRole('button', { name: /Sửa lỗi: Ưu tiên chính xác/ })).toBeVisible();
  expect(gateway.patches).toEqual([{ correctionMode: 'accuracy_first' }]);

  await page.reload();
  await expect(page.getByRole('button', { name: /Sửa lỗi: Ưu tiên chính xác/ })).toBeVisible();
});

test('a mode that cannot be saved says so and keeps the old one', async ({ page, context }) => {
  const gateway = await signedInLearner(page, context);
  await page.goto('/settings');

  gateway.failNext = true;
  await page.getByRole('radio', { name: 'Ưu tiên trôi chảy' }).click();
  await expect(page.getByText('Chưa lưu được cách sửa lỗi. Vui lòng thử lại.')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Cân bằng' })).toBeChecked();
  expect(gateway.patches).toEqual([]);
});

// T062 (feature 012): screenshots for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/corrections --workers=1 -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure('figure: the three correction modes in the settings', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await signedInLearner(page, context);
  await page.goto('/settings');
  const group = page.getByRole('group', { name: 'Cách sửa lỗi' });
  await expect(group.getByRole('radio', { name: 'Cân bằng' })).toBeChecked();
  await group.screenshot({ path: `${FIGURES}/012-mode-picker.png` });
});
