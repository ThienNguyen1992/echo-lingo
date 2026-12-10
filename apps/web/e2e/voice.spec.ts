import type { AuthResponse, Me, SessionDetail } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

// T028 (feature 004, US1): hold the speak button, release, see what was heard and the reply.
// Chrome's fake microphone answers getUserMedia; REST is mocked with page.route and Socket.IO goes
// to e2e/support/mock-conversation-gateway.mjs.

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
    saveRecordings: false,
    nativeLanguage: 'vi',
    avatarUrl: null,
    onboardingCompleted: true,
  },
};

const OPENER = "Hi, I'm Sam! It's nice to meet you. How's your day going so far?";
const TRANSCRIPT = 'Hello Sam, I would like to practise speaking.';

// Each test has its own session: they share one mock gateway and one of them cuts the network.
const session = (id: string): SessionDetail => ({
  id,
  mode: 'free',
  status: 'open',
  cefrLevel: 'B1',
  startedAt: '2026-12-10T08:00:00.000Z',
  endedAt: null,
  durationSec: null,
  turnCount: 0,
  messages: [
    {
      id: `${id.slice(0, 24)}000000000001`,
      seq: 1,
      author: 'partner',
      content: OPENER,
      state: 'complete',
      createdAt: '2026-12-10T08:00:01.000Z',
      hasRecording: false,
      audioDurationMs: null,
    },
  ],
});
const SESSIONS = {
  speak: session('a1000000-0000-4000-8000-000000000001'),
  denied: session('a1000000-0000-4000-8000-000000000002'),
  typing: session('a1000000-0000-4000-8000-000000000003'),
  space: session('a1000000-0000-4000-8000-000000000004'),
  drop: session('a1000000-0000-4000-8000-000000000005'),
  unsupported: session('a1000000-0000-4000-8000-000000000006'),
};

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function openConversation(page: Page, context: BrowserContext, detail: SessionDetail) {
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
    if (pathname === `/api/sessions/${detail.id}`) {
      return route.fulfill({ status: 200, headers: CORS, json: detail });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  await page.goto(`/talk/${detail.id}`);
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled(); // joined
}

const messagesOf = (page: Page) => page.getByRole('list', { name: 'Tin nhắn' });

test('hold the button, release → the transcript is the learner message, then the reply', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.speak);
  const speak = page.getByRole('button', { name: 'Giữ để nói' });
  await expect(speak).toBeVisible();

  const box = await speak.boundingBox();
  if (!box) throw new Error('no speak button');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(900);
  await page.mouse.up();

  await expect(messagesOf(page).locator('[data-author="learner"]')).toHaveText(
    new RegExp(TRANSCRIPT),
  );
  await expect(
    messagesOf(page)
      .locator('[data-author="partner"]')
      .getByText(/What do you like to do on weekends\?/),
  ).toBeVisible();
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeHidden();
  // Typing still works next to speaking.
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});

test('a recording shorter than half a second is dropped with a hint', async ({ page, context }) => {
  await openConversation(page, context, SESSIONS.typing);
  const speak = page.getByRole('button', { name: 'Giữ để nói' });
  const box = await speak.boundingBox();
  if (!box) throw new Error('no speak button');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up(); // a tap: far under 0.5 s
  await expect(page.getByText(/Giữ nút lâu hơn một chút/)).toBeVisible();
  await expect(messagesOf(page).locator('[data-author="learner"]')).toHaveCount(0);
});

test('refusing the microphone shows Vietnamese help and typing still works', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  });
  await openConversation(page, context, SESSIONS.denied);
  const box = await page.getByRole('button', { name: 'Giữ để nói' }).boundingBox();
  if (!box) throw new Error('no speak button');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();

  await expect(page.getByText(/Trình duyệt đang chặn micro/)).toBeVisible();
  const composer = page.getByLabel('Tin nhắn của bạn');
  await composer.fill('I can type instead');
  await expect(page.getByRole('button', { name: 'Gửi' })).toBeEnabled();
});

test('Space while typing types a space; Space with no text field focused records', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.space);
  const composer = page.getByLabel('Tin nhắn của bạn');

  await composer.focus();
  await page.keyboard.type('hello world');
  await expect(composer).toHaveValue('hello world');
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeHidden();
  await composer.fill('');

  await composer.blur();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.down('Space');
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(900);
  await page.keyboard.up('Space');
  await expect(messagesOf(page).locator('[data-author="learner"]')).toHaveText(
    new RegExp(TRANSCRIPT),
  );
  await expect(composer).toHaveValue('');
});

test('losing the connection while recording discards the recording with a message', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await openConversation(page, context, SESSIONS.drop);
  const box = await page.getByRole('button', { name: 'Giữ để nói' }).boundingBox();
  if (!box) throw new Error('no speak button');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();

  await fetch(`${MOCK_SOCKET}/__drop?session=${SESSIONS.drop.id}&ms=4000`);
  await expect(page.getByText(/Mất kết nối nên bản ghi đã bị bỏ/)).toBeVisible({ timeout: 8_000 });
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeHidden();
  await page.mouse.up();
  await expect(messagesOf(page).locator('[data-author="learner"]')).toHaveCount(0);
});

test('without a microphone API the speak button is hidden with a note', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
  });
  await openConversation(page, context, SESSIONS.unsupported);
  await expect(page.getByRole('button', { name: 'Giữ để nói' })).toBeHidden();
  await expect(page.getByText(/chưa hỗ trợ ghi âm/)).toBeVisible();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});
