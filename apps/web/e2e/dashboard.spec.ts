import type {
  AuthResponse,
  LearningPath,
  Me,
  SessionPage,
  SessionSummary,
} from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page, Route } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:3100';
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

const SESSION_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b9002';

function makeSeries(days: 7 | 30, populated: boolean) {
  return Array.from({ length: days }, (_, i) => {
    const day = `2026-12-${String((i % 28) + 1).padStart(2, '0')}`;
    const active = populated && i === days - 1;
    return {
      day,
      minutes: active ? 15.5 : 0,
      sessions: active ? 2 : 0,
      wpmAvg: active ? 118 : null,
      pronunciationAvg: active ? 86 : null,
      pronunciationAttempts: active ? 3 : 0,
    };
  });
}

function makeProgress(days: 7 | 30, populated: boolean) {
  return {
    days,
    streak: populated ? 4 : 0,
    totalMinutes: populated ? 15.5 : 0,
    totalSessions: populated ? 2 : 0,
    wpmAvg: populated ? 118 : null,
    pronunciationAvg: populated ? 86 : null,
    series: makeSeries(days, populated),
  };
}

const ENDED_SESSION: SessionSummary = {
  id: SESSION_ID,
  mode: 'free',
  status: 'ended',
  cefrLevel: 'B1',
  startedAt: '2026-12-15T08:00:00.000Z',
  endedAt: '2026-12-15T08:05:42.000Z',
  durationSec: 342,
  turnCount: 6,
  topicTitle: null,
  topicKind: null,
  targetWords: null,
  imageTheme: null,
};

const PATH: LearningPath = {
  goals: ['travel'],
  startLevel: 'B1',
  level: 'B2',
  done: 1,
  total: 5,
  levels: [
    { level: 'B1', done: 6, total: 6 },
    { level: 'B2', done: 1, total: 5 },
    { level: 'C1', done: 0, total: 3 },
  ],
  thisWeek: 2,
  next: [
    {
      id: '5a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d',
      kind: 'library',
      title: 'When your flight is cancelled',
      summaryVi: 'Xử lý khi chuyến bay bị huỷ.',
      category: 'travel',
      level: 'B2',
      targetWordCount: 8,
      createdAt: '2026-12-15T08:00:00.000Z',
    },
  ],
};

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function setupDashboard(page: Page, context: BrowserContext, populated: boolean) {
  const seenDays: string[] = [];
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('**/api/**', (route) => handleDashboardRoute(route, populated, seenDays));
  return { seenDays };
}

function handleDashboardRoute(route: Route, populated: boolean, seenDays: string[]) {
  const req = route.request();
  const url = new URL(req.url());
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  if (url.pathname === '/api/auth/refresh') {
    const body: AuthResponse = { accessToken: 'token', user: LEARNER };
    return route.fulfill({ status: 200, headers: CORS, json: body });
  }
  if (url.pathname === '/api/users/me/progress') {
    const param = url.searchParams.get('days') ?? '7';
    seenDays.push(param);
    const days = param === '30' ? 30 : 7;
    return route.fulfill({ status: 200, headers: CORS, json: makeProgress(days, populated) });
  }
  if (url.pathname === '/api/topics/path') {
    return route.fulfill({ status: 200, headers: CORS, json: PATH });
  }
  if (url.pathname === '/api/sessions') {
    const body: SessionPage = {
      items: populated ? [ENDED_SESSION] : [],
      page: 1,
      pageSize: 20,
      total: populated ? 1 : 0,
    };
    return route.fulfill({ status: 200, headers: CORS, json: body });
  }
  return route.fulfill({ status: 404, headers: CORS, json: { code: 'NOT_FOUND', message: 'no' } });
}

test('shows friendly empty state for a new learner and accessible chart table', async ({
  page,
  context,
}) => {
  await setupDashboard(page, context, false);
  await page.goto('/dashboard');

  await expect(page.getByTestId('dashboard-summary')).toContainText('0 ngày');
  await expect(page.getByTestId('dashboard-summary')).toContainText('0 phút');
  await expect(page.getByTestId('dashboard-empty')).toBeVisible();
  await expect(
    page.getByTestId('dashboard-empty').getByRole('link', { name: 'Bắt đầu luyện nói' }),
  ).toHaveAttribute('href', '/talk');
  await expect(
    page.getByRole('table', { name: 'Bảng số liệu luyện tập theo ngày' }),
  ).toBeAttached();
});

test('shows streak, minutes, pronunciation avg, 7/30-day SVG chart toggle, and recent sessions linking to reports', async ({
  page,
  context,
}) => {
  const { seenDays } = await setupDashboard(page, context, true);
  await page.goto('/dashboard');

  const summary = page.getByTestId('dashboard-summary');
  await expect(summary).toContainText('4 ngày');
  await expect(summary).toContainText('15.5 phút');
  await expect(summary).toContainText('118 từ/phút');
  await expect(summary).toContainText('86/100');
  await expect(page.getByTestId('dashboard-empty')).toHaveCount(0);

  const table = page.getByRole('table', { name: 'Bảng số liệu luyện tập theo ngày' });
  await expect(table.locator('tbody tr')).toHaveCount(7);

  await page.getByRole('button', { name: '30 ngày' }).click();
  await expect.poll(() => seenDays.includes('30')).toBe(true);
  await expect(table.locator('tbody tr')).toHaveCount(30);

  const recent = page.getByTestId('recent-sessions-list');
  await expect(recent).toContainText('Trò chuyện tự do');
  await expect(recent.getByRole('link', { name: 'Xem báo cáo' })).toHaveAttribute(
    'href',
    `/history/${SESSION_ID}`,
  );
});

test('proposes the next topics for the learner goals', async ({ page, context }) => {
  await setupDashboard(page, context, true);
  await page.goto('/dashboard');

  const card = page.getByTestId('dashboard-next-step');
  await expect(card).toContainText('Mục tiêu: Du lịch');
  await expect(card).toContainText('Thử lên B2');
  const levels = card.getByRole('list', { name: 'Lộ trình theo trình độ' }).getByRole('listitem');
  await expect(levels).toHaveText([/B1.*Đã xong/, /B2.*Đang luyện.*1\/5/, /C1.*Sắp tới.*0\/3/]);
  await expect(card).toContainText('7 ngày qua: 2/3 chủ đề');
  await expect(card).toContainText('xong B2 khoảng');
  await expect(card.getByRole('link', { name: 'When your flight is cancelled' })).toHaveAttribute(
    'href',
    `/topics/${PATH.next[0]?.id}`,
  );
});

// T067 (feature 010): dashboard screenshots, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/dashboard.spec.ts --workers=1 -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;
const FIGURE_VIEWPORT = { width: 1280, height: 900 };

figure('figure: populated progress dashboard', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  await setupDashboard(page, context, true);
  await page.goto('/dashboard');
  await expect(page.getByTestId('dashboard-summary')).toContainText('4 ngày');
  await expect(page.getByTestId('recent-sessions-list')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/010-dashboard.png`, fullPage: true });
});

figure('figure: empty dashboard state', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  await setupDashboard(page, context, false);
  await page.goto('/dashboard');
  await expect(page.getByTestId('dashboard-empty')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/010-dashboard-empty.png` });
});
