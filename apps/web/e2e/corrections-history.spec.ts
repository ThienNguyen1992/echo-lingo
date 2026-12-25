import type { AuthResponse, Me, MistakeList, SessionPage } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

// T040 (feature 012, US5): the mistakes of a session listed in History (also those without a
// card), the empty state, and "this is not a mistake". REST is mocked with page.route.

const ORIGIN = 'http://127.0.0.1:3100';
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
    correctionMode: 'fluency_first',
    memoryEnabled: false,
    nativeLanguage: 'vi',
    avatarUrl: null,
    onboardingCompleted: true,
  },
};

const SESSION_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c31';
const EMPTY_SESSION_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c32';
const MESSAGE_ID = '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e31';

const mistake = (n: number, over: Partial<MistakeList['mistakes'][number]> = {}) => ({
  id: `9d1e2f3a-4b5c-4d6e-8f70-0a1b2c3d4e0${n}`,
  messageId: MESSAGE_ID,
  kind: 'grammar' as const,
  category: 'tense' as const,
  said: 'Yesterday I go to the supermarket.',
  wrong: 'I go',
  corrected: 'Yesterday I went to the supermarket.',
  natural: 'I went grocery shopping yesterday.',
  explanationVi: 'Dùng quá khứ đơn khi nói về việc đã xảy ra.',
  dismissed: false,
  changesMeaning: true,
  cardShown: false,
  mode: 'fluency_first' as const,
  createdAt: '2026-12-05T08:01:00.000Z',
  ...over,
});

function sessionPage(): SessionPage {
  const base = {
    mode: 'free' as const,
    status: 'ended' as const,
    cefrLevel: 'B1' as const,
    startedAt: '2026-12-05T08:00:00.000Z',
    endedAt: '2026-12-05T08:06:00.000Z',
    durationSec: 342,
    turnCount: 3,
    topicTitle: null,
    topicKind: null,
    targetWords: null,
    imageTheme: null,
  };
  return {
    items: [
      { ...base, id: SESSION_ID },
      { ...base, id: EMPTY_SESSION_ID },
    ],
    page: 1,
    pageSize: 20,
    total: 2,
  };
}

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

interface Mocks {
  dismissed: string[];
  failDismiss: boolean;
}

