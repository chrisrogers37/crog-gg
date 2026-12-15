import type { APIRequestContext } from "@playwright/test";
import { test, expect, readmeAnswer, REPO_ANSWER, catalogueResponse } from "./fixtures";
import { hasOwnPage } from "../src/content/ownPages";
import { githubRepo } from "../src/utils/projectLinks";
import { PROJECT_CATALOGUE_PATH } from "../src/utils/projectLoader";
import { authoredCatalogue, cardOf, servedProjects, site } from "./site";

/**
 * The crawler's view (#174): each page's raw HTML with no JavaScript run,
 * fetched from a production build under `vite preview` (see the "prerender"
 * project in playwright.config.ts), so this exercises what the build plugin
 * actually writes. It checks structure (which tags, naming which URL), not
 * copy. The 404 *status* comes from Vercel's routing and preview cannot
 * reproduce it, so only the 404 page's head is checked here.
 */

/** The entities renderHead escapes, decoded the way a browser does. */
const decode = (text: string | undefined) =>
  text
    ?.replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");

const readHead = async (request: APIRequestContext, path: string) => {
  const response = await request.get(path);
  expect(response.status(), `${path} status`).toBe(200);
  const html = await response.text();
  const first = (pattern: RegExp) => html.match(pattern)?.[1];
  return {
    title: decode(first(/<title>([^<]*)<\/title>/)),
    description: first(/name="description" content="([^"]*)"/),
    canonical: first(/rel="canonical" href="([^"]+)"/),
    ogTitles: html.match(/property="og:title"/g)?.length ?? 0,
    ogImage: first(/property="og:image" content="([^"]+)"/),
    twitterCard: first(/name="twitter:card" content="([^"]+)"/),
    robots: first(/name="robots" content="([^"]+)"/),
  };
};

const expectLandingHead = async (
  request: APIRequestContext,
  path: string,
) => {
  const head = await readHead(request, path);
  expect(head.title, `${path} title`).toBeTruthy();
  expect(head.description, `${path} description`).toBeTruthy();
  expect(head.ogTitles, `${path} og:title count`).toBe(1);
  expect(head.twitterCard, `${path} twitter:card`).toBe("summary_large_image");
  // Crawlers resolve nothing, so the card image must be an absolute URL: the
  // site's card (or the page's own), on its canonical origin.
  expect(head.ogImage, `${path} og:image`).toBe(`${site.site.url}${cardOf(path).path}`);
  expect(head.robots, `${path} robots`).toBeUndefined();
  expect(new URL(head.canonical ?? "").pathname, `${path} canonical`).toBe(path);
  return head;
};

