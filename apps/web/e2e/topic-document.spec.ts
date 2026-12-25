import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { learner, mockTopics, uuid } from './support/topic-fixtures';

// T013 & T016 (feature 013, US1/US2/US4): document attachment in /topics/new and clean report figures.

type DocRouteAnswer =
  | {
      status: 200;
      fileName: string;
      characters: number;
      truncated: boolean;
      title?: string;
    }
  | { status: 400 | 413 | 415 | 422 | 429 | 503; code: string; details?: Record<string, unknown> };

const figure = process.env.CAPTURE_FIGURES ? test : test.skip;
const VIEWPORT_1280 = { width: 1280, height: 800 };

async function mockDocumentEndpoint(page: Page, answers: DocRouteAnswer[]) {
  const queue = [...answers];
  const calls: Array<{ bodyText: string }> = [];

  await page.route('**/api/topics/drafts/from-document', async (route) => {
    const bodyText = route.request().postData() ?? '';
    calls.push({ bodyText });
    const next = queue.shift();
    if (!next || next.status === 200) {
      const ok =
        next?.status === 200
          ? next
          : { fileName: 'cv.pdf', characters: 1420, truncated: false, title: undefined };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          title: ok.title ?? 'Data analyst interview',
          summaryVi: 'Phỏng vấn vị trí chuyên viên phân tích dữ liệu dựa trên hồ sơ của bạn.',
          category: 'work_study',
          level: 'B1',
          scenario: {
            partnerRole: 'an analytics team lead at a fintech startup',
            learnerRole: 'a data analyst candidate discussing SQL pipelines',
            setting: 'A 30-minute video interview focusing on past analytics projects.',
            goals: ['Walk through your ETL pipeline', 'Explain how you measure cohort retention'],
          },
          targetWords: ['pipeline', 'cohort', 'retention', 'query', 'dashboard', 'metric'].map(
            (text) => ({ text, forms: [] }),
          ),
          request: 'Tôi sắp phỏng vấn vị trí Data Analyst tuần tới',
          fingerprint: 'mock-doc-fingerprint',
          document: {
            fileName: ok.fileName,
            characters: ok.characters,
            truncated: ok.truncated,
          },
        }),
      });
      return;
    }
    await route.fulfill({
      status: next.status,
      contentType: 'application/json',
      body: JSON.stringify({
        code: next.code,
        message: 'error',
        requestId: 'req-doc-0001',
        ...(next.details ? { details: next.details } : {}),
      }),
    });
  });

  return calls;
}

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('attaches document, shows truncated note, strips document key on save, and leaves typed flow intact on remove', async ({
  page,
  context,
}) => {
  const mocks = await mockTopics(page, context, { me: learner('B1') });
  const docCalls = await mockDocumentEndpoint(page, [
    { status: 200, fileName: 'long-cv.pdf', characters: 7850, truncated: true },
  ]);

  await page.goto('/topics/new');
  await page.getByLabel('Bạn muốn luyện tình huống gì?').fill('Data Analyst interview prep');
  await page.locator('#topic-document-input').setInputFiles({
    name: 'long-cv.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nsample\n', 'utf8'),
  });

  await expect(page.getByText('long-cv.pdf')).toBeVisible();
  await expect(page.getByText('(16 B)')).toBeVisible();

  await page.getByRole('button', { name: 'Tạo bản nháp' }).click();
  expect(docCalls).toHaveLength(1);
  expect(mocks.draftBodies).toHaveLength(0);

  await expect(page.getByText(/long-cv\.pdf.*6000\/7850.*đã cắt bớt/)).toBeVisible();
  await page.getByRole('button', { name: 'Bắt đầu' }).click();

  await expect(page).toHaveURL(new RegExp(`/talk/${uuid(900)}$`));
  expect(mocks.createdBodies).toHaveLength(1);
  expect('document' in (mocks.createdBodies[0] ?? {})).toBe(false);
  expect(mocks.createdBodies[0]?.request).toBe('Tôi sắp phỏng vấn vị trí Data Analyst tuần tới');

  // Re-open /topics/new: pick a file, remove it, and confirm JSON /api/topics/drafts is used.
  await page.goto('/topics/new');
  await page.getByLabel('Bạn muốn luyện tình huống gì?').fill('typed only flow');
  await page.locator('#topic-document-input').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('temporary notes', 'utf8'),
  });
  await page.getByRole('button', { name: 'Bỏ tệp' }).click();
  await expect(page.getByText('notes.txt')).toHaveCount(0);
  await page.getByRole('button', { name: 'Tạo bản nháp' }).click();
  expect(mocks.draftBodies).toEqual([{ request: 'typed only flow', level: 'B1' }]);
  expect(docCalls).toHaveLength(1);
});

