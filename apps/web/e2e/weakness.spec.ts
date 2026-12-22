import type { AuthResponse, Me, WeaknessProfile } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page, Route } from '@playwright/test';

// Feature 014 (T013, US1): the Weaknesses page, its empty state and the dashboard link. The
// gateway is mocked with `page.route`, like dashboard.spec.ts.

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
    nativeLanguage: 'vi',
    avatarUrl: null,
    onboardingCompleted: true,
  },
};

const NOT_ENOUGH: WeaknessProfile = {
  status: 'not_enough',
  historySize: 2,
  needed: 1,
  weaknesses: [],
  improved: [],
};

const LISTED: WeaknessProfile = {
  status: 'ok',
  historySize: 5,
  needed: 0,
  weaknesses: [
    {
      key: 'cat:tense',
      kind: 'grammar',
      nameVi: 'Thì của động từ',
      sessionCount: 4,
      historySize: 5,
      lastSeenAt: '2026-12-20T09:12:00.000Z',
      trend: 'better',
      examples: [
        {
          said: 'I go to the park yesterday.',
          corrected: 'I went to the park yesterday.',
          explanationVi: 'Dùng quá khứ đơn với "yesterday".',
        },
      ],
    },
  ],
  improved: [{ key: 'cat:preposition', nameVi: 'Giới từ', sessionCount: 3 }],
};

type Answer = { status: number; json: unknown };

async function setup(page: Page, context: BrowserContext, answer: Answer) {
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('**/api/**', (route) => handle(route, answer));
}

function handle(route: Route, answer: Answer) {
  const req = route.request();
  const path = new URL(req.url()).pathname;
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  if (path === '/api/auth/refresh') {
    const body: AuthResponse = { accessToken: 'token', user: LEARNER };
    return route.fulfill({ status: 200, headers: CORS, json: body });
  }
  if (path === '/api/weaknesses') {
    return route.fulfill({ status: answer.status, headers: CORS, json: answer.json });
  }
  return route.fulfill({ status: 404, headers: CORS, json: { code: 'NOT_FOUND', message: 'no' } });
}

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('a learner with no history sees the dashboard link and the empty state', async ({
  page,
  context,
}) => {
  await setup(page, context, { status: 200, json: NOT_ENOUGH });
  await page.goto('/dashboard');
  await expect(page.getByTestId('dashboard-weakness-card')).toBeVisible();
  await page.getByTestId('dashboard-weakness-open').click();

  await expect(page).toHaveURL(/\/weaknesses$/);
  const empty = page.getByTestId('weakness-empty');
  await expect(empty).toContainText('Cần thêm 1 buổi có báo cáo nữa.');
  await expect(empty.getByRole('link', { name: 'Bắt đầu luyện nói' })).toHaveAttribute(
    'href',
    '/talk',
  );
  await expect(page.getByTestId('weakness-list')).toHaveCount(0);
  // This phase has no practice button yet (the preview arrives in phase 4).
  await expect(page.getByRole('link', { name: 'Luyện điểm yếu' })).toHaveCount(0);
});

test('lists tense first with "4 trong 5 buổi", its own sentence and the improved line', async ({
  page,
  context,
}) => {
  await setup(page, context, { status: 200, json: LISTED });
  await page.goto('/weaknesses');

  const items = page.getByTestId('weakness-item');
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText('Thì của động từ');
  await expect(items.first().getByTestId('weakness-count')).toHaveText('4 trong 5 buổi');
  await expect(items.first().getByTestId('weakness-trend')).toHaveText('Đang tiến bộ');
  await expect(items.first()).toContainText('I go to the park yesterday.');
  await expect(items.first()).toContainText('I went to the park yesterday.');
  await expect(page.getByText('Mạo từ')).toHaveCount(0);

  const improved = page.getByTestId('weakness-improved');
  await expect(improved).toContainText('Giới từ');
});

test('keeps the dashboard link when the list cannot load', async ({ page, context }) => {
  await setup(page, context, { status: 503, json: { code: 'UPSTREAM_UNAVAILABLE', message: 'x' } });
  await page.goto('/dashboard');
  await expect(page.getByTestId('dashboard-weakness-open')).toBeVisible();
  await page.goto('/weaknesses');
  await expect(
    page.getByRole('status').filter({ hasText: 'Chưa tải được điểm yếu' }),
  ).toBeVisible();
});
