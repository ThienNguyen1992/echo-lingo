import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { IMAGE_THEMES } from '@echo-lingo/contracts';
import type { AuthResponse, ImageCard, Me, SessionDetail } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { pressEnterToSend } from './support/talk-room';

// T045 (feature 007, US2): the Image talk card on "Luyện nói", the photo pinned on top with the step
// marked, the indicator following the talk, "Sang bước tiếp" moving at once, "Ảnh khác" back to step 1.
// REST is mocked with page.route; Socket.IO goes to e2e/support/mock-conversation-gateway.mjs (a session
// whose id starts with 1a9e is an Image talk there); the photo hosts are answered from e2e/fixtures.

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

const OPENER_CARD: ImageCard = {
  id: '9d1e2f3a-4b5c-4d6e-8f70-0a1b2c3d4e91',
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

/** An Image talk as the server returns it: the partner opened with a photo, step 1. */
const talk = (suffix: string, patch: Partial<SessionDetail> = {}): SessionDetail => ({
  id: `1a9e0001-0000-4000-8000-0000000000${suffix}`,
  mode: 'image',
  status: 'open',
  cefrLevel: 'B1',
  startedAt: '2026-12-05T08:00:00.000Z',
  endedAt: null,
  durationSec: null,
  turnCount: 0,
  topicTitle: null,
  topicKind: null,
  targetWords: null,
  imageTheme: 'markets',
  topic: null,
  usedWords: [],
  messages: [
    {
      ...baseMessage,
      id: `5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e${suffix}`,
      seq: 1,
      author: 'partner',
      content: 'Here is a photo I picked for us. What can you see in it?',
      images: [OPENER_CARD],
      imageStep: 1,
    },
  ],
  ...patch,
});

const STARTED = talk('01');
const STEPS = talk('02');
const ADVANCE = talk('03');
const ANOTHER = talk('04');
const CLOSING = talk('05');
const RELOAD = talk('06', {
  turnCount: 5,
  messages: [
    ...talk('06').messages,
    ...[2, 3, 4, 5, 6].map((seq) => ({
      ...baseMessage,
      id: `5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0f${seq}0`,
      seq,
      author: seq % 2 === 0 ? ('learner' as const) : ('partner' as const),
      content: seq % 2 === 0 ? 'A busy market.' : 'What do you think about this picture?',
      imageStep: seq % 2 === 0 ? null : ((seq === 3 ? 1 : 3) as 1 | 3),
    })),
  ],
});
const OWN = talk('07', {
  imageTheme: 'own',
  messages: [
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e07',
      seq: 1,
      author: 'partner',
      imageStep: 1,
      content: 'Hello! Add a photo of your own, and we will talk about it.',
      images: [],
    },
  ],
});
const FIGURE_TALK = talk('08');
const ALL = [STARTED, STEPS, ADVANCE, ANOTHER, CLOSING, RELOAD, OWN, FIGURE_TALK];

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function signedInLearner(
  page: Page,
  context: BrowserContext,
): Promise<{ created: unknown[] }> {
  const seen = { created: [] as unknown[] };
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
    if (pathname === '/api/sessions' && req.method() === 'POST') {
      seen.created.push(req.postDataJSON());
      return route.fulfill({ status: 201, headers: CORS, json: STARTED });
    }
    const found = ALL.find((session) => pathname === `/api/sessions/${session.id}`);
    if (found) return route.fulfill({ status: 200, headers: CORS, json: found });
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  return seen;
}

async function send(page: Page, text: string): Promise<void> {
  const box = page.getByLabel('Tin nhắn của bạn');
  await expect(box).toBeVisible();
  await expect(page.getByText('Đang kết nối…')).toBeHidden();
  await box.fill(text);
  await pressEnterToSend(page);
}

const indicator = (page: Page) => page.getByRole('list', { name: 'Các bước nói về ảnh' });
const current = (page: Page) =>
  indicator(page).locator('[aria-current="step"]').getByTestId('step-label');
const ready = (page: Page) => expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
const messages = (page: Page) => page.getByRole('list', { name: 'Tin nhắn' });
const pinned = (page: Page) => page.getByTestId('pinned-picture');

