import type {
  AuthResponse,
  Me,
  PracticePreview,
  ReadySessionReport,
  SessionDetail,
  WeaknessProfile,
} from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page, Route } from '@playwright/test';

// Feature 014: the Weaknesses page, its empty state and the dashboard link (T013, US1), then the
// practice preview, the start and the report block (T027, US2, US3). The gateway is mocked with
// `page.route`, like dashboard.spec.ts.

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

const SESSION_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b9014';

const PREVIEW: PracticePreview = {
  canStart: true,
  focus: [
    {
      key: 'tense',
      nameVi: 'Thì của động từ',
      hintVi: 'Kể về chuyện đã xảy ra hoặc kế hoạch sắp tới',
    },
    {
      key: 'pronunciation',
      nameVi: 'Phát âm',
      hintVi: 'Luyện nói lại các câu có từ hay phát âm nhầm',
    },
  ],
  reviewWords: ['reserve', 'available'],
  pronunciation: [{ text: 'I think this is right.', word: 'think' }],
};

const SESSION: SessionDetail = {
  id: SESSION_ID,
  mode: 'custom',
  status: 'open',
  cefrLevel: 'B1',
  startedAt: '2026-12-22T08:00:00.000Z',
  endedAt: null,
  durationSec: null,
  turnCount: 0,
  topicTitle: 'A weekend to remember',
  topicKind: 'own',
  targetWords: null,
  imageTheme: null,
  topic: null,
  usedWords: [],
  messages: [],
};

const REPORT: ReadySessionReport = {
  sessionId: SESSION_ID,
  status: 'ready',
  summary: 'Bạn kể chuyện cuối tuần rõ ràng.',
  corrections: [],
  vocabulary: [],
  goodPhrases: [],
  reviewItems: [],
  reviewTable: { pronunciation: 0, grammar: 0, vocabulary: 0, expression: 0 },
  pointsToPractise: 0,
  practiceMinutes: 6,
  practice: null,
  goalResults: null,
  wordsPerMinute: 110,
  fillerCount: 1,
  avgTurnWords: 9,
  avgPronunciationScore: null,
  analysedRecentOnly: false,
  createdAt: '2026-12-22T08:06:00.000Z',
};

const PRACTICE_REPORT: ReadySessionReport = {
  ...REPORT,
  weaknessPractice: {
    items: [
      { key: 'tense', nameVi: 'Thì của động từ', count: 0 },
      { key: 'article', nameVi: 'Mạo từ (a, an, the)', count: 2 },
    ],
    improved: ['tense'],
  },
};

type Answer = { status: number; json: unknown };
interface Mocks {
  weaknesses?: Answer;
  start?: Answer;
  report?: ReadySessionReport;
}

const ok = (json: unknown): Answer => ({ status: 200, json });
const failed = (status: number, code: string, details?: object): Answer => ({
  status,
  json: { code, message: 'server text', requestId: 'req-00000001', details },
});

/** Mocks the gateway; `calls` holds every request as "METHOD path". */
async function setup(page: Page, context: BrowserContext, mocks: Mocks = {}): Promise<string[]> {
  const calls: string[] = [];
  const auth: AuthResponse = { accessToken: 'token', user: LEARNER };
  const ended = { ...SESSION, status: 'ended', endedAt: '2026-12-22T08:06:00.000Z' };
  const answers: Record<string, Answer | undefined> = {
    'POST /api/auth/refresh': ok(auth),
    'GET /api/weaknesses': mocks.weaknesses ?? ok(LISTED),
    'GET /api/weaknesses/practice/preview': ok(PREVIEW),
    'POST /api/weaknesses/practice': mocks.start ?? { status: 201, json: SESSION },
    [`GET /api/sessions/${SESSION_ID}`]: ok(mocks.report ? ended : SESSION),
    [`GET /api/sessions/${SESSION_ID}/mistakes`]: ok({ mistakes: [] }),
    [`GET /api/sessions/${SESSION_ID}/report`]: mocks.report && ok(mocks.report),
  };
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('**/api/**', async (route: Route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const call = `${req.method()} ${new URL(req.url()).pathname}`;
    calls.push(call);
    const answer = answers[call] ?? failed(404, 'NOT_FOUND');
    return route.fulfill({ ...answer, headers: CORS });
  });
  return calls;
}

const START = 'POST /api/weaknesses/practice';

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('a learner with no history sees the dashboard link and the empty state', async ({
  page,
  context,
}) => {
  await setup(page, context, { weaknesses: ok(NOT_ENOUGH) });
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
  // Nothing to practise yet, so no button (FR-012).
  await expect(page.getByRole('link', { name: 'Luyện điểm yếu' })).toHaveCount(0);
});

test('lists tense first with "4 trong 5 buổi", its own sentence and the improved line', async ({
  page,
  context,
}) => {
  await setup(page, context, { weaknesses: ok(LISTED) });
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
  await setup(page, context, { weaknesses: failed(503, 'UPSTREAM_UNAVAILABLE') });
  await page.goto('/dashboard');
  await expect(page.getByTestId('dashboard-weakness-open')).toBeVisible();
  await page.goto('/weaknesses');
  await expect(
    page.getByRole('status').filter({ hasText: 'Chưa tải được điểm yếu' }),
  ).toBeVisible();
});

