import type { AggregatedHealth, ComponentHealth } from '@echo-lingo/contracts';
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
