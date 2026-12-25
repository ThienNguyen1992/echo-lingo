import type { AuthResponse, Me, ReviewCardView, ReviewSummary } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page, Route } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:3100';
const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE',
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
    preferredVoice: 'am_michael',
    speechRate: 'slow',
    saveRecordings: true,
    correctionMode: 'balanced',
    memoryEnabled: false,
    nativeLanguage: 'vi',
    avatarUrl: null,
    onboardingCompleted: true,
  },
};

const CARD_MISTAKE: ReviewCardView = {
  id: '11111111-1111-4111-8111-111111111101',
  kind: 'mistake',
  group: 'grammar',
  prompt: 'Yesterday I go home.',
  answer: 'Yesterday I went home.',
  example: 'Last night I went home early.',
  state: 2,
  reps: 1,
  due: '2026-12-19T08:00:00.000Z',
};

const CARD_WORD: ReviewCardView = {
  id: '11111111-1111-4111-8111-111111111102',
  kind: 'word',
  group: 'vocabulary',
  prompt: 'reliable',
  answer: 'đáng tin cậy',
  example: 'She is a very reliable colleague.',
  state: 0,
  reps: 0,
  due: '2026-12-19T08:00:00.000Z',
};

const CARD_PRON: ReviewCardView = {
  id: '11111111-1111-4111-8111-111111111103',
  kind: 'mistake',
  group: 'pronunciation',
  prompt: 'think',
  answer: 'I think this is clear.',
  state: 2,
  reps: 2,
  due: '2026-12-19T08:00:00.000Z',
};

interface MockState {
  summary: ReviewSummary;
  queue: ReviewCardView[];
  failNextRate?: boolean;
  conflictNextRate?: boolean;
  failSummary?: boolean;
  ttsRequests: Array<{ text: string; voice: string; speed: string }>;
  rateRequests: Array<{ url: string; body: string }>;
  deletedIds: string[];
}

function defaultState(): MockState {
  return {
    summary: {
      dueNow: 2,
      newAvailable: 1,
      total: 3,
      reviewedToday: 0,
      retention30d: null,
      nextDue: null,
    },
    queue: [CARD_MISTAKE, CARD_WORD, CARD_PRON],
    ttsRequests: [],
    rateRequests: [],
    deletedIds: [],
  };
}

function handleRate(route: Route, pathname: string, state: MockState) {
  if (state.failNextRate) {
    state.failNextRate = false;
    return route.abort('failed');
  }
  const cardId = pathname.split('/')[4] ?? '';
  const body = route.request().postData() ?? '';
  state.rateRequests.push({ url: pathname, body });
  if (state.conflictNextRate) {
    state.conflictNextRate = false;
    return route.fulfill({
      status: 409,
      headers: CORS,
      json: {
        code: 'CARD_CHANGED',
        message: 'changed',
        requestId: 'req-conflict-1',
        details: { card: { id: cardId, state: 2, reps: 9, due: '2026-12-25T08:00:00.000Z' } },
      },
    });
  }
  const parsed = JSON.parse(body) as { rating: number; expectedReps: number };
  state.summary.reviewedToday += 1;
  state.summary.retention30d = 1;
  if (parsed.rating === 1) {
    // Keep learning card due in the queue so it comes back inside the same round.
    state.queue = state.queue.map((c) =>
      c.id === cardId ? { ...c, state: 1, reps: c.reps + 1 } : c,
    );
  } else {
    state.queue = state.queue.filter((c) => c.id !== cardId);
    state.summary.dueNow = Math.max(0, state.summary.dueNow - 1);
  }
  return route.fulfill({
    status: 200,
    headers: CORS,
    json: {
      id: cardId,
      state: parsed.rating === 1 ? 1 : 2,
      due: '2026-12-22T08:00:00.000Z',
      scheduledDays: parsed.rating === 1 ? 0 : 3,
      reps: parsed.expectedReps + 1,
    },
  });
}

function handleReviewApi(route: Route, method: string, pathname: string, state: MockState) {
  if (pathname === '/api/review/summary') {
    return state.failSummary
      ? route.abort('failed')
      : route.fulfill({ status: 200, headers: CORS, json: state.summary });
  }
  if (pathname === '/api/review/queue') {
    return route.fulfill({ status: 200, headers: CORS, json: { cards: state.queue } });
  }
  if (pathname.endsWith('/rating')) {
    return handleRate(route, pathname, state);
  }
  if (method === 'DELETE') {
    const cardId = pathname.split('/')[4] ?? '';
    state.deletedIds.push(cardId);
    state.queue = state.queue.filter((c) => c.id !== cardId);
    state.summary.total = Math.max(0, state.summary.total - 1);
    return route.fulfill({ status: 204, headers: CORS });
  }
  return route.fulfill({ status: 404, headers: CORS, json: { code: 'NOT_FOUND', message: 'no' } });
}