test('the preview shows what will be practised and leaving it creates nothing', async ({
  page,
  context,
}) => {
  const calls = await setup(page, context);
  await page.goto('/weaknesses');
  await page.getByRole('link', { name: 'Luyện điểm yếu' }).click();
  await expect(page).toHaveURL(/\/weaknesses\/practice$/);

  const focus = page.getByTestId('practice-focus');
  await expect(focus).toHaveCount(2);
  await expect(focus.first()).toContainText('Thì của động từ');
  await expect(focus.first()).toContainText('Kể về chuyện đã xảy ra');
  await expect(page.getByTestId('practice-words')).toContainText('reserve');
  await expect(page.getByRole('link', { name: 'I think this is right.' })).toHaveAttribute(
    'href',
    '/pronunciation?text=I+think+this+is+right.',
  );

  await page.getByRole('link', { name: 'Để sau' }).click();
  await expect(page).toHaveURL(/\/weaknesses$/);
  await expect(page.getByTestId('weakness-list')).toBeVisible();
  expect(calls.filter((call) => call.startsWith('POST') && !call.includes('/auth/'))).toEqual([]);
});

test('a double click on start sends one request and opens the talk page', async ({
  page,
  context,
}) => {
  const calls = await setup(page, context);
  await page.goto('/weaknesses/practice');
  // Two clicks in one task: the second comes before React can draw the button disabled.
  await page.getByRole('button', { name: 'Bắt đầu' }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page).toHaveURL(new RegExp(`/talk/${SESSION_ID}$`));
  await expect(page.getByRole('textbox', { name: 'Tin nhắn của bạn' })).toBeVisible();
  expect(calls.filter((call) => call === START)).toHaveLength(1);
});

for (const { code, status, details, text } of [
  {
    code: 'TOPIC_LIMIT_REACHED',
    status: 429,
    details: { retryAfterSec: 7200 },
    text: 'Bạn có thể tạo lại sau 2 giờ nhé.',
  },
  {
    code: 'LLM_UNAVAILABLE',
    status: 503,
    details: undefined,
    text: 'Chưa tạo được bản nháp lúc này. Bạn thử lại nhé.',
  },
]) {
  test(`${code} keeps the preview and lets the learner try again`, async ({ page, context }) => {
    const calls = await setup(page, context, { start: failed(status, code, details) });
    await page.goto('/weaknesses/practice');
    const start = page.getByRole('button', { name: 'Bắt đầu' });
    await start.click();
    await expect(page.getByTestId('practice-error')).toContainText(text);
    await expect(page).toHaveURL(/\/weaknesses\/practice$/);
    await expect(page.getByTestId('practice-focus')).toHaveCount(2);
    await start.click();
    await expect.poll(() => calls.filter((call) => call === START).length).toBe(2);
    await expect(start).toBeEnabled();
  });
}

test('the report of a practice shows each weak point, zero included, and the button', async ({
  page,
  context,
}) => {
  await setup(page, context, { report: PRACTICE_REPORT });
  await page.goto(`/history/${SESSION_ID}`);
  const items = page.getByTestId('report-weakness-item');
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText('Thì của động từ');
  await expect(items.first()).toContainText('0 lỗi trong buổi này');
  await expect(items.nth(1)).toContainText('2 lỗi trong buổi này');
  const improved = page.getByTestId('report-weakness-improved');
  await expect(improved).toContainText('Đã cải thiện: Thì của động từ.');
  await expect(improved).not.toContainText('Mạo từ');
  await expect(page.getByRole('link', { name: 'Luyện điểm yếu' })).toHaveAttribute(
    'href',
    '/weaknesses/practice',
  );
});

test('a normal report has no block, and no button without a weakness', async ({
  page,
  context,
}) => {
  const calls = await setup(page, context, { report: REPORT, weaknesses: ok(NOT_ENOUGH) });
  await page.goto(`/history/${SESSION_ID}`);
  await expect(page.getByText('Bạn kể chuyện cuối tuần rõ ràng.')).toBeVisible();
  await expect.poll(() => calls.includes('GET /api/weaknesses')).toBe(true);
  await expect(page.getByTestId('report-weakness-practice')).toHaveCount(0);
  await expect(page.getByTestId('weakness-practice-link')).toHaveCount(0);
});

// T030: figures for the course report, only on request:
//   CAPTURE_FIGURES=1 npx playwright test e2e/weakness.spec.ts --workers=1 -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;
const FIGURE_VIEWPORT = { width: 1280, height: 900 };

figure('figure: weaknesses, preview and report block', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  await setup(page, context, { report: PRACTICE_REPORT });
  await page.goto('/weaknesses');
  await expect(page.getByTestId('weakness-list')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/014-weaknesses.png` });
  await page.goto('/weaknesses/practice');
  await expect(page.getByTestId('practice-preview')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/014-preview.png` });
  await page.goto(`/history/${SESSION_ID}`);
  await expect(page.getByTestId('report-weakness-practice')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/014-report-block.png` });
});
