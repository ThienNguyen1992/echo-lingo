import type {
  AggregatedHealth,
  AiActivity,
  AuthResponse,
  ComponentHealth,
  Me,
} from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const SERVICES = [
  'api-gateway',
  'user-svc',
  'conversation-svc',
  'media-svc',
  'speech-svc',
  'pronunciation-svc',
] as const;

function report(status: AggregatedHealth['status'], down: string[] = []): AggregatedHealth {
  const components: ComponentHealth[] = SERVICES.map((service) =>
    down.includes(service) ? { service, status: 'down' } : { service, status: 'up', latencyMs: 12 },
  );
  return { status, components, checkedAt: new Date().toISOString(), durationMs: 42 };
}

async function mockGateway(page: Page, body: AggregatedHealth): Promise<void> {
  await page.route('**/api/health', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', json: body }),
  );
}

test('shows a badge for every component and the healthy overall status', async ({ page }) => {
  await mockGateway(page, report('healthy'));
  await page.goto('/status');

  await expect(page.getByTestId('overall-status')).toHaveText(/Hoạt động tốt/);
  for (const service of SERVICES) {
    await expect(page.getByTestId(`component-${service}`)).toContainText('Hoạt động');
  }
});

test('shows the degraded state and which component is down', async ({ page }) => {
  await mockGateway(page, report('degraded', ['media-svc']));
  await page.goto('/status');

  await expect(page.getByTestId('overall-status')).toHaveText(/Một phần gặp sự cố/);
  await expect(page.getByTestId('component-media-svc')).toContainText('Không hoạt động');
  await expect(page.getByTestId('component-user-svc')).toContainText('Hoạt động');
});

test('says so when the gateway cannot be reached', async ({ page }) => {
  await page.route('**/api/health', (route) => route.abort('connectionrefused'));
  await page.goto('/status');

  await expect(page.getByTestId('status-error')).toContainText('Không kết nối được');
});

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

const SIGNED_IN: AuthResponse = { accessToken: 'token', user: LEARNER };

const CORS = {
  'access-control-allow-origin': 'http://127.0.0.1:3100',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
};

test('asks a visitor to sign in for the AI part', async ({ page }) => {
  await mockGateway(page, report('healthy'));
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({
      status: 401,
      headers: CORS,
      json: { code: 'UNAUTHENTICATED', message: 'No session', requestId: 'r' },
    }),
  );
  await page.goto('/status');
  await expect(page.getByRole('main').getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
});

test('shows a signed-in learner which model answered and when the second one stepped in', async ({
  page,
}) => {
  const at = new Date().toISOString();
  const activity: AiActivity = {
    since: at,
    calls: [
      { at, purpose: 'reply', model: 'qwen2.5', fallback: true, outcome: 'ok', ms: 1840 },
      {
        at,
        purpose: 'reply',
        model: 'gemini-flash',
        fallback: false,
        outcome: 'rate_limited',
        ms: 210,
      },
    ],
  };
  await mockGateway(page, report('healthy'));
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({ headers: CORS, json: SIGNED_IN }),
  );
  await page.route('**/api/ai/activity', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({ headers: CORS, json: activity }),
  );
  await page.goto('/status');

  const models = page.getByRole('table', { name: 'Theo model' });
  await expect(models.getByRole('row', { name: /qwen2.5.*dự phòng.*1\/1 lần/ })).toBeVisible();
  await expect(models.getByRole('row', { name: /gemini-flash.*0\/1 lần/ })).toBeVisible();
  const calls = page.getByRole('table', { name: 'Các lần gọi gần đây' });
  await expect(calls.getByRole('row', { name: /Hết lượt miễn phí/ })).toBeVisible();
  await expect(calls.getByRole('row', { name: /Trả lời người học.*1,8 giây/ })).toBeVisible();
});
