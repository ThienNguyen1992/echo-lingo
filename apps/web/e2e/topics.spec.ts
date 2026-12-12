import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { learner, LIBRARY, mockTopics, uuid } from './support/topic-fixtures';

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
  expect(mocks.sessionBodies).toEqual([{ mode: 'topic', topicId: uuid(2) }]);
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
