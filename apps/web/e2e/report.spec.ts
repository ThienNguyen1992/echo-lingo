import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { AuthResponse, Me, SessionDetail, SessionPage } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:3100';
const MOCK_SOCKET = 'http://127.0.0.1:3101';
const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST, PATCH',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};
const PHOTO = readFileSync(join(__dirname, 'fixtures', 'photo-beach.jpg'));

const SESSION_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b9001';
const END_TO_REPORT_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b9099';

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
    preferredVoice: 'am_michael',
    speechRate: 'slow',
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
  createdAt: '2026-12-15T08:00:01.000Z',
  hasRecording: false,
  audioDurationMs: null,
  corrections: [],
  videos: [],
  videoOffer: null,
  images: [],
  imageStep: null,
};

const SESSION_DETAIL: SessionDetail = {
  id: SESSION_ID,
  mode: 'free',
  status: 'ended',
  cefrLevel: 'B1',
  startedAt: '2026-12-15T08:00:00.000Z',
  endedAt: '2026-12-15T08:05:42.000Z',
  durationSec: 342,
  turnCount: 4,
  topicTitle: null,
  topicKind: null,
  targetWords: null,
  imageTheme: null,
  topic: null,
  usedWords: [],
  messages: [
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0001',
      seq: 1,
      author: 'partner',
      content: 'Look at this place and video.',
      images: [
        {
          id: '11111111-1111-4111-8111-111111110001',
          kind: 'stock',
          provider: 'unsplash',
          url: 'https://images.unsplash.com/photo-beach.jpg',
          thumbUrl: 'https://images.unsplash.com/photo-beach-thumb.jpg',
          width: 1200,
          height: 800,
          alt: 'My Khe beach',
          photographer: 'Minh Anh',
          photographerUrl: 'https://unsplash.com/@minhanh',
          pageUrl: 'https://unsplash.com/photos/beach',
          subject: 'My Khe beach',
          kept: true,
        },
      ],
      videos: [
        {
          id: '22222222-2222-4222-8222-222222220001',
          videoId: 'dQw4w9WgXcQ',
          title: 'Ordering street food',
          channel: 'English Bites',
          durationSec: 95,
          thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg',
          hasCaptions: true,
          followedUp: false,
        },
      ],
    },
    {
      ...baseMessage,
      id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0002',
      seq: 2,
      author: 'learner',
      content: 'Here is my vacation photo.',
      images: [
        {
          id: '33333333-3333-4333-8333-333333330001',
          kind: 'upload',
          kept: false,
        },
      ],
    },
  ],
};

const END_TO_REPORT_OPEN: SessionDetail = {
  ...SESSION_DETAIL,
  id: END_TO_REPORT_ID,
  status: 'open',
  endedAt: null,
  durationSec: null,
  messages: SESSION_DETAIL.messages.slice(0, 1),
};

const END_TO_REPORT_ENDED: SessionDetail = {
  ...SESSION_DETAIL,
  id: END_TO_REPORT_ID,
};

