import type { Page } from "@playwright/test";
import { CONTRIBUTION_LEVELS, type ContributionCalendar } from "../src/services/githubService";
import { expect, test } from "./fixtures";
import { SECTIONS, site } from "./site";

/**
 * A made-up year, laid out as GitHub lays one out: a year back from Thursday
 * the 3rd of December, so the first week starts on a Wednesday, there are 53
 * of them, and the newest has a 1st in it: its month's name has no column
 * after it to run on over.
 */
function madeUpYear(): ContributionCalendar {
  const weeks: ContributionCalendar["weeks"] = [];
  let total = 0;
  for (let t = Date.UTC(2025, 11, 3), i = 0; t <= Date.UTC(2026, 11, 3); t += 86_400_000, i++) {
    const day = new Date(t);
    if (weeks.length === 0 || day.getUTCDay() === 0) weeks.push([]);
    const count = i % 5;
    weeks[weeks.length - 1].push({ date: day.toISOString().slice(0, 10), count, level: CONTRIBUTION_LEVELS[count] });
    total += count;
  }
  return { total, weeks };
}

const YEAR = madeUpYear();
const ROUTE = "**/api/v1/github/contributions";

/** The weeks a visitor sees: a phone's layout hides the oldest. */
const shownWeeks = (page: Page) =>
  page
    .locator("#projects .contributions-week")
    .evaluateAll((weeks) => weeks.filter((week) => getComputedStyle(week).display !== "none").length);

test.describe("the contribution calendar (#369)", () => {
  test.skip(!SECTIONS.some(({ id }) => id === "projects"), "the site shows no projects section");
  test.skip(site.features?.github === "off", "site.yaml turns GitHub off, so there is no calendar");

  test("opens the projects section with the year, every week on a desktop", async ({ page }) => {
    await page.route(ROUTE, (route) => route.fulfill({ json: YEAR }));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");

    const calendar = page.locator("#projects .contributions");
    await expect(calendar.getByRole("img", { name: /contributions in the last year$/ })).toBeVisible();
    expect(YEAR.weeks).toHaveLength(53);
    await expect(calendar.locator(".contributions-week")).toHaveCount(53);
    expect(await shownWeeks(page)).toBe(53);

    // Above the cards, and inside the section's width.
    const cards = page.locator("#projects .card").first();
    const [grid, card] = [await calendar.boundingBox(), await cards.boundingBox()];
    expect(grid!.y + grid!.height).toBeLessThanOrEqual(card!.y);
    expect(grid!.width).toBeLessThanOrEqual(card!.width + 1);

    // Squares, whatever the width they share.
    const day = (await calendar.locator(".contributions-day").first().boundingBox())!;
    expect(Math.abs(day.width - day.height)).toBeLessThan(0.5);
    // The newest week's month name stays inside the calendar.
    await expect(calendar.locator(".contributions-week").last().locator(".contributions-month")).toHaveText("dec");
    expect(await calendar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  test("shows a phone the last 18 weeks, at about the desktop's square", async ({ page }) => {
    await page.route(ROUTE, (route) => route.fulfill({ json: YEAR }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const calendar = page.locator("#projects .contributions");
    await expect(calendar.getByRole("img")).toBeVisible();
    expect(await shownWeeks(page)).toBe(18);
    const weeks = calendar.locator(".contributions-week");
    await expect(weeks.last()).toBeVisible();
    await expect(weeks.nth(53 - 18)).toBeVisible();
    await expect(weeks.nth(53 - 18 - 1)).toBeHidden();
    await expect(calendar.locator(".contributions-window")).toBeVisible();

    const day = (await weeks.last().locator(".contributions-day").first().boundingBox())!;
    expect(day.width).toBeGreaterThanOrEqual(14);
    // Nothing past the calendar's edge, the newest week's month name included,
    // and no sideways scroll inside a page that scrolls down.
    expect(await calendar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  for (const [what, answer] of [
    ["no calendar to give (204)", { status: 204 }],
    ["a failed read", { status: 502, json: { error: "GitHub is unavailable right now" } }],
  ] as const) {
    test(`stays out of the section when the API has ${what}`, async ({ page }) => {
      await page.route(ROUTE, (route) => route.fulfill(answer));
      const answered = page.waitForResponse(ROUTE);
      await page.goto("/");
      await answered;
      await expect(page.locator("#projects .card").first()).toBeVisible();
      // The frame after the answer, where the calendar would have landed.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

      await expect(page.locator("#projects .contributions")).toHaveCount(0);
    });
  }
});
