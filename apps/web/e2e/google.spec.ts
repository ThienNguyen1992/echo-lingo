import type { AuthResponse, Me } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// T062/T063 (User Story 6): the Google button and the page user-svc sends the browser back to.
// The gateway is mocked (playwright.config.ts); Google itself is tested in user-svc
// (google.e2e-spec.ts, with a mock OpenID provider).

const CORS = {
  'access-control-allow-origin': 'http://127.0.0.1:3100',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
};

const learner = (onboardingCompleted: boolean): Me => ({
  id: '3c2b1a09-8f7e-4d6c-9b5a-4a3b2c1d0e9f',
  email: 'lan@gmail.com',
  emailVerified: true,
  hasPassword: false,
  linkedProviders: ['google'],
  profile: {
    displayName: 'Lan Nguyen',
    cefrLevel: onboardingCompleted ? 'B1' : null,
    goals: onboardingCompleted ? ['travel'] : [],
    preferredVoice: 'af_heart',
    speechRate: 'normal',
    saveRecordings: true,
    correctionMode: 'balanced',
    memoryEnabled: false,
    nativeLanguage: 'vi',
    avatarUrl: null,
    onboardingCompleted,
  },
});

/** The `el_rt` cookie that user-svc set: the silent refresh succeeds for this learner. */
async function sessionFor(page: Page, user: Me): Promise<void> {
  await page.route('**/api/**', (route) => {
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: CORS });
    }
    if (new URL(route.request().url()).pathname === '/api/auth/refresh') {
      const body: AuthResponse = { accessToken: 'token', user };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
}

test('login and register offer Google, keeping where the visitor wanted to go', async ({
  page,
}) => {
  await page.goto('/login?returnTo=%2Ftalk');
  const google = page.getByRole('link', { name: 'Đăng nhập bằng Google' });
  await expect(google).toHaveAttribute(
    'href',
    'http://gateway.test/api/auth/google/start?returnTo=%2Ftalk',
  );
  await page.goto('/register');
  await expect(page.getByRole('link', { name: 'Đăng ký bằng Google' })).toHaveAttribute(
    'href',
    'http://gateway.test/api/auth/google/start',
  );
});

test('a new Google account goes on to onboarding', async ({ page }) => {
  await sessionFor(page, learner(false));
  await page.goto('/auth/callback?result=created&returnTo=%2Ftalk');
  await expect(page).toHaveURL(/\/onboarding$/);
});

test('a returning learner goes back to the page they wanted', async ({ page }) => {
  await sessionFor(page, learner(true));
  await page.goto('/auth/callback?result=signed_in&returnTo=%2Fhistory');
  await expect(page).toHaveURL(/\/history$/);
});

test('a first link explains what changed and offers a new password', async ({ page }) => {
  await sessionFor(page, learner(true));
  await page.goto('/auth/callback?result=linked');
  await expect(page.getByText('Đã liên kết Google với tài khoản lan@gmail.com.')).toBeVisible();
  await expect(page.getByText(/mật khẩu cũ đã bị tắt/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tạo mật khẩu mới' })).toHaveAttribute(
    'href',
    '/settings',
  );
  await page.getByRole('link', { name: 'Tiếp tục' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('a refused Google sign-in is explained in Vietnamese', async ({ page }) => {
  await page.goto('/auth/callback?error=GOOGLE_IDENTITY_CONFLICT');
  // (Next.js adds its own role=alert route announcer, so match the text.)
  await expect(page.getByText(/tài khoản Google khác/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Quay lại trang đăng nhập' })).toBeVisible();
});