const READY_REPORT = {
  sessionId: SESSION_ID,
  status: 'ready' as const,
  summary: 'Bạn giao tiếp tự nhiên và giữ nhịp nói ổn định. **plain**',
  corrections: [
    {
      original: 'I <b>go</b> to Da Nang yesterday.',
      corrected: 'I went to Da Nang yesterday.',
      explanationVi: 'Dùng thì quá khứ đơn với từ chỉ thời gian yesterday.',
      type: 'grammar' as const,
    },
    {
      original: 'We made a big party on the beach.',
      corrected: 'We threw a big party on the beach.',
      explanationVi: 'Cụm từ tự nhiên hơn là throw a party.',
      type: 'wording' as const,
    },
    {
      original: 'think',
      corrected: 'think',
      explanationVi: 'Nghe gần giống "sink" (bồn rửa). Đọc đúng là /θɪŋk/.',
      type: 'pronunciation' as const,
    },
  ],
  vocabulary: [
    {
      phrase: 'breathtaking view',
      meaningVi: 'khung cảnh ngoạn mục',
      example: 'My Khe beach has a breathtaking view at sunrise.',
    },
  ],
  goodPhrases: [{ phrase: 'sounds like a plan', meaningVi: 'nghe hợp lý đấy' }],
  reviewItems: [
    {
      itemKey: '0123456789abcdef',
      kind: 'mistake' as const,
      group: 'grammar' as const,
      prompt: 'I <b>go</b> to Da Nang yesterday.',
      answer: 'I went to Da Nang yesterday.',
    },
    {
      itemKey: '1123456789abcdef',
      kind: 'mistake' as const,
      group: 'expression' as const,
      prompt: 'We made a big party on the beach.',
      answer: 'We threw a big party on the beach.',
    },
    {
      itemKey: '2123456789abcdef',
      kind: 'mistake' as const,
      group: 'pronunciation' as const,
      prompt: 'think',
      answer: 'think',
    },
  ],
  reviewTable: { pronunciation: 1, grammar: 1, vocabulary: 0, expression: 1 },
  pointsToPractise: 3,
  practiceMinutes: 6,
  practice: {
    listening: [
      {
        messageId: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0001',
        sentence: 'Where did you go yesterday?',
        question: 'What does the partner ask about?',
        options: ['Yesterday', 'Tomorrow', 'Next week'],
        correctIndex: 0,
        hintVi: 'Nghe từ chỉ thời gian.',
      },
      {
        messageId: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0003',
        sentence: 'What did you eat there?',
        question: 'What is the partner asking?',
        options: ['What you ate', 'Where you slept', 'Who you met'],
        correctIndex: 0,
        hintVi: 'Nghe động từ.',
      },
      {
        messageId: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0005',
        sentence: 'Was the beach crowded?',
        question: 'What is the partner asking about?',
        options: ['The weather', 'The beach', 'The food'],
        correctIndex: 1,
        hintVi: 'Nghe danh từ cuối.',
      },
    ],
    speakAgain: {
      situation: 'You are at a market and want to buy food for friends.',
      hintVi: 'Hãy nói bạn muốn mua gì.',
      targetPhrases: ['I went to Da Nang yesterday.', 'breathtaking view'],
      basedOn: 'corrections' as const,
    },
  },
  goalResults: [
    {
      goal: 'Ask for a refund',
      reached: true,
      evidence: 'I would like a refund, please.',
      evidenceMessageId: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0002',
    },
    { goal: 'Say what is wrong', reached: false, hintVi: 'Hãy nói rõ vấn đề lần sau.' },
  ],
  wordsPerMinute: 112.4,
  fillerCount: 3,
  avgTurnWords: 11.5,
  avgPronunciationScore: 84.2,
  createdAt: '2026-12-15T08:06:00.000Z',
};

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function setupReportMocks(
  page: Page,
  context: BrowserContext,
  options: { pendingCount?: number; report?: typeof READY_REPORT } = {},
) {
  let reportCalls = 0;
  const ttsCalls: Array<{ text?: string; voice?: string; speed?: string }> = [];
  const pendingCount = options.pendingCount ?? 0;

  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('https://images.unsplash.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/jpeg', body: PHOTO }),
  );
  await page.route('https://i.ytimg.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/jpeg', body: PHOTO }),
  );

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/api/auth/refresh') {
      const body: AuthResponse = { accessToken: 'token', user: LEARNER };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (
      pathname === `/api/sessions/${SESSION_ID}/report` ||
      pathname === `/api/sessions/${END_TO_REPORT_ID}/report`
    ) {
      reportCalls += 1;
      const body =
        pathname === `/api/sessions/${END_TO_REPORT_ID}/report`
          ? { ...READY_REPORT, sessionId: END_TO_REPORT_ID }
          : (options.report ?? READY_REPORT);
      return fulfillReport(route, reportCalls <= pendingCount, body);
    }
    if (pathname === '/api/speech/tts' && req.method() === 'POST') {
      ttsCalls.push(
        JSON.parse(req.postData() ?? '{}') as { text?: string; voice?: string; speed?: string },
      );
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'audio/wav' },
        body: Buffer.from('RIFF'),
      });
    }
    return fulfillStaticApi(route, pathname);
  });

  return { ttsCalls };
}

