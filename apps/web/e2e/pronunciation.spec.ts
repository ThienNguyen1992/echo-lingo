import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import {
  ALL_GOOD,
  CUSTOM_SCORED,
  MISHEARD,
  mockPronunciationGateway,
  NO_MODEL,
  NO_PITCH,
  PAIRS,
  SCORED,
  SENTENCE,
  SENTENCES,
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

test('custom sentence practice is always visible, scores a typed sentence, opens word sounds, shows tips and clears on edit', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const calls = await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation');

  const panel = page.getByTestId('custom-sentence-practice');
  await expect(panel.getByRole('heading', { name: 'Luyện câu của bạn' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Đóng' })).toHaveCount(0);

  const input = panel.getByPlaceholder('Gõ một từ hoặc câu tiếng Anh');
  await expect(input).toHaveValue('');
  await expect(panel.getByRole('button', { name: 'Nghe mẫu' })).toBeDisabled();
  await expect(panel.getByRole('button', { name: 'Ghi âm' })).toBeDisabled();

  await input.fill('I think this is the right path.');
  await panel.getByRole('button', { name: 'Ghi âm' }).click();
  await expect(panel.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(900);
  await panel.getByRole('button', { name: 'Dừng và chấm điểm' }).click();

  await expect(panel.getByText('Điểm phát âm: 72/100 (Khá)')).toBeVisible();
  expect(calls.customAssess).toEqual([{ text: 'I think this is the right path.' }]);

  // Keyboard activation on the red word opens the sound comparison table, and 375 px stays tidy.
  const redWord = panel.getByRole('button', { name: 'think, Cần sửa, 20 điểm' });
  await redWord.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'think' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('row', { name: 'Âm chuẩn /θ/, bạn đọc /t/: sai' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  const tips = panel.getByRole('region', { name: 'Gợi ý sửa lỗi' });
  await expect(tips.getByRole('heading', { name: 'Cách sửa' })).toBeVisible();
  await expect(tips.getByRole('heading', { name: 'Âm th' })).toBeVisible();
  await expect(tips.getByRole('heading', { name: 'Âm cuối' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  // Editing the typed sentence clears the previous score, words and tips.
  await input.fill('Hello there.');
  await expect(panel.getByText('Điểm phát âm: 72/100 (Khá)')).toBeHidden();
  await expect(panel.getByRole('region', { name: 'Gợi ý sửa lỗi' })).toBeHidden();
});

test('a word said wrong is shown as the word a listener might hear, in both practices', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const calls = await mockPronunciationGateway(page, context, {
    assessResult: { ...SCORED, misheard: MISHEARD },
    customAssessResult: { ...CUSTOM_SCORED, misheard: MISHEARD },
  });
  const card = page.getByRole('region', { name: 'Người nghe có thể hiểu thành' });

  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);
  await expect(card).toContainText(
    'Bạn muốn nói think (nghĩ) → có thể nghe giống sink (bồn rửa, chìm)',
  );
  await card.getByRole('button', { name: 'Nghe “think”' }).click();
  await card.getByRole('button', { name: 'Nghe “sink”' }).click();
  await expect.poll(() => calls.tts.map((call) => call.text)).toEqual(['think', 'sink']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  await page.goto('/pronunciation');
  const panel = page.getByTestId('custom-sentence-practice');
  await panel.getByPlaceholder('Gõ một từ hoặc câu tiếng Anh').fill('I think so.');
  await recordOnce(page);
  await expect(card).toContainText('có thể nghe giống sink');
});

test('the sound chart: open a sound from the keyboard, hear a word, go to its group', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const calls = await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation');
  await page.getByRole('link', { name: /Bảng 45 âm/ }).click();
  await expect(page).toHaveURL(/\/pronunciation\/sounds$/);
  await expect(page.getByRole('region', { name: 'Nguyên âm' })).toContainText('see');

  const tile = page.getByRole('button', { name: 'Âm θ, ví dụ think' });
  await tile.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: '/θ/' });
  await expect(dialog).toContainText('Đặt đầu lưỡi giữa hai hàm răng');
  await expect(dialog).toContainText('Hay đọc thành /t/ hoặc /s/.');
  await dialog.getByRole('button', { name: 'Nghe “three”' }).click();
  await expect.poll(() => calls.tts.map((call) => call.text)).toEqual(['three']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(tile).toBeFocused();

  await page.getByRole('button', { name: 'Âm i, ví dụ see' }).click();
  // No group to go to: only the practice of the sound itself.
  await expect(page.getByRole('dialog').getByRole('link')).toHaveText(['Luyện âm này']);
  await page.keyboard.press('Escape');

  await tile.click();
  await dialog.getByRole('link', { name: 'Luyện nhóm “Âm "th"”' }).click();
  await expect(page).toHaveURL(/\/pronunciation\/th-sounds$/);
});

test('the sound map colours the chart and leads to a practice of the weak sounds', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockPronunciationGateway(page, context, {
    soundStats: [
      { phone: 'θ', total: 12, correct: 5, confusions: [{ heard: 't', count: 4 }] },
      { phone: 'i', total: 4, correct: 0, confusions: [{ heard: '', count: 4 }] },
    ],
  });
  await page.goto('/pronunciation/sounds');

  const weak = page.getByRole('button', { name: 'Âm θ, ví dụ think. Cần luyện' });
  await expect(weak).toContainText('Cần luyện');
  await expect(
    page.getByRole('button', { name: 'Âm i, ví dụ see. Chưa đủ dữ liệu' }),
  ).toBeVisible();
  await expect(page.getByRole('list', { name: 'Chú giải màu' })).toBeVisible();
  await weak.click();
  const dialog = page.getByRole('dialog', { name: '/θ/' });
  await expect(dialog).toContainText('Đúng 5/12 lần gần nhất');
  await expect(dialog).toContainText('Bạn hay đọc thành /t/ (4 lần)');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  await page.getByRole('link', { name: 'Luyện âm yếu nhất' }).click();
  await expect(page).toHaveURL(/\/pronunciation\/drill\?sounds=%CE%B8$/);
  await expect(page.getByText('Luyện âm /θ/')).toBeVisible();
  await expect(page.getByRole('heading', { name: SENTENCE.text })).toBeVisible();
  await recordOnce(page);
  await expect(page.getByRole('button', { name: 'Ghi âm lại' })).toBeEnabled();

  await page.goto('/pronunciation/drill?sounds=zz');
  await expect(page.getByText('Chưa có câu luyện cho âm này.')).toBeVisible();
});

test('custom practice: a late model reading is dropped, and the text is locked while recording', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    const counter = window as unknown as { plays: number };
    counter.plays = 0;
    HTMLMediaElement.prototype.play = () => {
      counter.plays += 1;
      return Promise.resolve();
    };
  });
  await mockPronunciationGateway(page, context);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/speech/tts', async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.fallback();
  });
  await page.goto('/pronunciation');

  const panel = page.getByTestId('custom-sentence-practice');
  const input = panel.getByPlaceholder('Gõ một từ hoặc câu tiếng Anh');
  await input.fill('Old sentence.');
  await panel.getByRole('button', { name: 'Nghe mẫu' }).click();
  await input.fill('New sentence.');
  const late = page.waitForEvent('requestfinished', (r) => r.url().includes('/api/speech/tts'));
  release();
  await late;
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { plays: number }).plays)).toBe(0);

  await panel.getByRole('button', { name: 'Ghi âm' }).click();
  await expect(panel.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await expect(input).not.toBeEditable();
  await page.waitForTimeout(900);
  await panel.getByRole('button', { name: 'Dừng và chấm điểm' }).click();
  await expect(input).toBeEditable();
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
  // The emphasis marks of the tip text are not shown; the words are in italics instead.
  await expect(tips).not.toContainText('*');
  await expect(cards.nth(0).locator('em').first()).toHaveText('think');
  await expect(cards.nth(0)).toContainText('Cần chú ý: think, this');
  await expect(cards.nth(1)).toContainText('Khẩu hình');

  // The mouth says the sound, and the learner can compare the sounds of the group.
  const drawing = cards.nth(0).getByRole('img', { name: /Hình minh họa vị trí miệng và lưỡi/ });
  await expect(drawing).toHaveAccessibleName(/\/θ\/$/);
  await expect(drawing.locator('animate').first()).toBeAttached();
  await expect(cards.nth(0)).toContainText('Không rung dây thanh');
  await cards.nth(0).getByRole('button', { name: '/ð/' }).click();
  await expect(drawing).toHaveAccessibleName(/\/ð\/$/);
  await expect(cards.nth(0)).toContainText('Rung dây thanh');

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

// T053 (feature 008, US3): compare my intonation and my voice with the model.

/** Records every sound the page starts (its address) so the order can be checked. */
async function trackPlays(page: Page) {
  await page.addInitScript(() => {
    const original = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      const w = window as unknown as { __plays?: string[] };
      (w.__plays ??= []).push(this.currentSrc || this.src);
      return original.call(this);
    };
  });
  return () => page.evaluate(() => (window as unknown as { __plays?: string[] }).__plays ?? []);
}

