import { test as base, expect, type Page } from "@playwright/test";
import type { Features } from "../src/config/features";
import type { ReadmeResponse, Repository } from "../src/services/githubService";

/**
 * The specs' `test`: every page gets an answer from GET /api/features (#189
 * M21), since the e2e servers run with no API and a page with no answer
 * hides SUMMON and the GitHub panels. Both are served by default, as on a
 * deployment with its keys; a spec that needs another answer sets it with
 * `test.use({ features: ... })`.
 */
export const test = base.extend<{ features: Features }>({
  features: [{ regenerate: true, github: true }, { option: true }],
  page: async ({ page, features }, use) => {
    await page.route("**/api/features", (route) => route.fulfill({ json: features }));
    await use(page);
  },
});

export { expect };

/** GitHub's answer for a README, as the API passes it through. */
export const readmeAnswer = (text: string): ReadmeResponse => ({
  content: Buffer.from(text).toString("base64"),
  encoding: "base64",
  sha: "0",
  html_url: "https://github.com/someone/example/blob/main/README.md",
  download_url: "https://raw.githubusercontent.com/someone/example/main/README.md",
});

/** GitHub's figures for a repo, as the API passes them through. */
export const REPO_ANSWER = {
  stargazers_count: 12,
  forks_count: 3,
  watchers_count: 12,
  open_issues_count: 1,
  language: "Python",
  license: { name: "MIT License", spdx_id: "MIT" },
  pushed_at: "2026-09-30T12:00:00Z",
  topics: [],
} satisfies Partial<Repository>;

/** The repo route's answer for a test that checks only the README. */
export const NO_REPO_ANSWER = { status: 503, json: { error: "not needed for README checks" } };

/** The page opens in `theme`: stored where the app reads it, before it loads. */
export const seedTheme = (page: Page, theme: "light" | "dark") =>
  page.addInitScript((selectedTheme) => {
    localStorage.setItem("ui-storage", JSON.stringify({ state: { theme: selectedTheme }, version: 0 }));
  }, theme);

/** A routed catalogue using JSON (also valid YAML) for each authored record. */
export const catalogueResponse = (files: Record<string, object>) => ({
  json: Object.fromEntries(
    Object.entries(files).map(([file, document]) => [file, JSON.stringify(document)]),
  ),
});
