import type { Locator, Page } from "@playwright/test";
import { expect, readmeAnswer, REPO_ANSWER, seedTheme, test } from "./fixtures";
import { catalogueResponse, site } from "./site";
import { PROJECT_CATALOGUE_PATH } from "../src/utils/projectLoader";
import { deferred } from "../src/test/deferred";

const files = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot"];
const repoUrl = (id: string) => `https://github.com/${site.github.username}/${id}`;
const readme = [
  "# A title",
  "First note[^details].",
  ...Array.from({ length: 55 }, (_, index) => `This is sample paragraph ${index + 1}.`),
  "[^details]: A local footnote.",
].join("\n\n");
const answer = { ...readmeAnswer(readme), html_url: `${repoUrl("foxtrot")}/blob/main/README.md` };

test.use({ features: { regenerate: false, github: true } });

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });

  await page.route(`**${PROJECT_CATALOGUE_PATH}`, (route) => route.fulfill(catalogueResponse({
    "index.yaml": { projects: files.map((id) => `${id}.yaml`) },
    ...Object.fromEntries(files.map((id) => [`${id}.yaml`, {
      id, title: id, description: `A description for ${id}.`, category: "web-app",
      technologies: ["TypeScript"], github: repoUrl(id),
    }])),
  })));
  await page.route("**/api/v1/github/repo/**", (route) => route.fulfill({ json: REPO_ANSWER }));
  await page.route("**/api/v1/github/readme/**", (route) => route.fulfill({ json: answer }));
});

const measure = (link: Locator) => link.evaluate((element) => element.getBoundingClientRect().top);
const settle = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
}));
const footer = (page: Page) => page.getByRole("button", { name: "go back" });
const sectionLink = (page: Page, id: string) => page.locator(`#projects a[href="/projects/${id}"]`);

async function expectPosition(page: Page, link: Locator, captured: number) {
  await expect(link).toBeInViewport();
  await expect.poll(async () => Math.abs(await measure(link) - captured)).toBeLessThanOrEqual(12);
  await settle(page);
  expect(Math.abs(await measure(link) - captured)).toBeLessThanOrEqual(12);
}