test('the chart draws both lines with a legend and says in words how they compare', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  const compare = page.getByRole('region', { name: 'So sánh với bản mẫu' });
  await expect(compare).toBeVisible();
  const legend = compare.getByRole('list', { name: 'Chú giải biểu đồ' });
  await expect(legend.getByText('Bạn', { exact: true })).toBeVisible();
  await expect(legend.getByText('Bản mẫu', { exact: true })).toBeVisible();
  await expect(compare.locator('path.recharts-line-curve')).toHaveCount(2);
  // The picture is hidden from screen readers; the sentence is the alternative.
  await expect(
    compare.getByText(/lên xuống ít hơn bản mẫu|gần với bản mẫu|nhiều hơn bản mẫu/),
  ).toBeVisible();
  await expect(compare.getByRole('img', { name: /Dạng sóng bản ghi của bạn/ })).toBeVisible();
});

test('a recording whose pitch cannot be measured says so, and the rest still works', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context, { assessResult: NO_PITCH });
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  await expect(page.getByText(/Không đo được cao độ giọng của bạn/)).toBeVisible();
  await expect(page.locator('path.recharts-line-curve')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /So sánh: mẫu/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Điểm tổng/ })).toBeVisible();
});

test('Compare plays the model, then my recording, then the model again', async ({
  page,
  context,
}) => {
  const plays = await trackPlays(page);
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  await page.getByRole('button', { name: /So sánh: mẫu/ }).click();
  await expect(page.getByText(/Đang phát: Bản mẫu \(1\/3\)/)).toBeVisible();
  await expect(page.getByRole('button', { name: /So sánh: mẫu/ })).toBeVisible({ timeout: 10_000 });

  const urls = (await plays()).filter((url) => url.startsWith('blob:'));
  expect(urls).toHaveLength(3);
  expect(urls[0]).toBe(urls[2]); // the same model clip first and last
  expect(urls[1]).not.toBe(urls[0]); // my own recording in the middle
});

