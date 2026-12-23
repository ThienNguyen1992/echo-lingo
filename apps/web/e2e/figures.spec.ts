import type { AuthResponse, Me, SessionDetail, SessionPage } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { pressEnterToSend } from './support/talk-room';

// T084 (feature 003): screenshots of the conversation room, Stop, the ended state and History for
// the report. Skipped unless CAPTURE_FIGURES=1, so normal runs do not write files:
//   CAPTURE_FIGURES=1 npx playwright test e2e/figures.spec.ts   (from apps/web)
// Same mocks as conversation.spec.ts: REST through page.route, Socket.IO on the mock gateway.

const ORIGIN = 'http://127.0.0.1:3100';
const MOCK_SOCKET = 'http://127.0.0.1:3101';
const OUT = '../../docs/report/figures';
const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};

test.skip(!process.env.CAPTURE_FIGURES, 'set CAPTURE_FIGURES=1 to write the screenshots');
test.use({ viewport: { width: 1100, height: 720 } });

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
const OPENER = "Hi, I'm Sam! It's nice to meet you. How's your day going so far?";
const open: SessionDetail = {
  id: uuid(1),
  mode: 'free',
  status: 'open',
  cefrLevel: 'B1',
  startedAt: '2026-12-08T08:00:00.000Z',
  endedAt: null,
  durationSec: null,
  turnCount: 0,
  topicTitle: null,
  topicKind: null,
  targetWords: null,
  imageTheme: null,
  topic: null,
  usedWords: [],
  messages: [
    {
      id: uuid(101),
      seq: 1,
      author: 'partner',
      content: OPENER,
      state: 'complete',
      createdAt: '2026-12-08T08:00:01.000Z',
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
const history = Array.from({ length: 6 }, (_, i) => ({
  id: uuid(i + 1),
  mode: 'free' as const,
  status: i === 0 ? ('open' as const) : ('ended' as const),
  cefrLevel: 'B1' as const,
  startedAt: new Date(Date.UTC(2026, 11, 8, 8) - i * 86_400_000).toISOString(),
  endedAt: i === 0 ? null : new Date(Date.UTC(2026, 11, 8, 8, 6) - i * 86_400_000).toISOString(),
  durationSec: i === 0 ? null : 240 + i * 37,
  turnCount: i === 0 ? 1 : 3 + i,
  topicTitle: null,
  topicKind: null,
  targetWords: null,
  imageTheme: null,
}));

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function signedIn(page: Page, context: BrowserContext) {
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
    if (pathname === '/api/sessions') {
      const body: SessionPage = { items: history, page: 1, pageSize: 20, total: history.length };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (pathname === `/api/sessions/${open.id}`) {
      return route.fulfill({ status: 200, headers: CORS, json: open });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
}

async function openRoom(page: Page) {
  await page.goto(`/talk/${open.id}`);
  const box = page.getByLabel('Tin nhắn của bạn');
  await expect(box).toBeEnabled();
  return { box, messages: page.getByRole('list', { name: 'Tin nhắn' }) };
}

test('room: the partner opens, the reply appears', async ({ page, context }) => {
  await signedIn(page, context);
  const { box, messages } = await openRoom(page);
  await box.fill('Yesterday I go to the market with my mom.');
  await pressEnterToSend(page);
  await expect(messages.getByText(/What do you like to do on weekends\?/)).toBeVisible();
  await page.screenshot({ path: `${OUT}/003-conversation-room.png` });
});

test('Stop: a partial reply marked "Đã dừng"', async ({ page, context }) => {
  await signedIn(page, context);
  const { box, messages } = await openRoom(page);
  await box.fill('Tell me a long story');
  await pressEnterToSend(page);
  await expect(messages.locator('[data-author="partner"]').last()).toContainText('Once upon');
  await page.screenshot({ path: `${OUT}/003-conversation-streaming.png` });
  await page.getByRole('button', { name: 'Dừng' }).click();
  await expect(page.getByTestId('stopped-badge')).toHaveText('Đã dừng');
  await page.screenshot({ path: `${OUT}/003-conversation-stopped.png` });
});

test('ended: read-only with the summary', async ({ page, context }) => {
  await signedIn(page, context);
  await openRoom(page);
  await page.getByRole('button', { name: 'Kết thúc' }).click();
  await page.screenshot({ path: `${OUT}/003-conversation-end-dialog.png` });
  await page
    .getByRole('dialog', { name: 'Kết thúc cuộc trò chuyện?' })
    .getByRole('button', { name: 'Kết thúc' })
    .click();
  await expect(page.getByText(/Cuộc trò chuyện đã kết thúc/)).toBeVisible();
  await page.screenshot({ path: `${OUT}/003-conversation-ended.png` });
});

test('History: the list of conversations', async ({ page, context }) => {
  await signedIn(page, context);
  await page.goto('/history');
  await expect(page.getByRole('list', { name: 'Các cuộc trò chuyện' })).toBeVisible();
  await page.screenshot({ path: `${OUT}/003-history.png` });
});
