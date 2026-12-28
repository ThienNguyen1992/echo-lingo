import { defineConfig, devices } from '@playwright/test';

// Smoke tests of the web client (T042). The gateway is mocked with page.route, so only the web
// app is started, as a production build on its own port (a `next dev` you are running on 3000
// is left alone: Next allows one dev server per folder):  npm run test:e2e --workspace=web
const PORT = 3100;
const MOCK_GATEWAY_PORT = 3101;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  // On CI the failed tests are also annotations, readable without the log.
  reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    // A report picture taken while something fades in is pale: take it without motion.
    contextOptions: { reducedMotion: process.env.CAPTURE_FIGURES ? 'reduce' : 'no-preference' },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Feature 004 (T037): Chrome's fake microphone (a beep) answers getUserMedia without a
        // prompt, so the speak button can be held in tests.
        permissions: ['microphone'],
        launchOptions: {
          args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
        },
      },
    },
  ],
  webServer: [
    {
      command: `npx next build && npx next start --port ${PORT}`,
      url: `http://127.0.0.1:${PORT}/status`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      env: { NEXT_PUBLIC_API_URL: 'http://gateway.test' },
    },
    {
      // Feature 003 (T042): Socket.IO of the conversation screen. The browser still talks to
      // http://gateway.test; e2e/conversation.spec.ts forwards /socket.io/* here.
      command: 'node e2e/support/mock-conversation-gateway.mjs',
      url: `http://127.0.0.1:${MOCK_GATEWAY_PORT}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
});
