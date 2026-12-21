import type { AuthResponse, Me, SessionDetail, SessionPlan } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

// T031 (feature 009, US6): chọn kiểu nhân vật (Tự động / 3D / 2D) trong Cài đặt được giữ trên
// thiết bị và áp dụng khi mở phòng học.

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
    nativeLanguage: 'vi',
    avatarUrl: null,
    onboardingCompleted: true,
  },
};

const SESSION_ID = '9c000000-0000-4000-8000-200000000001';
const PLAN: SessionPlan = {
  lengthMin: 10,
  role: 'partner',
  stage: 'greeting',
  stageIndex: 0,
  stageTurns: 0,
  stageStartedAt: '2026-12-21T10:00:00.000Z',
  startedAt: '2026-12-21T10:00:00.000Z',
  endsAt: '2026-12-21T10:10:00.000Z',
  warmupSkipped: false,
  hostTurnDue: null,
  practice: null,
};

const SESSION: SessionDetail = {
  id: SESSION_ID,
  mode: 'free',
  status: 'open',
  cefrLevel: 'B1',
  startedAt: '2026-12-21T10:00:00.000Z',
  endedAt: null,
  durationSec: null,
  turnCount: 0,
  topicTitle: null,
  topicKind: null,
  targetWords: null,
  imageTheme: null,
  lengthMin: 10,
  role: 'partner',
  plan: PLAN,
  topic: null,
  usedWords: [],
  messages: [
    {
      id: '5a2d7c0e-1b3f-4e6a-8d9c-200000000001',
      seq: 1,
      author: 'partner',
      content: 'Hi! I am Sam. How are you today?',
      state: 'complete',
      createdAt: '2026-12-21T10:00:01.000Z',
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

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function setupRoutes(page: Page, context: BrowserContext) {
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
      const body: AuthResponse = { accessToken: 'token', user: LEARNER };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (pathname === `/api/sessions/${SESSION_ID}`) {
      return route.fulfill({ status: 200, headers: CORS, json: SESSION });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
}

test('chọn 2D trong Cài đặt được nhớ qua reload và không hiện thông báo fallback khi vào phòng', async ({
  page,
  context,
}) => {
  await setupRoutes(page, context);
  await page.goto('/settings');

  const section = page.getByRole('group', { name: 'Nhân vật' });
  await expect(section.getByRole('radio', { name: 'Tự động' })).toBeChecked();

  await section.getByRole('radio', { name: '2D' }).check();
  await expect(section.getByRole('radio', { name: '2D' })).toBeChecked();
  await expect(section.getByText('Đã áp dụng cho thiết bị này.')).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem('echo.avatar'))).toBe('2d');

  await page.reload();
  await expect(
    page.getByRole('group', { name: 'Nhân vật' }).getByRole('radio', { name: '2D' }),
  ).toBeChecked();

  await page.goto(`/talk/${SESSION_ID}`);
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await expect(page.getByTestId('avatar-panel')).toHaveAttribute('data-avatar-mode', '2d');
  await expect(page.getByTestId('avatar-2d')).toBeVisible();
  await expect(page.getByTestId('avatar-fallback-notice')).toHaveCount(0);
});

test('lựa chọn Tự động và 3D trong Cài đặt cũng được nhớ qua reload', async ({ page, context }) => {
  await setupRoutes(page, context);
  await page.goto('/settings');

  const section = page.getByRole('group', { name: 'Nhân vật' });
  await section.getByRole('radio', { name: '3D' }).check();
  expect(await page.evaluate(() => window.localStorage.getItem('echo.avatar'))).toBe('3d');

  await page.reload();
  await expect(
    page.getByRole('group', { name: 'Nhân vật' }).getByRole('radio', { name: '3D' }),
  ).toBeChecked();

  await page
    .getByRole('group', { name: 'Nhân vật' })
    .getByRole('radio', { name: 'Tự động' })
    .check();
  await page.reload();
  await expect(
    page.getByRole('group', { name: 'Nhân vật' }).getByRole('radio', { name: 'Tự động' }),
  ).toBeChecked();
});
