import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { UPLOAD_PLACEHOLDER } from '@echo-lingo/contracts';
import type { AuthResponse, ImageCard, Me, SessionDetail } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

// T057 (feature 007, US4): the learner's own photo — preview and one-time notice, then not shown
// again on a second photo; huge/wrong files refused locally with no request; reload shows the
// "not kept" line instead of a photo; in an Image talk, sending a photo brings the step to "Mô tả".

const ORIGIN = 'http://127.0.0.1:3100';
const MOCK_SOCKET = 'http://127.0.0.1:3101';
const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST, PATCH',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};
const BEACH_PATH = join(__dirname, 'fixtures', 'photo-beach.jpg');
const MARKET_PATH = join(__dirname, 'fixtures', 'photo-market.jpg');
const PHOTOS = {
  beach: readFileSync(BEACH_PATH),
  market: readFileSync(MARKET_PATH),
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

const baseMessage = {
  state: 'complete' as const,
  createdAt: '2026-12-05T08:00:01.000Z',
  hasRecording: false,
  audioDurationMs: null,
  corrections: [],
  videos: [],
  videoOffer: null,
  images: [],
  imageStep: null,
};

const freeSession = (suffix: string, patch: Partial<SessionDetail> = {}): SessionDetail => ({
  id: `0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b80${suffix}`,
  mode: 'free',
  status: 'open',
  cefrLevel: 'B1',
  startedAt: '2026-12-05T08:00:00.000Z',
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
      ...baseMessage,
      id: `5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c80${suffix}`,
      seq: 1,
      author: 'partner',
      content: "Hi, I'm Sam!",
    },
  ],
  ...patch,
});

const OPENER_STOCK: ImageCard = {
  id: '9d1e2f3a-4b5c-4d6e-8f70-0a1b2c3d4e99',
  kind: 'stock',
  provider: 'pexels',
  url: 'https://images.pexels.com/photos/1/market.jpeg?w=1080',
  thumbUrl: 'https://images.pexels.com/photos/1/market.jpeg?w=400',
  width: 1200,
  height: 800,
  alt: 'A fruit stall in a busy market',
  photographer: 'An Nguyen',
  photographerUrl: 'https://www.pexels.com/@an-nguyen',
  pageUrl: 'https://www.pexels.com/photo/market-1/',
  subject: 'fruit market',
  kept: true,
};

const FIRST_UPLOAD = freeSession('01');
const SECOND_UPLOAD = freeSession('02');
const REFUSED_UPLOAD = freeSession('03');
const RELOADED_UPLOAD = freeSession('04', {
  turnCount: 1,
  messages: [
    ...freeSession('04').messages,
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c8104',
      seq: 2,
      author: 'learner',
      content: UPLOAD_PLACEHOLDER,
      images: [{ id: '9d1e2f3a-4b5c-4d6e-8f70-0a1b2c3d4e04', kind: 'upload', kept: false }],
    },
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c8204',
      seq: 3,
      author: 'partner',
      content: 'Nice to meet you! What do you like to do on weekends?',
    },
  ],
});
const IMAGE_TALK_UPLOAD: SessionDetail = {
  ...freeSession('05'),
  id: '1a9e0002-0000-4000-8000-000000000001',
  mode: 'image',
  imageTheme: 'markets',
  messages: [
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c8005',
      seq: 1,
      author: 'partner',
      content: 'Here is a photo I picked for us. What can you see in it?',
      images: [OPENER_STOCK],
      imageStep: 1,
    },
  ],
};

const FIGURE_UPLOAD = freeSession('06');
const ALL = [
  FIRST_UPLOAD,
  SECOND_UPLOAD,
  REFUSED_UPLOAD,
  RELOADED_UPLOAD,
  IMAGE_TALK_UPLOAD,
  FIGURE_UPLOAD,
];

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function signedInLearner(page: Page, context: BrowserContext): Promise<void> {
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('http://gateway.test/socket.io/**', async (route) => {
    const url = route.request().url().replace('http://gateway.test', MOCK_SOCKET);
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  await page.route('https://images.unsplash.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/jpeg', body: PHOTOS.beach }),
  );
  await page.route('https://images.pexels.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/jpeg', body: PHOTOS.market }),
  );
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/api/auth/refresh') {
      const body: AuthResponse = { accessToken: 'token', user: LEARNER };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    const found = ALL.find((session) => pathname === `/api/sessions/${session.id}`);
    if (found) return route.fulfill({ status: 200, headers: CORS, json: found });
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
}

