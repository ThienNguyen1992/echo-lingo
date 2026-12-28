import type { AuthResponse, Me, MemoryItem } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page, Request } from '@playwright/test';

// T026 (feature 016, US2): the question on the talk page, the page "AI nhớ gì về bạn" and its switch.
// The gateway is mocked and keeps the profile and the memories, like the services would.

const ORIGIN = 'http://127.0.0.1:3100';
const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};

const learner = (memoryEnabled: boolean | null): Me => ({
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
    memoryEnabled,
    nativeLanguage: 'vi',
    avatarUrl: null,
    onboardingCompleted: true,
  },
});

const memory = (n: number, text: string, source: string): MemoryItem => ({
  id: `0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b900${n}`,
  kind: 'interest',
  text,
  source,
  sessionId: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b9014',
  lastSeenAt: `2026-12-2${n}T05:00:00.000Z`,
});
const CAT = memory(2, 'Has a cat called Miu', 'My cat Miu sleep all day.');
const NURSE = memory(1, 'Studies nursing', 'I am study nursing.');

const SAVE = 'PATCH /api/users/me';
const LIST = 'GET /api/memories';
const DELETE = 'DELETE /api/memories/:id';

interface Gateway {
  me: Me;
  memories: MemoryItem[];
  /** The one call that answers 503 instead of working. */
  failing?: typeof SAVE | typeof LIST | typeof DELETE;
  /** Every choice sent, in the order it arrived. */
  choices: unknown[];
  /** Holds the answer of `GET /memories` back until it resolves. */
  hold?: Promise<void>;
}

/** What each call does and answers with; no body means 204. */
function handlersOf(gateway: Gateway): Record<string, (req: Request) => unknown> {
  const auth = () => ({ accessToken: 'token', user: gateway.me }) satisfies AuthResponse;
  return {
    'POST /api/auth/login': auth,
    'POST /api/auth/refresh': auth,
    'POST /api/auth/logout': () => undefined,
    [SAVE]: (req) => {
      const profile = { ...gateway.me.profile, ...(req.postDataJSON() as object) };
      return (gateway.me = { ...gateway.me, profile });
    },
    [LIST]: () => ({ memories: gateway.memories }),
    [DELETE]: (req) => {
      gateway.memories = gateway.memories.filter((m) => !req.url().endsWith(m.id));
    },
  };
}

async function setup(
  page: Page,
  context: BrowserContext,
  memoryEnabled: boolean | null,
  memories: MemoryItem[] = [],
): Promise<Gateway> {
  const gateway: Gateway = { me: learner(memoryEnabled), memories, choices: [] };
  const handlers = handlersOf(gateway);
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const path = new URL(req.url()).pathname.replace(/\/memories\/.*/, '/memories/:id');
    const call = `${req.method()} ${path}`;
    if (call === SAVE) gateway.choices.push(req.postDataJSON());
    if (call === LIST) await gateway.hold;
    const handler = handlers[call];
    if (!handler || gateway.failing === call) {
      const json = { code: 'UPSTREAM_UNAVAILABLE', message: 'server text', requestId: 'r-1' };
      return route.fulfill({ status: 503, headers: CORS, json });
    }
    const json = handler(req);
    return route.fulfill(
      json ? { status: 200, headers: CORS, json } : { status: 204, headers: CORS },
    );
  });
  return gateway;
}

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

const question = (page: Page) =>
  page.getByRole('region', { name: 'Cho bạn AI nhớ điều bạn kể nhé?' });
const rows = (page: Page) =>
  page.getByRole('list', { name: 'Những điều AI nhớ' }).getByRole('listitem');

