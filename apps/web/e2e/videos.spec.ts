import type { AuthResponse, Me, SessionDetail, VideoCard } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { pressEnterToSend } from './support/talk-room';

// T022 (feature 006, US1): the partner offers a video first and shows cards only after "yes";
// the cards carry picture, title, channel, length, "Phát" and "Mở trên YouTube"; a reload shows
// them again. REST is mocked with page.route; Socket.IO goes to e2e/support/mock-conversation-gateway.mjs.

const ORIGIN = 'http://127.0.0.1:3100';
const MOCK_SOCKET = 'http://127.0.0.1:3101';
const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST, PATCH',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};
// A 1x1 transparent picture, so the cards have something to show without the network.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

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

/** The same session under another id: the mock keeps an offer per session, and tests run in parallel. */
const PLAYER_SESSION: SessionDetail = {
  ...OPEN_SESSION,
  id: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c33',
};

/** Another copy, for the refusal test (parallel tests must not share the mock's offer). */
const DECLINE_SESSION: SessionDetail = {
  ...OPEN_SESSION,
  id: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c34',
};

const sessionCopy = (suffix: string): SessionDetail => ({
  ...OPEN_SESSION,
  id: `0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c${suffix}`,
});
/** One copy per test that watches a video (the mock keeps its offers and asked questions per session). */
const WATCH_SESSION = sessionCopy('35');
const DONE_BUTTON_SESSION = sessionCopy('36');
const BUSY_SESSION = sessionCopy('3e');
const UNPLAYED_SESSION = sessionCopy('37');
const BLOCKED_SESSION = sessionCopy('38');
// T061: one copy per screenshot of the report.
const FIGURE_OFFER_SESSION = sessionCopy('39');
const FIGURE_CARDS_SESSION = sessionCopy('3a');
const FIGURE_PLAYER_SESSION = sessionCopy('3b');
const FIGURE_FOLLOW_UP_SESSION = sessionCopy('3c');

/** A stored conversation where no video was found: the partner says so and the talk goes on. */
const FIGURE_NO_VIDEO_SESSION: SessionDetail = {
  ...OPEN_SESSION,
  id: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c3d',
  turnCount: 2,
  messages: [
    ...OPEN_SESSION.messages,
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e41',
      seq: 2,
      author: 'partner',
      content: 'Would you like to watch a short video about how hand-made noodles are cut?',
      videoOffer: 'how hand-made noodles are cut',
      images: [],
      imageStep: null,
    },
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e42',
      seq: 3,
      author: 'learner',
      content: 'Yes, please.',
    },
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e43',
      seq: 4,
      author: 'partner',
      content:
        "I looked, but I couldn't find a good video about that this time. Shall we just talk about it? How do you like your noodles?",
    },
  ],
};

const STORED_CARD: VideoCard = {
  id: '9d1e2f3a-4b5c-4d6e-8f70-0a1b2c3d4e61',
  videoId: 'storedVideo1',
  title: 'The story of sushi',
  channel: 'Kitchen Tales',
  durationSec: 912,
  thumbnailUrl: 'https://i.ytimg.com/vi/storedVideo1/hqdefault.jpg',
  hasCaptions: true,
  followedUp: false,
};

/** A session already stored with an offer and its cards (what a reload reads). */
const STORED_SESSION: SessionDetail = {
  ...OPEN_SESSION,
  id: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c32',
  turnCount: 2,
  messages: [
    ...OPEN_SESSION.messages,
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e32',
      seq: 2,
      author: 'learner',
      content: 'Show me how sushi is made.',
    },
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e33',
      seq: 3,
      author: 'partner',
      content: 'Would you like to watch a short video about how sushi is made?',
      videoOffer: 'how sushi is made',
      images: [],
      imageStep: null,
    },
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e34',
      seq: 4,
      author: 'learner',
      content: 'Yes, please.',
    },
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e35',
      seq: 5,
      author: 'partner',
      content: 'Great choice! Here are some videos for you.',
      videos: [STORED_CARD],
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
  await page.route('https://i.ytimg.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }),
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
      OPEN_SESSION,
      PLAYER_SESSION,
      DECLINE_SESSION,
      WATCH_SESSION,
      DONE_BUTTON_SESSION,
      BUSY_SESSION,
      UNPLAYED_SESSION,
      BLOCKED_SESSION,
      STORED_SESSION,
      FIGURE_OFFER_SESSION,
      FIGURE_CARDS_SESSION,
      FIGURE_PLAYER_SESSION,
      FIGURE_FOLLOW_UP_SESSION,
      FIGURE_NO_VIDEO_SESSION,
    ]) {
      if (pathname === `/api/sessions/${session.id}`) {
        return route.fulfill({ status: 200, headers: CORS, json: session });
      }
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
}