async function openHistory(page: Page, context: BrowserContext): Promise<Mocks> {
  const mocks: Mocks = { dismissed: [], failDismiss: false };
  const stored = [
    // Fluency First: no card was shown, so the earlier sentence is only here (feature 016, FR-021).
    mistake(1, {
      earlier: {
        said: 'Last week I meet my friend.',
        corrected: 'Last week I met my friend.',
        at: '2026-12-01T08:00:00.000Z',
      },
    }),
    mistake(2, { kind: 'wording', category: 'word_choice', wrong: 'a apple', cardShown: true }),
    mistake(3, { kind: 'pronunciation', category: 'other' }),
  ];
  mocks.dismissed.push(stored[1]?.id ?? '');
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/api/auth/refresh') {
      const body: AuthResponse = { accessToken: 'token', user: LEARNER };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (pathname === '/api/sessions') {
      return route.fulfill({ status: 200, headers: CORS, json: sessionPage() });
    }
    if (pathname === `/api/sessions/${SESSION_ID}/mistakes`) {
      const body: MistakeList = {
        sessionId: SESSION_ID,
        mistakes: stored.map((m) => ({ ...m, dismissed: mocks.dismissed.includes(m.id) })),
      };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (pathname === `/api/sessions/${EMPTY_SESSION_ID}/mistakes`) {
      const body: MistakeList = { sessionId: EMPTY_SESSION_ID, mistakes: [] };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    const dismiss = /\/mistakes\/([^/]+)\/dismiss$/.exec(pathname);
    if (dismiss && req.method() === 'POST') {
      if (mocks.failDismiss) return route.fulfill({ status: 503, headers: CORS, json: {} });
      mocks.dismissed.push(dismiss[1] ?? '');
      return route.fulfill({ status: 204, headers: CORS });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  await page.goto('/history');
  return mocks;
}

test('lists every mistake of the session with its kind, also those no card was shown for', async ({
  page,
  context,
}) => {
  await openHistory(page, context);
  await page.getByRole('link', { name: 'Lỗi trong buổi này' }).first().click();

  await expect(page.getByRole('heading', { name: 'Lỗi trong buổi này' })).toBeVisible();
  const items = page.getByTestId('mistake-item');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('Ngữ pháp');
  await expect(items.nth(0)).toContainText('Không hiện thẻ');
  await expect(items.nth(1)).toContainText('Đã hiện thẻ');
  await expect(items.nth(2)).toContainText('Không hiện thẻ');
  await expect(items.nth(0)).toContainText('Yesterday I went to the supermarket.');
  await expect(items.nth(0)).toContainText('Dùng quá khứ đơn khi nói về việc đã xảy ra.');
  await expect(items.nth(0).getByTestId('earlier-mistake')).toContainText(
    'Last week I meet my friend.',
  );
  await expect(page.getByText('Lỗi này bạn từng mắc')).toHaveCount(1);
  await expect(items.nth(1)).toContainText('Cách dùng từ');
  await expect(items.nth(2)).toContainText('Phát âm');
  await expect(items.nth(0).locator('[data-line="corrected"]')).toHaveAttribute('lang', 'en');
  await expect(items.nth(0).locator('[data-line="why"]')).toHaveAttribute('lang', 'vi');
});

test('a session without mistakes shows a friendly message in Vietnamese', async ({
  page,
  context,
}) => {
  await openHistory(page, context);
  await page.goto(`/history/${EMPTY_SESSION_ID}`);
  await expect(page.getByRole('heading', { name: 'Lỗi trong buổi này' })).toBeVisible();
  await expect(page.getByText('Buổi này chưa có lỗi nào được ghi lại.')).toBeVisible();
  await expect(page.getByTestId('mistake-item')).toHaveCount(0);
});

test('the link to the mistakes only appears for sessions in the list, and leads back', async ({
  page,
  context,
}) => {
  await openHistory(page, context);
  await expect(page.getByRole('link', { name: 'Lỗi trong buổi này' })).toHaveCount(2);
  await page.goto(`/history/${SESSION_ID}`);
  await page.getByRole('link', { name: '← Lịch sử' }).click();
  await expect(page).toHaveURL(/\/history$/);
});

test('a failed load shows a notice, never a blank page', async ({ page, context }) => {
  await openHistory(page, context);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/api/auth/refresh') {
      const body: AuthResponse = { accessToken: 'token', user: LEARNER };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    return route.fulfill({ status: 503, headers: CORS, json: {} });
  });
  await page.goto(`/history/${SESSION_ID}`);
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 15_000 });
});

test('a mistake the learner said was not one is greyed and marked in the list', async ({
  page,
  context,
}) => {
  await openHistory(page, context);
  await page.goto(`/history/${SESSION_ID}`);
  const items = page.getByTestId('mistake-item');
  await expect(items).toHaveCount(3);
  await expect(items.nth(1)).toHaveAttribute('data-dismissed', 'true');
  await expect(items.nth(1)).toContainText('Không phải lỗi');
  await expect(items.nth(0)).toHaveAttribute('data-dismissed', 'false');
  await expect(items.nth(0)).not.toContainText('Không phải lỗi');
});

// T062 (feature 012): screenshots for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/corrections --workers=1 -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure('figure: the mistakes of a session', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await openHistory(page, context);
  await page.getByRole('link', { name: 'Lỗi trong buổi này' }).first().click();
  await expect(page.getByTestId('mistake-item')).toHaveCount(3);
  await page.screenshot({ path: `${FIGURES}/012-mistake-list.png` });
});
