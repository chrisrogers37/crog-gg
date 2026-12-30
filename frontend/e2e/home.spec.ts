import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { PROJECT_CATALOGUE_PATH } from "../src/utils/projectLoader";
import { REGULAR_PROJECT_COUNT, SECTIONS, SUMMON, bio, expectBelowHeader, firstProjectLink, firstProjectPath, named, site } from "./site";

/**
 * Home page E2E tests: the owner's page, one column (the redesign).
 *
 * Philosophy: test structure and behavior, not copy. The specs read the
 * site's own sections and bio, so they pass on any site and fail only on a
 * broken one.
 */

/** Turns scroll anchoring off, as Safari has none. */
const noScrollAnchoring = (page: Page) =>
  page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "* { overflow-anchor: none !important; }";
      document.head.append(style);
    });
  });

/** Resolves once the window has stopped scrolling for half a second. */
const scrollStopped = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = window.scrollY;
        let since = performance.now();
        const tick = (now: number) => {
          if (window.scrollY !== last) {
            last = window.scrollY;
            since = now;
          }
          if (now - since >= 500) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );

test.describe("Home page", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("leads with one h1 and the owner's photo", async ({ page }) => {
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator(".home-photo")).toBeVisible();
  });

  test("shows site.yaml's sections in its order, each headed by its label", async ({ page }) => {
    for (const { id, label } of SECTIONS) {
      await expect(page.locator(`#${id} h2`), id).toHaveText(named(label));
    }
    const tops = await Promise.all(
      SECTIONS.map(async ({ id }) => (await page.locator(`#${id}`).boundingBox())!.y),
    );
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  });

  test("its contact link lands on the contact section, below the sticky header", async ({ page }) => {
    // Instant scrolling, so the check below sees where the jump lands.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator('.page-hero a[href="#contact"]').click();
    await expect(page).toHaveURL(/#contact$/);

    await expectBelowHeader(page, "#contact h2");
  });

  test("links the email address, and the socials in new tabs", async ({ page }) => {
    await expect(page.locator('#contact a[href^="mailto:"]')).toBeVisible();
    const social = page.locator('#contact a[target="_blank"]').first();
    await expect(social).toBeVisible();
    // Every new-tab link on the page has noopener, not just the contact section's.
    await expect(page.locator('a[target="_blank"]:not([rel~="noopener"])')).toHaveCount(0);
  });

  test("shows the location exactly when the bio has one", async ({ page }) => {
    await expect(page.locator("#contact")).toBeVisible();
    const location = page.locator("#contact > .page-note");
    await expect(location).toHaveCount(bio.location ? 1 : 0);
  });

  test("its project rows open their pages on the site (#196 M43)", async ({ page }) => {
    test.skip(!SECTIONS.some(({ id }) => id === "projects"), "the site shows no projects section");
    const card = REGULAR_PROJECT_COUNT
      ? page.locator("#projects a.project-row-link").first()
      : firstProjectLink(page, "#projects");
    const href = await card.getAttribute("href");
    await expect(page.locator(`#projects a[href="${href}"]`)).toHaveCount(1);
    if (!REGULAR_PROJECT_COUNT) expect(href).toBe(firstProjectPath());
    expect(href).toMatch(/^\/projects\/[a-z0-9-]+$/);
    await card.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
  });

  test("offers SUMMON under the About text", async ({ page }) => {
    test.skip(!SUMMON, "site.yaml turns SUMMON off");
    await expect(page.locator("#about .generate-btn")).toBeVisible();
    const invitation = page.locator("#about .regeneration-invitation");
    if (bio.regenerate_invitation) {
      await expect(invitation).toHaveText(bio.regenerate_invitation);
    } else {
      await expect(invitation).toHaveCount(0);
    }
  });

  test("has the site's footer", async ({ page }) => {
    await expect(page.locator("footer.footer")).toBeVisible();
  });
});