const ready = async (page: Page) => {
  await expect(page.getByText('Đang kết nối…')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Thêm ảnh của bạn' })).toBeEnabled();
};
const messages = (page: Page) => page.getByRole('list', { name: 'Tin nhắn' });
const currentStep = (page: Page) =>
  page
    .getByRole('list', { name: 'Các bước nói về ảnh' })
    .locator('[aria-current="step"]')
    .getByTestId('step-label');

test('choosing a photo previews it with the notice, then sends it and gets a partner reply', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${FIRST_UPLOAD.id}`);
  await ready(page);

  await page.getByTestId('photo-input').setInputFiles(BEACH_PATH);
  const panel = page.getByTestId('upload-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Ảnh của bạn')).toBeVisible();
  await expect(panel.getByTestId('upload-notice')).toBeVisible();

  await panel.getByRole('button', { name: 'Gửi ảnh' }).click();
  await expect(panel).toBeHidden();

  const card = messages(page).getByTestId('image-card').last();
  await expect(card.locator('img[src^="blob:"]')).toBeVisible();
  await expect(card.getByText('Ảnh của bạn')).toBeVisible();
  await expect(messages(page).getByText(UPLOAD_PLACEHOLDER)).toHaveCount(0);
  await expect(
    messages(page).getByText('Nice to meet you! What do you like to do on weekends?'),
  ).toBeVisible();
  await ready(page);
});

test('a second photo in the same conversation no longer shows the one-time notice', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${SECOND_UPLOAD.id}`);
  await ready(page);

  await page.getByTestId('photo-input').setInputFiles(BEACH_PATH);
  await expect(page.getByTestId('upload-notice')).toBeVisible();
  await page
    .getByTestId('upload-panel')
    .getByRole('button', { name: 'Gửi ảnh', exact: true })
    .click();
  await ready(page);

  await page.getByTestId('photo-input').setInputFiles(MARKET_PATH);
  await expect(page.getByTestId('upload-panel')).toBeVisible();
  await expect(page.getByTestId('upload-notice')).toHaveCount(0);
  // It is not forced again, but it can still be read.
  await page.getByText('Ảnh của bạn được dùng thế nào?').click();
  await expect(page.getByText(/không muốn chia sẻ/)).toBeVisible();
});

test('a 9 MB jpeg and a pdf are refused locally with no network request and no image:upload', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${REFUSED_UPLOAD.id}`);
  await ready(page);

  const requests: string[] = [];
  page.on('request', (req) => {
    // Next loads the menu's pages ahead by itself, at any time.
    if (req.method() === 'GET' && req.url().startsWith(`${ORIGIN}/`)) return;
    requests.push(`${req.method()} ${req.url()}`);
  });

  await page.getByTestId('photo-input').setInputFiles({
    name: 'huge.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.alloc(9 * 1024 * 1024),
  });
  await expect(page.locator('form [role="alert"]')).toContainText('Ảnh lớn hơn 5 MB');
  await expect(page.getByTestId('upload-panel')).toHaveCount(0);

  await page.getByTestId('photo-input').setInputFiles({
    name: 'notes.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4'),
  });
  await expect(page.locator('form [role="alert"]')).toContainText(
    'Chỉ nhận ảnh jpg, png hoặc webp',
  );
  await expect(page.getByTestId('upload-panel')).toHaveCount(0);

  await page.waitForTimeout(250);
  expect(requests).toEqual([]);
  const uploads = await fetch(`${MOCK_SOCKET}/__uploads?session=${REFUSED_UPLOAD.id}`).then((r) =>
    r.text(),
  );
  expect(uploads).toBe('0');
});

test('reloading a session with an unkept uploaded photo shows the not-kept note', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${RELOADED_UPLOAD.id}`);
  await page.reload();
  await ready(page);

  await expect(messages(page).getByTestId('own-not-kept')).toHaveText(
    'Ảnh của bạn · không được lưu trên máy chủ',
  );
  await expect(messages(page).getByText(UPLOAD_PLACEHOLDER)).toHaveCount(0);
});

test('in an Image talk, sending an own photo returns the step indicator to Mô tả', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${IMAGE_TALK_UPLOAD.id}`);
  await ready(page);
  await expect(currentStep(page)).toHaveText('Mô tả');

  await page.getByRole('button', { name: 'Sang bước tiếp' }).click();
  await ready(page);
  await expect(currentStep(page)).toHaveText('Đoán');

  await page.getByTestId('photo-input').setInputFiles(BEACH_PATH);
  await page
    .getByTestId('upload-panel')
    .getByRole('button', { name: 'Gửi ảnh', exact: true })
    .click();
  await ready(page);

  await expect(currentStep(page)).toHaveText('Mô tả');
  await expect(page.getByTestId('pinned-picture').locator('img[src^="blob:"]')).toBeVisible();
});

// T081 (feature 007): screenshot for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/upload --workers=1 -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure('figure: own photo preview with one-time privacy notice', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 1200 });
  await signedInLearner(page, context);
  await page.goto(`/talk/${FIGURE_UPLOAD.id}`);
  await ready(page);
  await page.getByTestId('photo-input').setInputFiles(BEACH_PATH);
  const panel = page.getByTestId('upload-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('upload-notice')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/007-upload.png` });
});
