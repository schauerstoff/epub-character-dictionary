import { defineConfig } from "@playwright/test";
import { env } from "node:process";

const baseURL = "http://127.0.0.1:4173";
const demoURL = "http://127.0.0.1:4174";

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: Boolean(env.CI),
  workers: env.CI ? 1 : undefined,
  use: {
    baseURL,
    browserName: "chromium",
    trace: "retain-on-failure",
  },
  webServer: [{
    command: "npm run dev -- --host 127.0.0.1 --port 4173 --strictPort",
    url: baseURL,
    reuseExistingServer: !env.CI,
  }, {
    command: "npm run dev -- --host 127.0.0.1 --port 4174 --strictPort --base=/epub-name-dictionary/",
    url: `${demoURL}/epub-name-dictionary/`,
    env: { VITE_HOSTED_DEMO: "true" },
    reuseExistingServer: !env.CI,
  }],
});