test('Stop ends the comparison at once and nothing more plays', async ({ page, context }) => {
  const plays = await trackPlays(page);
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  await page.getByRole('button', { name: /So sánh: mẫu/ }).click();
  await page.getByRole('button', { name: 'Dừng' }).click();
  await expect(page.getByRole('button', { name: /So sánh: mẫu/ })).toBeVisible();
  const soFar = (await plays()).length;
  await page.waitForTimeout(1500);
  expect((await plays()).length).toBe(soFar);
});

test('without the model voice there is no chart and no Compare, only a notice', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context, { assessResult: NO_MODEL });
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  await expect(page.getByText(/Chưa lấy được giọng mẫu lúc này nên chưa vẽ biểu đồ/)).toBeVisible();
  await expect(page.locator('path.recharts-line-curve')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /So sánh: mẫu/ })).toBeHidden();
  await expect(page.getByRole('img', { name: /Điểm tổng/ })).toBeVisible();
});

test('if the model voice fails when Compare is pressed, the learner is told and nothing plays', async ({
  page,
  context,
}) => {
  const plays = await trackPlays(page);
  await mockPronunciationGateway(page, context, { ttsStatus: 503 });
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);

  await page.getByRole('button', { name: /So sánh: mẫu/ }).click();
  await expect(page.getByText(/Chưa nghe được giọng mẫu lúc này/)).toBeVisible();
  expect((await plays()).filter((url) => url.startsWith('blob:'))).toHaveLength(0);
  await expect(page.getByRole('button', { name: /So sánh: mẫu/ })).toBeVisible();
});

