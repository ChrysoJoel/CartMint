const { defineConfig } = require("@playwright/test");
module.exports = defineConfig({
  testDir: "./milestone",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:8080",
    trace: "off",
    screenshot: "only-on-failure",
    viewport: { width: 1440, height: 950 },
  },
});
