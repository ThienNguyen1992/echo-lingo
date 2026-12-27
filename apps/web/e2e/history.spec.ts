import type {
  AuthResponse,
  Me,
  SessionDetail,
  SessionPage,
  SessionSummary,
} from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

// T071 (feature 003, US5): the history list, its empty state, and reopening a conversation.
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

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const summary = (n: number, over: Partial<SessionSummary> = {}): SessionSummary => ({
  id: uuid(n),
  mode: 'free',
  status: 'ended',
  cefrLevel: 'B1',
  startedAt: new Date(Date.UTC(2026, 11, 5, 8, 0, 0) - n * 3_600_000).toISOString(),
  endedAt: new Date(Date.UTC(2026, 11, 5, 8, 6, 0) - n * 3_600_000).toISOString(),
  durationSec: 342,
  turnCount: 3,
  topicTitle: null,
  topicKind: null,
  targetWords: null,
  imageTheme: null,
  ...over,
});

const message = (seq: number, author: 'learner' | 'partner', content: string) => ({
  id: uuid(1000 + seq),
  seq,
  author,
  content,
  state: 'complete' as const,
  createdAt: '2026-12-05T08:00:01.000Z',
  hasRecording: false,
  audioDurationMs: null,
  corrections: [],
  videos: [],
  videoOffer: null,
  images: [],
  imageStep: null,
});

const newest = summary(1, { status: 'open', endedAt: null, durationSec: null, turnCount: 1 });

/** 25 sessions: the newest is open, the rest ended (20 on page 1, 5 on page 2). */
const ALL: SessionSummary[] = Array.from({ length: 25 }, (_, i) =>
  i === 0 ? newest : summary(i + 1),
);

const OPEN_DETAIL: SessionDetail = {
  ...newest,
  topic: null,
  usedWords: [],
  messages: [
    message(1, 'partner', 'Hi, I am Sam! How is your day?'),
    message(2, 'learner', 'Good, thanks'),
    message(3, 'partner', 'Nice! What did you do today?'),
  ],
};

// Socket.IO long-polls stay open: drop them quietly when a test ends.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function signedIn(page: Page, context: BrowserContext, sessions: SessionSummary[]) {
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('http://gateway.test/socket.io/**', async (route) => {
    const url = route.request().url().replace('http://gateway.test', MOCK_SOCKET);
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (url.pathname === '/api/auth/refresh') {
      const body: AuthResponse = { accessToken: 'token', user: LEARNER };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (url.pathname === '/api/sessions') {
      const pageNumber = Number(url.searchParams.get('page') ?? '1');
      const body: SessionPage = {
        items: sessions.slice((pageNumber - 1) * 20, pageNumber * 20),
        page: pageNumber,
        pageSize: 20,
        total: sessions.length,
      };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (url.pathname === `/api/sessions/${OPEN_DETAIL.id}`) {
      return route.fulfill({ status: 200, headers: CORS, json: OPEN_DETAIL });
    }
    return route.fulfill({
      status: 404,
      headers: CORS,
      json: { code: 'NOT_FOUND', message: 'no', requestId: 'req-00000001' },
    });
  });
}

test('lists conversations newest first with their state, and pages by 20', async ({
  page,
  context,
}) => {
  await signedIn(page, context, ALL);
  await page.goto('/history');

  const list = page.getByRole('list', { name: 'Các cuộc trò chuyện' });
  await expect(list.getByRole('listitem')).toHaveCount(20);
  const first = list.getByRole('listitem').first();
  await expect(first).toContainText('Trò chuyện tự do');
  await expect(first).toContainText('Đang mở');
  await expect(first).toContainText('1 lượt');
  const second = list.getByRole('listitem').nth(1);
  await expect(second).toContainText('Đã kết thúc');
  await expect(second).toContainText('5 phút 42 giây');
  await expect(second).toContainText('3 lượt');

  await expect(page.getByText('Trang 1/2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Trang trước' })).toBeDisabled();
  await page.getByRole('button', { name: 'Trang sau' }).click();
  await expect(page.getByText('Trang 2/2')).toBeVisible();
  await expect(list.getByRole('listitem')).toHaveCount(5);
  await expect(page.getByRole('button', { name: 'Trang sau' })).toBeDisabled();
});