test('the Image talk card has the eight themes, a surprise and the learner’s own photo', async ({
  page,
  context,
}) => {
  const gateway = await signedInLearner(page, context);
  await page.goto('/talk');
  await expect(page.getByRole('heading', { name: 'Nói về bức ảnh' })).toBeVisible();
  const chips = page.getByRole('list', { name: 'Chọn chủ đề ảnh' }).getByRole('button');
  await expect(chips).toHaveCount(IMAGE_THEMES.length);
  await expect(chips).toHaveText(IMAGE_THEMES.map((theme) => theme.labelVi));
  await expect(page.getByRole('button', { name: 'Bất ngờ' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dùng ảnh của tôi' })).toBeVisible();

  await chips.first().click();
  await expect(page).toHaveURL(new RegExp(`/talk/${STARTED.id}$`));
  expect(gateway.created).toEqual([{ mode: 'image', theme: IMAGE_THEMES[0].id, lengthMin: 10 }]);
});

test('"Bất ngờ" and "Dùng ảnh của tôi" start the talk with their own choice', async ({
  page,
  context,
}) => {
  const gateway = await signedInLearner(page, context);
  await page.goto('/talk');
  await page.getByRole('button', { name: 'Bất ngờ' }).click();
  await expect(page).toHaveURL(/\/talk\/1a9e/);
  await page.goto('/talk');
  await page.getByRole('button', { name: 'Dùng ảnh của tôi' }).click();
  await expect(page).toHaveURL(/\/talk\/1a9e/);
  expect(gateway.created).toEqual([
    { mode: 'image', theme: 'surprise', lengthMin: 10 },
    { mode: 'image', theme: 'own', lengthMin: 10 },
  ]);
});

test('the opening photo is pinned large with step 1 marked, and the old controls are not shown', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${STARTED.id}`);
  await expect(
    pinned(page).getByRole('img', { name: 'A fruit stall in a busy market' }),
  ).toBeVisible();
  await expect(pinned(page).getByTestId('image-label')).toHaveText('Ảnh thật · Pexels · An Nguyen');
  await expect(indicator(page).getByTestId('step-label')).toHaveText([
    'Mô tả',
    'Đoán',
    'Ý kiến',
    'Kết thúc',
  ]);
  await expect(current(page)).toHaveText('Mô tả');
  // The picture is pinned, not repeated under its message; there is one button of each.
  await expect(page.getByRole('list', { name: 'Ảnh minh hoạ' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Ảnh khác' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Sang bước tiếp' })).toBeEnabled();
});

test('on a small laptop the pinned photo leaves room to read the partner', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await signedInLearner(page, context);
  await page.goto(`/talk/${STARTED.id}`);
  await ready(page);
  await expect(lastPartner(page).locator('p').first()).toBeInViewport({ ratio: 1 });
  // The photo sits beside the talk, which gets the height the photo used to take.
  const messages = await page.getByRole('list', { name: 'Tin nhắn' }).boundingBox();
  const photo = await pinned(page).boundingBox();
  expect(messages?.height).toBeGreaterThan(300);
  expect((photo?.x ?? 0) + (photo?.width ?? 0)).toBeLessThanOrEqual(messages?.x ?? 0);
});

test('the indicator follows the talk: 1, 2, 3 and the closing', async ({ page, context }) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${STEPS.id}`);
  // Two questions per step, as the server decides; the indicator shows the step of each stored reply.
  const talk: Array<[string, string]> = [
    ['Can you tell me more about the people there?', 'Mô tả'],
    ['What do you think is happening here? What happened just before?', 'Đoán'],
    ['What will happen next?', 'Đoán'],
    ['What do you think about this picture? Have you seen something like it?', 'Ý kiến'],
    ['Is there a place like this near your home?', 'Ý kiến'],
    ['Well done! Would you like another picture, or shall we stop here?', 'Kết thúc'],
    ['Shall we stop here?', 'Kết thúc'],
  ];
  for (const [turn, [question, label]] of talk.entries()) {
    await send(page, `Answer number ${turn + 1}.`);
    await expect(messages(page).getByText(question)).toBeVisible();
    await expect(current(page)).toHaveText(label);
    await ready(page);
  }
  await expect(page.getByRole('button', { name: 'Sang bước tiếp' })).toBeDisabled();
});

function lastPartner(page: Page) {
  return messages(page).locator('[data-author="partner"]').last();
}

test('Sang bước tiếp moves the indicator at once and the partner asks the next question', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${ADVANCE.id}`);
  await expect(current(page)).toHaveText('Mô tả');
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await page.getByRole('button', { name: 'Sang bước tiếp' }).click();
  // At once: the partner is still writing, and the indicator already shows the next step.
  await expect(current(page)).toHaveText('Đoán');
  await expect(page.getByRole('button', { name: 'Sang bước tiếp' })).toBeDisabled();
  await expect(
    messages(page)
      .locator('[data-author="learner"]')
      .last()
      .getByText("Let's move on to the next question, please."),
  ).toBeVisible();
  await expect(lastPartner(page).getByText('What do you think is happening here?')).toBeVisible();
  await ready(page);
  await expect(current(page)).toHaveText('Đoán');
});

test('Ảnh khác shows a new photo, returns to step 1 and keeps the earlier photo in the talk', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${ANOTHER.id}`);
  await page.getByRole('button', { name: 'Sang bước tiếp' }).click();
  await ready(page);
  await page.getByRole('button', { name: 'Sang bước tiếp' }).click();
  await ready(page);
  await expect(current(page)).toHaveText('Ý kiến');

  await page.getByRole('button', { name: 'Ảnh khác' }).click();
  await expect(current(page)).toHaveText('Mô tả');
  await ready(page);
  await expect(
    pinned(page).getByRole('img', { name: 'Another view of the beach, number 1' }),
  ).toBeVisible();
  // The first photo is still in the conversation, under its own message.
  await expect(
    messages(page).getByRole('img', { name: 'A fruit stall in a busy market' }),
  ).toBeVisible();
  await expect(page.getByRole('list', { name: 'Ảnh minh hoạ' })).toHaveCount(2);
  await send(page, 'Waves.');
  await expect(
    lastPartner(page).getByText('Can you tell me more about the people there?'),
  ).toBeVisible();
  await ready(page);
  await expect(current(page)).toHaveText('Mô tả');
});

