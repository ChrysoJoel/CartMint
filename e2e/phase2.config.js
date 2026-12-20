const { defineConfig } = require("@playwright/test");
module.exports = defineConfig({
  testDir: "./phase2",
  workers: 1,
  timeout: 90000,
  expect: { timeout: 6000 },
  use: {
    baseURL: "http://127.0.0.1:8091",
    viewport: { width: 1440, height: 960 },
    trace: "off",
    screenshot: "only-on-failure",
    actionTimeout: 7500,
  },
});