// T062 (feature 008, US4): browse the groups, move between sentences, keep the visit's attempts.

const PROGRESS = {
  today: { day: '2026-12-15', attempts: 2, average: 71 },
  groups: [
    {
      category: 'th-sounds',
      overall: 71.6,
      accuracy: 70,
      fluency: 80,
      prosody: 60,
      scoredAt: '2026-12-15T03:00:00Z',
    },
  ],
};

test('each group card shows its name, description and example sound, and the latest score if tried', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context, { progress: PROGRESS });
  await page.goto('/pronunciation');

  const tried = page.getByRole('link', { name: /Âm "th"/ });
  await expect(tried).toContainText('Âm /θ/ và /ð/ không có trong tiếng Việt.');
  await expect(tried).toContainText('Âm θ ð');
  await expect(tried).toContainText('Lần gần nhất: 72/100 · Khá');
  const untried = page.getByRole('link', { name: /Âm cuối/ });
  await expect(untried).toContainText('Chưa luyện');
});

test('a card is reachable and opened with the keyboard', async ({ page, context }) => {
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation');
  const first = page.getByRole('link', { name: /Âm cuối/ });
  await first.focus();
  await expect(first).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: /Âm "th"/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/pronunciation\/th-sounds$/);
});

test('when the progress read fails the cards still show, just without scores', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context, { progressStatus: 500 });
  await page.goto('/pronunciation');
  await expect(page.getByRole('link', { name: /Âm "th"/ })).toBeVisible();
  await expect(page.getByText('Lần gần nhất')).toHaveCount(0);
  await expect(page.getByText(/Chưa tải được bài luyện/)).toHaveCount(0);
});

test('previous and next move through the sentences and the picker jumps to one', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context, { sentences: SENTENCES });
  await page.goto('/pronunciation/th-sounds');
  const heading = (name: string) => page.getByRole('heading', { name });

  await expect(heading('I think this is the right path.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Câu trước' })).toBeDisabled();
  await page.getByRole('button', { name: 'Câu sau' }).click();
  await expect(heading('Thank you for the three gifts.')).toBeVisible();
  await page.getByRole('button', { name: 'Câu 3', exact: true }).click();
  await expect(heading('My mother and father are there.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Câu 3', exact: true })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expect(page.getByRole('button', { name: 'Câu sau' })).toBeDisabled();
  await page.getByRole('button', { name: 'Câu trước' }).click();
  await expect(heading('Thank you for the three gifts.')).toBeVisible();
});

