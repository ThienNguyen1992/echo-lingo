import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import {
  ALL_GOOD,
  mockPronunciationGateway,
  SCORED,
  UNUSABLE,
  WARNING,
} from './support/pronunciation-fixtures';

// T027 (feature 008, US1): listen to the model, record, see the score and the coloured words.
// The gateway is mocked with page.route; Chrome's fake microphone answers getUserMedia.

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

/** Presses Record, lets the fake microphone run for a moment, and presses Stop. */
async function recordOnce(page: Page) {
  await page.getByRole('button', { name: /^Ghi âm/ }).click();
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: 'Dừng và chấm điểm' }).click();
}

test('the categories page lists the sound groups and opens one', async ({ page, context }) => {
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation');
  await page.getByRole('link', { name: /Âm "th"/ }).click();
  await expect(page).toHaveURL(/\/pronunciation\/th-sounds$/);
  await expect(
    page.getByRole('heading', { name: 'I think this is the right path.' }),
  ).toBeVisible();
});

test('listening: normal and slow ask the model voice, and no score shows before recording', async ({
  page,
  context,
}) => {
  const calls = await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await expect(page.getByLabel('Phiên âm của câu')).toContainText('/θɪŋk/');

  await expect(page.getByRole('region', { name: 'Kết quả chấm điểm' })).toBeHidden();
  await expect(page.getByText('Điểm tổng')).toBeHidden();

  await page.getByRole('button', { name: 'Nghe mẫu' }).click();
  await expect.poll(() => calls.tts.length).toBe(1);
  await page.getByRole('button', { name: 'Nghe chậm' }).click();
  await expect.poll(() => calls.tts.length).toBe(2);
  expect(calls.tts.map((c) => c.speed)).toEqual(['normal', 'slow']);
  expect(calls.tts[0]?.text).toBe('I think this is the right path.');
  expect(calls.assess).toBe(0);
});

test('recording shows the overall score, the three parts and the coloured words with icons', async ({
  page,
  context,
}) => {
  const calls = await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  const panel = page.getByRole('region', { name: 'Kết quả chấm điểm' });
  await expect(panel).toBeVisible();
  expect(calls.assess).toBe(1);
  await expect(page.getByRole('img', { name: 'Điểm tổng 72 trên 100, Khá' })).toBeVisible();
  for (const part of ['Độ chính xác: 68', 'Độ trôi chảy: 85', 'Ngữ điệu: 55']) {
    await expect(page.getByRole('meter', { name: new RegExp(part) })).toBeVisible();
  }

  // Colour is never the only signal: each word names its rating and score, and has an icon.
  const think = page.getByRole('button', { name: 'think, Cần sửa, 20 điểm' });
  await expect(think).toHaveAttribute('data-rating', 'wrong');
  await expect(think.locator('svg')).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: 'this, Nghe được nhưng chưa chuẩn, 62 điểm' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'path, Chưa nghe thấy từ này, 0 điểm' }),
  ).toHaveAttribute('data-rating', 'missing');
  await expect(page.getByRole('button', { name: 'I, Phát âm tốt, 95 điểm' })).toBeVisible();

  // The learner can hear their own recording again and throw it away.
  await expect(page.getByLabel('Nghe lại bản ghi của bạn')).toBeVisible();
  await page.getByRole('button', { name: 'Bỏ bản ghi' }).click();
  await expect(panel).toBeHidden();
});

test('an unusable recording shows no score and asks to record again', async ({ page, context }) => {
  await mockPronunciationGateway(page, context, { assessResult: UNUSABLE });
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  await expect(page.getByText('Chưa chấm được bản ghi này')).toBeVisible();
  await expect(page.getByText(/Không nghe thấy tiếng nói/)).toBeVisible();
  await expect(page.getByRole('img', { name: /Điểm tổng/ })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Ghi âm lại' })).toBeEnabled();
});

test('a noisy recording still shows the score with a quiet-place note', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context, { assessResult: WARNING });
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  await expect(
    page.getByRole('img', { name: `Điểm tổng ${SCORED.overall} trên 100, Khá` }),
  ).toBeVisible();
  await expect(page.getByText(/nơi yên tĩnh hơn/)).toBeVisible();
});

test('a busy scoring service is explained and the learner can try again', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context, { assessStatus: 503 });
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  await expect(page.getByText(/đang bận/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ghi âm lại' })).toBeEnabled();
});