test('shows an empty state with a way to start talking', async ({ page, context }) => {
  await signedIn(page, context, []);
  await page.goto('/history');
  await expect(page.getByText('Bạn chưa có cuộc trò chuyện nào.')).toBeVisible();
  await page.getByRole('link', { name: 'Bắt đầu trò chuyện tự do' }).click();
  await expect(page).toHaveURL(/\/talk$/);
});

test('a list that cannot be loaded says so, and "Thử lại" loads it', async ({ page, context }) => {
  await signedIn(page, context, ALL);
  let failing = true;
  await page.route('**/api/sessions?*', (route) =>
    failing
      ? route.fulfill({ status: 503, headers: CORS, json: { code: 'UPSTREAM_UNAVAILABLE' } })
      : route.fallback(),
  );
  await page.goto('/history');
  const retry = page.getByRole('button', { name: 'Thử lại' });
  await expect(retry).toBeVisible();
  failing = false;
  await retry.click();
  await expect(page.getByRole('list', { name: 'Các cuộc trò chuyện' })).toBeVisible();
});

test('an unknown address shows our own page with a way back', async ({ page }) => {
  await page.goto('/khong-co-trang-nay');
  await expect(page.getByRole('heading', { name: 'Không tìm thấy trang này' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute('href', '/');
});

test('opens a conversation from the list; reloading keeps the messages once each', async ({
  page,
  context,
}) => {
  await signedIn(page, context, ALL);
  await page.goto('/history');
  await page.getByRole('list', { name: 'Các cuộc trò chuyện' }).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/talk/${OPEN_DETAIL.id}$`));

  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  await expect(messages.getByText('Nice! What did you do today?')).toBeVisible();
  await expect(messages.getByRole('listitem').filter({ hasText: /\S/ })).toHaveCount(3);

  await page.reload();
  await expect(messages.getByText('Nice! What did you do today?')).toBeVisible();
  await expect(messages.getByText('Good, thanks')).toHaveCount(1);
  await expect(messages.getByRole('listitem').filter({ hasText: /\S/ })).toHaveCount(3);
});

test('a missing or foreign conversation shows a not-found notice', async ({ page, context }) => {
  await signedIn(page, context, ALL);
  await page.goto(`/talk/${uuid(999)}`);
  await expect(page.getByRole('alert').filter({ hasText: 'Không tìm thấy' })).toBeVisible();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeHidden();
});

test('shows mode and topic title per row for free, library and own topics (T064, US5)', async ({
  page,
  context,
}) => {
  const sessions: SessionSummary[] = [
    summary(1, { mode: 'free', topicTitle: null, topicKind: null }),
    summary(2, {
      mode: 'topic',
      topicTitle: 'Ordering food at a restaurant',
      topicKind: 'library',
      targetWords: { used: 3, total: 6 },
    }),
    summary(3, {
      mode: 'custom',
      topicTitle: 'Returning a broken phone',
      topicKind: 'own',
      targetWords: { used: 5, total: 6 },
    }),
  ];
  await signedIn(page, context, sessions);
  await page.goto('/history');

  const items = page.getByRole('list', { name: 'Các cuộc trò chuyện' }).getByRole('listitem');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('Trò chuyện tự do');
  await expect(items.nth(1)).toContainText('Chủ đề: Ordering food at a restaurant');
  await expect(items.nth(1)).toContainText('3/6 từ mục tiêu');
  await expect(items.nth(2)).toContainText('Chủ đề của tôi: Returning a broken phone');
  await expect(items.nth(2)).toContainText('5/6 từ mục tiêu');
});
