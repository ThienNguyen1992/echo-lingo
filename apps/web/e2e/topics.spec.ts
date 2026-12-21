import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import {
  learner,
  LIBRARY,
  MOCK_SOCKET,
  mockTopics,
  topicSession,
  uuid,
} from './support/topic-fixtures';

// T021 (feature 005, US1): browsing the library, a topic's detail, and starting it.
// REST is mocked with page.route (e2e/support/topic-fixtures.ts).

// Socket.IO long-polls stay open: drop them quietly when a test ends.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

const cards = (page: Page) => page.getByRole('list', { name: 'Các chủ đề' }).getByRole('listitem');

test('opens on the learner’s own level and filters by level, category and title', async ({
  page,
  context,
}) => {
  const mocks = await mockTopics(page, context, { me: learner('B1') });
  await page.goto('/topics');

  // B1 is preselected (FR-004): the first request already carries it.
  await expect(page.getByRole('button', { name: 'B1', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(cards(page)).toHaveCount(3);
  expect(mocks.listCalls[0]).toBe('?level=B1');

  await page.getByRole('button', { name: 'Tình huống' }).click();
  await expect(cards(page)).toHaveCount(2);
  await expect(cards(page).first()).toContainText('Ordering food at a restaurant');
  await expect(cards(page).first()).toContainText('B1');
  await expect(cards(page).first()).toContainText('6 từ vựng');

  await page.getByLabel('Tìm chủ đề').fill('SHOP');
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('Shopping for clothes');

  // Choose all levels and all groups again.
  await page.getByLabel('Tìm chủ đề').fill('');
  await page
    .getByRole('group', { name: 'Trình độ' })
    .getByRole('button', { name: 'Tất cả' })
    .click();
  await page.getByRole('group', { name: 'Nhóm' }).getByRole('button', { name: 'Tất cả' }).click();
  await expect(cards(page)).toHaveCount(LIBRARY.length);
});

test('starts on all levels when the learner has none, and on C1 for a C2 learner', async ({
  page,
  context,
}) => {
  const none = await mockTopics(page, context, { me: learner(null) });
  await page.goto('/topics');
  await expect(cards(page)).toHaveCount(LIBRARY.length);
  expect(none.listCalls[0]).toBe('');
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  const c2 = await mockTopics(page, context, { me: learner('C2') });
  await page.goto('/topics');
  await expect(page.getByRole('button', { name: 'C1', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(c2.listCalls[0]).toBe('?level=C1');
});

test('an empty result says so and offers the whole library', async ({ page, context }) => {
  await mockTopics(page, context);
  await page.goto('/topics');
  await page.getByLabel('Tìm chủ đề').fill('zzzz');
  await expect(page.getByText('Không có chủ đề nào phù hợp với bộ lọc này.')).toBeVisible();
  await page.getByRole('button', { name: 'Xem tất cả chủ đề' }).click();
  await expect(cards(page)).toHaveCount(LIBRARY.length);
});

test('the detail shows roles, setting, goals and words; a word can be heard', async ({
  page,
  context,
}) => {
  const mocks = await mockTopics(page, context);
  await page.goto('/topics');
  await cards(page).filter({ hasText: 'Ordering food at a restaurant' }).getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`/topics/${uuid(2)}$`));

  await expect(page.getByRole('heading', { name: 'Ordering food at a restaurant' })).toBeVisible();
  await expect(page.getByText('a friendly waiter at Lotus Restaurant')).toBeVisible();
  await expect(page.getByText('a customer having dinner')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mục tiêu' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Từ vựng' }).getByRole('listitem')).toHaveCount(6);

  await page.getByRole('button', { name: 'Nghe từ reservation' }).click();
  await expect.poll(() => mocks.spoken).toEqual(['reservation']);
});

test('Start opens the room with the topic in its header and the opener on screen', async ({
  page,
  context,
}) => {
  const mocks = await mockTopics(page, context);
  await page.goto(`/topics/${uuid(2)}`);
  await page.getByRole('button', { name: 'Bắt đầu' }).click();

  await expect(page).toHaveURL(new RegExp(`/talk/${uuid(900)}$`));
  expect(mocks.sessionBodies).toEqual([{ mode: 'topic', topicId: uuid(2), lengthMin: 10 }]);
  await expect(page.getByRole('heading', { name: 'Sam' })).toBeVisible();
  await expect(page.getByText('Ordering food at a restaurant')).toBeVisible();
  await expect(page.getByText(/a friendly waiter at Lotus Restaurant/)).toBeVisible();
  await expect(page.getByText('Welcome! Have you got a table booked?')).toBeVisible();
});

test('a topic that cannot be started shows a notice and stays on the detail', async ({
  page,
  context,
}) => {
  await mockTopics(page, context, { sessionFails: true });
  await page.goto(`/topics/${uuid(2)}`);
  await page.getByRole('button', { name: 'Bắt đầu' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Không tìm thấy' })).toContainText(
    'Không tìm thấy chủ đề này.',
  );
  await expect(page).toHaveURL(new RegExp(`/topics/${uuid(2)}$`));
});

test('an unknown topic shows a not-found notice with a way back', async ({ page, context }) => {
  await mockTopics(page, context);
  await page.goto(`/topics/${uuid(999)}`);
  await expect(page.getByRole('alert').filter({ hasText: 'Không tìm thấy' })).toContainText(
    'Không tìm thấy chủ đề này.',
  );
  await page.getByRole('link', { name: 'Quay lại danh sách chủ đề' }).click();
  await expect(page).toHaveURL(/\/topics$/);
});

test('vocabulary panel ticks in two tabs, congratulates when all used, and shows count on end & History (T039)', async ({
  page,
  context,
}) => {
  const topic = LIBRARY[1]; // Ordering food at a restaurant (6 target words)
  if (!topic) throw new Error('missing library fixture');
  const sessionId = uuid(950);
  const session = topicSession(topic, sessionId);
  const words = topic.targetWords.map((w) => w.text);
  await fetch(
    `${MOCK_SOCKET}/__vocab?session=${sessionId}&words=${encodeURIComponent(words.join(','))}&total=${words.length}`,
  );

  await mockTopics(page, context, { session });
  const tab2 = await context.newPage();
  await mockTopics(tab2, context, { session });

  try {
    await page.goto(`/talk/${sessionId}`);
    await tab2.goto(`/talk/${sessionId}`);
    await expect(page.getByText('Đang kết nối…')).toBeHidden();
    await expect(tab2.getByText('Đang kết nối…')).toBeHidden();

    const panel1 = page.getByRole('complementary', { name: 'Mục tiêu & từ vựng' });
    const panel2 = tab2.getByRole('complementary', { name: 'Mục tiêu & từ vựng' });
    await expect(panel1).toBeVisible();
    await expect(panel1).toContainText('Say what you need');
    await expect(panel1).toContainText('0/6 từ mục tiêu');
    await expect(panel1.getByTestId('vocab-word-reservation')).toHaveAttribute(
      'data-used',
      'false',
    );

    // Sending a message ticks the matched words in both tabs.
    const box = page.getByLabel('Tin nhắn của bạn');
    await box.fill('Could I see the menu? I have a reservation.');
    await box.press('Enter');

    await expect(panel1.getByTestId('vocab-word-menu')).toHaveAttribute('data-used', 'true');
    await expect(panel1.getByTestId('vocab-word-reservation')).toHaveAttribute('data-used', 'true');
    await expect(panel2.getByTestId('vocab-word-menu')).toHaveAttribute('data-used', 'true');
    await expect(panel2.getByTestId('vocab-word-reservation')).toHaveAttribute('data-used', 'true');
    await expect(panel1).toContainText('2/6 từ mục tiêu');
    await expect(page.getByText('What do you like to do on weekends?')).toBeVisible();

    // Using the remaining target words shows the congratulation message, and conversation goes on.
    await box.fill('I want a starter and a main course, then the bill and a tip.');
    await box.press('Enter');
    await expect(panel1).toContainText('6/6 từ mục tiêu');
    await expect(panel1).toContainText('Tuyệt vời! Bạn đã dùng hết tất cả từ mục tiêu.');
    await expect(box).toBeEnabled();

    // Ending shows "6/6 từ mục tiêu" and switches the panel to read-only.
    await page.getByRole('button', { name: 'Kết thúc' }).click();
    await page
      .getByRole('dialog', { name: 'Kết thúc cuộc trò chuyện?' })
      .getByRole('button', { name: 'Kết thúc' })
      .click();
    await expect(page.getByRole('status')).toHaveText(
      'Cuộc trò chuyện đã kết thúc · 42 giây · 1 lượt · 6/6 từ mục tiêu',
    );
    await expect(panel1).toHaveAttribute('data-readonly', 'true');
  } finally {
    await tab2.unrouteAll({ behavior: 'ignoreErrors' });
    await tab2.close();
  }
});

test('speaking one turn in a topic conversation ticks the heard target words and gets the reply (T082, FR-010)', async ({
  page,
  context,
}) => {
  const base = LIBRARY[1];
  if (!base) throw new Error('missing library fixture');
  // Words that occur in the mock recogniser's fixed transcript
  // ("Hello Sam, I would like to practise speaking.").
  const topic = {
    ...base,
    targetWords: ['practise', 'speaking', 'menu', 'bill', 'tip', 'starter'].map((text) => ({
      text,
      forms: [],
    })),
  };
  const sessionId = uuid(951);
  const session = topicSession(topic, sessionId);
  await fetch(
    `${MOCK_SOCKET}/__vocab?session=${sessionId}&words=${encodeURIComponent('practise,speaking,menu,bill,tip,starter')}&total=6`,
  );
  await mockTopics(page, context, { session });

  await page.goto(`/talk/${sessionId}`);
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  const panel = page.getByRole('complementary', { name: 'Mục tiêu & từ vựng' });
  await expect(panel).toContainText('0/6 từ mục tiêu');

  const speak = page.getByRole('button', { name: 'Giữ để nói' });
  const box = await speak.boundingBox();
  if (!box) throw new Error('no speak button');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(900);
  await page.mouse.up();

  const messages = page.getByRole('list', { name: 'Tin nhắn' });
  await expect(messages.locator('[data-author="learner"]')).toHaveText(
    /Hello Sam, I would like to practise speaking\./,
  );
  await expect(panel.getByTestId('vocab-word-practise')).toHaveAttribute('data-used', 'true');
  await expect(panel.getByTestId('vocab-word-speaking')).toHaveAttribute('data-used', 'true');
  await expect(panel.getByTestId('vocab-word-menu')).toHaveAttribute('data-used', 'false');
  await expect(panel).toContainText('2/6 từ mục tiêu');
  await expect(
    messages.locator('[data-author="partner"]').getByText(/What do you like to do on weekends\?/),
  ).toBeVisible();
});

test('ended topic session reopened from History shows used ticks read-only and History shows x/y count (T039)', async ({
  page,
  context,
}) => {
  const topic = LIBRARY[1];
  if (!topic) throw new Error('missing library fixture');
  const sessionId = uuid(951);
  const endedSession = {
    ...topicSession(topic, sessionId),
    status: 'ended' as const,
    endedAt: '2026-12-12T08:05:00.000Z',
    durationSec: 120,
    turnCount: 2,
    targetWords: { used: 2, total: 6 },
    usedWords: [
      { word: 'menu', messageId: uuid(901) },
      { word: 'bill', messageId: uuid(901) },
    ],
  };

  await mockTopics(page, context, { session: endedSession });
  await page.goto('/history');
  await expect(page.getByText('2/6 từ mục tiêu')).toBeVisible();

  await page.getByRole('list', { name: 'Các cuộc trò chuyện' }).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/talk/${sessionId}$`));

  const panel = page.getByRole('complementary', { name: 'Mục tiêu & từ vựng' });
  await expect(panel).toHaveAttribute('data-readonly', 'true');
  await expect(panel).toContainText('2/6 từ mục tiêu');
  await expect(panel.getByTestId('vocab-word-menu')).toHaveAttribute('data-used', 'true');
  await expect(panel.getByTestId('vocab-word-bill')).toHaveAttribute('data-used', 'true');
  await expect(panel.getByTestId('vocab-word-reservation')).toHaveAttribute('data-used', 'false');
});

test('start screen offers three modes and reaches a running library topic in <= 6 actions (T064, SC-001)', async ({
  page,
  context,
}) => {
  const mocks = await mockTopics(page, context, { me: learner('B1') });

  // Card 1: Free talk starts right away.
  await page.goto('/talk');
  await expect(page.getByRole('heading', { level: 2, name: 'Trò chuyện tự do' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Chủ đề có sẵn' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Tự tạo chủ đề' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Chủ đề của tôi' })).toHaveAttribute(
    'href',
    '/topics?tab=mine',
  );
  await page.getByRole('button', { name: 'Bắt đầu' }).click();
  await expect(page).toHaveURL(new RegExp(`/talk/${uuid(900)}$`));
  expect(mocks.sessionBodies[0]).toEqual({ mode: 'free', lengthMin: 10 });

  // Card 3: Tự tạo chủ đề navigates to /topics/new.
  await page.goto('/talk');
  await page.getByRole('link', { name: 'Tạo chủ đề mới' }).click();
  await expect(page).toHaveURL(/\/topics\/new$/);

  // Card 2 (SC-001): from /talk to a running library topic in <= 6 actions.
  await page.goto('/talk');
  let actions = 0;
  await page.getByRole('link', { name: 'Chọn chủ đề' }).click();
  actions++;
  await expect(page).toHaveURL(/\/topics$/);

  await cards(page).filter({ hasText: 'Ordering food at a restaurant' }).getByRole('link').click();
  actions++;
  await expect(page).toHaveURL(new RegExp(`/topics/${uuid(2)}$`));

  await page.getByRole('button', { name: 'Bắt đầu' }).click();
  actions++;
  await expect(page).toHaveURL(new RegExp(`/talk/${uuid(900)}$`));
  await expect(page.getByText('Ordering food at a restaurant')).toBeVisible();
  expect(actions).toBeLessThanOrEqual(6);
});

// T074 (feature 005): screenshots for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/topics.spec.ts -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure('figure: topic library with filters and cards', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 720 });
  await mockTopics(page, context, { me: learner('B1') });
  await page.goto('/topics');
  await expect(cards(page)).toHaveCount(3);
  await page.screenshot({ path: `${FIGURES}/005-topic-library.png` });
});

figure('figure: topic detail with roles, goals and words', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 720 });
  await mockTopics(page, context);
  await page.goto(`/topics/${uuid(2)}`);
  await expect(page.getByRole('heading', { name: 'Ordering food at a restaurant' })).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/005-topic-detail.png` });
});

figure('figure: create topic page with generated draft', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 720 });
  await mockTopics(page, context, { me: learner('B1') });
  await page.goto('/topics/new');
  await page
    .getByLabel('Bạn muốn luyện tình huống gì?')
    .fill('returning a broken phone to the shop');
  await page.getByRole('button', { name: 'Tạo bản nháp' }).click();
  await expect(page.getByLabel('Tên chủ đề')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/005-topic-draft.png` });
});

figure('figure: conversation room with vocabulary panel ticks', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 720 });
  const topic = LIBRARY[1];
  if (!topic) throw new Error('missing library fixture');
  const sessionId = uuid(952);
  const session = topicSession(topic, sessionId);
  const words = topic.targetWords.map((w) => w.text);
  await fetch(
    `${MOCK_SOCKET}/__vocab?session=${sessionId}&words=${encodeURIComponent(words.join(','))}&total=${words.length}`,
  );
  await mockTopics(page, context, { session });
  await page.goto(`/talk/${sessionId}`);
  await expect(page.getByText('Đang kết nối…')).toBeHidden();
  const box = page.getByLabel('Tin nhắn của bạn');
  await box.fill('Could I see the menu? I have a reservation.');
  await box.press('Enter');
  const panel = page.getByRole('complementary', { name: 'Mục tiêu & từ vựng' });
  await expect(panel).toContainText('2/6 từ mục tiêu');
  await page.screenshot({ path: `${FIGURES}/005-vocabulary-panel.png` });
});
