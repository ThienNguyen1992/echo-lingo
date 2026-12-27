import type { SessionPage } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { CORS, LIBRARY, mockTopics, topicSession } from './support/topic-fixtures';

// Section 9 of the assignment: the app works on a phone, a tablet and a computer. Every page fits its
// screen: nothing makes it scroll sideways, and nothing the learner needs is cut off.

const SIZES = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'computer', width: 1280, height: 800 },
];

// The list opens on the learner's own level (B1).
const [TOPIC] = LIBRARY.filter(({ level }) => level === 'B1') as [(typeof LIBRARY)[number]];
const ROOM = topicSession(TOPIC);
/** The longest row of the history: a topic, its words, the time, the turns and the state. */
const ENDED: SessionPage['items'][number] = {
  id: ROOM.id,
  mode: ROOM.mode,
  status: 'ended',
  cefrLevel: 'B1',
  startedAt: '2026-12-15T08:00:00.000Z',
  endedAt: '2026-12-15T08:12:42.000Z',
  durationSec: 762,
  turnCount: 14,
  topicTitle: 'Returning a broken phone to the shop',
  topicKind: 'own',
  targetWords: { used: 5, total: 10 },
  imageTheme: null,
};

const DAY = { minutes: 15.5, sessions: 2, wpmAvg: 118, pronunciationAvg: 86 };
const PROGRESS = {
  days: 7,
  streak: 4,
  totalMinutes: 108.5,
  totalSessions: 14,
  wpmAvg: 118,
  pronunciationAvg: 86,
  series: Array.from({ length: 7 }, (_, i) => ({
    ...DAY,
    day: `2026-12-${String(i + 1).padStart(2, '0')}`,
    pronunciationAttempts: 3,
  })),
};

/** Each page, and what proves that its content is on the screen. */
const PAGES: { path: string; ready: (page: Page) => ReturnType<Page['locator']> }[] = [
  { path: '/dashboard', ready: (page) => page.getByRole('table') },
  { path: '/history', ready: (page) => page.getByText('Đã kết thúc') },
  { path: '/topics', ready: (page) => page.getByText(TOPIC.title) },
  {
    path: `/topics/${TOPIC.id}`,
    ready: (page) => page.getByRole('heading', { name: TOPIC.title }),
  },
  { path: '/topics/new', ready: (page) => page.getByLabel('Bạn muốn luyện tình huống gì?') },
  { path: '/talk', ready: (page) => page.getByRole('heading', { level: 1 }) },
  { path: `/talk/${ROOM.id}`, ready: (page) => page.getByLabel('Tin nhắn của bạn') },
  { path: '/settings', ready: (page) => page.getByRole('heading', { level: 1 }) },
];

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

for (const { name, width, height } of SIZES) {
  test(`every page fits a ${name} (${width} px)`, async ({ page, context }) => {
    await page.setViewportSize({ width, height });
    await mockTopics(page, context, { session: ROOM });
    await page.route('**/api/users/me/progress**', (route) =>
      route.fulfill({ status: 200, headers: CORS, json: PROGRESS }),
    );
    await page.route(/\/api\/sessions\?/, (route) =>
      route.fulfill({
        status: 200,
        headers: CORS,
        json: { items: [ENDED], page: 1, pageSize: 20, total: 1 },
      }),
    );

    for (const { path, ready } of PAGES) {
      await page.goto(path);
      await expect(ready(page).first(), path).toBeAttached();
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth, `${path} scrolls sideways`).toBeLessThanOrEqual(width);
      if (path === '/history')
        await expect(page.getByText('Đã kết thúc')).toBeInViewport({ ratio: 1 });
      if (path.startsWith('/talk/')) {
        const box = await page.getByLabel('Tin nhắn của bạn').boundingBox();
        expect(box?.width, 'the text box is too narrow to type in').toBeGreaterThan(250);
      }
    }
  });
}