test.describe("A shared link to a section", () => {
  test("opens on it, with its heading below the header", async ({ page }) => {
    const last = SECTIONS[SECTIONS.length - 1];
    // Mid-page or further, so the browser can bring the section all the way
    // up: only the sections' scroll margin keeps the heading out from under
    // the header.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/#${last.id}`);
    await expectBelowHeader(page, `#${last.id} h2`);
  });

  test("to the contact section waits for the photo strip at its top", async ({ page }) => {
    // showcase.yaml last of all, as on a slow network: answered once every
    // other content file has and the page is up. And no scroll anchoring
    // (Safari has none), so nothing but the wait keeps the heading in place.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/content/showcase.yaml", async (route) => {
      await held;
      await route.continue();
    });
    await noScrollAnchoring(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const others = [
      "bio.yaml",
      "timeline.yaml",
    ].map((file) => page.waitForResponse(`**/content/${file}`));
    others.push(page.waitForResponse(`**${PROJECT_CATALOGUE_PATH}`));
    const stripIn = page.waitForResponse("**/content/showcase.yaml");
    await page.goto("/#contact");
    await Promise.all(others);
    await expect(page.locator("#contact h2")).toBeAttached();
    release();
    await stripIn;
    await expectBelowHeader(page, "#contact h2");

    // Where the jump put it, after the strip: at its scroll margin below the
    // header, or as far up as the page's end lets it go.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const contact = document.getElementById("contact")!;
          const offset =
            contact.getBoundingClientRect().top - parseFloat(getComputedStyle(contact).scrollMarginTop);
          const end = document.documentElement.scrollHeight - window.innerHeight;
          return Math.abs(offset) <= 2 || window.scrollY >= end - 1;
        }),
      )
      .toBe(true);
  });
});

test.describe("Its contact link, tapped as the page opens", () => {
  test("lands on the photo strip, with the contact links under it and none of the player above", async ({ page }) => {
    // A phone's first visit: the iPhone 13's screen, the site's smooth
    // scrolling, no scroll anchoring (Safari has none), and SUMMON's answer
    // arriving after the tap, as on a slow network.
    let answer!: () => void;
    const tapped = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/features", async (route) => {
      await tapped;
      await route.fulfill({ json: { regenerate: true, github: true } });
    });
    await noScrollAnchoring(page);
    await page.setViewportSize({ width: 390, height: 664 });
    const files = [
      "bio.yaml",
      "timeline.yaml",
      "showcase.yaml",
    ].map((file) => page.waitForResponse(`**/content/${file}`));
    files.push(page.waitForResponse(`**${PROJECT_CATALOGUE_PATH}`));
    await page.goto("/");
    await Promise.all(files);
    await expect(page.locator(".image-showcase")).toBeAttached();
    const journey = () => page.evaluate(() => document.getElementById("journey")?.offsetHeight);
    const before = await journey();

    await page.locator('.page-hero a[href="#contact"]').click();
    answer();
    if (SUMMON) await expect(page.locator("#about .generate-btn")).toBeAttached();
    await scrollStopped(page);

    // The jump went past the journey: its skills kept their places, so it grew
    // no taller and pushed nothing down.
    expect(await journey()).toBe(before);

    // Where it ends, once the page is still: the whole strip below the header,
    // the contact heading under it, and none of the player above.
    await expect(page.locator(".image-showcase")).toBeInViewport({ ratio: 1 });
    await expectBelowHeader(page, ".image-showcase");
    await expect(page.locator("#contact h2")).toBeInViewport();
    if (site.music.embed) {
      const header = (await page.locator("header.compact-header").boundingBox())!;
      const player = (await page.locator(".spotify-embed").boundingBox())!;
      expect(player.y + player.height).toBeLessThanOrEqual(header.y + header.height);
    }
  });
});

test.describe("/about, where the owner's page was", () => {
  test("sends its old links home", async ({ page }) => {
    await page.goto("/about");
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});

test.describe("Where SUMMON isn't served (#189 M21)", () => {
  // What a deployment with no OpenAI key or no Upstash answers.
  test.use({ features: { regenerate: false, github: true } });

  test("the page offers neither the regenerate button nor its invitation", async ({ page }) => {
    test.skip(site.features?.regenerate === "on", "site.yaml shows it whatever the API says");
    await page.goto("/");
    await expect(page.locator("#about")).toBeVisible();
    await expect(page.locator(".generate-btn")).toHaveCount(0);
    await expect(page.locator(".regeneration-invitation")).toHaveCount(0);
  });

  test("keeps both hidden while the features request waits and after it times out", async ({ page }) => {
    test.skip(site.features?.regenerate === "on", "site.yaml shows it whatever the API says");
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/features", async (route) => {
      await held;
      await route.abort().catch(() => {}); // The browser already aborted the request.
    });
    const timedOut = page.waitForEvent("requestfailed", (request) =>
      request.url().endsWith("/api/features"),
    );
    try {
      await page.goto("/");
      await expect(page.locator("#about .about-text")).toBeVisible();
      await expect(page.locator("#about .generate-btn, #about .regeneration-invitation")).toHaveCount(0);
      await timedOut;
      await expect(page.locator("#about .generate-btn, #about .regeneration-invitation")).toHaveCount(0);
    } finally {
      release();
    }
  });
});