test.describe('the question before the first talk (FR-015)', () => {
  test('is asked once: leaving without a choice keeps memory off', async ({ page, context }) => {
    const gateway = await setup(page, context, null);
    await page.goto('/talk');
    await expect(question(page)).toContainText('AI nhớ gì về bạn');
    // It never blocks the start.
    await expect(page.getByRole('button', { name: 'Bắt đầu' }).first()).toBeEnabled();
    await expect.poll(() => gateway.me.profile.memoryEnabled).toBe(false);
    await expect(question(page)).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Trò chuyện tự do' })).toBeVisible();
    await expect(question(page)).toHaveCount(0);
  });

  test('"Để sau" closes it and memory stays off', async ({ page, context }) => {
    const gateway = await setup(page, context, null);
    await page.goto('/talk');
    await question(page).getByRole('button', { name: 'Để sau' }).click();
    await expect(question(page)).toHaveCount(0);
    await expect.poll(() => gateway.choices).toEqual([{ memoryEnabled: false }]);
  });

  test('"Bật" with the keyboard turns it on, after the "off" of showing it', async ({
    page,
    context,
  }) => {
    const gateway = await setup(page, context, null);
    await page.goto('/talk');
    await question(page).getByRole('button', { name: 'Bật' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Đã bật ghi nhớ.')).toBeVisible();
    expect(gateway.choices).toEqual([{ memoryEnabled: false }, { memoryEnabled: true }]);
  });

  test('says so when "Bật" could not be saved, and lets the learner try again', async ({
    page,
    context,
  }) => {
    const gateway = await setup(page, context, null);
    gateway.failing = SAVE;
    await page.goto('/talk');
    await question(page).getByRole('button', { name: 'Bật' }).click();
    await expect(question(page).getByRole('alert')).toHaveText('Chưa lưu được. Bạn thử lại nhé.');
    gateway.failing = undefined;
    await question(page).getByRole('button', { name: 'Bật' }).click();
    await expect(page.getByText('Đã bật ghi nhớ.')).toBeVisible();
    expect(gateway.me.profile.memoryEnabled).toBe(true);
  });

  test('is not shown to a learner who has already chosen', async ({ page, context }) => {
    const gateway = await setup(page, context, true);
    await page.goto('/talk');
    await expect(page.getByRole('heading', { name: 'Trò chuyện tự do' })).toBeVisible();
    await expect(question(page)).toHaveCount(0);
    expect(gateway.choices).toEqual([]);
  });
});

test.describe('"AI nhớ gì về bạn" (FR-013, FR-014)', () => {
  test('opens from Settings and lists each memory with its date and sentence', async ({
    page,
    context,
  }) => {
    await setup(page, context, true, [CAT, NURSE]);
    await page.goto('/settings');
    await page.getByRole('link', { name: 'Xem trí nhớ của AI' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('AI nhớ gì về bạn');
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).first()).toContainText('Has a cat called Miu');
    await expect(rows(page).first()).toContainText('My cat Miu sleep all day.');
    await expect(rows(page).first()).toContainText('22/12/26');
  });

  test('deletes one after a confirmation, with the keyboard only', async ({ page, context }) => {
    const gateway = await setup(page, context, true, [CAT, NURSE]);
    await page.goto('/settings/memories');
    const remove = page.getByRole('button', { name: 'Xoá: Has a cat called Miu' });
    await remove.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Xoá điều này khỏi trí nhớ?' });
    await expect(dialog).toContainText('Has a cat called Miu');
    // The safe choice has the focus; Escape also keeps the memory.
    await expect(dialog.getByRole('button', { name: 'Giữ lại' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(rows(page)).toHaveCount(2);

    await remove.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByText('Đã xoá khỏi trí nhớ.')).toBeFocused();
    expect(gateway.memories).toEqual([NURSE]);
  });

  test('keeps a memory that could not be deleted and says so', async ({ page, context }) => {
    const gateway = await setup(page, context, true, [CAT]);
    gateway.failing = DELETE;
    await page.goto('/settings/memories');
    await page.getByRole('button', { name: 'Xoá: Has a cat called Miu' }).click();
    await page.getByRole('button', { name: 'Xoá khỏi trí nhớ' }).click();
    await expect(page.getByText('Chưa xoá được. Bạn thử lại nhé.')).toBeVisible();
    await expect(rows(page)).toHaveCount(1);
  });

  test('explains the empty list', async ({ page, context }) => {
    await setup(page, context, false);
    await page.goto('/settings/memories');
    await expect(page.getByRole('heading', { name: 'AI chưa nhớ điều gì về bạn' })).toBeVisible();
  });

  test('a failed load is an error with a retry, never an empty list', async ({ page, context }) => {
    const gateway = await setup(page, context, true, [CAT]);
    gateway.failing = LIST;
    await page.goto('/settings/memories');
    await expect(page.getByText('Chưa tải được trí nhớ lúc này.')).toBeVisible();
    await expect(page.getByText('AI chưa nhớ điều gì về bạn')).toHaveCount(0);
    gateway.failing = undefined;
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await expect(rows(page)).toHaveCount(1);
  });

  test('the switch turns memory off and on and leaves the list alone', async ({
    page,
    context,
  }) => {
    const gateway = await setup(page, context, true, [CAT]);
    await page.goto('/settings/memories');
    const memorySwitch = page.getByRole('switch', { name: 'Cho bạn AI ghi nhớ điều bạn kể' });
    await expect(memorySwitch).toBeChecked();
    await memorySwitch.press('Space');
    await expect(page.getByText('Đã lưu.')).toBeVisible();
    await expect(memorySwitch).not.toBeChecked();
    await expect(rows(page)).toHaveCount(1);

    gateway.failing = SAVE;
    await memorySwitch.press('Space');
    await expect(page.getByText('Chưa lưu được. Bạn thử lại nhé.')).toBeVisible();
    await expect(memorySwitch).not.toBeChecked();
    expect(gateway.choices).toEqual([{ memoryEnabled: false }, { memoryEnabled: true }]);
  });

  test('the next learner on this tab never sees the list of the last one', async ({
    page,
    context,
  }) => {
    const gateway = await setup(page, context, true, [CAT]);
    await page.goto('/settings');
    await page.getByRole('link', { name: 'Xem trí nhớ của AI' }).click();
    await expect(rows(page)).toHaveCount(1);
    await page.getByRole('link', { name: 'Về Cài đặt' }).click();
    await page.getByRole('banner').getByRole('button', { name: 'Đăng xuất' }).click();

    gateway.me = { ...learner(true), id: '11111111-4e5f-4a6b-9c7d-8e9f0a1b2c3d' };
    let release = () => {};
    gateway.hold = new Promise((resolve) => (release = resolve));
    await page.getByLabel('Email').fill('minh@example.com');
    await page.getByLabel('Mật khẩu').fill('password-123');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.getByRole('link', { name: 'Cài đặt' }).click();
    await page.getByRole('link', { name: 'Xem trí nhớ của AI' }).click();
    await expect(page.getByText('Đang tải trí nhớ…')).toBeVisible();
    await expect(page.getByText('Has a cat called Miu')).toHaveCount(0);
    release();
  });
});

// T040 (feature 016): screenshots for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/memory e2e/corrections.spec.ts --workers=1 -g "figure"
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure('figure: the question before the first talk', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await setup(page, context, null);
  await page.goto('/talk');
  await expect(question(page)).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/016-question.png` });
});

figure('figure: what the partner remembers', async ({ page, context }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await setup(page, context, true, [CAT, NURSE]);
  await page.goto('/settings/memories');
  await expect(rows(page)).toHaveCount(2);
  await page.screenshot({ path: `${FIGURES}/016-memories.png` });
});