test('Try again clears the score but keeps the earlier attempt in the list', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context, { sentences: SENTENCES });
  await page.goto('/pronunciation/th-sounds');
  await expect(page.getByRole('region', { name: 'Các lần luyện trong buổi này' })).toHaveCount(0);

  await recordOnce(page);
  const list = page.getByRole('region', { name: 'Các lần luyện trong buổi này' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('Lần 1');
  await expect(list).toContainText('Câu 1');
  await expect(list).toContainText('72/100 · Khá');

  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByRole('img', { name: /Điểm tổng/ })).toHaveCount(0);
  await expect(list.getByRole('listitem')).toHaveCount(1);

  await recordOnce(page);
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByRole('listitem').nth(1)).toContainText('Lần 2');
});

test('scoring two sentences and retrying one gives three entries in order', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context, { sentences: SENTENCES });
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);
  await page.getByRole('button', { name: 'Câu sau' }).click();
  await recordOnce(page);
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await recordOnce(page);

  const items = page
    .getByRole('region', { name: 'Các lần luyện trong buổi này' })
    .getByRole('listitem');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('Câu 1');
  await expect(items.nth(1)).toContainText('Câu 2');
  await expect(items.nth(2)).toContainText('Câu 2');
});

test('an unusable recording is not listed, and leaving the page empties the list', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context, { assessResult: UNUSABLE });
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);
  await expect(page.getByRole('region', { name: 'Các lần luyện trong buổi này' })).toHaveCount(0);

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await mockPronunciationGateway(page, context);
  await page.getByRole('button', { name: /^Ghi âm/ }).click();
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: 'Dừng và chấm điểm' }).click();
  await expect(page.getByRole('region', { name: 'Các lần luyện trong buổi này' })).toBeVisible();

  await page.getByRole('link', { name: /Tất cả nhóm âm/ }).click();
  await expect(page).toHaveURL(/\/pronunciation$/); // the result also links to the same group
  await page.getByRole('link', { name: /Âm "th"/ }).click();
  await expect(page.getByRole('region', { name: 'Các lần luyện trong buổi này' })).toHaveCount(0);
});

test('from the list to the first score takes at most six actions', async ({ page, context }) => {
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation'); // 1: open the page
  await page.getByRole('link', { name: /Âm "th"/ }).click(); // 2: choose a group
  await page.getByRole('button', { name: /^Ghi âm/ }).click(); // 3: record
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: 'Dừng và chấm điểm' }).click(); // 4: stop
  await expect(page.getByRole('img', { name: /Điểm tổng 72/ })).toBeVisible();
});

test('a visitor without a session is sent to sign in', async ({ page }) => {
  await page.goto('/pronunciation');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fpronunciation$/);
});

// T080 (feature 008, US6): "Hear and choose" on minimal pairs. Nothing is stored or sent.

const pairWords = PAIRS.flatMap((p) => [p.a.text, p.b.text]);

/** Everything the page could have kept for later: both storages and the cookies. */
const storageOf = (page: Page) =>
  page.evaluate(() => [
    JSON.stringify({ ...localStorage }),
    JSON.stringify({ ...sessionStorage }),
    document.cookie,
  ]);

async function openListening(page: Page) {
  await page.goto('/pronunciation/th-sounds/listen');
  await expect(page.getByRole('heading', { name: /Nghe và chọn/ })).toBeVisible();
}

/** The model voice says the word at the end of a short sentence. */
const wordOf = (text = '') => /^Say the word (.+)\.$/.exec(text)?.[1] ?? '';

/** The word just played is the last text the model voice was asked for. */
async function playAndAnswer(page: Page, calls: { tts: { text: string }[] }, rightAnswer: boolean) {
  const before = calls.tts.length;
  await page.getByRole('button', { name: 'Nghe từ' }).click();
  await expect.poll(() => calls.tts.length).toBe(before + 1);
  const played = wordOf(calls.tts[before]?.text);
  const pair = PAIRS.find((p) => p.a.text === played || p.b.text === played);
  const side = pair?.a.text === played ? 'a' : 'b';
  const pick = rightAnswer ? side : side === 'a' ? 'b' : 'a';
  const word = pair?.[pick];
  await page.getByRole('button', { name: new RegExp(`^${word?.text}, `) }).click();
  return { played, pair };
}