for (const { width, height, theme } of [
  { width: 375, height: 812, theme: "dark" },
  { width: 1440, height: 900, theme: "light" },
] as const) {
  test(`returns to the selected home row at ${width}px`, async ({ page }) => {
    test.skip(!site.sections.some(({ id }) => id === "projects"), "This site has no home projects section");
    await page.setViewportSize({ width, height });
    await seedTheme(page, theme);

    if (width === 375) {
      await page.goto("/?return-test");
      await page.getByRole("button", { name: /menu/i }).click();
      await page.locator('#mobile-navigation a[href="#projects"]').click();
      await expect(page).toHaveURL(/\?return-test#projects$/);
    } else {
      await page.goto("/?return-test#projects");
    }

    await expect(page.locator("#projects > h2")).toBeInViewport();
    const last = page.locator("#projects a.project-row-link").last();
    await expect(last).toBeVisible();
    await last.evaluate((link) => link.scrollIntoView({ block: "center", behavior: "instant" }));
    await settle(page);
    const top = await measure(last);
    const alignment = await page.locator("#projects").evaluate((section) => ({
      top: section.getBoundingClientRect().top,
      margin: parseFloat(getComputedStyle(section).scrollMarginTop),
    }));
    expect(Math.abs(alignment.top - alignment.margin)).toBeGreaterThan(12);

    if (width === 1440) {
      await last.focus();
      await page.keyboard.press("Enter");
    } else {
      await last.click();
    }
    await expect(footer(page)).toBeVisible();
    await page.goBack();
    await expectPosition(page, last, top);
    await page.goForward();
    await expect(footer(page)).toBeVisible();
    await footer(page).click();
    await expectPosition(page, last, top);

    // The same history entry can lead to the index via the header, which
    // shouldn't replay its older card snapshot.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    if (width === 375) await page.getByRole("button", { name: /menu/i }).click();
    const indexLink = width === 375
      ? page.getByRole("dialog").locator('a[href="/projects"]')
      : page.locator('.compact-header a[href="/projects"]');
    await indexLink.click();
    await expect(page).toHaveURL(/\/projects$/);
    await page.goBack();
    await expect(page).toHaveURL(/\?return-test#projects$/);
    await expect(last).toBeVisible();
    await settle(page);
    expect(Math.abs(await measure(last) - top)).toBeGreaterThan(12);
    await page.reload();
    await expect(page.locator("#projects > h2")).toBeInViewport();
  });
}

for (const source of ["/#projects", "/"]) {
  test(`keyboard return resumes tabbing from the selected home row at ${source}`, async ({ page, browserName }) => {
    test.skip(!site.sections.some(({ id }) => id === "projects"), "This site has no home projects section");
    await page.goto(source);
    const selected = sectionLink(page, "charlie");
    if (source.includes("#")) await expect(page.locator("#projects > h2")).toBeInViewport();
    await selected.evaluate((link) => link.scrollIntoView({ block: "center", behavior: "instant" }));
    await selected.focus();
    await settle(page);
    const top = await measure(selected);
    await page.keyboard.press("Enter");
    await expect(footer(page)).toBeVisible();
    await page.goBack();
    await expect(selected).toBeFocused();
    await expectPosition(page, selected, top);
    await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
    await expect(sectionLink(page, "delta")).toBeFocused();
  });
}

async function keyboardReturn(page: Page, beforeLoad = false) {
  const selected = sectionLink(page, "charlie");
  await selected.evaluate((link) => link.scrollIntoView({ block: "center", behavior: "instant" }));
  await selected.focus();
  await settle(page);
  const top = await measure(selected);
  await page.keyboard.press("Enter");
  if (beforeLoad) await page.waitForURL("**/projects/charlie");
  else await expect(footer(page)).toBeVisible();
  await page.goBack();
  await expect(selected).toBeFocused();
  await expectPosition(page, selected, top);
  return { selected, top };
}

test("keyboard Back before the project page loads keeps the selected row", async ({ page }) => {
  test.skip(!site.sections.some(({ id }) => id === "projects"), "This site has no home projects section");
  const held = deferred<void>();
  await page.route("**/src/pages/Projects/ProjectDetailPage.tsx*", async (route) => {
    await held.promise;
    await route.continue();
  });
  await page.goto("/#projects");
  await expect(page.locator("#projects > h2")).toBeInViewport();
  try {
    await keyboardReturn(page, true);
  } finally {
    held.resolve();
  }
});

for (const scrollAway of [false, true]) {
  test(`late timeline respects keyboard return after Back (manual scroll: ${scrollAway})`, async ({ page }) => {
    const sections = site.sections.map(({ id }) => id);
    test.skip(!sections.includes("journey") || sections.indexOf("journey") >= sections.indexOf("projects"),
      "Requires a journey before projects");
    const held = deferred<void>();
    await page.route("**/content/timeline.yaml", async (route) => {
      await held.promise;
      await route.continue();
    });
    await page.goto("/#projects");
    await page.addStyleTag({ content: "* { overflow-anchor: none !important; }" });
    const { selected, top } = await keyboardReturn(page);
    if (scrollAway) await page.evaluate(() => scrollBy({ top: -150, behavior: "instant" }));
    const y = await page.evaluate(() => window.scrollY);
    held.resolve();
    await expect(page.locator("#journey .timeline-entry").first()).toBeAttached();
    await settle(page);
    await expect(selected).toBeFocused();
    if (scrollAway) expect(await page.evaluate(() => window.scrollY)).toBe(y);
    else await expectPosition(page, selected, top);
  });
}

test("keyboard return works before the photo strip loads and never steals focus back", async ({ page, browserName }) => {
  test.skip(!site.sections.some(({ id }) => id === "projects"), "This site has no home projects section");
  const held = deferred<void>();
  await page.route("**/content/showcase.yaml", async (route) => {
    await held.promise;
    const photo = { src: site.hero.photos[0], alt: "Fixture" };
    await route.fulfill({ json: { images: [photo, photo, photo] } });
  });
  const timeline = page.waitForResponse("**/content/timeline.yaml");
  await page.goto("/#projects");
  await timeline;
  await keyboardReturn(page);
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  const next = sectionLink(page, "delta");
  await expect(next).toBeFocused();
  await settle(page);
  const nextTop = await measure(next);
  held.resolve();
  await expect(page.locator("#contact .image-showcase")).toBeAttached();
  await expectPosition(page, next, nextTop);
  await expect(next).toBeFocused();
});

test("keeps snapshots independent for home entries with identical URLs", async ({ page }) => {
  test.skip(!site.sections.some(({ id }) => id === "projects"), "This site has no home projects section");
  await page.goto("/#projects");
  const first = sectionLink(page, "charlie");
  const second = sectionLink(page, "foxtrot");
  await first.evaluate((link) => link.scrollIntoView({ block: "center", behavior: "instant" }));
  const firstTop = await measure(first);
  await first.click();
  await expect(footer(page)).toBeVisible();

  // Return to home via the breadcrumbs' link, then enter the same fragment
  // through a native link-style traversal, creating a second source entry.
  await page.getByRole("navigation", { name: "Breadcrumb" }).locator('a[href="/"]').click();
  await second.waitFor();
  await page.evaluate(() => { window.location.hash = "#projects"; });
  await second.evaluate((link) => link.scrollIntoView({ block: "center", behavior: "instant" }));
  const secondTop = await measure(second);
  await second.click();
  await expect(footer(page)).toBeVisible();
  await page.goBack();
  await expectPosition(page, second, secondTop);

  await page.goBack();
  await page.goBack();
  await expect(footer(page)).toBeVisible();
  await page.goBack();
  await expectPosition(page, first, firstTop);
});

function holdReadme(page: Page) {
  let release!: () => void;
  let markRequested!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  const requested = new Promise<void>((resolve) => { markRequested = resolve; });
  const routeReady = page.route("**/api/v1/github/readme/**", async (route) => {
    markRequested();
    await waiting;
    await route.fulfill({ json: answer });
  });
  return { routeReady, requested, release };
}

test("keeps the footer fixed when the README placeholder gives way to the closed disclosure", async ({ page }) => {
  test.skip(site.features?.github === "off", "This site hides GitHub panels");
  const { routeReady, requested, release } = holdReadme(page);
  const footerOffset = () => page.locator(".project-footer").evaluate((element) => (element as HTMLElement).offsetTop);

  try {
    await routeReady;
    await page.goto("/projects/foxtrot");
    await requested;
    await expect(page.locator("#repository .repo-stats:not(.loading)")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("#readme .readme-skeleton")).toBeVisible();
    const initial = await footerOffset();

    release();
    await expect(page.locator("#readme summary")).toBeVisible();
    expect(await footerOffset()).toBe(initial);
  } finally {
    release();
  }
});

for (const topics of [
  [],
  ["typescript", "developer-tools", "github-integration", "command-line", "agent-workflows", "automation", "repository"],
]) {
  test(`keeps the next section in place after a delayed repository response with ${topics.length} topics`, async ({ page }) => {
    test.skip(site.features?.github === "off", "This site hides GitHub panels");
    await page.setViewportSize({ width: 375, height: 812 });
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/api/v1/github/repo/**", async (route) => {
      await pending;
      await route.fulfill({ json: { ...REPO_ANSWER, language: "TypeScript", topics } });
    });

    try {
      await page.goto("/projects/foxtrot");
      const panel = page.locator("#repository .repo-stats");
      const below = page.locator("#built-with");
      const position = () => below.evaluate((section) => section.getBoundingClientRect().top + window.scrollY);
      await expect(panel).toHaveClass(/loading/);
      await page.evaluate(() => document.fonts.ready);
      const initial = await position();
      release();
      await expect(panel).not.toHaveClass(/loading/);
      expect(await position()).toBeCloseTo(initial, 0);
      if (topics.length) {
        const summary = panel.locator("summary");
        const list = panel.getByRole("list", { name: "Topics" });
        await expect(list).toBeHidden();
        await summary.press("Enter");
        await expect(list.getByRole("listitem")).toHaveCount(topics.length);
      } else {
        await expect(panel.locator("summary")).toHaveCount(0);
      }
    } finally {
      release();
    }
  });
}

const disclosure = (page: Page) => page.locator("#readme details");

async function expectReadmeAlignment(page: Page) {
  const offset = () => page.locator("#readme").evaluate((section) => {
    const top = section.querySelector("h2")!.getBoundingClientRect().top;
    const margin = parseFloat(getComputedStyle(section).scrollMarginTop);
    const headerBottom = document.querySelector(".compact-header")!.getBoundingClientRect().bottom;
    return { delta: Math.abs(top - margin), clearance: top - headerBottom };
  });
  await expect(disclosure(page)).toHaveJSProperty("open", true, { timeout: 10000 });
  await expect.poll(async () => (await offset()).delta).toBeLessThanOrEqual(12);
  await settle(page);
  const position = await offset();
  expect(position.delta).toBeLessThanOrEqual(12);
  expect(position.clearance).toBeGreaterThanOrEqual(0);
}

for (const { width, arrival } of [
  { width: 375, arrival: "cold" },
  { width: 1440, arrival: "cold" },
  { width: 375, arrival: "same-document" },
]) {
  test(`aligns a delayed ${arrival} README link after expansion at ${width}px`, async ({ page }) => {
    test.skip(site.features?.github === "off", "This site hides GitHub panels");
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    const { routeReady, requested, release } = holdReadme(page);
    await routeReady;
    await page.goto(arrival === "cold" ? "/projects/foxtrot#readme" : "/projects/foxtrot");
    await requested;
    await expect(page.locator("#readme .readme-skeleton")).toBeVisible();
    if (arrival === "same-document") {
      await page.evaluate(() => { window.location.hash = "#readme"; });
      await expect(page).toHaveURL(/#readme$/);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      await settle(page);
    }
    release();
    await expectReadmeAlignment(page);
  });
}

test("opens a direct link to a locally rendered footnote", async ({ page }) => {
  test.skip(site.features?.github === "off", "This site hides GitHub panels");
  await page.goto("/projects/foxtrot#user-content-fn-details");
  await expect(disclosure(page)).toHaveJSProperty("open", true, { timeout: 10000 });
  await expect(page.locator("#user-content-fn-details")).toBeInViewport();
});

const readmeRenderer = "**/GitHubReadme/ReadmeArticle.tsx*";

for (const activation of ["click", "Enter"] as const) {
  test(`keeps an explicit README collapse by ${activation} while the renderer loads`, async ({ page }) => {
    test.skip(site.features?.github === "off", "This site hides GitHub panels");
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    await page.route(readmeRenderer, async (route) => {
      await pending;
      await route.continue();
    });

    try {
      await page.goto("/projects/foxtrot#readme", { waitUntil: "domcontentloaded" });
      const summary = page.locator("#readme summary");
      const activate = () => activation === "click" ? summary.click() : summary.press("Enter");
      await expect(summary).toBeVisible();
      await activate();
      await expect(page.getByText("Loading README…")).toBeVisible();
      await activate();
      await expect(disclosure(page)).toHaveJSProperty("open", false);
      await settle(page);
      const scrollY = await page.evaluate(() => window.scrollY);
      release();
      await expect(page.locator("#readme article")).toBeAttached();
      await settle(page);
      await expect(disclosure(page)).toHaveJSProperty("open", false);
      expect(await page.evaluate(() => window.scrollY)).toBeCloseTo(scrollY, 0);
      await expect(page).toHaveURL(/#readme$/);
    } finally {
      release();
    }
  });
}

test("lands on the GitHub fallback when a direct footnote's renderer fails", async ({ page }) => {
  test.skip(site.features?.github === "off", "This site hides GitHub panels");
  await page.route(readmeRenderer, (route) => route.abort());
  await page.goto("/projects/foxtrot#user-content-fn-details");
  await expect(disclosure(page)).toHaveJSProperty("open", true);
  await expect(page.getByText("Unable to display README.", { exact: false })).toBeInViewport();
  const source = page.getByRole("link", { name: "read on GitHub" });
  await expect(source).toBeInViewport();
  await expect(source).toHaveAttribute("href", answer.html_url);
});

for (const departure of ["keyboard", "scrollbar", "fragment"] as const) {
  test(`drops a pending README reposition after a ${departure} change`, async ({ page }) => {
    test.skip(site.features?.github === "off", "This site hides GitHub panels");
    const { routeReady, requested, release } = holdReadme(page);
    await routeReady;
    await page.goto("/projects/foxtrot#readme");
    await requested;
    await expect(page.locator("#readme .readme-skeleton")).toBeVisible();
    if (departure === "keyboard" || departure === "scrollbar") {
      await page.locator("#readme").evaluate((section) => section.scrollIntoView({ behavior: "instant" }));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      await settle(page);
      if (departure === "keyboard") {
        await page.keyboard.press("Home");
      } else {
        // Scrollbar drags reach the document as scroll without wheel, touch or key input.
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      }
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    } else {
      await page.evaluate(() => { window.location.hash = "#built-with"; });
      await expect(page).toHaveURL(/#built-with$/);
    }
    await settle(page);
    release();
    await expect(page.getByText("read full README", { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(disclosure(page)).toHaveJSProperty("open", false);
    await settle(page);
    if (departure !== "fragment") expect(await page.evaluate(() => window.scrollY)).toBe(0);
    else await expect(page.locator("#built-with > h2")).toBeInViewport();
  });
}

test("controls the README with native keys and same-document fragments", async ({ page, browserName }) => {
  test.skip(site.features?.github === "off", "This site hides GitHub panels");
  await page.goto("/projects/foxtrot");
  const summary = page.getByText("read full README", { exact: true });
  const source = page.getByRole("link", { name: "read on GitHub" });
  const firstNote = page.locator("[data-footnote-ref]");
  await expect(summary).toBeVisible({ timeout: 10000 });

  await expect(disclosure(page)).toHaveJSProperty("open", false);
  await expect(source).toHaveAttribute("href", answer.html_url);
  await expect(source).toHaveAttribute("target", "_blank");
  await expect(source).toHaveAttribute("rel", "noopener noreferrer");
  // Safari uses Option+Tab to include links in sequential focus by default.
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await summary.press("Enter");
  await expect(disclosure(page)).toHaveJSProperty("open", true);
  await expect(firstNote).toBeVisible();
  await page.keyboard.press(tab);
  await expect(firstNote).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#user-content-fn-details$/);
  await expect(page.locator("#user-content-fn-details")).toBeInViewport();
  await page.locator("[data-footnote-backref]").press("Enter");
  await expect(page).toHaveURL(/#user-content-fnref-details$/);
  await expect(firstNote).toBeInViewport();
  await summary.press("Space");
  await expect(disclosure(page)).toHaveJSProperty("open", false);
  await page.keyboard.press(tab);
  await expect(source).toBeFocused();
  await page.evaluate(() => { window.location.hash = "#readme"; });
  await expectReadmeAlignment(page);
  await page.getByRole("link", { name: "all projects", exact: true }).click();
  await page.locator('a[href="/projects/echo"]').click();
  await expect(disclosure(page)).toHaveJSProperty("open", false);
});