/**
 * The YouTube IFrame API, replaced by a stub (no network): `new YT.Player` puts a frame with the
 * player address in place of the element, and `window.__ytEnd()` plays "the video ended".
 * Returns how many times the page asked for the script.
 */
async function stubYouTubeApi(page: Page): Promise<{ requests: () => number }> {
  let requests = 0;
  await page.route('https://www.youtube.com/iframe_api', (route) => {
    requests += 1;
    return route.fulfill({
      contentType: 'text/javascript',
      body: `window.YT = { Player: function (element, options) {
        const frame = document.createElement('iframe');
        frame.src = 'https://www.youtube-nocookie.com/embed/' + options.videoId + '?rel=0';
        element.replaceWith(frame);
        this.getIframe = () => frame;
        this.destroy = () => frame.remove();
        window.__ytEnd = () => options.events.onStateChange({ data: 0 });
        window.__ytError = () => options.events.onError();
      } };
      setTimeout(() => window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(), 0);`,
    });
  });
  await page.route('https://www.youtube-nocookie.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<html></html>' }),
  );
  return { requests: () => requests };
}

/** A conversation where the partner offered a video and showed its cards after "yes". */
async function withCards(page: Page, session: SessionDetail): Promise<void> {
  await page.goto(`/talk/${session.id}`);
  await send(page, 'I wonder what it looks like when people make pho.');
  await expect(page.getByText('Would you like to watch a short video')).toBeVisible();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await send(page, 'Yes, please.');
  await expect(page.getByRole('list', { name: 'Video gợi ý' }).getByRole('listitem')).toHaveCount(
    2,
  );
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
}

async function send(page: Page, text: string): Promise<void> {
  const box = page.getByLabel('Tin nhắn của bạn');
  await expect(box).toBeVisible();
  await expect(page.getByText('Đang kết nối…')).toBeHidden();
  await box.fill(text);
  await pressEnterToSend(page);
}

test('the partner offers first with no card, then shows the cards after "yes"', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${OPEN_SESSION.id}`);
  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  const cards = messages.getByRole('list', { name: 'Video gợi ý' });

  await send(page, 'I wonder what it looks like when people make pho.');
  await expect(messages.getByText('Would you like to watch a short video')).toBeVisible();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await expect(cards).toHaveCount(0);

  await send(page, 'Yes, please.');
  const partner = messages.locator('[data-author="partner"]').last();
  await expect(partner.getByText('Great choice!')).toBeVisible();
  const items = partner.getByRole('list', { name: 'Video gợi ý' }).getByRole('listitem');
  await expect(items).toHaveCount(2);

  const first = items.first();
  await expect(first.getByText('How Vietnamese pho is made')).toBeVisible();
  await expect(first.getByText('Street Food Hanoi · 6 phút 52 giây')).toBeVisible();
  await expect(first.getByRole('button', { name: 'Phát' })).toBeVisible();
  const link = first.getByRole('link', { name: 'Mở trên YouTube' });
  await expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=mockVideo1');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
  await expect(first.locator('img')).toHaveAttribute('referrerpolicy', 'no-referrer');
});

test('showing a card loads no player; the player is created when "Phát" is pressed', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  const api = await stubYouTubeApi(page);
  await withCards(page, PLAYER_SESSION);
  const first = page.getByRole('list', { name: 'Video gợi ý' }).getByRole('listitem').first();
  await expect(first).toBeVisible();
  // No frame and no request for the YouTube script before the learner chooses.
  await expect(page.locator('iframe')).toHaveCount(0);
  expect(api.requests()).toBe(0);

  await first.getByRole('button', { name: 'Phát' }).click();
  const player = page.locator('iframe');
  await expect(player).toHaveCount(1);
  await expect(player).toHaveAttribute(
    'src',
    /^https:\/\/www\.youtube-nocookie\.com\/embed\/mockVideo1\?/,
  );
  expect(api.requests()).toBe(1);
  // The other card is still only a picture.
  await expect(page.getByRole('list', { name: 'Video gợi ý' }).locator('img')).toHaveCount(1);
});

test('a reload shows the cards again with their title, channel and length', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${STORED_SESSION.id}`);
  const cards = page.getByRole('list', { name: 'Video gợi ý' });
  await expect(cards.getByText('The story of sushi')).toBeVisible();
  await expect(cards.getByText('Kitchen Tales · 15 phút 12 giây')).toBeVisible();
  await expect(cards.getByRole('link', { name: 'Mở trên YouTube' })).toHaveAttribute(
    'href',
    'https://www.youtube.com/watch?v=storedVideo1',
  );
  // The offer message has no card; only the reply after "yes" has.
  await expect(cards).toHaveCount(1);
});

