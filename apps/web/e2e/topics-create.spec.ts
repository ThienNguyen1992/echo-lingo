import { expect, test } from '@playwright/test';

import { learner, mockTopics, uuid } from './support/topic-fixtures';

// T050 (feature 005, US3): creating an own topic, editing the draft, refusals, retry and limit.

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('type topic → pick level → draft → validate empty/long edit → Start opens custom room', async ({
  page,
  context,
}) => {
  const mocks = await mockTopics(page, context, { me: learner('A2') });
  await page.goto('/topics');
  await page.getByRole('link', { name: 'Tạo chủ đề của riêng bạn' }).click();
  await expect(page).toHaveURL(/\/topics\/new$/);

  // Own level A2 is preselected; can switch to B1.
  const levelSelect = page.getByLabel('Trình độ');
  await expect(levelSelect).toHaveValue('A2');
  await levelSelect.selectOption('B1');

  await page
    .getByLabel('Bạn muốn luyện tình huống gì?')
    .fill('returning a broken phone to the shop');
  await page.getByRole('button', { name: 'Tạo bản nháp' }).click();

  await expect
    .poll(() => mocks.draftBodies)
    .toEqual([{ request: 'returning a broken phone to the shop', level: 'B1' }]);

  // Draft editor appears; emptying title shows a Vietnamese field hint without calling POST /api/topics.
  const titleInput = page.getByLabel('Tên chủ đề');
  await expect(titleInput).toHaveValue('Returning a broken phone');
  await titleInput.fill('');
  await page.getByRole('button', { name: 'Bắt đầu' }).click();
  await expect(page.getByText(/Tên chủ đề cần từ 3 đến 80 ký tự/)).toBeVisible();
  expect(mocks.createdBodies).toHaveLength(0);

  // Too long title also blocks submit with a Vietnamese hint.
  await titleInput.fill('x'.repeat(81));
  await page.getByRole('button', { name: 'Bắt đầu' }).click();
  await expect(page.getByText(/Tên chủ đề cần từ 3 đến 80 ký tự/)).toBeVisible();
  expect(mocks.createdBodies).toHaveLength(0);

  // Valid edit: change title and one goal, then Start.
  await titleInput.fill('Returning my broken phone');
  await page.getByLabel('Mục tiêu 1').fill('Describe the cracked screen');
  await page.getByRole('button', { name: 'Bắt đầu' }).click();

  await expect(page).toHaveURL(new RegExp(`/talk/${uuid(900)}$`));
  expect(mocks.createdBodies[0]?.title).toBe('Returning my broken phone');
  expect(mocks.createdBodies[0]?.scenario.goals[0]).toBe('Describe the cracked screen');
  expect(mocks.sessionBodies).toEqual([{ mode: 'custom', topicId: uuid(700), lengthMin: 10 }]);
  await expect(page.getByText('Returning my broken phone')).toBeVisible();
});

test('defaults to B1 when profile has no level and C1 for a C2 learner', async ({
  page,
  context,
}) => {
  await mockTopics(page, context, { me: learner(null) });
  await page.goto('/topics/new');
  await expect(page.getByLabel('Trình độ')).toHaveValue('B1');
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  await mockTopics(page, context, { me: learner('C2') });
  await page.goto('/topics/new');
  await expect(page.getByLabel('Trình độ')).toHaveValue('C1');
});

test('inappropriate topic shows polite Vietnamese refusal and keeps typed text', async ({
  page,
  context,
}) => {
  await mockTopics(page, context, {
    draftAnswers: [{ status: 422, reason: 'violence' }],
  });
  await page.goto('/topics/new');
  const box = page.getByLabel('Bạn muốn luyện tình huống gì?');
  await box.fill('something inappropriate');
  await page.getByRole('button', { name: 'Tạo bản nháp' }).click();

  await expect(page.getByRole('alert').filter({ hasText: 'bạo lực' })).toBeVisible();
  await expect(box).toHaveValue('something inappropriate');
});

test('failure offers retry (keeping text), then succeeds; daily limit shows Vietnamese wait notice', async ({
  page,
  context,
}) => {
  await mockTopics(page, context, {
    draftAnswers: [
      { status: 503, code: 'LLM_UNAVAILABLE' },
      { status: 200 },
      { status: 429, retryAfterSec: 3600 },
    ],
  });
  await page.goto('/topics/new');
  const box = page.getByLabel('Bạn muốn luyện tình huống gì?');
  await box.fill('job interview at a cafe');
  await page.getByRole('button', { name: 'Tạo bản nháp' }).click();

  await expect(page.getByRole('alert').filter({ hasText: 'Chưa tạo được bản nháp' })).toBeVisible();
  await expect(box).toHaveValue('job interview at a cafe');

  // Retry succeeds.
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByLabel('Tên chủ đề')).toBeVisible();

  // Creating another draft hits the daily limit.
  await page.getByRole('button', { name: 'Đổi ý tưởng khác' }).click();
  await page.getByRole('button', { name: 'Tạo bản nháp' }).click();
  await expect(page.getByRole('alert').filter({ hasText: '1 giờ' })).toBeVisible();
});

test('a failed start keeps the saved topic: pressing Start again does not save a second one', async ({
  page,
  context,
}) => {
  const mocks = await mockTopics(page, context, { sessionFailsOnce: true });
  await page.goto('/topics/new');
  await page.getByLabel('Bạn muốn luyện tình huống gì?').fill('job interview at a cafe');
  await page.getByRole('button', { name: 'Tạo bản nháp' }).click();
  await expect(page.getByLabel('Tên chủ đề')).toBeVisible();

  await page.getByRole('button', { name: 'Bắt đầu' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Chưa mở được cuộc trò chuyện' }),
  ).toBeVisible();
  expect(mocks.createdBodies).toHaveLength(1);

  await page.getByRole('button', { name: 'Bắt đầu' }).click();
  await expect(page).toHaveURL(new RegExp(`/talk/${uuid(900)}$`));
  expect(mocks.createdBodies).toHaveLength(1);
  expect(mocks.sessionBodies).toHaveLength(2);
});