function fulfillReport(
  route: Parameters<Parameters<Page['route']>[1]>[0],
  isPending: boolean,
  readyBody: { sessionId: string },
) {
  if (isPending) {
    return route.fulfill({
      status: 202,
      headers: CORS,
      json: { sessionId: readyBody.sessionId, status: 'pending' },
    });
  }
  return route.fulfill({ status: 200, headers: CORS, json: readyBody });
}

function fulfillStaticApi(route: Parameters<Parameters<Page['route']>[1]>[0], pathname: string) {
  const staticResponses: Record<string, unknown> = {
    '/api/sessions': { items: [], page: 1, pageSize: 20, total: 0 } satisfies SessionPage,
    [`/api/sessions/${SESSION_ID}`]: SESSION_DETAIL,
    [`/api/sessions/${END_TO_REPORT_ID}`]: END_TO_REPORT_ENDED,
    [`/api/sessions/${SESSION_ID}/mistakes`]: { mistakes: [] },
    [`/api/sessions/${END_TO_REPORT_ID}/mistakes`]: { mistakes: [] },
    '/api/pronunciation/practice/categories': { items: [] },
    '/api/pronunciation/practice/pairs': { items: [] },
    '/api/users/me/pronunciation-progress': {
      today: { day: '2026-12-15', attempts: 0, average: null },
      groups: [],
    },
  };
  const body = staticResponses[pathname];
  if (body) return route.fulfill({ status: 200, headers: CORS, json: body });
  return route.fulfill({ status: 404, headers: CORS, json: { code: 'NOT_FOUND', message: 'no' } });
}

test('shows pending 202 state then transitions to full overview, filtered corrections, vocabulary TTS, and read-only transcript without socket', async ({
  page,
  context,
}) => {
  const { ttsCalls } = await setupReportMocks(page, context, { pendingCount: 1 });
  const sockets: string[] = [];
  page.on('websocket', (ws) => sockets.push(ws.url()));

  await page.goto(`/history/${SESSION_ID}`);

  // 202 pending state first, then auto-retry moves to 200 ready report
  await expect(page.getByText('Đang tạo báo cáo…')).toBeVisible();
  await expect(page.getByTestId('report-metrics')).toBeVisible({ timeout: 8000 });

  // Overview metrics + summary
  const metrics = page.getByTestId('report-metrics');
  await expect(metrics).toContainText('5 phút 42 giây');
  await expect(metrics).toContainText('4 lượt');
  await expect(metrics).toContainText('112 từ/phút');
  await expect(metrics).toContainText('3');
  await expect(metrics).toContainText('84/100');
  await expect(
    page.getByText('Bạn giao tiếp tự nhiên và giữ nhịp nói ổn định. **plain**'),
  ).toBeVisible();

  // Mistakes list: strikethrough original, green corrected, plain text (no <b>), filter pills
  const items = page.getByTestId('report-correction-item');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0).locator('del[data-testid="report-original"]')).toContainText(
    'I <b>go</b> to Da Nang yesterday.',
  );
  await expect(items.nth(0).locator('b')).toHaveCount(0);
  await expect(items.nth(0).getByTestId('report-corrected')).toHaveText(
    'I went to Da Nang yesterday.',
  );

  await page.getByRole('button', { name: /Ngữ pháp/ }).click();
  await expect(items).toHaveCount(1);
  await page.getByRole('button', { name: /Cách dùng từ/ }).click();
  await expect(items).toHaveCount(1);
  await expect(items.nth(0)).toContainText('We threw a big party on the beach.');
  await page.getByRole('button', { name: /Tất cả/ }).click();
  await expect(items).toHaveCount(3);

  // Vocabulary section + TTS playback with learner voice settings
  const vocabList = page.getByTestId('report-vocabulary-list');
  await expect(vocabList).toContainText('breathtaking view');
  await expect(vocabList).toContainText('khung cảnh ngoạn mục');
  await page.getByRole('button', { name: 'Nghe từ breathtaking view' }).click();
  await expect.poll(() => ttsCalls.length).toBe(1);
  expect(ttsCalls[0]).toEqual({ text: 'breathtaking view', voice: 'am_michael', speed: 'slow' });

  // Read-only transcript: stock photo, video card, uploaded photo label only, no composer, zero sockets
  const transcript = page.getByTestId('report-transcript-list');
  await expect(transcript).toContainText('Look at this place and video.');
  await expect(transcript).toContainText('Minh Anh');
  await expect(transcript).toContainText('Ordering street food');
  await expect(transcript.getByTestId('own-not-kept')).toHaveText(
    'Ảnh của bạn · không được lưu trên máy chủ',
  );
  await expect(page.getByLabel('Tin nhắn của bạn')).toHaveCount(0);
  expect(sockets).toEqual([]);
});