// T035 (feature 006, US2): a refusal leaves no card and the next message works.
test('"No, thanks" leaves no card, and the partner answers normally', async ({ page, context }) => {
  await signedInLearner(page, context);
  await page.goto(`/talk/${DECLINE_SESSION.id}`);
  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  await send(page, 'I wonder what it looks like when people make pho.');
  await expect(messages.getByText('Would you like to watch a short video')).toBeVisible();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();

  await send(page, 'No, thanks.');
  // The partner answers like any other message, and the composer is free again.
  await expect(messages.locator('[data-author="partner"]')).toHaveCount(3);
  await expect(messages.getByText('Nice to meet you!')).toBeVisible();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await expect(page.getByRole('list', { name: 'Video gợi ý' })).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
});

// T040 (feature 006, US3): watch, then talk.
test('the end of the video makes the partner ask one open question, once', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await stubYouTubeApi(page);
  await withCards(page, WATCH_SESSION);
  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  const first = page.getByRole('list', { name: 'Video gợi ý' }).getByRole('listitem').first();
  const partnerBefore = await messages.locator('[data-author="partner"]').count();

  await first.getByRole('button', { name: 'Phát' }).click();
  await expect(first.getByRole('button', { name: 'Đã xem xong' })).toBeVisible();
  await page.evaluate(() => (window as unknown as { __ytEnd: () => void }).__ytEnd());

  await expect(messages.getByText('What surprised you most about it?')).toBeVisible();
  await expect(messages.locator('[data-author="partner"]')).toHaveCount(partnerBefore + 1);
  // A learner message is not added, and the button is gone: the question is asked once.
  await expect(first.getByRole('button', { name: 'Đã xem xong' })).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { __ytEnd: () => void }).__ytEnd());
  await page.waitForTimeout(500);
  await expect(messages.locator('[data-author="partner"]')).toHaveCount(partnerBefore + 1);
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});

test('"Đã xem xong" does the same as the end of the video', async ({ page, context }) => {
  await signedInLearner(page, context);
  await stubYouTubeApi(page);
  await withCards(page, DONE_BUTTON_SESSION);
  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  const first = page.getByRole('list', { name: 'Video gợi ý' }).getByRole('listitem').first();

  await first.getByRole('button', { name: 'Phát' }).click();
  await first.getByRole('button', { name: 'Đã xem xong' }).click();

  await expect(messages.getByText('What surprised you most about it?')).toBeVisible();
  await expect(first.getByRole('button', { name: 'Đã xem xong' })).toHaveCount(0);
});

// T065 (FR-019): the learner may talk while the video plays; its end must not be lost.
test('a video that ends while the partner is answering gets its question afterwards', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await stubYouTubeApi(page);
  await withCards(page, BUSY_SESSION);
  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  const first = page.getByRole('list', { name: 'Video gợi ý' }).getByRole('listitem').first();
  await first.getByRole('button', { name: 'Phát' }).click();
  await expect(first.getByRole('button', { name: 'Đã xem xong' })).toBeVisible();

  await send(page, 'Tell me a long story.');
  await expect(page.getByRole('button', { name: 'Dừng' })).toBeVisible();
  await page.evaluate(() => (window as unknown as { __ytEnd: () => void }).__ytEnd());
  await expect(messages.getByText('What surprised you most about it?')).toHaveCount(0);
  await page.getByRole('button', { name: 'Dừng' }).click();

  await expect(messages.getByText('What surprised you most about it?')).toBeVisible();
});

