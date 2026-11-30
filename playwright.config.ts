import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3300";
const launchOptions = {
  executablePath:
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || "/usr/bin/chromium",
};
export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: "test-results",
  use: { baseURL, launchOptions },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "iphone",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
    {
      name: "android",
      use: { ...devices["Pixel 7"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: {
    command: "npm run start -- --port 3300",
    url: baseURL,
    reuseExistingServer: false,
  },
});
