import type { AuthResponse, Me } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

// T049 (User Story 4): change settings → reload → values kept. The gateway is mocked and keeps the
// profile in memory, like user-svc would.

const CORS = {
  'access-control-allow-origin': 'http://127.0.0.1:3100',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST, PATCH',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};

const LEARNER: Me = {
  id: '7a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d',
  email: 'lan@example.com',
  emailVerified: false,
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

interface Gateway {
  patches: object[];
  passwords: object[];
}

/** A signed-in, onboarded learner (session hint cookie + a refresh that succeeds). */
async function signedInLearner(page: Page, context: BrowserContext): Promise<Gateway> {
  let me: Me = structuredClone(LEARNER);
  const seen: Gateway = { patches: [], passwords: [] };
  await context.addCookies([{ name: 'el_session', value: '1', url: 'http://127.0.0.1:3100' }]);
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/api/auth/refresh') {
      const body: AuthResponse = { accessToken: 'token', user: me };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (pathname === '/api/users/me' && req.method() === 'PATCH') {
      const changes = req.postDataJSON() as Partial<Me['profile']>;
      seen.patches.push(changes);
      me = { ...me, profile: { ...me.profile, ...changes } };
      return route.fulfill({ status: 200, headers: CORS, json: me });
    }
    if (pathname === '/api/users/me/password') {
      seen.passwords.push(req.postDataJSON() as object);
      return route.fulfill({ status: 204, headers: CORS });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  return seen;
}

test('change every preference → reload → the values are kept', async ({ page, context }) => {
  const gateway = await signedInLearner(page, context);
  await page.goto('/settings');

  await page.getByLabel('Tên hiển thị').fill('Lan Anh');
  await page.getByRole('radio', { name: /^C1/ }).check();
  await page.getByRole('checkbox', { name: 'IELTS Speaking' }).check();
  await page.getByRole('radio', { name: /Michael/ }).check();
  await page.getByRole('radio', { name: /Chậm/ }).check();
  await page.getByRole('checkbox', { name: /Lưu bản ghi giọng nói/ }).uncheck();
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã lưu.')).toBeVisible();
  // The header shows the new name at once.
  await expect(page.getByRole('banner').getByText('Lan Anh')).toBeVisible();

  expect(gateway.patches).toEqual([
    {
      displayName: 'Lan Anh',
      cefrLevel: 'C1',
      goals: ['travel', 'ielts_speaking'],
      preferredVoice: 'am_michael',
      speechRate: 'slow',
      saveRecordings: false,
    },
  ]);

  await page.reload();
  await expect(page.getByLabel('Tên hiển thị')).toHaveValue('Lan Anh');
  await expect(page.getByRole('radio', { name: /^C1/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'IELTS Speaking' })).toBeChecked();
  await expect(page.getByRole('radio', { name: /Michael/ })).toBeChecked();
  await expect(page.getByRole('radio', { name: /Chậm/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Lưu bản ghi giọng nói/ })).not.toBeChecked();
});

test('invalid values are refused on the page and nothing is sent (FR-019)', async ({
  page,
  context,
}) => {
  const gateway = await signedInLearner(page, context);
  await page.goto('/settings');
  await page.getByLabel('Tên hiển thị').fill('   ');
  await page.getByRole('checkbox', { name: 'Du lịch' }).uncheck();
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Tên hiển thị cần từ 1 đến 50 ký tự.')).toBeVisible();
  await expect(page.getByText('Hãy chọn ít nhất một mục tiêu.')).toBeVisible();
  expect(gateway.patches).toEqual([]);
});

test('a voice sample that cannot play says so; the voice can still be chosen', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.route('**/voices/*.ogg', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('/settings');
  await page.getByRole('button', { name: /Nghe thử Michael/ }).click();
  await expect(page.getByText(/Chưa nghe thử được giọng Michael/)).toBeVisible();
  await page.getByRole('radio', { name: /Michael/ }).check();
  await expect(page.getByRole('radio', { name: /Michael/ })).toBeChecked();
});

test('set a new password: mismatch is caught, then it is saved', async ({ page, context }) => {
  const gateway = await signedInLearner(page, context);
  await page.goto('/settings');
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill('new-password-1');
  await page.getByLabel('Nhập lại mật khẩu mới').fill('new-password-2');
  await page.getByRole('button', { name: 'Đổi mật khẩu' }).click();
  await expect(page.getByText('Hai mật khẩu chưa khớp nhau.')).toBeVisible();
  expect(gateway.passwords).toEqual([]);

  await page.getByLabel('Nhập lại mật khẩu mới').fill('new-password-1');
  await page.getByRole('button', { name: 'Đổi mật khẩu' }).click();
  await expect(page.getByText('Đã đặt mật khẩu mới.')).toBeVisible();
  expect(gateway.passwords).toEqual([
    { newPassword: 'new-password-1', confirmPassword: 'new-password-1' },
  ]);
});

test('a save that fails says so in a toast at the top, which can be closed', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.route('**/api/users/me', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 500, headers: CORS, json: {} })
      : route.fallback(),
  );
  await page.goto('/settings');
  await page.getByLabel('Tên hiển thị').fill('Lan Anh');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();

  const toast = page.getByRole('alert').filter({ hasText: /\S/ });
  await expect(toast).toBeVisible();
  const { x = 0, y = 999, width = 0 } = (await toast.boundingBox()) ?? {};
  expect(y).toBeLessThan(40);
  expect(Math.abs(x + width / 2 - (page.viewportSize()?.width ?? 0) / 2)).toBeLessThan(20);

  await toast.getByRole('button', { name: 'Đóng thông báo' }).click();
  await expect(toast).toBeHidden();
});

test('the sidebar shrinks to icons and back, and stays shrunk after a reload', async ({
  page,
  context,
}) => {
  await signedInLearner(page, context);
  await page.goto('/settings');
  const sidebar = page.locator('#app-sidebar');
  const width = async () => (await sidebar.boundingBox())?.width ?? 0;
  expect(await width()).toBe(256);
  // The logo lives here on desktop, with the button on the same row.
  await expect(sidebar.getByRole('link', { name: 'EchoLingo' })).toBeVisible();
  await expect(page.getByRole('banner').getByRole('link', { name: 'EchoLingo' })).toBeHidden();

  await page.getByRole('button', { name: 'Thu gọn menu' }).click();
  await expect.poll(width).toBeLessThan(80);
  // Icons only, but every link keeps its name.
  await expect(sidebar.getByRole('link', { name: 'Phát âm' })).toBeVisible();
  await page.reload();
  await expect.poll(width).toBeLessThan(80);

  await page.getByRole('button', { name: 'Mở rộng menu' }).click();
  await expect.poll(width).toBe(256);
});