test('a card that was never played gets no question and no "Đã xem xong"', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await stubYouTubeApi(page);
  await withCards(page, UNPLAYED_SESSION);
  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  await page.waitForTimeout(500);
  await expect(page.getByRole('button', { name: 'Đã xem xong' })).toHaveCount(0);
  await expect(messages.getByText('What surprised you most about it?')).toHaveCount(0);
});

test('when the player cannot load, the card says so and keeps the link', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.route('https://www.youtube.com/iframe_api', (route) => route.abort());
  await withCards(page, BLOCKED_SESSION);
  const first = page.getByRole('list', { name: 'Video gợi ý' }).getByRole('listitem').first();

  await first.getByRole('button', { name: 'Phát' }).click();
  await expect(first.getByText('Không phát được video ở đây')).toBeVisible();
  await expect(first.getByRole('link', { name: 'Mở trên YouTube' })).toBeVisible();
  // The conversation goes on.
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});

// T047 (feature 006, US4): a video that cannot be played (removed, private, blocked) keeps its card.
test('a card of a removed video keeps its saved title, the note and the link', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await stubYouTubeApi(page);
  await page.goto(`/talk/${STORED_SESSION.id}`);
  const card = page.getByRole('list', { name: 'Video gợi ý' }).getByRole('listitem');
  await expect(card.getByText('The story of sushi')).toBeVisible();

  await card.getByRole('button', { name: 'Phát' }).click();
  await expect(page.locator('iframe')).toHaveCount(1);
  await page.evaluate(() => (window as unknown as { __ytError: () => void }).__ytError());

  await expect(card.getByText('Không phát được video ở đây')).toBeVisible();
  await expect(card.getByText('The story of sushi')).toBeVisible();
  await expect(card.getByText('Kitchen Tales · 15 phút 12 giây')).toBeVisible();
  await expect(card.getByRole('link', { name: 'Mở trên YouTube' })).toHaveAttribute(
    'href',
    'https://www.youtube.com/watch?v=storedVideo1',
  );
  // The conversation still works.
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});

// T061 (feature 006): screenshots for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/videos --workers=1 -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure('figure: the partner offers a video and shows nothing yet', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await signedInLearner(page, context);
  await page.goto(`/talk/${FIGURE_OFFER_SESSION.id}`);
  await send(page, 'I wonder what it looks like when people make pho.');
  await expect(page.getByText('Would you like to watch a short video')).toBeVisible();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await page.screenshot({ path: `${FIGURES}/006-offer.png` });
});

figure('figure: the video cards after "yes"', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 1200 });
  await signedInLearner(page, context);
  await withCards(page, FIGURE_CARDS_SESSION);
  await expect(page.getByText('Great choice!')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/006-cards.png` });
});

figure('figure: a video open in its card', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 1200 });
  await signedInLearner(page, context);
  await stubYouTubeApi(page);
  await withCards(page, FIGURE_PLAYER_SESSION);
  const first = page.getByRole('list', { name: 'Video gợi ý' }).getByRole('listitem').first();
  await first.getByRole('button', { name: 'Phát' }).click();
  await expect(page.locator('iframe')).toHaveCount(1);
  await expect(first.getByRole('button', { name: 'Đã xem xong' })).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/006-player.png` });
});

figure('figure: the open question after the video', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 1200 });
  await signedInLearner(page, context);
  await stubYouTubeApi(page);
  await withCards(page, FIGURE_FOLLOW_UP_SESSION);
  const first = page.getByRole('list', { name: 'Video gợi ý' }).getByRole('listitem').first();
  await first.getByRole('button', { name: 'Phát' }).click();
  await expect(first.getByRole('button', { name: 'Đã xem xong' })).toBeVisible();
  await page.evaluate(() => (window as unknown as { __ytEnd: () => void }).__ytEnd());
  await expect(page.getByText('What surprised you most about it?')).toBeVisible();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await page.screenshot({ path: `${FIGURES}/006-follow-up.png` });
});

figure('figure: the partner says calmly that no video was found', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await signedInLearner(page, context);
  await page.goto(`/talk/${FIGURE_NO_VIDEO_SESSION.id}`);
  await expect(page.getByText("I looked, but I couldn't find a good video")).toBeVisible();
  await expect(page.getByRole('list', { name: 'Video gợi ý' })).toHaveCount(0);
  await page.screenshot({ path: `${FIGURES}/006-no-video.png` });
});
