import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 60000,
  use: { baseURL: "http://127.0.0.1:3381", reducedMotion: "reduce" },
  webServer: [
    { command: "node tests/auth.mjs", port: 3382 },
    {
      command: "npm run start -- -H 127.0.0.1 -p 3381",
      url: "http://127.0.0.1:3381",
    },
  ],
  projects: [
    {
      name: "chrome",
      use: { browserName: "chromium", viewport: { width: 1440, height: 900 } },
    },
    {
      name: "iphone",
      use: {
        browserName: "webkit",
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
