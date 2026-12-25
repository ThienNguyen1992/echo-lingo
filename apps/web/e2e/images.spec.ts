import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { AuthResponse, ImageCard, Me, SessionDetail } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { pressEnterToSend } from './support/talk-room';

// T028 (feature 007, US1): a place gets a real photo with its source line and credit links, several
// famous places get a row of photos, ordinary talk gets none, and a reload shows the same pictures.
// REST is mocked with page.route; Socket.IO goes to e2e/support/mock-conversation-gateway.mjs; the
// two photo hosts are answered from e2e/fixtures (no network).

const ORIGIN = 'http://127.0.0.1:3100';
const MOCK_SOCKET = 'http://127.0.0.1:3101';
const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST, PATCH',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};
const PHOTOS = {
  beach: readFileSync(join(__dirname, 'fixtures', 'photo-beach.jpg')),
  market: readFileSync(join(__dirname, 'fixtures', 'photo-market.jpg')),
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

const OPEN_SESSION: SessionDetail = {
  id: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c31',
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
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e31',
      seq: 1,
      author: 'partner',
      content: "Hi, I'm Sam!",
    },
  ],
};

const sessionCopy = (suffix: string): SessionDetail => ({
  ...OPEN_SESSION,
  id: `0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7d${suffix}`,
});
/** One copy per test: the mock keeps a sequence number per session and tests run in parallel. */
const ONE_PHOTO = sessionCopy('01');
const THREE_PHOTOS = sessionCopy('02');
const ORDINARY = sessionCopy('03');
const NOTHING = sessionCopy('04');
const ENLARGE = sessionCopy('05');
const ENLARGE_LIVE = sessionCopy('0f');
const FIGURE_ONE = sessionCopy('06');
const FIGURE_THREE = sessionCopy('07');
const ANOTHER_ONE = sessionCopy('09');
const ANOTHER_LAST = sessionCopy('0a');
const FIGURE_ANOTHER = sessionCopy('0b');
const BROKEN_PHOTO = sessionCopy('0c');
const FIGURE_NO_PICTURE = sessionCopy('0d');

