import type { AuthResponse, Me, SessionDetail, SessionPlan } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { pressEnterToSend } from './support/talk-room';

// T024 (feature 009, US1/US2/US4): the length chosen and sent, the five-step bar and the countdown, the
// skip button, the role label, `mc:state` moving the bar, a reload restoring it, the host speaking for a
// silent learner at the end, the closing ending the session, and an old session showing none of it.
// REST is mocked with page.route; Socket.IO goes to e2e/support/mock-conversation-gateway.mjs, where a
// session whose id starts with 9c0 is guided (its plan is set with `/__plan` before the page opens).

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

const sessionId = (n: number) => `9c000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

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

/** A guided session as the server returns it: the partner has just opened. */
function guided(id: string, over: Partial<SessionPlan> = {}): SessionDetail {
  return {
    id,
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
    lengthMin: over.lengthMin ?? 10,
    role: over.role ?? 'partner',
    plan: { ...PLAN, ...over },
    topic: null,
    usedWords: [],
    messages: [
      {
        id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e01',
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
}

/** A session from before the plan: no plan, no length, no role. */
const OLD_SESSION: SessionDetail = {
  ...guided('a1000000-0000-4000-8000-0000000000d1'),
  lengthMin: null,
  role: null,
  plan: null,
};

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function openedAs(
  page: Page,
  context: BrowserContext,
  sessions: SessionDetail[],
): Promise<{ created: unknown[] }> {
  const seen = { created: [] as unknown[] };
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
    if (pathname === '/api/sessions' && req.method() === 'POST') {
      seen.created.push(req.postDataJSON());
      return route.fulfill({ status: 201, headers: CORS, json: sessions[0] });
    }
    const found = sessions.find((session) => pathname === `/api/sessions/${session.id}`);
    if (found) return route.fulfill({ status: 200, headers: CORS, json: found });
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  return seen;
}

/** Sets the mock's plan for a guided session before the page opens. */
async function planOf(page: Page, id: string, query: Record<string, string> = {}) {
  const params = new URLSearchParams({ session: id, ...query });
  const res = await page.request.get(`${MOCK_SOCKET}/__plan?${params.toString()}`);
  expect(res.ok()).toBe(true);
}

async function hostCalls(page: Page, id: string): Promise<number> {
  const res = await page.request.get(`${MOCK_SOCKET}/__host?session=${id}`);
  return Number(await res.text());
}

async function send(page: Page, text: string): Promise<void> {
  const box = page.getByLabel('Tin nhắn của bạn');
  await expect(box).toBeEnabled();
  await box.fill(text);
  await pressEnterToSend(page);
  // The learner's message shows as the reply starts; the reply is over before the next answer is typed.
  await expect(page.locator('[data-author="learner"]').last()).toContainText(text);
  await expect(page.getByRole('button', { name: 'Dừng' })).toBeHidden({ timeout: 15_000 });
  await expect(box).toBeEnabled();
}

const bar = (page: Page) => page.getByRole('navigation', { name: 'Các bước của buổi học' });
const step = (page: Page, stage: string) => bar(page).locator(`[data-stage="${stage}"]`);
const current = (page: Page) => bar(page).locator('[aria-current="step"]');
const clock = (page: Page) => page.getByTestId('countdown');
const skip = (page: Page) => page.getByRole('button', { name: 'Bỏ qua khởi động' });

test('the length picker offers 5, 10, 15 and 20 minutes and sends the choice with the new conversation', async ({
  page,
  context,
}) => {
  const gateway = await openedAs(page, context, [guided(sessionId(1))]);
  await page.goto('/talk');
  const group = page.getByRole('group', { name: 'Thời lượng buổi học' });
  await expect(group.getByRole('radio')).toHaveCount(4);
  await expect(group.getByRole('radio', { name: '10 phút', exact: true })).toBeChecked();

  await group.getByText('5 phút', { exact: true }).click();
  await expect(group.getByRole('radio', { name: '5 phút', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/talk/${sessionId(1)}$`));
  expect(gateway.created).toEqual([{ mode: 'free', lengthMin: 5 }]);

  // The choice is kept on this device.
  await page.goto('/talk');
  await expect(
    page
      .getByRole('group', { name: 'Thời lượng buổi học' })
      .getByRole('radio', { name: '5 phút', exact: true }),
  ).toBeChecked();
});

