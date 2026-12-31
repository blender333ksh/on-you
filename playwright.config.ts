import { defineConfig, devices } from "@playwright/test";

const DEFAULT_LOCAL_URL = "http://127.0.0.1:4173/on-you/";
const baseURL = process.env.E2E_BASE_URL || DEFAULT_LOCAL_URL;

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
        url: DEFAULT_LOCAL_URL,
        reuseExistingServer: process.env.E2E_REUSE_SERVER === "1",
        timeout: 120_000,
      },
  projects: [
    {
      name: "mobile-chrome-390",
      use: {
        ...devices["Pixel 5"],
        viewport: { width: 390, height: 844 },
      },
    },
  ],
});