test('refuses oversize and wrong extension in browser, keeps description across all server errors and 429', async ({
  page,
  context,
}) => {
  await mockTopics(page, context, { me: learner('B1') });
  const docCalls = await mockDocumentEndpoint(page, [
    { status: 413, code: 'DOCUMENT_TOO_LARGE' },
    { status: 415, code: 'DOCUMENT_UNSUPPORTED' },
    { status: 422, code: 'DOCUMENT_UNREADABLE' },
    { status: 422, code: 'DOCUMENT_PERSONAL_DATA' },
    { status: 400, code: 'DOCUMENT_MISSING' },
    { status: 422, code: 'TOPIC_REJECTED', details: { reason: 'not_a_situation' } },
    { status: 429, code: 'TOPIC_LIMIT_REACHED', details: { retryAfterSec: 1800 } },
  ]);

  await page.goto('/topics/new');
  const box = page.getByLabel('Bạn muốn luyện tình huống gì?');
  await box.fill('My backend interview goal');

  // Client-side refusal: wrong extension and > 2 MB never send HTTP requests.
  await page.locator('#topic-document-input').setInputFiles({
    name: 'tool.exe',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('MZ', 'utf8'),
  });
  await expect(page.getByRole('alert').filter({ hasText: 'PDF, DOCX hoặc TXT' })).toBeVisible();

  await page.locator('#topic-document-input').setInputFiles({
    name: 'huge.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.alloc(2_097_153, 0x20),
  });
  await expect(page.getByRole('alert').filter({ hasText: '2 MB' })).toBeVisible();
  expect(docCalls).toHaveLength(0);
  await expect(box).toHaveValue('My backend interview goal');

  // Attach valid small file to walk through all server error codes.
  await page.locator('#topic-document-input').setInputFiles({
    name: 'cv.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Valid sample notes', 'utf8'),
  });

  const expectedErrors = [
    /2 MB/,
    /Định dạng tệp không được hỗ trợ/,
    /PDF có chữ chọn được/,
    /email hoặc số điện thoại/,
    /Chưa có tệp đính kèm/,
    /chưa phải là một tình huống hội thoại/,
    /30 phút/,
  ];
  for (const pattern of expectedErrors) {
    await page.getByRole('button', { name: 'Tạo bản nháp' }).click();
    await expect(page.getByRole('alert').filter({ hasText: pattern })).toBeVisible();
    await expect(box).toHaveValue('My backend interview goal');
  }
  expect(docCalls).toHaveLength(expectedErrors.length);
});

figure('figure: create topic form with attached document', async ({ page, context }) => {
  await page.setViewportSize(VIEWPORT_1280);
  await mockTopics(page, context, { me: learner('B1') });
  await mockDocumentEndpoint(page, []);

  await page.goto('/topics/new');
  await page
    .getByLabel('Bạn muốn luyện tình huống gì?')
    .fill('Tôi sắp phỏng vấn vị trí Data Analyst tuần tới');
  await page.locator('#topic-document-input').setInputFiles({
    name: 'cv-data-analyst.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.alloc(46 * 1024, 0x25),
  });

  await expect(page.getByText('cv-data-analyst.pdf')).toBeVisible();
  await page.screenshot({ path: '../../docs/report/figures/013-document-attached.png' });
});

figure('figure: generated draft showing document note', async ({ page, context }) => {
  await page.setViewportSize(VIEWPORT_1280);
  await mockTopics(page, context, { me: learner('B1') });
  await mockDocumentEndpoint(page, [
    { status: 200, fileName: 'cv-data-analyst.pdf', characters: 7420, truncated: true },
  ]);

  await page.goto('/topics/new');
  await page
    .getByLabel('Bạn muốn luyện tình huống gì?')
    .fill('Tôi sắp phỏng vấn vị trí Data Analyst tuần tới');
  await page.locator('#topic-document-input').setInputFiles({
    name: 'cv-data-analyst.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nclean sample\n', 'utf8'),
  });
  await page.getByRole('button', { name: 'Tạo bản nháp' }).click();

  await expect(page.getByText(/đã cắt bớt/)).toBeVisible();
  await page.screenshot({ path: '../../docs/report/figures/013-document-draft-note.png' });
});

figure('figure: browser oversize refusal message', async ({ page, context }) => {
  await page.setViewportSize(VIEWPORT_1280);
  await mockTopics(page, context, { me: learner('B1') });
  await page.goto('/topics/new');
  await page
    .getByLabel('Bạn muốn luyện tình huống gì?')
    .fill('Luyện thuyết trình đề cương tốt nghiệp bằng tiếng Anh');
  await page.locator('#topic-document-input').setInputFiles({
    name: 'de-cuong-tong-hop.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.alloc(2_097_153, 0x25),
  });

  await expect(page.getByRole('alert').filter({ hasText: '2 MB' })).toBeVisible();
  await page.screenshot({ path: '../../docs/report/figures/013-document-oversize.png' });
});

figure('figure: server unreadable pdf message', async ({ page, context }) => {
  await page.setViewportSize(VIEWPORT_1280);
  await mockTopics(page, context, { me: learner('B1') });
  await mockDocumentEndpoint(page, [{ status: 422, code: 'DOCUMENT_UNREADABLE' }]);

  await page.goto('/topics/new');
  await page
    .getByLabel('Bạn muốn luyện tình huống gì?')
    .fill('Luyện trả lời phỏng vấn vị trí Data Analyst');
  await page.locator('#topic-document-input').setInputFiles({
    name: 'ho-so-scan.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nimage scan\n', 'utf8'),
  });
  await page.getByRole('button', { name: 'Tạo bản nháp' }).click();

  await expect(page.getByRole('alert').filter({ hasText: 'PDF dạng ảnh quét' })).toBeVisible();
  await page.screenshot({ path: '../../docs/report/figures/013-document-unreadable.png' });
});