test('shows "Báo cáo đã sẵn sàng" toast on another screen when report:ready arrives and opens the report', async ({
  page,
  context,
}) => {
  await setupReportMocks(page, context);
  await page.routeWebSocket('**/socket.io/**', (ws) => {
    ws.send(
      '0{"sid":"ws1","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":1000000}',
    );
    ws.onMessage((message) => {
      if (typeof message === 'string' && message.startsWith('40/conversation')) {
        ws.send('40/conversation,{"sid":"ns1"}');
        ws.send(`42/conversation,${JSON.stringify(['report:ready', { sessionId: SESSION_ID }])}`);
      }
    });
  });

  await page.goto('/history');
  const toast = page.getByTestId('report-ready-toast');
  await expect(toast).toBeVisible();
  await expect(toast).toContainText('Báo cáo đã sẵn sàng');
  await toast.getByRole('link', { name: 'Xem báo cáo' }).click();
  await expect(page).toHaveURL(new RegExp(`/history/${SESSION_ID}$`));
  await expect(page.getByTestId('report-metrics')).toBeVisible();
});

test('a word said unclearly is not crossed out and opens its own pronunciation practice', async ({
  page,
  context,
}) => {
  await setupReportMocks(page, context);
  await page.goto(`/history/${SESSION_ID}`);
  await page.getByRole('button', { name: /^Phát âm/ }).click();

  const word = page.getByTestId('report-correction-item');
  await expect(word).toHaveCount(1);
  await expect(word).toContainText('Từ cần luyện');
  await expect(word).toContainText('Nghe gần giống "sink"');
  await expect(word.getByTestId('report-original')).toHaveCount(0);
  await word.getByRole('link', { name: 'Luyện phát âm từ này' }).click();
  await expect(page.getByTestId('custom-practice-input')).toHaveValue('think');
});

test('clicking "Luyện phát âm câu này" opens /pronunciation with the corrected sentence pre-filled', async ({
  page,
  context,
}) => {
  const { ttsCalls } = await setupReportMocks(page, context);
  await page.goto(`/history/${SESSION_ID}`);

  const link = page.getByTestId('practice-sentence-link').first();
  await expect(link).toHaveText('Luyện phát âm câu này');
  await link.click();

  await expect(page).toHaveURL(/\/pronunciation\?text=I\+went\+to\+Da\+Nang\+yesterday\./);
  const input = page.getByTestId('custom-practice-input');
  await expect(input).toHaveValue('I went to Da Nang yesterday.');

  await page
    .getByTestId('custom-sentence-practice')
    .getByRole('button', { name: 'Nghe mẫu' })
    .click();
  await expect.poll(() => ttsCalls.length).toBe(1);
  expect(ttsCalls[0]?.text).toBe('I went to Da Nang yesterday.');
});