const STORED_CARD: ImageCard = {
  id: '9d1e2f3a-4b5c-4d6e-8f70-0a1b2c3d4e71',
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

/** A session already stored with a partner message that has a picture (what a reload reads). */
const STORED_SESSION: SessionDetail = {
  ...OPEN_SESSION,
  id: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7d08',
  turnCount: 1,
  messages: [
    ...OPEN_SESSION.messages,
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e51',
      seq: 2,
      author: 'learner',
      content: 'Can you show me a picture of a fruit market?',
    },
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e52',
      seq: 3,
      author: 'partner',
      content: 'Of course! Here is a fruit market. What fruit can you see?',
      images: [STORED_CARD],
    },
  ],
};

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function signedInLearner(page: Page, context: BrowserContext): Promise<void> {
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('http://gateway.test/socket.io/**', async (route) => {
    const url = route.request().url().replace('http://gateway.test', MOCK_SOCKET);
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  // The photo hosts: a stored photo of each service, so no request leaves the machine.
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
    for (const session of [
      ONE_PHOTO,
      THREE_PHOTOS,
      ORDINARY,
      NOTHING,
      ENLARGE,
      ENLARGE_LIVE,
      FIGURE_ONE,
      FIGURE_THREE,
      ANOTHER_ONE,
      ANOTHER_LAST,
      FIGURE_ANOTHER,
      BROKEN_PHOTO,
      FIGURE_NO_PICTURE,
      STORED_SESSION,
    ]) {
      if (pathname === `/api/sessions/${session.id}`) {
        return route.fulfill({ status: 200, headers: CORS, json: session });
      }
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
}

async function send(page: Page, text: string): Promise<void> {
  const box = page.getByLabel('Tin nhắn của bạn');
  await expect(box).toBeVisible();
  await expect(page.getByText('Đang kết nối…')).toBeHidden();
  await box.fill(text);
  await pressEnterToSend(page);
}

const messages = (page: Page) => page.getByRole('list', { name: 'Tin nhắn' });
const lastPartner = (page: Page) => messages(page).locator('[data-author="partner"]').last();

test('a place gets one real photo with its source line and credit links', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${ONE_PHOTO.id}`);
  await send(page, 'I want to visit Da Nang.');

  const partner = lastPartner(page);
  await expect(partner.getByText('What can you see?')).toBeVisible();
  const items = partner.getByRole('list', { name: 'Ảnh minh hoạ' }).getByRole('listitem');
  await expect(items).toHaveCount(1);
  await expect(items.getByRole('img', { name: 'Waves on a sandy beach' })).toBeVisible();
  await expect(items.getByTestId('image-label')).toHaveText('Ảnh thật · Unsplash · Lan Pham');

  const service = items.getByRole('link', { name: 'Unsplash' });
  await expect(service).toHaveAttribute(
    'href',
    /^https:\/\/unsplash\.com\/photos\/mock-1\?utm_source=echolingo&utm_medium=referral$/,
  );
  const photographer = items.getByRole('link', { name: 'Lan Pham' });
  await expect(photographer).toHaveAttribute(
    'href',
    /^https:\/\/unsplash\.com\/@lanpham\?utm_source=echolingo/,
  );
  for (const link of [service, photographer]) {
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
});

test('the photo can be enlarged and closed with the button or Escape, and focus comes back', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${ENLARGE.id}`);
  await send(page, 'I want to visit Da Nang.');
  const enlarge = lastPartner(page).getByRole('button', { name: /Phóng to ảnh/ });
  await expect(enlarge).toBeVisible();

  await enlarge.click();
  const dialog = page.getByRole('dialog', { name: 'Ảnh phóng to' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('img', { name: 'Waves on a sandy beach' })).toBeVisible();
  await expect(dialog.getByTestId('image-label')).toHaveText('Ảnh thật · Unsplash · Lan Pham');
  await expect(dialog.getByRole('button', { name: 'Đóng' })).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(enlarge).toBeFocused();
  // The browser hides the dialog first and sends `close` after; the page empties it on that event.
  await expect(page.locator('dialog img')).toHaveCount(0);

  await enlarge.click();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(dialog).toBeHidden();
});

test('a photo enlarged while the reply is still being written stays open when the reply ends', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${ENLARGE_LIVE.id}`);
  await send(page, 'Tell me a long story about Da Nang.');
  await lastPartner(page)
    .getByRole('button', { name: /Phóng to ảnh/ })
    .click();
  const photo = page
    .getByRole('dialog', { name: 'Ảnh phóng to' })
    .getByRole('img', { name: 'Waves on a sandy beach' });
  await expect(photo).toBeVisible();
  // The page behind the dialog is hidden from roles, so the stop button is found by its text.
  const stop = page.locator('button', { hasText: 'Dừng' });
  await expect(stop).toBeVisible();
  await expect(stop).toBeHidden({ timeout: 15_000 });
  await expect(photo).toBeVisible();
});

test('several famous places show a row of photos side by side', async ({ page, context }) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${THREE_PHOTOS.id}`);
  await send(page, "Let's talk about famous places in Paris.");

  const partner = lastPartner(page);
  await expect(
    partner.getByText('Which of these would you like to visit first? Why?'),
  ).toBeVisible();
  const items = partner.getByRole('list', { name: 'Ảnh minh hoạ' }).getByRole('listitem');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0).getByTestId('image-label')).toContainText('Lan Pham');
  const boxes = await items.evaluateAll((nodes) =>
    nodes.map((node) => {
      const { x, y, width } = node.getBoundingClientRect();
      return { x, y, width };
    }),
  );
  // One row: the same top edge, left to right, each narrower than the page.
  expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1);
  const lefts = boxes.map((box) => box.x);
  expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
  expect(new Set(lefts).size).toBe(3);
});

test('ordinary talk shows no picture', async ({ page, context }) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${ORDINARY.id}`);
  await send(page, "I'm tired today.");
  await expect(lastPartner(page).getByText('Nice to meet you!')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Ảnh minh hoạ' })).toHaveCount(0);
  await expect(page.getByTestId('image-card')).toHaveCount(0);
});

test('when no photo is found the partner says so calmly and shows nothing', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${NOTHING.id}`);
  await send(page, 'nothing-found please');
  await expect(lastPartner(page).getByText("I couldn't find a good photo")).toBeVisible();
  await expect(page.getByRole('list', { name: 'Ảnh minh hoạ' })).toHaveCount(0);
});