test("preserves the invitation when regenerating and resetting About", async ({ page }) => {
  test.skip(!SUMMON, "site.yaml turns SUMMON off");
  await page.route("**/api/limits", (route) => route.fulfill({ json: { cooldown_remaining: 0 } }));
  const rewritten = "The rewritten About.";
  await page.route("**/api/regenerate", (route) =>
    route.fulfill({
      json: {
        success: true,
        content: { about: { about_text: rewritten, regenerate_invitation: "A made-up invitation." } },
      },
    }),
  );
  await page.goto("/");
  const about = page.locator("#about");
  const body = about.locator(".about-text");
  const invitation = about.locator(".regeneration-invitation");
  const checkInvitation = () => bio.regenerate_invitation
    ? expect(invitation).toHaveText(bio.regenerate_invitation)
    : expect(invitation).toHaveCount(0);

  await checkInvitation();
  await about.locator(".generate-btn").click();
  await expect(body).toHaveText(rewritten);
  await checkInvitation();

  await about.locator(".reset-btn").click();
  await expect(body.locator("p")).toHaveText(bio.about_text.trim().split(/\n\s*\n/));
  await checkInvitation();
});

test("a contact-only rewrite can be undone or restored by another rewrite", async ({ page }) => {
  test.skip(!SUMMON, "site.yaml turns SUMMON off");
  test.skip(!bio.location, "the bio has no contact location to rewrite");
  const rewrittenLocation = `${bio.location} by moonlight`;
  const rewrittenAbout = "The rewritten About.";
  const replies = [
    { location: rewrittenLocation },
    { location: rewrittenLocation, about_text: rewrittenAbout },
    { about_text: bio.about_text },
    { location: bio.location },
  ];
  await page.route("**/api/limits", (route) => route.fulfill({ json: { cooldown_remaining: 0 } }));
  await page.route("**/api/regenerate", (route) =>
    route.fulfill({ json: { success: true, content: { about: replies.shift() } } }),
  );

  await page.goto("/");
  const location = page.locator("#contact > .page-note");
  const summon = page.locator("#about .generate-btn");
  const reset = page.locator("#about .reset-btn");
  const about = page.locator("#about .about-text");
  const originalParagraphs = bio.about_text.trim().split(/\n\s*\n/);
  const checkOriginalAbout = async () => {
    await expect(about.locator("p")).toHaveText(originalParagraphs);
    for (const { label, section } of site.hero.about_links ?? []) {
      await expect(about.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", `#${section}`);
    }
  };

  await summon.click();
  await expect(location).toHaveText(rewrittenLocation);
  await checkOriginalAbout();
  await reset.click();
  await expect(location).toHaveText(bio.location!);

  await summon.click();
  await expect(about).toHaveText(rewrittenAbout);
  await expect(location).toHaveText(rewrittenLocation);
  await summon.click();
  await checkOriginalAbout();
  await expect(location).toHaveText(rewrittenLocation);
  await expect(reset).toBeVisible();

  await summon.click();
  await expect(location).toHaveText(bio.location!);
  await expect(reset).toHaveCount(0);
});

test.describe("One file that won't load (#190 M23)", () => {
  test("a timeline that won't load leaves the page up, and the journey names it", async ({ page }) => {
    test.skip(!SECTIONS.some(({ id }) => id === "journey"), "the site shows no journey");
    await page.route("**/content/timeline.yaml", (route) => route.fulfill({ status: 404 }));
    await page.goto("/");

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const journey = page.locator("#journey");
    await expect(journey.getByRole("alert")).toContainText("content/timeline.yaml");
    await expect(journey.getByRole("button", { name: /retry/i })).toBeVisible();
  });
});

test("the listening list uses the authored links and loads the player on demand", async ({ page }) => {
  const tracks = site.music.tracks ?? [];
  test.skip(!tracks.length || !SECTIONS.some(({ id }) => id === "music"), "no curated music list");
  await page.goto("/");
  const links = page.locator("#music .music-tracks a");
  await expect(links).toHaveCount(tracks.length);
  for (const [index, track] of tracks.entries()) {
    await expect(links.nth(index)).toHaveAttribute("href", track.url);
    await expect(links.nth(index)).toContainText(track.title);
  }
  if (site.music.embed) {
    const frame = page.locator("#music iframe");
    const disclosure = page.locator("#music summary");
    await disclosure.scrollIntoViewIfNeeded();
    await expect(frame).toHaveCount(0);
    await disclosure.click();
    await expect(frame).toHaveAttribute("src", site.music.embed);
  }
});
