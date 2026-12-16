const { defineConfig, devices } = require('@playwright/test');

// The test container shares only the isolated app network namespace.
const baseURL = "http://127.0.0.1:8080";

module.exports = defineConfig({
  testDir: './tests',
  forbidOnly: true,
  workers: 2,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
});
