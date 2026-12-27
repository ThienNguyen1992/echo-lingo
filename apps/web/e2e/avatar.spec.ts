import type { AuthResponse, Me, SessionDetail, SessionPlan } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { pressEnterToSend, pressSpeak } from './support/talk-room';

// T031 (feature 009, US3/US6): trạng thái nghe/nghĩ/nói, độ mở miệng khi nói và khi idle,
// reduced-motion giữ nhãn và miệng, tắt WebGL / thiếu VRM lùi về 2D kèm thông báo, và dừng vòng lặp khi ẩn tab.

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

const sessionId = (n: number) => `9c000000-0000-4000-8000-10000000${String(n).padStart(4, '0')}`;

const BASE_PLAN: SessionPlan = {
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

function guided(id: string): SessionDetail {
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
    lengthMin: 10,
    role: 'partner',
    plan: BASE_PLAN,
    topic: null,
    usedWords: [],
    messages: [
      {
        id: `5a2d7c0e-1b3f-4e6a-8d9c-${id.slice(-12)}`,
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

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function openRoom(page: Page, context: BrowserContext, session: SessionDetail) {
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
    if (pathname === `/api/sessions/${session.id}`) {
      return route.fulfill({ status: 200, headers: CORS, json: session });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  await page.goto(`/talk/${session.id}`);
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
}

async function configureMock(page: Page, id: string, query: Record<string, string> = {}) {
  const params = new URLSearchParams({ session: id, ...query });
  const res = await page.request.get(`${MOCK_SOCKET}/__plan?${params.toString()}`);
  expect(res.ok()).toBe(true);
}

test('nhãn trạng thái chuyển Đang nghe → Đang nghĩ → Đang nói → Sẵn sàng theo lượt nói', async ({
  page,
  context,
}) => {
  const id = sessionId(1);
  await configureMock(page, id, { tone: '1', thinkMs: '700' });
  await openRoom(page, context, guided(id));

  const label = page.getByTestId('avatar-state-label');
  await expect(label).toHaveText('Sẵn sàng');
  await expect(label).toHaveAttribute('aria-live', 'polite');

  await pressSpeak(page);
  await expect(label).toHaveText('Đang nghe');
  await page.waitForTimeout(700);
  await page.mouse.up();

  await expect(label).toHaveText('Đang nghĩ');
  await expect(label).toHaveText('Đang nói', { timeout: 10_000 });
  await expect(label).toHaveText('Sẵn sàng', { timeout: 10_000 });
});

test('miệng mở theo âm lượng khi phát giọng và khép về 0 khi idle hoặc bấm Dừng', async ({
  page,
  context,
}) => {
  const id = sessionId(2);
  await configureMock(page, id, { tone: '1' });
  await openRoom(page, context, guided(id));

  const label = page.getByTestId('avatar-state-label');
  const mouth = page.getByTestId('avatar-mouth');
  await expect(mouth).toHaveAttribute('data-mouth', '0.000');

  const composer = page.getByLabel('Tin nhắn của bạn');
  await composer.fill('Hello Sam');
  await pressEnterToSend(page);

  await expect(label).toHaveText('Đang nói', { timeout: 10_000 });
  await expect
    .poll(async () => Number((await mouth.getAttribute('data-mouth')) ?? '0'))
    .toBeGreaterThan(0.05);
  await expect
    .poll(async () => Number((await mouth.getAttribute('ry')) ?? '0'))
    .toBeGreaterThan(0.5);

  await expect(label).toHaveText('Sẵn sàng', { timeout: 10_000 });
  await expect(mouth).toHaveAttribute('data-mouth', '0.000');
  await expect(mouth).toHaveAttribute('ry', '0.00');

  // Bấm Dừng khi đang nói: miệng đóng ngay.
  await composer.fill('Tell me a long story');
  await pressEnterToSend(page);
  await expect(label).toHaveText('Đang nói', { timeout: 10_000 });
  await expect
    .poll(async () => Number((await mouth.getAttribute('data-mouth')) ?? '0'))
    .toBeGreaterThan(0.05);
  await page.getByRole('button', { name: 'Dừng' }).click();
  await expect(label).toHaveText('Sẵn sàng', { timeout: 1_000 });
  await expect(mouth).toHaveAttribute('data-mouth', '0.000');
});

test('reduced-motion giữ nguyên nhãn trạng thái và chuyển động miệng', async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const id = sessionId(3);
  await configureMock(page, id, { tone: '1' });
  await openRoom(page, context, guided(id));

  const avatar = page.getByTestId('avatar-2d');
  await expect(avatar).toHaveAttribute('data-reduced-motion', 'true');
  const animationName = await page
    .getByTestId('avatar-head')
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(animationName).toBe('none');

  const label = page.getByTestId('avatar-state-label');
  const mouth = page.getByTestId('avatar-mouth');
  const composer = page.getByLabel('Tin nhắn của bạn');
  await composer.fill('Hello Sam');
  await pressEnterToSend(page);

  await expect(label).toHaveText('Đang nói', { timeout: 10_000 });
  await expect
    .poll(async () => Number((await mouth.getAttribute('data-mouth')) ?? '0'))
    .toBeGreaterThan(0.05);
  await expect(label).toHaveText('Sẵn sàng', { timeout: 10_000 });
  await expect(mouth).toHaveAttribute('data-mouth', '0.000');
});

test('tắt WebGL thì hiện nhân vật 2D kèm thông báo ngắn và không văng lỗi', async ({
  page,
  context,
}) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', (err) => pageErrors.push(err));
  await page.addInitScript(() => {
    localStorage.setItem('echo.avatar', '3d');
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...args: unknown[]
    ) {
      if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') return null;
      return orig.apply(this, [type, ...args] as Parameters<typeof orig>);
    } as typeof orig;
  });

  const id = sessionId(4);
  await configureMock(page, id);
  await openRoom(page, context, guided(id));

  await expect(page.getByTestId('avatar-panel')).toHaveAttribute('data-avatar-mode', '2d');
  await expect(page.getByTestId('avatar-2d')).toBeVisible();
  await expect(page.getByTestId('avatar-fallback-notice')).toContainText(
    'Trình duyệt không hỗ trợ 3D nên đang dùng nhân vật 2D.',
  );
  await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
  await expect(page.getByTestId('avatar-3d')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('chọn 3D mà thiếu file VRM thì lùi về 2D kèm thông báo ngắn, để tự động thì im lặng', async ({
  page,
  context,
}) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', (err) => pageErrors.push(err));
  await page.addInitScript(() => {
    if (!localStorage.getItem('echo.avatar')) localStorage.setItem('echo.avatar', '3d');
  });
  const id = sessionId(5);
  await configureMock(page, id);
  await openRoom(page, context, guided(id));

  await expect(page.getByTestId('avatar-panel')).toHaveAttribute('data-avatar-mode', '2d');
  await expect(page.getByTestId('avatar-2d')).toBeVisible();
  await expect(page.getByTestId('avatar-fallback-notice')).toContainText(
    'Chưa tải được mẫu nhân vật 3D nên đang dùng nhân vật 2D.',
  );

  await page.evaluate(() => localStorage.setItem('echo.avatar', 'auto'));
  const probed = page.waitForResponse((res) => res.url().endsWith('/avatar/partner.vrm'));
  await page.reload();
  await probed;
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await expect(page.getByTestId('avatar-2d')).toBeVisible();
  await expect(page.getByTestId('avatar-fallback-notice')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('tab bị ẩn thì vòng lặp khung hình dừng và chạy lại khi tab hiện', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __rafCalls: number; __hidden: boolean };
    w.__rafCalls = 0;
    w.__hidden = false;
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      w.__rafCalls += 1;
      return orig(cb);
    };
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (w.__hidden ? 'hidden' : 'visible'),
    });
  });

  const id = sessionId(6);
  await configureMock(page, id);
  await openRoom(page, context, guided(id));

  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __rafCalls: number }).__rafCalls))
    .toBeGreaterThan(2);

  await page.evaluate(() => {
    (window as unknown as { __hidden: boolean }).__hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(80);
  await page.evaluate(() => {
    (window as unknown as { __rafCalls: number }).__rafCalls = 0;
  });
  await page.waitForTimeout(280);
  const callsWhileHidden = await page.evaluate(
    () => (window as unknown as { __rafCalls: number }).__rafCalls,
  );
  expect(callsWhileHidden).toBe(0);

  await page.evaluate(() => {
    (window as unknown as { __hidden: boolean }).__hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __rafCalls: number }).__rafCalls))
    .toBeGreaterThan(1);
});

