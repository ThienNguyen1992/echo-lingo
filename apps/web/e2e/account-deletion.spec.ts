import type { AuthResponse, Me } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

// T013 (feature 015, US1 + US2): delete the account from Settings. The gateway is mocked and keeps
// the account in memory, like user-svc would.

const ORIGIN = 'http://127.0.0.1:3100';
const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST, DELETE',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};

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
    preferredVoice: 'af_heart',
    speechRate: 'normal',
    saveRecordings: true,
    correctionMode: 'balanced',
    memoryEnabled: false,
    nativeLanguage: 'vi',
    avatarUrl: null,
    onboardingCompleted: true,
  },
};

const ERROR_BODY = (code: string, message: string) => ({
  code,
  message,
  requestId: 'req-00000001',
});

const UNAUTHENTICATED = ERROR_BODY('UNAUTHENTICATED', 'Sign in to continue');

function deleteResponse(answer: { status: number; code?: string }) {
  if (answer.status === 204) return { status: 204, headers: CORS };
  return {
    status: answer.status,
    headers: CORS,
    json: ERROR_BODY(answer.code ?? 'INTERNAL', 'refused'),
  };
}

interface Gateway {
  deletes: object[];
  logouts: number;
}

/** A signed-in learner; `reply` decides what DELETE /api/users/me answers (default 204). */
async function signedInLearner(
  page: Page,
  context: BrowserContext,
  options: {
    me?: Me;
    reply?: (body: object, attempt: number) => { status: number; code?: string };
  } = {},
): Promise<Gateway> {
  const me = options.me ?? LEARNER;
  const seen: Gateway = { deletes: [], logouts: 0 };
  let deleted = false;
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/api/auth/refresh') {
      if (deleted) return route.fulfill({ status: 401, headers: CORS, json: UNAUTHENTICATED });
      const body: AuthResponse = { accessToken: 'token', user: me };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (pathname === '/api/auth/logout') {
      seen.logouts += 1;
      return route.fulfill({ status: 204, headers: CORS });
    }
    if (pathname === '/api/users/me' && req.method() === 'DELETE') {
      const body = req.postDataJSON() as object;
      seen.deletes.push(body);
      const answer = options.reply?.(body, seen.deletes.length) ?? { status: 204 };
      deleted ||= answer.status === 204;
      return route.fulfill(deleteResponse(answer));
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  return seen;
}

test('a wrong password changes nothing; the right one deletes and leads to the login page', async ({
  page,
  context,
}) => {
  const gateway = await signedInLearner(page, context, {
    reply: (body) =>
      (body as { password: string }).password === 'dung-mat-khau-1'
        ? { status: 204 }
        : { status: 403, code: 'ACCOUNT_CONFIRMATION_INVALID' },
  });
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Xoá tài khoản' })).toBeVisible();
  // Nothing is asked or sent until the learner opens the confirmation.
  await expect(page.getByLabel('Nhập mật khẩu để xác nhận')).toHaveCount(0);

  await page.getByRole('button', { name: 'Xoá tài khoản của tôi' }).click();
  const confirm = page.getByRole('button', { name: 'Xoá vĩnh viễn' });
  await expect(confirm).toBeDisabled();

  await page.getByLabel('Nhập mật khẩu để xác nhận').fill('sai-mat-khau');
  await confirm.click();
  await expect(page.locator('form [role="alert"]')).toHaveText('Mật khẩu chưa đúng.');
  await expect(page).toHaveURL(/\/settings$/);
  expect(gateway.deletes).toEqual([{ password: 'sai-mat-khau' }]);

  await page.getByLabel('Nhập mật khẩu để xác nhận').fill('dung-mat-khau-1');
  await confirm.click();
  await expect(page).toHaveURL(/\/login\?deleted=1$/);
  await expect(page.getByText('Tài khoản của bạn đã được xoá.')).toBeVisible();
  expect(gateway.deletes).toEqual([{ password: 'sai-mat-khau' }, { password: 'dung-mat-khau-1' }]);

  // The learner is signed out: a protected page sends them back to the login page.
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/login/);
});