test('a reload shows the step of the last partner message and the pinned photo', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${RELOAD.id}`);
  await expect(current(page)).toHaveText('Ý kiến');
  await expect(
    pinned(page).getByRole('img', { name: 'A fruit stall in a busy market' }),
  ).toBeVisible();
});

test('an Image talk with the learner’s own photo to come has no pinned photo and starts at step 1', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${OWN.id}`);
  await expect(current(page)).toHaveText('Mô tả');
  await expect(pinned(page)).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Ảnh minh hoạ' })).toHaveCount(0);
});

test('other conversations show no steps and no pinned photo', async ({ page, context }) => {
  await signedInLearner(page, context);
  await page.goto('/talk');
  await expect(page.getByRole('button', { name: 'Bắt đầu' })).toBeVisible();
  await expect(indicator(page)).toHaveCount(0);
});

// T081 (feature 007): screenshots for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/image-talk --workers=1 -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure('figure: the Image talk theme chooser on Luyện nói', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 1200 });
  await signedInLearner(page, context);
  await page.goto('/talk');
  await expect(page.getByRole('heading', { name: 'Nói về bức ảnh' })).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/007-choose.png` });
});

figure('figure: Image talk with pinned photo and step indicator', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 1200 });
  await signedInLearner(page, context);
  await page.goto(`/talk/${FIGURE_TALK.id}`);
  await expect(
    pinned(page).getByRole('img', { name: 'A fruit stall in a busy market' }),
  ).toBeVisible();
  await send(page, 'I can see a woman selling fresh tropical fruit at a busy stall.');
  await expect(
    lastPartner(page).getByText('Can you tell me more about the people there?'),
  ).toBeVisible();
  await ready(page);
  await page.screenshot({ path: `${FIGURES}/007-image-talk.png` });
});