test('FB-27: ending a conversation triggers mock report:ready toast and opens pending -> full report', async ({
  page,
  context,
}) => {
  await page.route('http://gateway.test/socket.io/**', async (route) => {
    const url = route.request().url().replace('http://gateway.test', MOCK_SOCKET);
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  let sessionReads = 0;
  const { ttsCalls } = await setupReportMocks(page, context, { pendingCount: 1 });
  await page.route(`**/api/sessions/${END_TO_REPORT_ID}`, (route) => {
    sessionReads += 1;
    return route.fulfill({
      status: 200,
      headers: CORS,
      json: sessionReads === 1 ? END_TO_REPORT_OPEN : END_TO_REPORT_ENDED,
    });
  });

  await page.goto(`/talk/${END_TO_REPORT_ID}`);
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();

  await page.getByRole('button', { name: 'Kết thúc' }).click();
  await page
    .getByRole('dialog', { name: 'Kết thúc cuộc trò chuyện?' })
    .getByRole('button', { name: 'Kết thúc' })
    .click();

  const toast = page.getByTestId('report-ready-toast');
  await expect(toast).toBeVisible({ timeout: 5000 });
  await expect(toast).toContainText('Báo cáo đã sẵn sàng');
  await toast.getByRole('link', { name: 'Xem báo cáo' }).click();

  await expect(page).toHaveURL(new RegExp(`/history/${END_TO_REPORT_ID}$`));
  await expect(page.getByText('Đang tạo báo cáo…')).toBeVisible();
  await expect(page.getByTestId('report-metrics')).toBeVisible({ timeout: 8000 });
  await expect(page.getByTestId('report-metrics')).toContainText('112 từ/phút');
  await expect(page.getByTestId('report-correction-item')).toHaveCount(3);
  await expect(page.getByTestId('report-vocabulary-list')).toContainText('breathtaking view');
  await expect(page.getByTestId('practice-sentence-link').first()).toHaveText(
    'Luyện phát âm câu này',
  );
  await page.getByRole('button', { name: 'Nghe từ breathtaking view' }).click();
  await expect.poll(() => ttsCalls.length).toBe(1);
});

const NO_GOALS_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b9101';
const UNAVAILABLE_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b9102';
const LAST_TRY_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b9103';
const OLD_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b9104';

test('shows the table, good phrases, listening, speak-again and goals of report v2 (US1, US3 to US5)', async ({
  page,
  context,
}) => {
  const { ttsCalls } = await setupReportMocks(page, context);
  await page.goto(`/history/${SESSION_ID}`);

  // The "to review" table: first on the page, counts of the four groups, points = their sum.
  await expect(page.getByTestId('report-stats')).toContainText('6 phút');
  await expect(page.getByTestId('report-stats')).toContainText('3');
  const table = page.getByTestId('report-review-table');
  await expect(table).toBeVisible();
  await expect(page.getByTestId('review-count-pronunciation')).toHaveText('1');
  await expect(page.getByTestId('review-count-grammar')).toHaveText('1');
  await expect(page.getByTestId('review-count-vocabulary')).toHaveText('0');
  await expect(page.getByTestId('review-count-expression')).toHaveText('1');
  await expect(table).toContainText('We threw a big party on the beach.');
  await expect(table.locator('b')).toHaveCount(0); // learner text stays plain text

  // Good phrases with a listen button that uses the learner's voice.
  await expect(page.getByTestId('report-good-phrases')).toContainText('sounds like a plan');
  await page.getByRole('button', { name: 'Nghe cụm sounds like a plan' }).click();
  await expect.poll(() => ttsCalls.length).toBe(1);
  expect(ttsCalls[0]?.text).toBe('sounds like a plan');

  // Listening: a wrong answer then a right one are checked at once, and the sentence shows after.
  const items = page.getByTestId('listening-item');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).not.toContainText('Where did you go yesterday?');
  await items.nth(0).getByRole('button', { name: 'Tomorrow' }).click();
  await expect(items.nth(0).getByTestId('listening-answer')).toContainText(
    'Chưa đúng. Đáp án đúng: Yesterday',
  );
  await expect(items.nth(0).getByTestId('listening-answer')).toContainText(
    'Where did you go yesterday?',
  );
  await items.nth(1).getByRole('button', { name: 'What you ate' }).click();
  await expect(items.nth(1).getByTestId('listening-answer')).toContainText('Chính xác!');
  await expect(page.getByTestId('listening-score')).toHaveText('Kết quả: 1/3');
  // An answer is final until "Làm lại bài nghe".
  await expect(items.nth(0).getByRole('button', { name: 'Yesterday' })).toBeDisabled();
  await page.getByRole('button', { name: 'Làm lại bài nghe' }).click();
  await expect(page.getByTestId('listening-answer')).toHaveCount(0);

  // Speak again: typing an answer only checks the target phrases; nothing is sent.
  const apiWrites: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/api/')) {
      apiWrites.push(request.url());
    }
  });
  const speak = page.getByTestId('report-speak-again');
  await expect(speak).toContainText('You are at a market');
  await speak.getByTestId('speak-again-input').fill('I went to Da Nang yesterday and loved it.');
  await speak.getByRole('button', { name: 'Kiểm tra' }).click();
  const results = speak.getByTestId('speak-again-result').locator('li');
  await expect(results.nth(0)).toHaveAttribute('data-used', 'true');
  await expect(results.nth(1)).toHaveAttribute('data-used', 'false');
  expect(apiWrites).toEqual([]);

  // Goals: reached with the learner's own sentence, not reached with a hint.
  const goals = page.getByTestId('report-goal');
  await expect(goals).toHaveCount(2);
  await expect(goals.nth(0)).toContainText('Đã đạt');
  await expect(goals.nth(0)).toContainText('I would like a refund, please.');
  await expect(goals.nth(1)).toContainText('Chưa đạt');
  await expect(goals.nth(1)).toContainText('Hãy nói rõ vấn đề lần sau.');
});