function handleApiRoute(route: Route, state: MockState) {
  const req = route.request();
  const url = new URL(req.url());
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  if (url.pathname.startsWith('/api/review/')) {
    return handleReviewApi(route, req.method(), url.pathname, state);
  }
  if (url.pathname === '/api/auth/refresh') {
    const auth: AuthResponse = { accessToken: 'tok', user: LEARNER };
    return route.fulfill({ status: 200, headers: CORS, json: auth });
  }
  if (url.pathname === '/api/speech/tts') {
    const payload = JSON.parse(req.postData() ?? '{}') as {
      text: string;
      voice: string;
      speed: string;
    };
    state.ttsRequests.push(payload);
    return route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'audio/wav',
      body: Buffer.from('RIFF'),
    });
  }
  if (url.pathname === '/api/users/me/progress') {
    return route.fulfill({
      status: 200,
      headers: CORS,
      json: {
        days: 7,
        streak: 0,
        totalMinutes: 0,
        totalSessions: 0,
        wpmAvg: null,
        pronunciationAvg: null,
        series: [],
      },
    });
  }
  if (url.pathname === '/api/sessions') {
    return route.fulfill({
      status: 200,
      headers: CORS,
      json: { items: [], page: 1, pageSize: 20, total: 0 },
    });
  }
  return route.fulfill({ status: 404, headers: CORS, json: { code: 'NOT_FOUND', message: 'no' } });
}

async function setupMocks(page: Page, context: BrowserContext, state = defaultState()) {
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('**/api/**', (route) => handleApiRoute(route, state));
  return state;
}

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('starts from home page (<=2 actions), checks capitalised/wrong typing, retries network fail, returns Again card, and sends no typed text (SC-003, SC-005, SC-006)', async ({
  page,
  context,
}) => {
  const state = await setupMocks(page, context);

  // Home page due card + sidebar badge
  await page.goto('/dashboard');
  await expect(page.getByTestId('dashboard-due-card')).toContainText('2 thẻ cần ôn ngay');
  await expect(page.getByTestId('nav-review-count')).toContainText('3');

  // Action 1: open /review from home card; Action 2: click "Bắt đầu ôn"
  await page.getByTestId('dashboard-due-start').click();
  await expect(page.getByTestId('stat-due')).toHaveText('2');
  await page.getByTestId('start-review-btn').click();

  // Card 1: mistake -> type with extra spaces & caps + press Enter -> Good (3) suggested -> keyboard '3'
  await expect(page.getByTestId('card-front')).toHaveText('Yesterday I go home.');
  const input1 = page.getByTestId('recall-input');
  await input1.fill('  yesterday   I WENT HOME! ');
  await input1.press('Enter');
  await expect(page.getByTestId('recall-feedback')).toHaveText('Chính xác!');
  await expect(page.getByTestId('rate-btn-3')).toContainText('Gợi ý');
  await page.keyboard.press('3');

  // Card 2: word -> wrong answer -> Again (1) suggested -> click Again
  await expect(page.getByTestId('card-front')).toHaveText('đáng tin cậy');
  await page.getByTestId('recall-input').fill('wrong typed word');
  await page.getByTestId('check-answer-btn').click();
  await expect(page.getByTestId('recall-feedback')).toContainText('Chưa khớp');
  await expect(page.getByTestId('rate-btn-1')).toContainText('Gợi ý');

  // Click TTS listen button -> uses profile voice & speed
  await page.getByRole('button', { name: 'Nghe phát âm tiếng Anh' }).click();
  await expect.poll(() => state.ttsRequests.length).toBe(1);
  expect(state.ttsRequests[0]).toEqual({ text: 'reliable', voice: 'am_michael', speed: 'slow' });
  await page.getByTestId('rate-btn-1').click();

  // Card 3: pronunciation card -> no typing box, has listen + practice link -> simulate network failure on rating
  await expect(page.getByTestId('recall-input')).toHaveCount(0);
  await expect(page.getByTestId('pronunciation-practice-link')).toHaveAttribute(
    'href',
    '/pronunciation?text=I+think+this+is+clear.',
  );
  state.failNextRate = true;
  await page.getByTestId('rate-btn-4').click();
  // Error keeps card on screen
  await expect(page.getByTestId('rate-error')).toBeVisible();
  await expect(page.getByTestId('pronunciation-card')).toBeVisible();
  await page.getByTestId('rate-btn-4').click();

  // Because Card 2 was rated Again, round re-fetches queue and shows Card 2 again in the same round!
  await expect(page.getByTestId('card-front')).toHaveText('đáng tin cậy');
  await page.getByTestId('recall-input').fill('reliable');
  await page.getByTestId('check-answer-btn').click();
  await page.getByTestId('rate-btn-3').click();

  await expect(page.getByTestId('review-round-done')).toBeVisible();

  // Privacy SC-006: no typed answer was sent in any rating request
  for (const r of state.rateRequests) {
    expect(r.body).not.toContain('wrong typed word');
    expect(r.body).not.toContain('yesterday   I WENT HOME');
  }
});