test('biểu cảm theo câu nhân vật đang nói: vui, lo lắng, rồi bình thường khi dứt lời', async ({
  page,
  context,
}) => {
  const id = sessionId(7);
  await configureMock(page, id, { tone: '1' });
  await openRoom(page, context, guided(id));

  const avatar = page.getByTestId('avatar-2d');
  const label = page.getByTestId('avatar-state-label');
  const composer = page.getByLabel('Tin nhắn của bạn');

  // Câu người học sai ngữ pháp không làm đổi biểu cảm: chỉ lời của nhân vật quyết định.
  await composer.fill('Yesterday I go to the shop');
  await pressEnterToSend(page);
  await expect(avatar).toHaveAttribute('data-mood', 'happy', { timeout: 10_000 });
  await expect(label).toHaveText('Sẵn sàng', { timeout: 10_000 });
  await expect(avatar).toHaveAttribute('data-mood', 'neutral');

  await composer.fill('My dog died. trigger:sad');
  await pressEnterToSend(page);
  await expect(avatar).toHaveAttribute('data-mood', 'sad', { timeout: 10_000 });
  await expect(label).toHaveText('Sẵn sàng', { timeout: 10_000 });
  await expect(avatar).toHaveAttribute('data-mood', 'neutral');
});

test('đổi nền theo nhóm chủ đề, đổi áo theo vai và hiện vòng sáng khi ghi âm', async ({
  page,
  context,
}) => {
  const freeId = sessionId(8);
  await configureMock(page, freeId);
  await openRoom(page, context, guided(freeId));

  const panel = page.getByTestId('avatar-panel');
  await expect(panel.locator('[data-scene]')).toHaveCount(0);
  await expect(panel.locator('[data-outfit="partner"]')).toBeVisible();
  await expect(page.getByTestId('speak-ring')).toHaveCount(0);

  await pressSpeak(page);
  await expect(page.getByTestId('speak-ring')).toBeVisible();
  await page.mouse.up();
  await expect(page.getByTestId('speak-ring')).toHaveCount(0);

  await page.unrouteAll({ behavior: 'ignoreErrors' });

  const travelId = sessionId(9);
  const base = guided(travelId);
  const travelSession: SessionDetail = {
    ...base,
    mode: 'topic',
    topicTitle: 'Checking in at the airport',
    topicKind: 'library',
    role: 'interviewer',
    plan: { ...BASE_PLAN, role: 'interviewer' },
    topic: {
      title: 'Checking in at the airport',
      summaryVi: 'Làm thủ tục chuyến bay và gửi hành lý tại sân bay.',
      category: 'travel',
      level: 'B1',
      kind: 'library',
      scenario: {
        partnerRole: 'an airline check-in agent',
        learnerRole: 'a passenger flying abroad',
        setting: 'An international airport check-in counter.',
        goals: ['Show your passport', 'Check in luggage'],
      },
      targetWords: [{ text: 'boarding pass', forms: [] }],
    },
  };

  await configureMock(page, travelId, { role: 'interviewer' });
  await openRoom(page, context, travelSession);

  await expect(panel.locator('[data-scene="travel"]')).toBeVisible();
  await expect(panel.locator('[data-outfit="interviewer"]')).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(375);
});
