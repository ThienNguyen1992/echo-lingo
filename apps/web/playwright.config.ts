import { defineConfig, devices } from '@playwright/test';

// Smoke tests of the web client (T042). The gateway is mocked with page.route, so only the web
// app is started, as a production build on its own port (a `next dev` you are running on 3000
// is left alone: Next allows one dev server per folder):  npm run test:e2e --workspace=web
const PORT = 3100;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx next build && npx next start --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/status`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: { NEXT_PUBLIC_API_URL: 'http://gateway.test' },
  },
});