test('handles 409 CARD_CHANGED without double-rating, and soft-removes a card', async ({
  page,
  context,
}) => {
  const state = defaultState();
  state.conflictNextRate = true;
  await setupMocks(page, context, state);

  await page.goto('/review');
  await page.getByTestId('start-review-btn').click();
  await page.getByTestId('recall-input').fill('Yesterday I went home.');
  await page.getByTestId('check-answer-btn').click();
  await page.getByTestId('rate-btn-3').click();

  await expect(page.getByTestId('card-conflict')).toContainText('Đã thuộc');
  await expect(page.getByTestId('card-conflict')).toContainText('Lượt: 9');
  await expect(page.getByTestId('rate-btn-3')).toHaveCount(0);
  await page.getByTestId('skip-conflict-btn').click();

  // Now remove CARD_WORD via confirmation
  await expect(page.getByTestId('card-front')).toHaveText('đáng tin cậy');
  await page.getByTestId('remove-card-btn').click();
  await page.getByTestId('confirm-remove-btn').click();
  await expect.poll(() => state.deletedIds).toEqual([CARD_WORD.id]);
});

test('shows empty states when no cards or nothing due, and hides due card silently on dashboard failure', async ({
  page,
  context,
}) => {
  const state = defaultState();
  state.summary = {
    dueNow: 0,
    newAvailable: 0,
    total: 0,
    reviewedToday: 0,
    retention30d: null,
    nextDue: null,
  };
  await setupMocks(page, context, state);

  await page.goto('/review');
  await expect(page.getByTestId('review-empty')).toBeVisible();

  await page.goto('/dashboard');
  await expect(page.getByTestId('dashboard-due-card')).toContainText('Chưa có thẻ nào');

  // If review summary fails on dashboard, the home page stays working without the due card (FR-019)
  state.failSummary = true;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible();
  await expect(page.getByTestId('dashboard-due-card')).toHaveCount(0);

  // Summary load failure on /review shows retry state; nothing-due state shows nextDue time
  await page.goto('/review');
  await expect(page.getByTestId('review-summary-error')).toBeVisible();

  state.failSummary = false;
  state.summary = {
    dueNow: 0,
    newAvailable: 0,
    total: 5,
    reviewedToday: 5,
    retention30d: 0.8,
    nextDue: '2026-12-20T08:00:00.000Z',
  };
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByTestId('review-nothing-due')).toBeVisible();
  await expect(page.getByTestId('stat-retention')).toHaveText('80%');
});

// T024 (feature 011): clean screenshots for docs/report/figures/011-*.png when CAPTURE_FIGURES=1.
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;
const FIGURE_VIEWPORT = { width: 1280, height: 900 };

figure('figure: review home with summary counts', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  await setupMocks(page, context);
  await page.goto('/review');
  await expect(page.getByTestId('review-summary-stats')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/011-review-home.png` });
});

figure('figure: review card front ready for recall typing', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  await setupMocks(page, context);
  await page.goto('/review');
  await page.getByTestId('start-review-btn').click();
  await expect(page.getByTestId('card-front')).toHaveText('Yesterday I go home.');
  await page.screenshot({ path: `${FIGURES}/011-review-card-front.png` });
});

figure('figure: review card after checking answer with 4 ratings', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  await setupMocks(page, context);
  await page.goto('/review');
  await page.getByTestId('start-review-btn').click();
  await page.getByTestId('recall-input').fill('Yesterday I went home.');
  await page.getByTestId('check-answer-btn').click();
  await expect(page.getByTestId('card-reveal')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/011-review-card-revealed.png` });
});

figure('figure: pronunciation card without text input', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  const state = defaultState();
  state.queue = [CARD_PRON];
  await setupMocks(page, context, state);
  await page.goto('/review');
  await page.getByTestId('start-review-btn').click();
  await expect(page.getByTestId('pronunciation-card')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/011-review-pronunciation.png` });
});

figure('figure: end-of-round summary', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  const state = defaultState();
  state.queue = [CARD_MISTAKE];
  await setupMocks(page, context, state);
  await page.goto('/review');
  await page.getByTestId('start-review-btn').click();
  await page.getByTestId('recall-input').fill('Yesterday I went home.');
  await page.getByTestId('check-answer-btn').click();
  await page.getByTestId('rate-btn-3').click();
  await expect(page.getByTestId('review-round-done')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/011-review-round-summary.png` });
});

figure('figure: dashboard cards-due card', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  await setupMocks(page, context);
  await page.goto('/dashboard');
  await expect(page.getByTestId('dashboard-due-card')).toBeVisible();
  await page.getByTestId('dashboard-due-card').screenshot({
    path: `${FIGURES}/011-dashboard-due-card.png`,
  });
});

figure('figure: empty review state for a new learner', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  const state = defaultState();
  state.summary = {
    dueNow: 0,
    newAvailable: 0,
    total: 0,
    reviewedToday: 0,
    retention30d: null,
    nextDue: null,
  };
  state.queue = [];
  await setupMocks(page, context, state);
  await page.goto('/review');
  await expect(page.getByTestId('review-empty')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/011-review-empty.png` });
});