test('only a group that has pairs gets the "Hear and choose" entry on its card', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation');
  await expect(page.getByRole('link', { name: /Âm "th"/ })).toBeVisible();
  const entries = page.getByRole('link', { name: 'Nghe và chọn' });
  await expect(entries).toHaveCount(1);
  await expect(entries).toHaveAttribute('href', '/pronunciation/th-sounds/listen');
});

test('both words show with IPA and meaning, and the sound is the model voice saying one of them', async ({
  page,
  context,
}) => {
  const calls = await mockPronunciationGateway(page, context);
  await openListening(page);
  const card = page.getByRole('group', { name: 'Bạn vừa nghe từ nào?' });
  const pairId = await page.locator('[data-pair-id]').getAttribute('data-pair-id');
  const pair = PAIRS.find((p) => p.id === pairId);
  if (!pair) throw new Error(`unknown pair ${pairId}`);
  for (const word of [pair.a, pair.b]) {
    for (const text of [word.text, `/${word.ipa}/`, word.meaningVi]) {
      await expect(card).toContainText(text);
    }
  }
  await page.getByRole('button', { name: 'Nghe từ' }).click();
  await expect.poll(() => calls.tts.length).toBe(1);
  expect([pair.a.text, pair.b.text]).toContain(wordOf(calls.tts[0]?.text));
  expect(calls.tts[0]?.speed).toBe('normal');
});

test('the choices wait until the word has been played', async ({ page, context }) => {
  await mockPronunciationGateway(page, context);
  await openListening(page);
  await expect(page.getByText('Bấm "Nghe từ" rồi chọn từ bạn vừa nghe.')).toBeVisible();
  for (const choice of await page
    .getByRole('group', { name: 'Bạn vừa nghe từ nào?' })
    .getByRole('button')
    .all()) {
    await expect(choice).toBeDisabled();
  }
});

test('a right answer is told at once, a wrong one names the word played, and both can be replayed', async ({
  page,
  context,
}) => {
  const calls = await mockPronunciationGateway(page, context);
  await openListening(page);
  const first = await playAndAnswer(page, calls, true);
  await expect(page.getByText('Đúng rồi!')).toBeVisible();
  await expect(page.getByRole('status', { name: 'Số câu đúng trong buổi này' })).toHaveText(
    'Đúng 1/1',
  );

  // Both words are replayable: two more sounds are asked for, one of each word.
  const replayFrom = calls.tts.length;
  await page.getByRole('button', { name: `Nghe lại ${first.pair?.a.text}` }).click();
  await page.getByRole('button', { name: `Nghe lại ${first.pair?.b.text}` }).click();
  await expect.poll(() => calls.tts.length).toBe(replayFrom + 2);
  expect(
    calls.tts
      .slice(replayFrom)
      .map((c) => wordOf(c.text))
      .sort(),
  ).toEqual([first.pair?.a.text, first.pair?.b.text].sort());
  // The replays keep the voice of the turn, so the two words differ only in the sound.
  expect(new Set(calls.tts.map((c) => c.voice)).size).toBe(1);

  await page.getByRole('button', { name: 'Cặp tiếp theo' }).click();
  const second = await playAndAnswer(page, calls, false);
  await expect(page.getByText(`Chưa đúng, từ vừa phát là "${second.played}".`)).toBeVisible();
  await expect(page.getByRole('status', { name: 'Số câu đúng trong buổi này' })).toHaveText(
    'Đúng 1/2',
  );
});

test('the next pair is never the one just played', async ({ page, context }) => {
  const calls = await mockPronunciationGateway(page, context);
  await openListening(page);
  let previous = await page.locator('[data-pair-id]').getAttribute('data-pair-id');
  for (let round = 0; round < 8; round += 1) {
    await playAndAnswer(page, calls, true);
    await page.getByRole('button', { name: 'Cặp tiếp theo' }).click();
    const current = await page.locator('[data-pair-id]').getAttribute('data-pair-id');
    expect(current).not.toBe(previous);
    previous = current;
  }
  await expect(page.getByRole('status', { name: 'Số câu đúng trong buổi này' })).toHaveText(
    'Đúng 8/8',
  );
});