test('a refused microphone says how to allow it', async ({ page, context }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  });
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await page.getByRole('button', { name: 'Ghi âm' }).click();

  await expect(page.getByText(/cho phép Micro/)).toBeVisible();
});

test('an unknown sound group shows a notice and a way back', async ({ page, context }) => {
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/not-a-group');
  await expect(page.getByText(/Không tìm thấy nhóm âm/)).toBeVisible();
  await page.getByRole('link', { name: /Tất cả nhóm âm/ }).click();
  await expect(page).toHaveURL(/\/pronunciation$/);
});

// T036 (feature 008, US2): which sound was wrong and how to fix it.

test('a word opens a dialog with expected and heard sounds, marked in words and symbols', async ({
  page,
  context,
}) => {
  const calls = await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  await page.getByRole('button', { name: 'think, Cần sửa, 20 điểm' }).click();
  const dialog = page.getByRole('dialog', { name: 'think' });
  await expect(dialog).toBeVisible();

  // The wrong sound is marked by a symbol and the word "sai", not by colour alone.
  const wrong = dialog.getByRole('row', { name: 'Âm chuẩn /θ/, bạn đọc /t/: sai' });
  await expect(wrong).toHaveAttribute('data-status', 'wrong');
  await expect(wrong).toContainText('✗');
  await expect(wrong).toContainText('sai');
  await expect(dialog.getByRole('row', { name: 'Âm chuẩn /ɪ/, bạn đọc /ɪ/: đúng' })).toContainText(
    '✓',
  );

  // The word has its own Listen button.
  await dialog.getByRole('button', { name: 'Nghe từ này' }).click();
  await expect.poll(() => calls.tts.map((c) => c.text)).toContain('think');

  // Escape closes it and focus goes back to the word.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'think, Cần sửa, 20 điểm' })).toBeFocused();
});

test('a word that was never heard says it cannot be compared', async ({ page, context }) => {
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  await page.getByRole('button', { name: 'path, Chưa nghe thấy từ này, 0 điểm' }).click();
  const dialog = page.getByRole('dialog', { name: 'path' });
  await expect(dialog.getByText(/chưa so sánh được từng âm/)).toBeVisible();
  await expect(dialog.getByRole('table')).toBeHidden();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(dialog).toBeHidden();
});

test('each problem group gets a tip card with its drawing, most serious first', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  const tips = page.getByRole('region', { name: 'Gợi ý sửa lỗi' });
  const cards = tips.getByRole('listitem');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0).getByRole('heading', { name: 'Âm th' })).toBeVisible();
  await expect(cards.nth(1).getByRole('heading', { name: 'Âm cuối' })).toBeVisible();
  await expect(cards.nth(0)).toContainText('/θ/ nghe như /t/');
  await expect(cards.nth(0)).toContainText('Cần chú ý: think, this');
  await expect(cards.nth(1)).toContainText('Khẩu hình');

  // The drawing is there and really loaded.
  const drawing = cards.nth(0).getByRole('img', { name: /Hình minh họa vị trí miệng và lưỡi/ });
  await expect(drawing).toBeVisible();
  await expect
    .poll(() => drawing.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
    .toBe(true);

  await expect(cards.nth(1).getByRole('link', { name: /Luyện nhóm/ })).toHaveAttribute(
    'href',
    '/pronunciation/final-consonants',
  );
});

test('an attempt with every word clean gets encouragement and no tip', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context, { assessResult: ALL_GOOD });
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  await expect(page.getByText(/Mọi từ đều rõ ràng/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Gợi ý sửa lỗi' })).toBeHidden();
});

test('an unusable recording shows no tip and no encouragement', async ({ page, context }) => {
  await mockPronunciationGateway(page, context, { assessResult: UNUSABLE });
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  await expect(page.getByText('Chưa chấm được bản ghi này')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Gợi ý sửa lỗi' })).toBeHidden();
  await expect(page.getByText(/Mọi từ đều rõ ràng/)).toBeHidden();
});

test('a group whose sentences are not written yet says so', async ({ page, context }) => {
  await mockPronunciationGateway(page, context, { sentences: [] });
  await page.goto('/pronunciation/th-sounds');
  await expect(page.getByText(/đang được soạn câu luyện/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Ghi âm/ })).toBeHidden();
});