test('has no goals section and no exercises when the report has none (goalResults and practice null)', async ({
  page,
  context,
}) => {
  await setupReportMocks(page, context);
  await page.route(`**/api/sessions/${NO_GOALS_ID}/report`, (route) =>
    route.fulfill({
      status: 200,
      headers: CORS,
      json: { ...READY_REPORT, sessionId: NO_GOALS_ID, practice: null, goalResults: null },
    }),
  );
  await page.goto(`/history/${NO_GOALS_ID}`);
  await expect(page.getByTestId('report-review-table')).toBeVisible();
  await expect(page.getByTestId('report-recent-only-notice')).toHaveCount(0);
  await expect(page.getByTestId('report-goals')).toHaveCount(0);
  await expect(page.getByTestId('listening-item')).toHaveCount(0);
  await expect(page.getByTestId('report-speak-again')).toHaveCount(0);
  await expect(page.getByText('Luyện thêm')).toHaveCount(0);
});

test('shows "unavailable", presses "Thử lại", and gets the report once it is made (FR-018, FR-031)', async ({
  page,
  context,
}) => {
  await setupReportMocks(page, context);
  let stage: 'unavailable' | 'pending' | 'ready' = 'unavailable';
  let reads = 0;
  let retries = 0;
  await page.route(`**/api/sessions/${UNAVAILABLE_ID}/report/retry`, (route) => {
    retries += 1;
    stage = 'pending';
    return route.fulfill({
      status: 202,
      headers: CORS,
      json: { sessionId: UNAVAILABLE_ID, status: 'pending', retriesLeft: 2 },
    });
  });
  await page.route(`**/api/sessions/${UNAVAILABLE_ID}/report`, (route) => {
    if (stage === 'pending') {
      reads += 1;
      if (reads >= 2) stage = 'ready';
    }
    if (stage === 'ready') {
      return route.fulfill({
        status: 200,
        headers: CORS,
        json: { ...READY_REPORT, sessionId: UNAVAILABLE_ID },
      });
    }
    return route.fulfill({
      status: stage === 'pending' ? 202 : 200,
      headers: CORS,
      json:
        stage === 'pending'
          ? { sessionId: UNAVAILABLE_ID, status: 'pending' }
          : { sessionId: UNAVAILABLE_ID, status: 'unavailable', retriesLeft: 3 },
    });
  });

  await page.goto(`/history/${UNAVAILABLE_ID}`);
  await expect(page.getByTestId('report-unavailable')).toContainText('Chưa tạo được báo cáo');
  await expect(page.getByTestId('retries-left')).toHaveText('Còn 3 lần thử lại.');
  await page.getByTestId('report-retry').click();
  await expect(page.getByTestId('report-review-table')).toBeVisible({ timeout: 10_000 });
  expect(retries).toBe(1);
});

