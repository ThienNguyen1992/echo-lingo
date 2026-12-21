import type { Topic } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';

import { LIBRARY, mockTopics, uuid } from './support/topic-fixtures';

// T060 (feature 005, US4): "Chủ đề của tôi" tab, edit (?edit=), delete confirmation, "Tạo bản của tôi" (?from=).

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

function ownTopic(n: number, title: string, over: Partial<Topic> = {}): Topic {
  return {
    id: uuid(800 + n),
    kind: 'own',
    title,
    summaryVi: 'Chủ đề riêng của người học.',
    category: 'situations',
    level: 'B1',
    targetWordCount: 6,
    createdAt: `2026-12-1${n}T08:00:00.000Z`,
    request: 'custom request',
    scenario: {
      partnerRole: 'a friendly barista',
      learnerRole: 'a job applicant',
      setting: 'Inside a busy coffee shop on Monday morning.',
      goals: ['Introduce your experience', 'Ask about working hours'],
    },
    targetWords: ['experience', 'schedule', 'team', 'coffee', 'shift', 'customer'].map((text) => ({
      text,
      forms: [],
    })),
    ...over,
  };
}

test('Chủ đề của tôi tab lists own topics, shows empty state, and deletes with confirmation', async ({
  page,
  context,
}) => {
  const first = ownTopic(1, 'Barista interview');
  const second = ownTopic(2, 'Hotel refund call');
  const mocks = await mockTopics(page, context, { ownTopics: [second, first] });

  await page.goto('/topics');
  await page.getByRole('tab', { name: 'Chủ đề của tôi' }).click();

  const list = page.getByRole('list', { name: 'Chủ đề của tôi' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByRole('listitem').first()).toContainText('Hotel refund call');
  await expect(list.getByRole('listitem').first()).toContainText('B1');

  // Cancel keeps the topic.
  await list.getByRole('listitem').first().getByRole('button', { name: 'Xóa' }).click();
  const dialog = page.getByRole('dialog', { name: 'Xóa chủ đề này?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Hủy' }).click();
  await expect(dialog).toBeHidden();
  expect(mocks.deletedIds).toHaveLength(0);

  // Confirm deletes it and updates the list immediately.
  await list.getByRole('listitem').first().getByRole('button', { name: 'Xóa' }).click();
  await dialog.getByRole('button', { name: 'Xác nhận xóa' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  expect(mocks.deletedIds).toEqual([second.id]);

  // Delete the remaining one to verify empty state.
  await list.getByRole('listitem').first().getByRole('button', { name: 'Xóa' }).click();
  await dialog.getByRole('button', { name: 'Xác nhận xóa' }).click();
  await expect(page.getByText('Bạn chưa có chủ đề riêng nào.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tạo chủ đề của riêng bạn' }).last()).toBeVisible();
});

test('edits an own topic via ?edit=<id> (PATCH) and starts it; shows 422 refusal keeping edits', async ({
  page,
  context,
}) => {
  const topic = ownTopic(1, 'Barista interview');
  const mocks = await mockTopics(page, context, { ownTopics: [topic] });

  await page.goto('/topics');
  await page.getByRole('tab', { name: 'Chủ đề của tôi' }).click();
  await page.getByRole('link', { name: 'Sửa' }).click();
  await expect(page).toHaveURL(new RegExp(`/topics/new\\?edit=${topic.id}$`));

  const title = page.getByLabel('Tên chủ đề');
  await expect(title).toHaveValue('Barista interview');
  await title.fill('Senior barista interview');
  await page.getByRole('button', { name: 'Lưu và bắt đầu' }).click();

  await expect(page).toHaveURL(new RegExp(`/talk/${uuid(900)}$`));
  expect(mocks.updatedBodies[0]?.id).toBe(topic.id);
  expect(mocks.updatedBodies[0]?.body.title).toBe('Senior barista interview');
  expect(mocks.sessionBodies).toEqual([{ mode: 'custom', topicId: topic.id, lengthMin: 10 }]);
  await expect(page.getByText('Senior barista interview')).toBeVisible();

  // Refused PATCH keeps the edited text on screen.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await mockTopics(page, context, { ownTopics: [topic], patchRefusal: 'hate' });
  await page.goto(`/topics/new?edit=${topic.id}`);
  await page.getByLabel('Tên chủ đề').fill('Edited unsafe title');
  await page.getByRole('button', { name: 'Lưu và bắt đầu' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'công kích' })).toBeVisible();
  await expect(page.getByLabel('Tên chủ đề')).toHaveValue('Edited unsafe title');
});

test('"Tạo bản của tôi" on a library topic pre-fills ?from=<id> without drafting and saves with copiedFrom', async ({
  page,
  context,
}) => {
  const lib = LIBRARY[1]; // Ordering food at a restaurant
  if (!lib) throw new Error('missing library fixture');
  const own = ownTopic(9, 'My own topic');
  const mocks = await mockTopics(page, context, { ownTopics: [own] });

  // Own topic detail does NOT show "Tạo bản của tôi".
  await page.goto(`/topics/${own.id}`);
  await expect(page.getByRole('link', { name: 'Tạo bản của tôi' })).toBeHidden();

  // Library topic detail DOES show "Tạo bản của tôi".
  await page.goto(`/topics/${lib.id}`);
  await page.getByRole('link', { name: 'Tạo bản của tôi' }).click();
  await expect(page).toHaveURL(new RegExp(`/topics/new\\?from=${lib.id}$`));

  await expect(page.getByLabel('Tên chủ đề')).toHaveValue(lib.title);
  expect(mocks.draftBodies).toHaveLength(0);

  await page.getByRole('button', { name: 'Bắt đầu' }).click();
  await expect(page).toHaveURL(new RegExp(`/talk/${uuid(900)}$`));
  expect(mocks.createdBodies[0]).toMatchObject({
    title: lib.title,
    copiedFrom: lib.id,
  });
  expect(mocks.sessionBodies).toEqual([{ mode: 'custom', topicId: uuid(701), lengthMin: 10 }]);
});

test('deleting the only topic of the last page steps back to the previous page', async ({
  page,
  context,
}) => {
  const topics = Array.from({ length: 25 }, (_, i) =>
    ownTopic(i % 9, `Topic ${i + 1}`, { id: uuid(1000 + i) }),
  );
  const mocks = await mockTopics(page, context, { ownTopics: topics });

  await page.goto('/topics?tab=mine');
  const list = page.getByRole('list', { name: 'Chủ đề của tôi' });
  await expect(list.getByRole('listitem')).toHaveCount(24);
  await page.getByRole('button', { name: 'Trang sau' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);

  await list.getByRole('listitem').first().getByRole('button', { name: 'Xóa' }).click();
  await page
    .getByRole('dialog', { name: 'Xóa chủ đề này?' })
    .getByRole('button', { name: 'Xác nhận xóa' })
    .click();

  await expect(list.getByRole('listitem')).toHaveCount(24);
  await expect(page.getByRole('button', { name: 'Trang sau' })).toBeHidden();
  expect(mocks.deletedIds).toEqual([uuid(1024)]);
});