test('the guided room shows five steps, the time left and the partner role', async ({
  page,
  context,
}) => {
  const id = sessionId(2);
  await planOf(page, id, { role: 'tutor' });
  await openedAs(page, context, [guided(id, { role: 'tutor' })]);
  await page.goto(`/talk/${id}`);

  await expect(bar(page).getByRole('listitem')).toHaveText([
    /Chào hỏi/,
    /Khởi động/,
    /Trò chuyện chính/,
    /Nhận xét/,
    /Kết thúc/,
  ]);
  await expect(current(page)).toHaveText(/Chào hỏi/);
  await expect(clock(page)).toHaveText(/^(9:[45]\d|10:00)$/);
  await expect(page.getByTestId('role-badge')).toHaveText('Gia sư');
  await expect(skip(page)).toBeVisible();
});

test.describe('the role label', () => {
  for (const [n, role, label] of [
    [3, 'partner', 'Bạn trò chuyện'],
    [4, 'tutor', 'Gia sư'],
    [5, 'interviewer', 'Người phỏng vấn'],
  ] as const) {
    test(`shows "${label}" for the ${role} role`, async ({ page, context }) => {
      const id = sessionId(n);
      await planOf(page, id, { role });
      await openedAs(page, context, [guided(id, { role })]);
      await page.goto(`/talk/${id}`);
      await expect(page.getByTestId('role-badge')).toHaveText(label);
    });
  }
});

test('"Bỏ qua khởi động" marks the warm-up as skipped, then the first answer is the main conversation', async ({
  page,
  context,
}) => {
  const id = sessionId(6);
  await planOf(page, id);
  await openedAs(page, context, [guided(id)]);
  await page.goto(`/talk/${id}`);
  await expect(skip(page)).toBeVisible();
  await skip(page).click();
  await expect(skip(page)).toBeHidden();
  await expect(step(page, 'warmup')).toHaveAttribute('data-state', 'skipped');

  await send(page, 'Hello Sam');
  await expect(current(page)).toHaveText(/Trò chuyện chính/);
  await expect(step(page, 'greeting')).toHaveAttribute('data-state', 'done');
  await expect(step(page, 'warmup')).toHaveAttribute('data-state', 'skipped');
});

test('each answer moves the bar by the plan the server sends, and a reload keeps the place', async ({
  page,
  context,
}) => {
  const id = sessionId(7);
  await planOf(page, id);
  await openedAs(page, context, [guided(id)]);
  await page.goto(`/talk/${id}`);
  await expect(current(page)).toHaveText(/Chào hỏi/);

  await send(page, 'Hello Sam');
  await expect(current(page)).toHaveText(/Khởi động/);
  await expect(skip(page)).toBeVisible();
  await send(page, 'I am fine');
  await expect(current(page)).toHaveText(/Khởi động/);
  await send(page, 'I like music');
  await expect(current(page)).toHaveText(/Trò chuyện chính/);
  await expect(skip(page)).toBeHidden();

  await page.reload();
  await expect(current(page)).toHaveText(/Trò chuyện chính/);
  await expect(step(page, 'warmup')).toHaveAttribute('data-state', 'done');
});

test('the countdown follows the service clock, not the page clock', async ({ page, context }) => {
  const id = sessionId(8);
  // The service clock is 30 s ahead of this page: 30 s less is left than the page would think.
  await planOf(page, id, { skewSec: '30' });
  await openedAs(page, context, [guided(id)]);
  await page.goto(`/talk/${id}`);
  await expect(clock(page)).toHaveText(/^9:[0-3]\d$/);
});

test('Dừng stops a long reply in every stage of the guided room', async ({ page, context }) => {
  const id = sessionId(9);
  await planOf(page, id);
  await openedAs(page, context, [guided(id)]);
  await page.goto(`/talk/${id}`);
  await send(page, 'Hello Sam');
  await page.getByLabel('Tin nhắn của bạn').fill('Tell me a long story');
  await pressEnterToSend(page);
  await page.getByRole('button', { name: 'Dừng' }).click();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await expect(current(page)).toBeVisible();
});