test('a reload shows the same picture with its source line', async ({ page, context }) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${STORED_SESSION.id}`);
  const items = page.getByRole('list', { name: 'Ảnh minh hoạ' }).getByRole('listitem');
  await expect(items).toHaveCount(1);
  await expect(items.getByRole('img', { name: 'A fruit stall in a busy market' })).toBeVisible();
  await expect(items.getByTestId('image-label')).toHaveText('Ảnh thật · Pexels · An Nguyen');
  await expect(items.getByRole('link', { name: 'An Nguyen' })).toHaveAttribute(
    'href',
    'https://www.pexels.com/@an-nguyen',
  );
  // Only the reply that had a picture shows one.
  await expect(page.getByRole('list', { name: 'Ảnh minh hoạ' })).toHaveCount(1);
});

// T038 (feature 007, US3): Ảnh khác asks for another picture of the same subject.
const ANOTHER_TEXT = 'Could you show me another picture, please?';
const another = (page: Page) => page.getByRole('button', { name: 'Ảnh khác' });
const pictureLists = (page: Page) => page.getByRole('list', { name: 'Ảnh minh hoạ' });
const ready = (page: Page) => expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();

test('Ảnh khác sends the fixed request, adds a new photo and keeps the earlier one', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${ANOTHER_ONE.id}`);
  await send(page, 'I want to visit Da Nang.');
  await expect(pictureLists(page)).toHaveCount(1);
  await ready(page);
  // One button, under the newest message that has pictures.
  await expect(another(page)).toHaveCount(1);
  await expect(another(page)).toBeEnabled();

  await another(page).click();
  await expect(
    messages(page).locator('[data-author="learner"]').last().getByText(ANOTHER_TEXT),
  ).toBeVisible();
  await expect(lastPartner(page).getByText('What is different?')).toBeVisible();
  await expect(pictureLists(page)).toHaveCount(2);
  await expect(
    pictureLists(page).last().getByRole('img', { name: 'Another view of the beach, number 1' }),
  ).toBeVisible();
  await expect(
    pictureLists(page).first().getByRole('img', { name: 'Waves on a sandy beach' }),
  ).toBeVisible();
  await ready(page);
  // The button moved to the newest picture message: it is not under the first one any more.
  await expect(another(page)).toHaveCount(1);
  await expect(lastPartner(page).getByRole('button', { name: 'Ảnh khác' })).toBeVisible();
});

test('after the last photo the partner says there are no more and the earlier ones stay', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${ANOTHER_LAST.id}`);
  await send(page, 'I want to visit Da Nang.');
  await expect(pictureLists(page)).toHaveCount(1);
  for (const count of [2, 3]) {
    await ready(page);
    await another(page).click();
    await expect(pictureLists(page)).toHaveCount(count);
  }
  await ready(page);
  await another(page).click();
  await expect(messages(page).getByText("That's all the photos I have of this.")).toBeVisible();
  await expect(pictureLists(page)).toHaveCount(3);
  await ready(page);
  // The button stays under the last message that has a picture, not under the answer without one.
  await expect(another(page)).toHaveCount(1);
});

// T065 (feature 007, US5): a removed/broken stock photo keeps its card size, label and credits,
// shows "Ảnh này không còn hiển thị được", and leaves the conversation working.
test('a photo that fails with 404 keeps its label, credits and box size, and the talk goes on', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  let release404!: () => void;
  const gate404 = new Promise<void>((resolve) => {
    release404 = resolve;
  });
  await page.route('https://images.unsplash.com/**', async (route) => {
    await gate404;
    await route.fulfill({ status: 404 });
  });

  await page.goto(`/talk/${BROKEN_PHOTO.id}`);
  await send(page, 'I want to visit Da Nang.');
  await expect(lastPartner(page).getByText('What can you see?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dừng' })).toBeHidden();

  const card = lastPartner(page).getByTestId('image-card');
  await expect(card.locator('img')).toBeVisible();
  const before = await card.boundingBox();
  expect(before).not.toBeNull();

  release404();
  await expect(card.getByTestId('image-broken')).toHaveText('Ảnh này không còn hiển thị được');
  await expect(card.getByTestId('image-label')).toHaveText('Ảnh thật · Unsplash · Lan Pham');
  await expect(card.getByRole('link', { name: 'Unsplash' })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Lan Pham' })).toBeVisible();

  const after = await card.boundingBox();
  expect(Math.abs((after?.width ?? 0) - (before?.width ?? 0))).toBeLessThanOrEqual(1);
  expect(Math.abs((after?.height ?? 0) - (before?.height ?? 0))).toBeLessThanOrEqual(1);

  await send(page, 'That is okay, let us keep talking.');
  await expect(lastPartner(page).getByText('Nice to meet you!')).toBeVisible();
});

// T081 (feature 007): screenshots for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/images --workers=1 -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure('figure: stock picture cards side by side in conversation', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 1200 });
  await signedInLearner(page, context);
  await page.goto(`/talk/${FIGURE_THREE.id}`);
  await send(page, "Let's talk about famous places in Paris.");
  const partner = lastPartner(page);
  await expect(
    partner.getByText('Which of these would you like to visit first? Why?'),
  ).toBeVisible();
  await expect(partner.getByTestId('image-card')).toHaveCount(3);
  await ready(page);
  await page.screenshot({ path: `${FIGURES}/007-cards.png` });
});

figure('figure: partner says calmly when no stock picture is found', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 1200 });
  await signedInLearner(page, context);
  await page.goto(`/talk/${FIGURE_NO_PICTURE.id}`);
  await send(page, 'nothing-found please');
  await expect(lastPartner(page).getByText("I couldn't find a good photo")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dừng' })).toBeHidden();
  await expect(page.getByText('Sam đang trả lời…')).toBeHidden();
  await expect(page.getByRole('list', { name: 'Ảnh minh hoạ' })).toHaveCount(0);
  await ready(page);
  await page.screenshot({ path: `${FIGURES}/007-no-picture.png` });
});
