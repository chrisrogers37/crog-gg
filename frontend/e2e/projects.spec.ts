import { test, expect, NO_REPO_ANSWER, readmeAnswer, REPO_ANSWER, seedTheme } from "./fixtures";
import { hasOwnPage } from "../src/content/ownPages";
import { githubRepo, isServedOwner } from "../src/utils/projectLinks";
import { PROJECT_CATALOGUE_PATH } from "../src/utils/projectLoader";
import {
  FEATURED, HAS_STANDARD_PROJECT, REGULAR_PROJECT_COUNT,
  catalogueResponse, firstProjectLink, firstProjectPath, servedProjects, site,
} from "./site";

/**
 * Projects Page E2E Tests
 *
 * Philosophy: Test page structure and behavior, not content.
 * Project data ships in the repo (site/public/content/projects/) and is
 * loaded on every route, so it is never optional: a page that renders without
 * it is a failure these tests must report, not an environment condition to
 * skip around (#120 - the skip idiom hid a live production bug).
 */

test.describe("Projects page", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/projects");
    await page.waitForLoadState("networkidle");
  });

  test("displays page header", async ({ page }) => {
    await expect(page.locator("h1")).toBeVisible();
  });

  test("shows the featured project first, larger, with a way to its page", async ({ page }) => {
    test.skip(!FEATURED, "index.yaml features no project");
    const featured = page.locator("article.project-featured");
    await expect(featured).toBeVisible();
    await expect(featured.locator(`a[href="/projects/${FEATURED}"]`)).toBeVisible();
    // Above every other project.
    if (REGULAR_PROJECT_COUNT > 0) {
      const featuredBox = await featured.boundingBox();
      const firstRow = await page.locator("a.project-row-link").first().boundingBox();
      expect(featuredBox!.y).toBeLessThan(firstRow!.y);
    }
  });

  test("the featured card stands out in the site's accent, in both themes", async ({
    page,
    isMobile,
  }) => {
    test.skip(!FEATURED, "index.yaml features no project");
    test.skip(isMobile, "the header's theme button: a phone has it in the menu instead");
    const featured = page.locator("article.project-featured");
    const label = featured.locator(".page-eyebrow");
    const card = page.locator(".projects-page .project-row").first();
    const style = (locator: import("@playwright/test").Locator, property: string) =>
      locator.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
    // Light, then dark: .card's dark-theme rule once kept the border grey.
    for (const theme of ["light", "dark"]) {
      if (theme === "dark") {
        await page.getByRole("button", { name: /current theme/i }).first().click();
      }
      // A heavier border than the other cards', in the colour of its label,
      // which is the accent.
      await expect.poll(() => style(featured, "border-top-color"), theme).toBe(
        await style(label, "color"),
      );
      expect(await style(featured, "border-top-width"), theme).toBe("2px");
      if (REGULAR_PROJECT_COUNT > 0) {
        expect(await style(card, "border-top-width"), theme).toBe("1px");
        expect(await style(card, "border-top-color"), theme).not.toBe(await style(label, "color"));
      }
    }
  });

  test("a row opens its project wherever it's clicked, its description included", async ({
    page,
  }) => {
    test.skip(REGULAR_PROJECT_COUNT === 0, "the active index contains no ordinary row");
    // The name's link stretches over its row (Projects.css), so the click
    // goes to wherever the description is, and the browser decides what takes
    // it: locator.click() would refuse, seeing the link on top, which is the
    // point.
    const row = page.locator(".projects-page .project-row").first();
    const href = await row.locator("a.project-row-link").getAttribute("href");
    await row.scrollIntoViewIfNeeded();
    const description = (await row.locator(".project-row-description").boundingBox())!;
    await page.mouse.click(
      description.x + description.width / 2,
      description.y + description.height / 2,
    );
    await expect(page).toHaveURL(new RegExp(`${href}$`));
  });

  test("lists every project once: the featured one, and a row for each other", async ({
    page,
    request,
  }) => {
    const projects = await servedProjects(request);
    const first = firstProjectLink(page, ".projects-page");
    await expect(first).toBeVisible();
    await expect(first).toHaveCount(1);
    await expect(page.locator(".projects-page article.project-featured")).toHaveCount(FEATURED ? 1 : 0);

    const rows = page.locator(".projects-page a.project-row-link");
    const expected = projects.filter((project) => !project.featured).map((project) => `/projects/${project.id}`);
    await expect(rows).toHaveCount(expected.length);
    const cards = await rows.evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    expect(cards).toEqual(expected);
  });
});

