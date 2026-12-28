import type { AuthResponse } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// T040: learner screens need a session; visitors go to /login and come back after signing in.
// The gateway is mocked (playwright.config.ts): no backend runs.

const SIGNED_IN: AuthResponse = {
  accessToken: 'test-access-token',
  user: {
    id: '0b6f3c7e-6a3e-4f43-9d5c-2d1f4b8a9c10',
    email: 'an@example.com',
    emailVerified: false,
    hasPassword: true,
    linkedProviders: [],
    profile: {
      displayName: 'An',
      cefrLevel: 'B1',
      goals: ['everyday_conversation'],
      preferredVoice: 'af_heart',
      speechRate: 'normal',
      saveRecordings: true,
      correctionMode: 'balanced',
      memoryEnabled: false,
      nativeLanguage: 'vi',
      avatarUrl: null,
      onboardingCompleted: true,
    },
  },
};

/** What the gateway's CORS settings answer to the web origin, with cookies (credentials). */
const CORS = {
  'access-control-allow-origin': 'http://127.0.0.1:3100',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
};

async function mockAuth(page: Page, { session }: { session: boolean }): Promise<void> {
  const answer = (status: number, json: object) => ({ status, headers: CORS, json });
  const signedIn = answer(200, SIGNED_IN);
  const signedOut = answer(401, {
    code: 'SESSION_EXPIRED',
    message: 'Session expired',
    requestId: 'e2e-00000001',
  });
  await page.route('**/api/auth/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers: CORS });
    if (pathname.endsWith('/login')) return route.fulfill(signedIn);
    return route.fulfill(session ? signedIn : signedOut);
  });
}

test('a visitor opening a learner screen is sent to /login, then back after signing in', async ({
  page,
}) => {
  await mockAuth(page, { session: false });
  await page.goto('/talk?topic=1');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Ftalk%3Ftopic%3D1$/);

  await page.getByLabel('Email').fill('an@example.com');
  await page.getByLabel('Mật khẩu').fill('password-123');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();

  await expect(page).toHaveURL(/\/talk\?topic=1$/);
  await expect(page.getByRole('heading', { name: 'Luyện nói' })).toBeVisible();
});

test('a stale session hint is caught on the page and cleared', async ({ page, context }) => {
  await mockAuth(page, { session: false });
  await context.addCookies([{ name: 'el_session', value: '1', url: 'http://127.0.0.1:3100' }]);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fdashboard$/);
  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === 'el_session')).toBeUndefined();
});

test('public pages stay open to visitors', async ({ page }) => {
  await mockAuth(page, { session: false });
  for (const path of ['/', '/register', '/status']) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`${path === '/' ? '/$' : path}`));
  }
});

test('reduced motion shows all 3 home conversation lines at once, and auth screens show one greeting parrot', async ({
  page,
}) => {
  await mockAuth(page, { session: false });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');

  const preview = page.getByTestId('conversation-preview');
  const lines = [
    'How do you usually prepare before an exam?',
    'I review my notes and practise speaking aloud.',
    'Great habit! Which subject is your favourite?',
  ];
  for (const line of lines) {
    const item = preview.getByText(line, { exact: true });
    await expect(item).toBeVisible();
    const state = await item.evaluate((el) => {
      const style = getComputedStyle(el);
      return { opacity: style.opacity, animationName: style.animationName };
    });
    expect(state).toEqual({ opacity: '1', animationName: 'none' });
  }
  await expect(page.locator('[data-mood="hello"]')).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/login');
  await expect(page.locator('[data-mood="hello"]:visible')).toHaveCount(1);

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('[data-mood="hello"]:visible')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  await page.goto('/register');
  await expect(page.locator('[data-mood="hello"]:visible')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
