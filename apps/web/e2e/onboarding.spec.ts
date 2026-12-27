import type { AuthResponse, Me } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// T042 (User Story 3): a new learner picks a level and goals before anything else.
// The gateway is mocked (playwright.config.ts) and keeps the learner's profile in memory.

const CORS = {
  'access-control-allow-origin': 'http://127.0.0.1:3100',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST, PATCH',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};

function newLearner(): Me {
  return {
    id: '5c1d2a3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
    email: 'moi@example.com',
    emailVerified: false,
    hasPassword: true,
    linkedProviders: [],
    profile: {
      displayName: 'moi',
      cefrLevel: null,
      goals: [],
      preferredVoice: 'af_heart',
      speechRate: 'normal',
      saveRecordings: true,
      correctionMode: 'balanced',
      memoryEnabled: false,
      nativeLanguage: 'vi',
      avatarUrl: null,
      onboardingCompleted: false,
    },
  };
}

/** A fake gateway with one learner; returns the PATCH bodies it received. */
async function mockGateway(page: Page): Promise<object[]> {
  let me = newLearner();
  let signedIn = false;
  const patches: object[] = [];
  const auth = (): AuthResponse => ({ accessToken: 'token-onb-false', user: me });

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/api/auth/register') {
      signedIn = true;
      return route.fulfill({ status: 201, headers: CORS, json: auth() });
    }
    if (pathname === '/api/auth/refresh') {
      return signedIn
        ? route.fulfill({ status: 200, headers: CORS, json: auth() })
        : route.fulfill({
            status: 401,
            headers: CORS,
            json: { code: 'SESSION_EXPIRED', message: 'x', requestId: 'e2e-00000002' },
          });
    }
    if (pathname === '/api/users/me' && req.method() === 'PATCH') {
      const body = req.postDataJSON() as {
        cefrLevel: Me['profile']['cefrLevel'];
        goals: Me['profile']['goals'];
      };
      patches.push(body);
      me = { ...me, profile: { ...me.profile, ...body, onboardingCompleted: true } };
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'x-access-token': 'token-onb-true' },
        json: me,
      });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  return patches;
}

async function register(page: Page): Promise<void> {
  await page.goto('/register');
  await page.getByLabel('Email').fill('moi@example.com');
  await page.getByLabel('Mật khẩu').fill('password-123');
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

test('register → onboarding → choose B1 + travel → dashboard', async ({ page }) => {
  const patches = await mockGateway(page);
  await register(page);

  // A2 is suggested, nothing is chosen yet, so the button waits.
  const a2 = page.getByRole('radio', { name: /^A2/ });
  await expect(page.locator('label', { has: a2 }).getByText('Gợi ý')).toBeVisible();
  await expect(a2).not.toBeChecked();
  const confirm = page.getByRole('button', { name: 'Bắt đầu luyện nói' });
  await expect(confirm).toBeDisabled();

  await page.getByRole('radio', { name: /^B1/ }).check();
  await expect(confirm).toBeDisabled(); // a goal is needed too
  await page.getByRole('checkbox', { name: 'Du lịch' }).check();
  await expect(confirm).toBeEnabled();
  await confirm.click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible();
  expect(patches).toEqual([{ cefrLevel: 'B1', goals: ['travel'] }]);
});

test('leaving onboarding half-way brings the learner back to it', async ({ page }) => {
  await mockGateway(page);
  await register(page);
  await page.getByRole('radio', { name: /^C1/ }).check();

  // Another screen, or a reload: still not onboarded → back to /onboarding.
  await page.goto('/talk');
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.reload();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole('button', { name: 'Bắt đầu luyện nói' })).toBeDisabled();
});

test('onboarding shows 6 level pictures and 6 goal pictures that all load cleanly', async ({
  page,
}) => {
  await mockGateway(page);
  await register(page);

  const levels = page.getByRole('group', { name: /Trình độ tiếng Anh/ }).locator('img');
  const goals = page.getByRole('group', { name: /Bạn học để làm gì/ }).locator('img');
  await expect(levels).toHaveCount(6);
  await expect(goals).toHaveCount(6);

  for (const group of [levels, goals]) {
    for (let i = 0; i < 6; i++) {
      const img = group.nth(i);
      await img.scrollIntoViewIfNeeded();
      await expect
        .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
        .toBeGreaterThan(0);
    }
  }

  await page.setViewportSize({ width: 375, height: 812 });
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(375);
});