test('cancelling sends nothing and keeps the learner signed in', async ({ page, context }) => {
  const gateway = await signedInLearner(page, context);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Xoá tài khoản của tôi' }).click();
  await page.getByLabel('Nhập mật khẩu để xác nhận').fill('mat-khau-bat-ky');
  await page.getByRole('button', { name: 'Huỷ' }).click();

  await expect(page.getByLabel('Nhập mật khẩu để xác nhận')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Xoá tài khoản của tôi' })).toBeVisible();
  expect(gateway.deletes).toEqual([]);
});

test('a Google-only account confirms with its own e-mail', async ({ page, context }) => {
  const googleOnly: Me = { ...LEARNER, hasPassword: false, linkedProviders: ['google'] };
  const gateway = await signedInLearner(page, context, {
    me: googleOnly,
    reply: (body) =>
      (body as { confirmEmail: string }).confirmEmail === 'lan@example.com'
        ? { status: 204 }
        : { status: 403, code: 'ACCOUNT_CONFIRMATION_INVALID' },
  });
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Xoá tài khoản của tôi' }).click();
  await expect(page.getByLabel('Nhập mật khẩu để xác nhận')).toHaveCount(0);
  await expect(page.getByText('Tài khoản này đăng nhập bằng Google')).toBeVisible();

  const field = page.getByLabel('Nhập email của tài khoản để xác nhận');
  await field.fill('nguoi-khac@example.com');
  await page.getByRole('button', { name: 'Xoá vĩnh viễn' }).click();
  await expect(page.locator('form [role="alert"]')).toHaveText('Email chưa khớp với tài khoản.');

  await field.fill('  lan@example.com ');
  await page.getByRole('button', { name: 'Xoá vĩnh viễn' }).click();
  await expect(page).toHaveURL(/\/login\?deleted=1$/);
  expect(gateway.deletes).toEqual([
    { confirmEmail: 'nguoi-khac@example.com' },
    { confirmEmail: 'lan@example.com' },
  ]);
});

test('too many tries and an unreachable server each get their own message', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context, {
    reply: (_body, attempt) =>
      attempt === 1 ? { status: 429, code: 'RATE_LIMITED' } : { status: 500 },
  });
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Xoá tài khoản của tôi' }).click();
  await page.getByLabel('Nhập mật khẩu để xác nhận').fill('mat-khau-bat-ky');
  await page.getByRole('button', { name: 'Xoá vĩnh viễn' }).click();
  await expect(page.locator('form [role="alert"]')).toContainText('Bạn thử quá nhiều lần');

  await page.getByRole('button', { name: 'Xoá vĩnh viễn' }).click();
  await expect(page.locator('form [role="alert"]')).toHaveText(
    'Chưa xoá được tài khoản. Vui lòng thử lại.',
  );
  await expect(page).toHaveURL(/\/settings$/);
});

// T016: screenshots for the report. Skipped unless CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/account-deletion.spec.ts -g figures   (from apps/web)
test.describe('figures', () => {
  test.skip(!process.env.CAPTURE_FIGURES, 'set CAPTURE_FIGURES=1 to write the screenshots');
  test.use({ viewport: { width: 1100, height: 760 } });

  test('delete section and the login notice', async ({ page, context }) => {
    await signedInLearner(page, context);
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Xoá tài khoản của tôi' }).click();
    await page.getByLabel('Nhập mật khẩu để xác nhận').fill('mat-khau-bat-ky');
    await page.locator('#delete-account').scrollIntoViewIfNeeded();
    await page.locator('section[aria-labelledby="delete-account"]').screenshot({
      path: '../../docs/report/figures/015-delete-account-confirm.png',
    });
    await page.getByRole('button', { name: 'Xoá vĩnh viễn' }).click();
    await expect(page).toHaveURL(/\/login\?deleted=1$/);
    await expect(page.getByText('Tài khoản của bạn đã được xoá.')).toBeVisible();
    await page.screenshot({ path: '../../docs/report/figures/015-login-after-delete.png' });
  });
});
