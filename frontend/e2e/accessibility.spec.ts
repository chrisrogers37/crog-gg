import { test, expect } from "./fixtures";
import { SECTIONS } from "./site";

test("reduced motion shows offscreen timeline content without entrance transforms", async ({ page }) => {
  test.skip(!SECTIONS.some(({ id }) => id === "journey"), "this site hides the journey");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const entries = page.locator(".timeline-entry");
  await expect(entries.first()).toBeAttached();
  for (const entry of await entries.all()) {
    await expect(entry).toHaveCSS("opacity", "1");
    await expect(entry).toHaveCSS("transform", "none");
  }
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("dialog")).toHaveCSS("animation-name", "none");
});

test("the static photo strip shows each photo once and scrolls with the keyboard", async ({ page }) => {
  const images = Array.from({ length: 5 }, (_, index) => ({
    src: `/profile-photos/fixture-${index}`,
    alt: `Fixture photo ${index + 1}`,
  }));
  await page.route("**/content/showcase.yaml", (route) => route.fulfill({ json: { images } }));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const strip = page.locator(".image-showcase");
  await expect(strip.locator("img")).toHaveCount(images.length);
  await expect(strip.locator(".image-showcase-track")).toHaveCSS("animation-name", "none");
  await strip.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => strip.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