test('hides "Thử lại" when no tries are left', async ({ page, context }) => {
  await setupReportMocks(page, context);
  await page.route(`**/api/sessions/${LAST_TRY_ID}/report`, (route) =>
    route.fulfill({
      status: 200,
      headers: CORS,
      json: { sessionId: LAST_TRY_ID, status: 'unavailable', retriesLeft: 0 },
    }),
  );
  await page.goto(`/history/${LAST_TRY_ID}`);
  await expect(page.getByTestId('retries-left')).toHaveText('Đã hết lượt thử lại cho báo cáo này.');
  await expect(page.getByTestId('report-retry')).toHaveCount(0);
});

test('says the conversation has no report when it was made before reports existed', async ({
  page,
  context,
}) => {
  await setupReportMocks(page, context);
  await page.route(`**/api/sessions/${OLD_ID}/report`, (route) =>
    route.fulfill({
      status: 404,
      headers: CORS,
      json: { code: 'NOT_FOUND', message: 'No report for this conversation' },
    }),
  );
  await page.goto(`/history/${OLD_ID}`);
  await expect(page.getByTestId('report-none')).toHaveText('Cuộc trò chuyện này không có báo cáo.');
});

test('shows a Vietnamese notice when a long conversation only analysed the latest 60 turns (T076)', async ({
  page,
  context,
}) => {
  await setupReportMocks(page, context);
  await page.route(`**/api/sessions/${NO_GOALS_ID}/report`, (route) =>
    route.fulfill({
      status: 200,
      headers: CORS,
      json: { ...READY_REPORT, sessionId: NO_GOALS_ID, analysedRecentOnly: true },
    }),
  );
  await page.goto(`/history/${NO_GOALS_ID}`);
  await expect(page.getByTestId('report-recent-only-notice')).toHaveText(
    'Buổi này khá dài nên báo cáo chỉ phân tích 60 lượt gần nhất.',
  );
});

// T067 (feature 010): screenshots for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/report.spec.ts --workers=1 -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
// The report shown in the figures: the test fixture without its markup probes (`**plain**`, `<b>`).
const FIGURE_REPORT = {
  ...READY_REPORT,
  summary: 'Bạn giao tiếp tự nhiên và giữ nhịp nói ổn định.',
  corrections: READY_REPORT.corrections.map((item) => ({
    ...item,
    original: item.original.replace(/<\/?b>/g, ''),
  })),
  reviewItems: READY_REPORT.reviewItems.map((item) => ({
    ...item,
    prompt: item.prompt.replace(/<\/?b>/g, ''),
  })),
};
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;
const FIGURE_VIEWPORT = { width: 1280, height: 900 };