test('the voice changes from pair to pair', async ({ page, context }) => {
  // The page draws its voices from Math.random: this makes the draws walk through [0, 1).
  await page.addInitScript(() => {
    let n = 0;
    Math.random = () => (n++ * 0.37) % 1;
  });
  const calls = await mockPronunciationGateway(page, context);
  await openListening(page);
  for (let round = 0; round < 8; round += 1) {
    await playAndAnswer(page, calls, true);
    await page.getByRole('button', { name: 'Cặp tiếp theo' }).click();
  }
  expect(new Set(calls.tts.map((c) => c.voice)).size).toBeGreaterThan(1);
});

test('from a pair the learner can go to the practice sentences of the same group', async ({
  page,
  context,
}) => {
  const calls = await mockPronunciationGateway(page, context);
  await openListening(page);
  await playAndAnswer(page, calls, true);
  await page.getByRole('link', { name: 'Luyện câu của nhóm này' }).click();
  await expect(page).toHaveURL(/\/pronunciation\/th-sounds$/);
});

test('answers are kept only for the visit: nothing is stored and nothing is sent', async ({
  page,
  context,
}) => {
  const calls = await mockPronunciationGateway(page, context);
  const posted: string[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST') posted.push(new URL(req.url()).pathname);
  });
  await openListening(page);
  const storageBefore = await storageOf(page);
  await playAndAnswer(page, calls, true);
  await page.getByRole('button', { name: 'Cặp tiếp theo' }).click();
  await playAndAnswer(page, calls, false);

  expect(await storageOf(page)).toEqual(storageBefore);
  // Only the model voice and the session's own refresh: no answer is ever posted.
  expect(new Set(posted.filter((path) => path !== '/api/auth/refresh'))).toEqual(
    new Set(['/api/speech/tts']),
  );
  expect(pairWords).toContain(wordOf(calls.tts[0]?.text));

  // Leaving and coming back starts the count again.
  await page.goto('/pronunciation');
  await openListening(page);
  await expect(page.getByRole('status', { name: 'Số câu đúng trong buổi này' })).toHaveText(
    'Đúng 0/0',
  );
});

test('when the model voice is unavailable the learner is told, and no answer can be given', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context, { ttsStatus: 503 });
  await openListening(page);
  await page.getByRole('button', { name: 'Nghe từ' }).click();
  await expect(page.getByText(/Chưa nghe được giọng mẫu/)).toBeVisible();
  for (const choice of await page
    .getByRole('group', { name: 'Bạn vừa nghe từ nào?' })
    .getByRole('button')
    .all()) {
    await expect(choice).toBeDisabled();
  }
});

test('a group without pairs says so and leads to its sentences', async ({ page, context }) => {
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/final-consonants/listen');
  await expect(page.getByText(/chưa có bài nghe và chọn/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nghe từ' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Luyện câu của nhóm này' })).toHaveAttribute(
    'href',
    '/pronunciation/final-consonants',
  );
});

test('an unknown group and a failed load both get a notice, never a blank page', async ({
  page,
  context,
}) => {
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/nope/listen');
  await expect(page.getByText(/Không tìm thấy nhóm âm này/)).toBeVisible();
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  await mockPronunciationGateway(page, context, { pairsStatus: 500 });
  await page.goto('/pronunciation/th-sounds/listen');
  await expect(page.getByText(/Chưa tải được bài luyện/)).toBeVisible();
});