test.describe("Project Detail Page", () => {
  test("detail page has back navigation", async ({ page }) => {
    await page.goto("/projects");
    await page.waitForLoadState("networkidle");

    const card = firstProjectLink(page, ".projects-page");
    await expect(card).toBeVisible();
    await expect(card).toHaveCount(1);
    await card.click();
    await expect(page).toHaveURL(firstProjectPath());

    // Some way back on the page itself (breadcrumbs, a back link), not the
    // header's own link.
    await expect(page.locator('main a[href="/projects"]').first()).toBeVisible();
  });

  test("non-existent project says so, once the content has loaded", async ({
    page,
  }) => {
    await page.goto("/projects/this-project-does-not-exist-12345");
    // Only a loaded, unknown slug says Not Found (#196 M41).
    await expect(
      page.getByRole("heading", { name: /project not found/i }),
    ).toBeVisible();
  });

  test("deep link to a real project renders its title", async ({
    page,
    request,
  }) => {
    // The first listed project, from the content that ships with the repo.
    const [project] = await servedProjects(request);
    expect(project, "index.yaml lists a project").toBeDefined();

    // Content arrives late, as on a slow network: "Project Not Found" must
    // never show while it loads (#196 M41). Hold the shared catalogue.
    await page.addInitScript(() => {
      const w = window as unknown as { __sawNotFound: boolean };
      w.__sawNotFound = false;
      new MutationObserver(() => {
        if (/project not found/i.test(document.body?.innerText ?? "")) {
          w.__sawNotFound = true;
        }
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(`**${PROJECT_CATALOGUE_PATH}`, async (route) => {
      await held;
      await route.continue();
    });

    await page.goto(`/projects/${project.id}`);
    // The loading skeleton shows while the catalogue is held, which also proves
    // the hold landed.
    await expect(
      page.getByRole("status", { name: "Loading project" }),
    ).toBeVisible();
    release();
    // Its own head names it, whatever its page's headline says (a project
    // with a page of its own heads it with its own line).
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 10_000 });
    await expect(page).toHaveTitle(new RegExp(`^${project.title} \\|`));
    expect(
      await page.evaluate(
        () => (window as unknown as { __sawNotFound: boolean }).__sawNotFound,
      ),
    ).toBe(false);
  });
});

/**
 * The first project on the standard page that links a repo the API serves,
 * for a test that needs one: the test skips where no project does, or where
 * site.yaml turns the GitHub panels off. A page of its own has no GitHub
 * panels.
 */
const linkedProject = async (request: import("@playwright/test").APIRequestContext) => {
  test.skip(site.features?.github === "off", "site.yaml turns the GitHub panels off");
  const linked = (await servedProjects(request)).find((project) => {
    const repo = githubRepo(project);
    return repo && isServedOwner(site, repo.owner) && !hasOwnPage(project.id);
  });
  test.skip(!linked, "no project links a repo the API serves");
  return linked!;
};

/** A README with everything that can't wrap: a wide table, a long URL, long code. */
const WIDE_README = [
  "# A README",
  "",
  `| ${Array.from({ length: 10 }, (_, i) => `column ${i}`).join(" | ")} |`,
  `|${" --- |".repeat(10)}`,
  `| ${Array.from({ length: 10 }, (_, i) => `value ${i}`).join(" | ")} |`,
  "",
  `See https://example.com/${"averylongpathsegment".repeat(10)} for more.`,
  "",
  "```",
  `const x = ${"call(".repeat(20)}${")".repeat(20)};`,
  "```",
].join("\n");

/** Plain fences and several token families, including nested tokens and diffs. */
const CODE_README = [
  WIDE_README,
  "",
  "```js",
  "// A comment",
  "class Example extends Base {",
  `  run() { console.log(\"${"a long value ".repeat(30)}\", true, 42); }`,
  "}",
  "```",
  "```diff",
  "+ added line",
  "- removed line",
  "```",
  "```css",
  '.example:hover, #example[data-state="ready"] { color: red !important; }',
  "```",
  "```markdown",
  "# Heading",
  "- **strong** and *emphasis*",
  "> a quote",
  "```",
  "```xml",
  '<a href="https://example.com">link</a>',
  "```",
].join("\n");

/**
 * A project page showing CODE_README in `theme`: its six code fences, once the
 * README is up. Skips where no project's README can show.
 */
const openCodeReadme = async (
  page: import("@playwright/test").Page,
  request: import("@playwright/test").APIRequestContext,
  theme: "light" | "dark",
) => {
  const linked = await linkedProject(request);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedTheme(page, theme);
  await page.route("**/api/v1/github/readme/**", (route) =>
    route.fulfill({ json: readmeAnswer(CODE_README) }),
  );
  await page.route("**/api/v1/github/repo/**", (route) => route.fulfill(NO_REPO_ANSWER));
  await page.goto(`/projects/${linked.id}`);
  await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^$/);

  await page.locator("details.readme-disclosure > summary").click();
  const fences = page.locator(".readme-code-block > code");
  await expect(fences).toHaveCount(6);
  return fences;
};

test.describe("README code readability", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  for (const theme of ["light", "dark"] as const) {
    test(`plain and highlighted code are readable and keyboard-focusable in ${theme} mode`, async ({
      page,
      request,
    }) => {
      const fences = await openCodeReadme(page, request, theme);
      await expect(fences.first()).not.toHaveClass(/hljs/);
      await expect(fences.nth(1)).toHaveClass(/hljs/);

      // Computed browser colors catch cascade regressions that jsdom cannot:
      // plain code used to inherit slate-800 on a slate-800 block (1:1).
      const contrast = await fences.evaluateAll((blocks) => {
        const luminance = (color: string) => {
          const rgb = color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
          const linear = rgb.map((value) => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
        };
        return blocks.flatMap((block) => [block, ...block.querySelectorAll("span")]).map((node) => {
          let surface: Element | null = node;
          let background = "transparent";
          while (surface) {
            background = getComputedStyle(surface).backgroundColor;
            if (background !== "transparent" && background !== "rgba(0, 0, 0, 0)") break;
            surface = surface.parentElement;
          }
          const foreground = getComputedStyle(node).color;
          const a = luminance(foreground);
          const b = luminance(background);
          return {
            token: node.className || "plain code",
            foreground,
            background,
            ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
          };
        });
      });
      for (const sample of contrast) {
        expect(sample.ratio, JSON.stringify(sample)).toBeGreaterThanOrEqual(4.5);
      }

      // Both long fences are focusable scroll boxes, and the page doesn't
      // overflow around them.
      for (const fence of [fences.first(), fences.nth(1)]) {
        await expect(fence).toHaveAttribute("tabindex", "0");
        await fence.focus();
        await expect(fence).toBeFocused();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    });
  }

  test("plain and highlighted code scroll with the arrow keys once focused", async ({
    page,
    request,
    isMobile,
  }) => {
    test.skip(
      isMobile,
      "arrow-key scrolling: a phone has no arrow keys, and Playwright's WebKit doesn't scroll on them",
    );
    // One theme: the keys don't depend on it.
    const fences = await openCodeReadme(page, request, "light");

    // Both long fences scroll the focused element itself, not the page.
    for (const fence of [fences.first(), fences.nth(1)]) {
      await fence.focus();
      await expect(fence).toBeFocused();
      await fence.press("ArrowRight");
      await expect.poll(() => fence.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});

test.describe("A deep-linked project page while /api/features answers (#189 M21)", () => {
  test("doesn't shift when the answer lands", async ({ page, request }) => {
    const linked = await linkedProject(request);

    // GitHub never answers, so the panels' skeletons stay put and only the
    // answer could move anything. The answer is held until the footer's first
    // offset is in, so it lands while the footer is sampled.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let answered = false;
    await page.route("**/api/features", async (route) => {
      await held;
      await route.fulfill({ json: { regenerate: true, github: true } });
      answered = true;
    });
    await page.exposeFunction("answerFeatures", release);
    await page.route("**/api/v1/github/**", () => new Promise(() => {}));
    await page.goto(`/projects/${linked.id}`);
    await expect(page.locator(".project-footer")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    const tops = await page.evaluate(
      () =>
        new Promise<number[]>((resolve) => {
          const { answerFeatures } = window as unknown as { answerFeatures: () => Promise<void> };
          const seen: number[] = [];
          const start = performance.now();
          const sample = () => {
            seen.push(document.querySelector<HTMLElement>(".project-footer")!.offsetTop);
            if (seen.length === 1) void answerFeatures();
            if (performance.now() - start < 2500) requestAnimationFrame(sample);
            else resolve(seen);
          };
          requestAnimationFrame(sample);
        }),
    );
    expect(answered, "the answer went out while the footer was sampled").toBe(true);
    expect(new Set(tops).size, `the footer's offsets: ${[...new Set(tops)].join(", ")}`).toBe(1);
    await expect(page.locator("#repository"), "the page took the answer").toBeAttached();
  });
});

test.describe("A project page on a phone (final UI review)", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("keeps a wide README on the screen, and the stats where they loaded", async ({
    page,
    request,
  }) => {
    const linked = await linkedProject(request);

    let answerRepo!: () => void;
    const repoAsked = new Promise<void>((resolve) => (answerRepo = resolve));
    await page.route("**/api/v1/github/repo/**", async (route) => {
      await repoAsked;
      await route.fulfill({ json: REPO_ANSWER });
    });
    await page.route("**/api/v1/github/readme/**", (route) =>
      route.fulfill({ json: readmeAnswer(WIDE_README) }),
    );
    await page.goto(`/projects/${linked.id}`);

    // The stats take the room they'll fill before they arrive, so nothing
    // below them moves when they do.
    const loading = page.getByRole("status", { name: /loading repository stats/i });
    await expect(loading).toBeVisible();
    const before = (await loading.boundingBox())!.height;
    answerRepo();
    await expect(loading).toBeHidden();
    const after = (await page.locator(".repo-stats").boundingBox())!.height;
    expect(Math.abs(after - before), `${before}px loading, ${after}px loaded`).toBeLessThanOrEqual(1);

    // The README stays on the screen, and hides none of itself past its own
    // edge: the table scrolls in a box of its own, and the URL wraps. (The
    // layout clips sideways overflow, so the page's scroll width can't tell.)
    await page.locator("details.readme-disclosure > summary").click();
    const table = page.getByRole("table");
    await expect(table).toBeVisible();
    const card = (await page.getByRole("article").boundingBox())!;
    expect(card.x + card.width).toBeLessThanOrEqual(375);
    expect(
      await table.evaluate((el) => {
        const box = el.parentElement!;
        return getComputedStyle(box).overflowX === "auto" && box.scrollWidth > box.clientWidth;
      }),
    ).toBe(true);
    const url = (await page.getByRole("link", { name: /example\.com/ }).boundingBox())!;
    expect(url.x + url.width).toBeLessThanOrEqual(card.x + card.width);
  });
});

test.describe("A project page whose repo has no README", () => {
  test("leaves out its readme section, and logs no failed request", async ({
    page,
    request,
  }) => {
    const linked = await linkedProject(request);

    // A reply with an error status is what the console logs as a failed
    // request. (Playwright's Chromium reports the 204 below as an aborted
    // request, so `requestfailed` can't stand in for that.)
    const failed: string[] = [];
    page.on("response", (response) => {
      if (response.status() >= 400) failed.push(`${response.url()}: ${response.status()}`);
    });

    // The proxy's answer for a repo with no README: a 204, with no body. It
    // waits until the section has shown, so it's the answer that takes it away.
    let answerReadme!: () => void;
    const readmeAsked = new Promise<void>((resolve) => (answerReadme = resolve));
    await page.route("**/api/v1/github/readme/**", async (route) => {
      await readmeAsked;
      await route.fulfill({ status: 204 });
    });
    await page.route("**/api/v1/github/repo/**", (route) => route.fulfill({ json: REPO_ANSWER }));
    await page.goto(`/projects/${linked.id}`);

    const readme = page.locator("#readme");
    await expect(readme).toBeVisible();
    const answered = page.waitForResponse("**/api/v1/github/readme/**");
    answerReadme();
    await answered;
    await expect(readme).toHaveCount(0);
    // The repo's figures still show.
    await expect(page.locator("#repository")).toContainText(REPO_ANSWER.language);
    expect(failed).toEqual([]);
  });
});

test.describe("/projects while the projects load (final UI review)", () => {
  test("the rows stay where the skeleton stood", async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(`**${PROJECT_CATALOGUE_PATH}`, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/projects");

    const skeleton = page.getByRole("status", { name: /loading projects/i });
    await expect(skeleton).toBeVisible();
    const box = async (locator: import("@playwright/test").Locator) =>
      (await locator.boundingBox())!;
    const featuredStandIn = await box(skeleton.locator(".project-featured"));
    const rowStandIn = await box(skeleton.locator(".project-rows > *").first());
    release();
    await expect(firstProjectLink(page, ".projects-page")).toBeVisible();

    // The featured card lands where its stand-in stood, at its width; the
    // page's width doesn't follow its content.
    if (FEATURED) {
      const featured = await box(page.locator(".projects-page article.project-featured"));
      expect(featured.y).toBeCloseTo(featuredStandIn.y, 0);
      expect(featured.x).toBeCloseTo(featuredStandIn.x, 0);
      expect(featured.width).toBeCloseTo(featuredStandIn.width, 0);
    }
    // And the rows in their stand-ins' column, at their width. (Not their
    // top: the featured card's description wraps to as many lines as the fonts
    // make it, which the skeleton can't know.)
    if (REGULAR_PROJECT_COUNT > 0) {
      const row = await box(page.locator(".projects-page .project-rows > .project-row").first());
      expect(row.x).toBeCloseTo(rowStandIn.x, 0);
      expect(row.width).toBeCloseTo(rowStandIn.width, 0);
    }
  });
});

test.describe("A project page while the projects load", () => {
  test("its hero lands where its stand-in stood, in the stand-in's colours", async ({
    page,
    request,
  }) => {
    // The first project: on this site Claudlobby, on the example a standard page.
    const [project] = await servedProjects(request);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(`**${PROJECT_CATALOGUE_PATH}`, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`/projects/${project.id}`);

    const standIn = page.getByRole("status", { name: "Loading project" }).locator(".page-hero");
    await expect(standIn).toBeVisible();
    const before = (await standIn.boundingBox())!;
    const background = await standIn.evaluate((el) => getComputedStyle(el).backgroundColor);
    release();

    const hero = page.locator(".page-hero").filter({ has: page.locator("h1") });
    await expect(hero).toBeVisible();
    const after = (await hero.boundingBox())!;
    for (const key of ["x", "y", "width"] as const) {
      expect(after[key], key).toBeCloseTo(before[key], 0);
    }
    await expect(hero).toHaveCSS("background-color", background);
  });

  test("a standard project's hero sits close under its breadcrumbs", async ({
    page,
    request,
  }) => {
    let id = SINGLE_PROJECT.id;
    if (HAS_STANDARD_PROJECT) {
      const project = (await servedProjects(request)).find(({ id }) => !hasOwnPage(id));
      expect(project, "index.yaml lists a project on the standard page").toBeDefined();
      id = project!.id;
    } else {
      await page.route(`**${PROJECT_CATALOGUE_PATH}`, (route) => route.fulfill(SINGLE_CATALOGUE));
    }
    await page.goto(`/projects/${id}`);
    await expect(page.locator(".page-hero h1")).toBeVisible();
    await expect(page.locator(".page-hero")).toHaveCSS("padding-top", "0px");
  });
});

const SINGLE_PROJECT = {
  id: "featured-fixture",
  title: "A featured fixture",
  description: "The only listed project.",
  category: "tool",
};
const SINGLE_CATALOGUE = catalogueResponse({
  "index.yaml": { projects: ["fixture.yaml"], featured: "fixture.yaml" },
  "fixture.yaml": SINGLE_PROJECT,
});

test("a featured-only catalogue opens its sole detail and returns to the list", async ({ page }) => {
  await page.route(`**${PROJECT_CATALOGUE_PATH}`, (route) => route.fulfill(SINGLE_CATALOGUE));
  await page.goto("/projects");

  const path = `/projects/${SINGLE_PROJECT.id}`;
  const featured = page.locator(".projects-page .project-featured");
  const link = featured.locator(`a[href="${path}"]`);
  const rows = page.locator(".projects-page a.project-row-link");
  await expect(link).toBeVisible();
  await expect(link).toHaveCount(1);
  await expect(featured).toHaveCount(1);
  await expect(rows).toHaveCount(0);
  await link.click();
  await expect(page).toHaveURL(path);
  await expect(page.getByRole("heading", { level: 1, name: SINGLE_PROJECT.title })).toBeVisible();

  await page.getByRole("navigation", { name: "Breadcrumb" }).locator('a[href="/projects"]').click();
  await expect(page).toHaveURL("/projects");
  await expect(link).toBeVisible();
  await expect(featured).toHaveCount(1);
  await expect(rows).toHaveCount(0);
});

test.describe("Projects that won't load (#190 M23)", () => {
  for (const [pageType, path] of [
    ["index", "/projects"],
    ["detail", undefined],
    ["home", "/"],
  ] as const) {
    test(`the ${pageType} offers a working retry after a catalogue failure`, async ({ page }) => {
      test.skip(
        pageType === "home" && !site.sections.some(({ id }) => id === "projects"),
        "the site shows no projects section",
      );
      const scope = page.locator(pageType === "home" ? "#projects" : "main");
      await page.route(`**${PROJECT_CATALOGUE_PATH}`, (route) => route.fulfill({ status: 503 }));
      await page.goto(path ?? firstProjectPath());

      const error = scope.getByRole("alert");
      await expect(error).toContainText(PROJECT_CATALOGUE_PATH.slice(1));
      const retry = scope.getByRole("button", { name: /retry/i });
      await expect(retry).toBeVisible();
      await page.unroute(`**${PROJECT_CATALOGUE_PATH}`);
      await retry.click();
      await expect(error).toHaveCount(0);
      if (pageType === "detail") {
        await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: /projects/i })).toBeVisible();
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      } else {
        await expect(firstProjectLink(page, pageType === "home" ? "#projects" : ".projects-page")).toBeVisible();
      }
    });
  }
});