test.describe("Prerendered heads", () => {
  test("home and the projects ship their own heads, and /about none", async ({
    request,
  }) => {
    for (const path of ["/", "/projects"]) {
      await expectLandingHead(request, path);
    }
    // vercel.json sends /about home (router.test.tsx holds it to that), so
    // the build writes no page for it, and the sitemap names none.
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).not.toMatch(/\/about</);
  });

  test("the generated catalogue contains the exact indexed source text", async ({ request }) => {
    const response = await request.get(PROJECT_CATALOGUE_PATH);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/json");
    expect(await response.json()).toEqual(authoredCatalogue());
  });

  test("a cold detail visit uses one catalogue response and never needs raw project YAML", async ({
    page, request,
  }) => {
    const [project] = await servedProjects(request);
    const rawRequests: string[] = [];
    const catalogueResponses: number[] = [];
    await page.route("**/content/projects/*.yaml", (route) => {
      rawRequests.push(route.request().url());
      return route.fulfill({ status: 503 });
    });
    page.on("response", (response) => {
      if (new URL(response.url()).pathname === PROJECT_CATALOGUE_PATH) {
        catalogueResponses.push(response.status());
      }
    });
    await page.goto(`/projects/${project.id}`);
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(rawRequests).toEqual([]);
    expect(catalogueResponses).toEqual([200]);
  });

  test("standard details defer the built README renderer until opening", async ({ page, request }) => {
    test.skip(site.features?.github === "off", "This site hides GitHub panels");
    const owners = [site.github.username, ...(site.github.allowed_owners ?? [])].map((name) => name.toLowerCase());
    const standardProjects = (await servedProjects(request)).filter(({ id }) => !hasOwnPage(id));
    const servedRepo = [...standardProjects].reverse().find((entry) => {
      const repo = githubRepo(entry);
      return repo && owners.includes(repo.owner.toLowerCase());
    });
    const project = servedRepo ?? standardProjects[0];
    test.skip(!project, "This site has no standard detail route");
    if (!servedRepo) {
      // The fictional site has no GitHub project. Give an existing route a
      // synthetic repository while exercising the actual production bundle.
      await page.route(`**${PROJECT_CATALOGUE_PATH}`, (route) => route.fulfill(catalogueResponse({
        "index.yaml": { projects: ["readme.yaml"] },
        "readme.yaml": {
          id: project.id, title: project.title, description: project.description,
          category: project.category, technologies: project.technologies,
          github: `https://github.com/${site.github.username}/sample`,
        },
      })));
    }
    await page.route("**/api/v1/github/repo/**", (route) => route.fulfill({ json: REPO_ANSWER }));
    await page.route("**/api/v1/github/readme/**", (route) => route.fulfill({
      json: readmeAnswer("# Sample README\n\nThis article renders on request."),
    }));

    const requested: string[] = [];
    page.on("request", (entry) => requested.push(new URL(entry.url()).pathname));
    const renderer = /\/(ReadmeArticle|vendor-markdown)-/;
    await page.goto(`/projects/${project!.id}`);
    const summary = page.getByText("read full README", { exact: true });
    await expect(summary).toBeVisible();
    await expect(page.locator("#readme article")).toHaveCount(0);
    expect(requested.filter((path) => renderer.test(path))).toEqual([]);
    expect(requested.filter((path) => path.includes("vendor-motion-"))).toEqual([]);

    await summary.press("Enter");
    await expect(page.locator("#readme").getByRole("heading", { name: "Sample README" })).toBeVisible();
    expect(requested.some((path) => path.includes("ReadmeArticle-") && path.endsWith(".js"))).toBe(true);
    expect(requested.some((path) => path.includes("vendor-markdown-") && path.endsWith(".js"))).toBe(true);
    expect(requested.filter((path) => path.includes("/api/v1/github/readme/"))).toHaveLength(1);
  });

  for (const dedicated of [true, false]) {
    test(`loads home YAML only on first SPA entry to home from a ${dedicated ? "dedicated" : "standard"} detail`, async ({
      page, request,
    }) => {
      const project = (await servedProjects(request)).reverse().find(({ id }) => hasOwnPage(id) === dedicated);
      test.skip(!project, "This site has no project with the requested page template");
      await page.route("**/api/v1/github/repo/**", (route) => route.fulfill({ json: REPO_ANSWER }));
      await page.route("**/api/v1/github/readme/**", (route) => route.fulfill({ status: 204 }));

      const requested: string[] = [];
      page.on("request", (entry) => requested.push(new URL(entry.url()).pathname));
      const homeYaml = () => requested.filter((path) => /^\/content\/(bio|timeline|showcase)\.yaml$/.test(path));
      const catalogues = () => requested.filter((path) => path === PROJECT_CATALOGUE_PATH);
      const detailPath = `/projects/${project!.id}`;
      await page.goto(detailPath);
      const mainHeading = page.getByRole("heading", { level: 1 });
      await expect(mainHeading).toBeVisible();
      expect(homeYaml()).toEqual([]);
      expect(requested.filter((path) => path.includes("vendor-motion-"))).toEqual([]);
      expect(catalogues()).toHaveLength(1);

      const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
      await breadcrumb.locator('a[href="/"]').click();
      await expect(page).toHaveURL(/\/$/);
      await expect(breadcrumb).toHaveCount(0);
      await expect(mainHeading).toBeVisible();
      expect(homeYaml().sort()).toEqual(["/content/bio.yaml", "/content/showcase.yaml", "/content/timeline.yaml"]);
      expect(catalogues()).toHaveLength(1);

      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`${detailPath}$`));
      await breadcrumb.locator('a[href="/"]').click();
      await expect(page).toHaveURL(/\/$/);
      await expect(mainHeading).toBeVisible();
      expect(homeYaml()).toHaveLength(3);
      expect(catalogues()).toHaveLength(1);
    });
  }

  test("every indexed project ships a head naming that project", async ({
    request,
  }) => {
    const projects = await servedProjects(request);
    expect(projects.length).toBeGreaterThan(0);

    for (const project of projects) {
      const head = await expectLandingHead(request, `/projects/${project.id}`);
      expect(head.title).toContain(project.title);
    }
  });

  test("the sitemap lists every landing page on the canonical host, and robots points at it", async ({
    request,
  }) => {
    const canonical = await readHead(request, "/");
    const origin = new URL(canonical.canonical ?? "").origin;

    const sitemap = await (await request.get("/sitemap.xml")).text();
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs.length).toBeGreaterThan(2);
    const projectPaths = locs.map((loc) => new URL(loc).pathname)
      .filter((pathname) => pathname.startsWith("/projects/"));
    const expectedPaths = (await servedProjects(request)).map(({ id }) => `/projects/${id}`);
    expect(projectPaths.sort()).toEqual(expectedPaths.sort());
    for (const loc of locs) {
      expect(new URL(loc).origin, loc).toBe(origin);
      // Every URL it lists is a page the build wrote.
      await expectLandingHead(request, new URL(loc).pathname);
    }

    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain(`Sitemap: ${origin}/sitemap.xml`);
  });

  test("the 404 page is noindex and names no canonical", async ({
    request,
  }) => {
    const head = await readHead(request, "/404.html");
    expect(head.robots).toContain("noindex");
    expect(head.canonical).toBeUndefined();
  });

  test("the shared shell does not preload motion or Markdown on every route", async ({ request }) => {
    for (const path of ["/", "/projects", "/404.html"]) {
      const html = await (await request.get(path)).text();
      const preloads = html.match(/<link[^>]+rel="modulepreload"[^>]*>/g) ?? [];
      expect(preloads.length, path).toBeGreaterThan(0);
      expect(preloads.join(" "), path).not.toMatch(/vendor-(motion|markdown)/);
    }
  });

  test("the assets the heads point at exist with real content types", async ({
    request,
  }) => {
    // The card and the Person schema's photo, from site.yaml, and what
    // index.html links: each served with an image or JSON type.
    for (const [path, type] of [
      [site.seo.image.path, "image/"],
      [site.owner.image, "image/"],
      ["/apple-touch-icon.png", "image/png"],
      ["/manifest.json", "application/json"],
      // Each project's own card.
      ...(await servedProjects(request)).flatMap(({ share_card: card }) =>
        card ? [[card.path, "image/png"]] : [],
      ),
    ]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      expect(response.headers()["content-type"], path).toContain(type);
    }
  });
});