figure('figure: report summary and review table', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  await setupReportMocks(page, context, { report: FIGURE_REPORT });
  await page.goto(`/history/${SESSION_ID}`);
  await expect(page.getByTestId('report-review-table')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/010-report-review-table.png` });
});

figure('figure: report vocabulary and good phrases', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  await setupReportMocks(page, context, { report: FIGURE_REPORT });
  await page.goto(`/history/${SESSION_ID}`);
  await expect(page.getByTestId('report-good-phrases')).toBeVisible();
  await page.locator('#report-vocabulary-title').evaluate((el) => {
    const top = el.getBoundingClientRect().top + window.scrollY - 88;
    window.scrollTo({ top: Math.max(0, top) });
  });
  await page.screenshot({ path: `${FIGURES}/010-report-good-phrases.png` });
});

figure(
  'figure: report listening exercise after wrong and right answers',
  async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 1100 });
    await setupReportMocks(page, context, { report: FIGURE_REPORT });
    await page.goto(`/history/${SESSION_ID}`);
    const items = page.getByTestId('listening-item');
    await expect(items).toHaveCount(3);
    await items.nth(0).getByRole('button', { name: 'Tomorrow' }).click();
    await items.nth(1).getByRole('button', { name: 'What you ate' }).click();
    await expect(page.getByTestId('listening-score')).toHaveText('Kết quả: 1/3');
    const section = page.locator('section[aria-labelledby="report-listening-title"]');
    await section.evaluate((el) => {
      const top = el.getBoundingClientRect().top + window.scrollY - 88;
      window.scrollTo({ top: Math.max(0, top) });
    });
    await section.screenshot({ path: `${FIGURES}/010-report-listening.png` });
  },
);

figure('figure: report speak-again exercise after checking answer', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  await setupReportMocks(page, context, { report: FIGURE_REPORT });
  await page.goto(`/history/${SESSION_ID}`);
  const speak = page.getByTestId('report-speak-again');
  await speak.getByTestId('speak-again-input').fill('I went to Da Nang yesterday and loved it.');
  await speak.getByRole('button', { name: 'Kiểm tra' }).click();
  await expect(speak.getByTestId('speak-again-result')).toBeVisible();
  await speak.screenshot({ path: `${FIGURES}/010-report-speak-again.png` });
});

figure('figure: report goal evaluation results', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  await setupReportMocks(page, context, { report: FIGURE_REPORT });
  await page.goto(`/history/${SESSION_ID}`);
  await expect(page.getByTestId('report-goal')).toHaveCount(2);
  await page
    .locator('section[aria-labelledby="report-goals-title"]')
    .screenshot({ path: `${FIGURES}/010-report-goals.png` });
});

figure('figure: unavailable report card with retry button', async ({ page, context }) => {
  await page.setViewportSize(FIGURE_VIEWPORT);
  await setupReportMocks(page, context, { report: FIGURE_REPORT });
  await page.route(`**/api/sessions/${UNAVAILABLE_ID}/mistakes`, (route) =>
    route.fulfill({
      status: 200,
      headers: CORS,
      json: { sessionId: UNAVAILABLE_ID, mistakes: [] },
    }),
  );
  await page.route(`**/api/sessions/${UNAVAILABLE_ID}/report`, (route) =>
    route.fulfill({
      status: 200,
      headers: CORS,
      json: { sessionId: UNAVAILABLE_ID, status: 'unavailable', retriesLeft: 3 },
    }),
  );
  await page.goto(`/history/${UNAVAILABLE_ID}`);
  await expect(page.getByTestId('report-unavailable')).toBeVisible();
  await expect(page.getByTestId('report-retry')).toBeVisible();
  await expect(page.getByText('Buổi này chưa có lỗi nào được ghi lại.')).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/010-report-unavailable.png` });
});
