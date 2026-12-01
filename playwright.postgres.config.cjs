const { defineConfig } = require('@playwright/test');

const baseURL = 'http://127.0.0.1:5175';
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

module.exports = defineConfig({
  testDir: './tests/acceptance',
  testMatch: 'postgres-reply.spec.cjs',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
    launchOptions: executablePath
      ? { executablePath, args: ['--no-sandbox'] }
      : undefined,
  },
  webServer: {
    command:
      'CONVOX_DEV_API_ORIGIN=http://127.0.0.1:4010 node_modules/.bin/vite --host 127.0.0.1 --port 5175 --strictPort',
    url: `${baseURL}/login`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
