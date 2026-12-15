import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright E2E Testing Configuration
 *
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  // Test directory
  testDir: "./e2e",

  // Run tests in parallel
  fullyParallel: true,

  // Fail the build on CI if you accidentally left test.only in the source code
  forbidOnly: !!process.env.CI,

  // One retry on CI, and a test that only passes on its retry fails the run:
  // a flaky test is reported, not hidden (#198 M72).
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,

  // Parallel workers
  workers: process.env.CI ? 1 : undefined,

  // Reporter configuration
  reporter: [["html", { outputFolder: "playwright-report" }], ["list"]],

  // Shared settings for all projects
  use: {
    // Base URL for the dev server
    baseURL: "http://localhost:5173",

    // On CI, trace the first attempt and keep it only if it fails. With flaky
    // tests failing CI, a flake's trace is then the failing run, not the retry
    // that passed (#198 M72). Locally, nothing is traced, as before.
    trace: process.env.CI ? "retain-on-first-failure" : "off",

    // Take screenshot on failure
    screenshot: "only-on-failure",

    // Chromium runs with its sandbox, except on GitHub's runners
    launchOptions: { chromiumSandbox: !process.env.GITHUB_ACTIONS },
  },

  // Configure projects for major browsers
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: [/prerender\.spec\.ts/, /analytics\.spec\.ts/],
    },
    // Safari's engine on a phone (#272), for the pages most visitors see and
    // the phone, project navigation and native dialog keyboard checks.
    {
      name: "webkit",
      use: { ...devices["iPhone 13"] },
      testMatch: /(home|projects|phone|project-navigation|dialog-keyboard)\.spec\.ts/,
    },
    // The crawler's view of a production build: raw HTML, no browser.
    {
      name: "prerender",
      testMatch: /prerender\.spec\.ts/,
      use: { baseURL: "http://localhost:4179" },
    },
    // Analytics, which only a production build loads.
    {
      name: "analytics",
      testMatch: /analytics\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4179" },
    },
  ],

  // The dev server for the browser tests, and a production build under
  // `vite preview` for e2e/prerender.spec.ts and e2e/analytics.spec.ts. The
  // build is never reused from an earlier run: stale output is exactly what
  // those specs must not pass on.
  webServer: [
    {
      command: "npm run dev",
      url: "http://localhost:5173",
      // A dev server already running may serve another site than SITE_DIR
      // names, so a run that names one starts its own.
      reuseExistingServer: !process.env.CI && !process.env.SITE_DIR,
      timeout: 120 * 1000,
    },
    {
      command: "npm run build && npx vite preview --port 4179 --strictPort",
      url: "http://localhost:4179",
      reuseExistingServer: false,
      timeout: 180 * 1000,
    },
  ],
});