// T089 (feature 008): screenshots for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/pronunciation.spec.ts -g "figure" --workers=1   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure('figure: the sound groups with the latest score', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 720 });
  await mockPronunciationGateway(page, context, { progress: PROGRESS });
  await page.goto('/pronunciation');
  await expect(page.getByRole('link', { name: /Âm "th"/ })).toContainText('Lần gần nhất');
  await page.screenshot({ path: `${FIGURES}/008-group-list.png` });
});

figure('figure: the sound chart', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await mockPronunciationGateway(page, context);
  // The whole chart, as the service ships it, not the two sounds of the mock.
  const items = JSON.parse(
    readFileSync('../pronunciation-svc/src/pronunciation_svc/practice/data/sounds.json', 'utf-8'),
  ) as unknown[];
  await page.route('**/api/pronunciation/practice/sounds', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify({ items }),
    }),
  );
  await page.goto('/pronunciation/sounds');
  await expect(page.getByRole('button', { name: /^Âm θ/ })).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/008-sound-chart.png` });
});

figure('figure: the sound map', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 980 });
  const stats = (phone: string, correct: number) => ({ phone, total: 10, correct, confusions: [] });
  await mockPronunciationGateway(page, context, {
    soundStats: [stats('θ', 3), stats('ð', 5), stats('ʃ', 7), stats('s', 8), stats('p', 10)],
  });
  const items = JSON.parse(
    readFileSync('../pronunciation-svc/src/pronunciation_svc/practice/data/sounds.json', 'utf-8'),
  ) as unknown[];
  await page.route('**/api/pronunciation/practice/sounds', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify({ items }),
    }),
  );
  await page.goto('/pronunciation/sounds');
  await expect(page.getByRole('button', { name: /^Âm θ.*Cần luyện/ })).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/008-sound-map.png` });
});

figure('figure: score and coloured words', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);
  await expect(page.getByRole('button', { name: 'think, Cần sửa, 20 điểm' })).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/008-coloured-words.png` });
});

figure('figure: expected and heard sounds of a word', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);
  await page.getByRole('button', { name: 'think, Cần sửa, 20 điểm' }).click();
  await expect(page.getByRole('dialog', { name: 'think' })).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/008-ipa-popover.png` });
});

figure('figure: pitch chart against the model', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);
  const compare = page.getByRole('region', { name: 'So sánh với bản mẫu' });
  await expect(compare.locator('path.recharts-line-curve')).toHaveCount(2);
  await compare.screenshot({ path: `${FIGURES}/008-pitch-chart.png` });
});

figure('figure: tip cards with the mouth drawing', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await mockPronunciationGateway(page, context);
  await page.goto('/pronunciation/th-sounds');
  await recordOnce(page);
  const tips = page.getByRole('region', { name: 'Gợi ý sửa lỗi' });
  const drawing = tips.getByRole('img', { name: /Hình minh họa vị trí miệng và lưỡi/ }).first();
  await expect(drawing).toBeVisible();
  await tips.screenshot({ path: `${FIGURES}/008-tip-card.png` });
});

figure('figure: custom sentence practice with score and tips', async ({ page, context }) => {
  // The misheard card fades in; a picture taken on the way is pale.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1100, height: 950 });
  await mockPronunciationGateway(page, context, {
    customAssessResult: { ...CUSTOM_SCORED, misheard: MISHEARD },
  });
  await page.goto('/pronunciation');
  const panel = page.getByTestId('custom-sentence-practice');
  await panel
    .getByPlaceholder('Gõ một từ hoặc câu tiếng Anh')
    .fill('I think this is the right path.');
  await panel.getByRole('button', { name: 'Ghi âm' }).click();
  await expect(panel.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(900);
  await panel.getByRole('button', { name: 'Dừng và chấm điểm' }).click();
  const tips = panel.getByRole('region', { name: 'Gợi ý sửa lỗi' });
  const drawing = tips.getByRole('img', { name: /Hình minh họa vị trí miệng và lưỡi/ }).first();
  await expect(drawing).toBeVisible();
  await panel.screenshot({ path: `${FIGURES}/008-custom-practice.png` });
});