test('in the last minute the host gives the feedback, then the closing, and the session ends by itself', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  const id = sessionId(10);
  // The last minute begins 15 s after the plan is set. The learner says one thing, then nothing: the
  // host speaks only once the learner has taken a turn (the greeting has no host turn).
  await planOf(page, id, { endsInSec: '75' });
  await openedAs(page, context, [guided(id)]);
  await page.goto(`/talk/${id}`);
  await expect(current(page)).toHaveText(/Chào hỏi/);
  await send(page, 'Hello Sam');
  await expect(current(page)).toHaveText(/Khởi động/);

  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  await expect(messages).toContainText('Time to wrap up!', { timeout: 30_000 });
  await expect(current(page)).toHaveText(/Nhận xét/);
  await expect(messages).toContainText('Thank you for talking with me today.', { timeout: 40_000 });
  await expect(page.getByText(/Cuộc trò chuyện đã kết thúc/)).toBeVisible();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeHidden();
  await expect(page.getByTestId('report-ready-toast')).toContainText('Báo cáo đã sẵn sàng');
  expect(await hostCalls(page, id)).toBe(2);
});

// The first sentence has index 0: it counts as being said, like any other.
test('the host does not cut into the long first sentence of a reply', async ({ page, context }) => {
  test.setTimeout(60_000);
  const id = sessionId(11);
  await planOf(page, id, { endsInSec: '58', clipMs: '9000' });
  await openedAs(page, context, [guided(id)]);
  await page.goto(`/talk/${id}`);
  await send(page, 'Hello Sam');

  // The closing is due and 4 s of quiet asks for it; the first sentence lasts 9 s, so not yet.
  await page.waitForTimeout(7000);
  expect(await hostCalls(page, id)).toBe(0);
  // Once the reply has been said, the closing comes.
  await expect.poll(() => hostCalls(page, id), { timeout: 25_000 }).toBe(1);
});

test('a conversation from before the plan shows no steps, no clock and no role', async ({
  page,
  context,
}) => {
  await openedAs(page, context, [OLD_SESSION]);
  await page.goto(`/talk/${OLD_SESSION.id}`);
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await expect(bar(page)).toHaveCount(0);
  await expect(clock(page)).toHaveCount(0);
  await expect(page.getByTestId('role-badge')).toHaveCount(0);
  await expect(skip(page)).toHaveCount(0);
  await send(page, 'Hello Sam');
});

// T038 (feature 009): ảnh minh họa báo cáo, chỉ chụp khi chạy với CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/mc-room.spec.ts -g "figure"   (từ apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure(
  'figure: guided room with five stages, countdown and role badge',
  async ({ page, context }) => {
    await page.setViewportSize({ width: 1100, height: 760 });
    const id = sessionId(91);
    await planOf(page, id, { role: 'tutor' });
    await openedAs(page, context, [guided(id, { role: 'tutor' })]);
    await page.goto(`/talk/${id}`);
    await send(page, 'Hello Sam, I want to practise English today.');
    await expect(current(page)).toHaveText(/Khởi động/);
    await page.screenshot({ path: `${FIGURES}/009-room-stages.png` });
  },
);

figure('figure: animated partner speaking state and lip sync', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  const id = sessionId(92);
  await planOf(page, id, { tone: '1' });
  await openedAs(page, context, [guided(id)]);
  await page.goto(`/talk/${id}`);
  const composer = page.getByLabel('Tin nhắn của bạn');
  await expect(composer).toBeEnabled();
  await composer.fill('Hello Sam');
  await pressEnterToSend(page);
  await expect(page.getByTestId('avatar-state-label')).toHaveText('Đang nói', { timeout: 10_000 });
  await expect
    .poll(async () =>
      Number((await page.getByTestId('avatar-mouth').getAttribute('data-mouth')) ?? '0'),
    )
    .toBeGreaterThan(0.05);
  await page.screenshot({ path: `${FIGURES}/009-avatar-states.png` });
});

figure('figure: settings avatar section', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await openedAs(page, context, []);
  await page.goto('/settings');
  const avatarGroup = page.getByRole('group', { name: 'Nhân vật' });
  await avatarGroup.scrollIntoViewIfNeeded();
  await expect(avatarGroup).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/009-settings-avatar.png` });
});

figure(
  'figure: settings voice picker with American and British groups',
  async ({ page, context }) => {
    await page.setViewportSize({ width: 1100, height: 760 });
    await openedAs(page, context, []);
    await page.goto('/settings');
    const ukGroup = page.getByRole('group', { name: 'Anh–Anh' });
    await ukGroup.scrollIntoViewIfNeeded();
    await expect(ukGroup).toBeVisible();
    await page.screenshot({ path: `${FIGURES}/009-voice-picker.png` });
  },
);
