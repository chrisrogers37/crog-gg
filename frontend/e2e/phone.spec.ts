import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "@playwright/test";
import { test, expect, catalogueResponse, readmeAnswer, REPO_ANSWER, seedTheme } from "./fixtures";
import { SECTIONS, SUMMON, site } from "./site";

/**
 * The pages of their own whose hero buttons are pressed below. The Design
 * audit (.github/design-audit/audit.mjs) reads the same list, so a new page of
 * its own is added to own-page-buttons.json once.
 */
const OWN_PAGE_BUTTONS: { path: string; name: string; family: string; hero: string }[] = JSON.parse(
  fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "own-page-buttons.json"), "utf8"),
);

/**
 * Phone E2E Tests: what a thumb needs from the pages.
 *
 * Philosophy: structure and behaviour, found by role and by the classes the
 * code owns, never by the site's copy. A project page comes from a routed
 * fixture project (routeFixtureProject), so both sites show every control a
 * standard project page can.
 *
 * - sizes: every control a visitor taps is a 44px target.
 * - left edges: the journey's markers and a README's text start on the page's
 *   gutter, level with the headings.
 * - pressed: a control on a screen that can't hover shows that it is pressed,
 *   with no underline, and shows nothing for a hover; a button on a brand's
 *   own surface keeps its label readable while pressed.
 * - insets: the layout keeps clear of the notch and the home bar.
 * - env probe: what WebKit's iPhone profile reports for those insets.
 * - labels: SUMMON's labels sit on one line.
 * - home page: the hero's photo is a 64px circle beside the name, with the
 *   headline under both; the music player and the box that holds its place
 *   are Spotify's compact 152px at 768px and under; the About text is 0.95rem.
 *
 * The chromium project runs every group at the widths named. The webkit
 * project (an iPhone 13, 390px wide) runs sizes, left edges, the env probe and
 * the home page at its own width: a device profile is never resized.
 */

/** The widths phones are measured at; the iPhone profile is the middle one. */
const WIDTHS = [360, 390, 430] as const;
const IPHONE_WIDTH = 390;
const PHONE_HEIGHT = 844;
const NOT_RESIZED = "the iPhone profile is 390 wide; the other widths run in Chromium";

/**
 * A phone-sized page with reduced motion, so the menu and the journey are where
 * they end up at once. A device profile keeps its own size.
 */
async function phoneAt(page: Page, width: number, isMobile: boolean) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (!isMobile) await page.setViewportSize({ width, height: PHONE_HEIGHT });
}

/** The design audit also copies this spec onto a base revision that fetches YAML. */
async function routePhoneCatalogue(page: Page, files: Record<string, object>) {
  await page.route("**/content/projects/catalogue.json", (route) =>
    route.fulfill(catalogueResponse(files)),
  );
  for (const [file, json] of Object.entries(files)) {
    await page.route(`**/content/projects/${file}`, (route) => route.fulfill({ json }));
  }
}

const FIXTURE = "phone-fixture";

/**
 * Routes a standard project page with everything it can show: a repo the API
 * serves (the site's own GitHub owner, so either site serves it), its figures
 * and README, and a live demo that differs from its link.
 */
async function routeFixtureProject(page: Page) {
  await routePhoneCatalogue(page, {
    "index.yaml": { projects: [`${FIXTURE}.yaml`] },
    [`${FIXTURE}.yaml`]: {
      id: FIXTURE,
      title: "Phone fixture",
      description: "A fixture.",
      icon: "📱",
      category: "web-app",
      url: `https://github.com/${site.github.username}/${FIXTURE}`,
      demo: "https://demo.example.org/",
      technologies: ["TypeScript"],
    },
  });
  await page.route("**/api/v1/github/repo/**", (route) =>
    route.fulfill({ json: { ...REPO_ANSWER, language: "TypeScript" } }),
  );
  await page.route("**/api/v1/github/readme/**", (route) =>
    route.fulfill({ json: readmeAnswer("# A README\n\nA paragraph of text.") }),
  );
  await page.route("https://demo.example.org/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>A demo.</p>" }),
  );
}

/**
 * Routes three projects whose buttons wear a brand on the brand's own surface:
 * a featured card with a GitHub button, which no site's featured card has
 * yet, in Claudfather's colours, and Benzo and Groundskeeper, whose pages are
 * their own.
 */
async function routeBrandedProjects(page: Page) {
  const projects = {
    "brand-fixture.yaml": {
      id: "brand-fixture",
      title: "Brand fixture",
      description: "A fixture.",
      brand: "claudfather",
      category: "tool",
      github: `https://github.com/${site.github.username}/brand-fixture`,
      technologies: ["TypeScript"],
    },
    "benzo.yaml": {
      id: "benzo",
      title: "Benzo",
      description: "A fixture.",
      brand: "benzo",
      category: "app",
      url: "https://benzo.example.org/",
      github: `https://github.com/${site.github.username}/benzo`,
      technologies: ["Swift"],
    },
    "groundskeeper.yaml": {
      id: "groundskeeper",
      title: "Groundskeeper",
      description: "A fixture.",
      brand: "groundskeeper",
      category: "tool",
      url: `https://github.com/${site.github.username}/groundskeeper`,
    },
  };
  await routePhoneCatalogue(page, {
    "index.yaml": { projects: Object.keys(projects), featured: "brand-fixture.yaml" },
    ...projects,
  });
}

/** The mobile menu, open (the panel has slid in when this returns). */
async function openMenu(page: Page) {
  await page.getByRole("button", { name: "Open menu" }).click();
  const menu = page.getByRole("dialog", { name: "Mobile navigation" });
  await expect(menu).toBeVisible();
  await menu.evaluate((el) =>
    Promise.all(el.getAnimations().map((animation) => animation.finished)).then(() => undefined),
  );
  return menu;
}

test.describe("sizes", () => {
  /**
   * Half of 44px, less a tenth of a pixel: a 44px hit area passes, a 43px one
   * fails.
   */
  const REACH = 21.9;

  /**
   * That a tap anywhere in a 44px square centred on `control` lands on it. The
   * control is scrolled to the middle of the screen, and `elementFromPoint` at
   * the square's four corners must return the control or something inside it.
   * A padded box and a pseudo-element's hit area both pass; another element
   * overlapping the square fails, and so does a box under 44px.
   *
   * A box with rounded corners is hit-tested against its rect snapped to whole
   * pixels, which can sit up to a pixel from the fractional one, so a corner
   * counts when it lands on the control measured from the box's own centre or
   * from the centre of either snapped rect (rounded down, or to the nearest).
   */
  async function expectTapTarget(control: Locator, name: string) {
    const { box, misses } = await control.evaluate((el: HTMLElement, reach: number) => {
      el.scrollIntoView({ block: "center", behavior: "instant" });
      const rect = el.getBoundingClientRect();
      const centreOf = (snap: (value: number) => number) => ({
        x: (snap(rect.left) + snap(rect.right)) / 2,
        y: (snap(rect.top) + snap(rect.bottom)) / 2,
      });
      const centres = [centreOf((value) => value), centreOf(Math.floor), centreOf(Math.round)];
      const corners = [
        { label: "top left", dx: -1, dy: -1 },
        { label: "top right", dx: 1, dy: -1 },
        { label: "bottom left", dx: -1, dy: 1 },
        { label: "bottom right", dx: 1, dy: 1 },
      ];
      const misses: string[] = [];
      for (const { label, dx, dy } of corners) {
        const hits = centres.map(({ x, y }) => document.elementFromPoint(x + dx * reach, y + dy * reach));
        if (!hits.some((found) => found !== null && el.contains(found))) {
          const hit = hits[0];
          const found = hit
            ? `${hit.tagName.toLowerCase()}.${hit.getAttribute("class") ?? ""}`
            : "nothing";
          misses.push(`${label}: ${found}`);
        }
      }
      const round = (value: number) => Math.round(value * 10) / 10;
      return {
        box: `${round(rect.width)} x ${round(rect.height)} at (${round(rect.left)}, ${round(rect.top)})`,
        misses,
      };
    }, REACH);
    expect(misses, `${name}: its box is ${box}`).toEqual([]);
  }

  /** Every one of `controls` is a tap target, and there is at least one. */
  async function expectEachTapTarget(controls: Locator, name: string) {
    await expect(controls.first()).toBeVisible({ timeout: 15_000 });
    const all = await controls.all();
    for (const [index, control] of all.entries()) {
      await expectTapTarget(control, `${name} ${index + 1} of ${all.length}`);
    }
  }

  for (const width of WIDTHS) {
    test(`the header, the menu, the footer and the contact links are 44px targets at ${width}px`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile && width !== IPHONE_WIDTH, NOT_RESIZED);
      await phoneAt(page, width, isMobile);
      await page.goto("/");

      const hamburger = page.getByRole("button", { name: "Open menu" });
      await expectTapTarget(hamburger, "the menu button");
      await expectTapTarget(page.locator("header .nav-logo"), "the header's home link");

      const menu = await openMenu(page);
      const close = menu.getByRole("button", { name: "Close menu" });
      await expectTapTarget(close, "the menu's close button");
      await expectEachTapTarget(menu.getByRole("link"), "menu link");
      await expectTapTarget(
        menu.getByRole("button", { name: /current theme/i }),
        "the menu's theme button",
      );
      await close.click();
      await expect(menu).toBeHidden();

      await expectEachTapTarget(page.locator("footer.footer").getByRole("link"), "footer link");
      await expectEachTapTarget(
        page.locator("#contact .link-row").getByRole("link"),
        "contact link",
      );
    });

    // Its own test: a site without a music section skips this alone.
    test(`the music links are 44px targets at ${width}px`, async ({ page, isMobile }) => {
      test.skip(!SECTIONS.some(({ id }) => id === "music"), "the site shows no music section");
      test.skip(isMobile && width !== IPHONE_WIDTH, NOT_RESIZED);
      await phoneAt(page, width, isMobile);
      await page.goto("/");

      await expectEachTapTarget(page.locator("#music .link-row").getByRole("link"), "music link");
    });

    test(`a project page's buttons and breadcrumbs are 44px targets at ${width}px`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile && width !== IPHONE_WIDTH, NOT_RESIZED);
      await phoneAt(page, width, isMobile);
      await routeFixtureProject(page);
      await page.goto(`/projects/${FIXTURE}`);
      // The page itself, not the loading frame, which has a trail with no links.
      // The README can include its own heading, so the page's is the first.
      await expect(page.locator("main h1").first()).toBeVisible({ timeout: 15_000 });

      await expectEachTapTarget(page.locator("main .btn"), "project page button");
      await expectEachTapTarget(page.locator(".demo-actions > *"), "demo control");
      await expectEachTapTarget(
        page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link"),
        "breadcrumb link",
      );
    });
  }
});

test.describe("left edges", () => {
  /** The three left edges, in CSS pixels: the heading's, the text's, the gutter's. */
  const edgesOf = (page: Page, heading: string, text: string) =>
    page.evaluate(
      ({ headingSelector, textSelector }) => {
        const left = (selector: string) =>
          document.querySelector(selector)!.getBoundingClientRect().left;
        const main = document.querySelector("main")!;
        return {
          heading: left(headingSelector),
          text: left(textSelector),
          gutter: main.getBoundingClientRect().left + parseFloat(getComputedStyle(main).paddingLeft),
        };
      },
      { headingSelector: heading, textSelector: text },
    );

  /**
   * That the heading, the text and the gutter start within 2px of each other.
   * Polled, because a lazily loaded section's styles can land a frame after its
   * text; a miss reports the three edges it last saw.
   */
  const expectLevel = (page: Page, heading: string, text: string) =>
    expect
      .poll(
        async () => {
          const edges = await edgesOf(page, heading, text);
          const all = [edges.heading, edges.text, edges.gutter];
          return Math.max(...all) - Math.min(...all) <= 2
            ? "level"
            : `heading ${edges.heading}, text ${edges.text}, gutter ${edges.gutter}`;
        },
        { message: "the heading, the text and the gutter start within 2px", timeout: 5_000 },
      )
      .toBe("level");

  for (const width of [360, 390] as const) {
    test(`the journey's markers follow the line beside the cards at ${width}px`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!SECTIONS.some(({ id }) => id === "journey"), "this site hides the journey");
      test.skip(isMobile && width !== IPHONE_WIDTH, NOT_RESIZED);
      await phoneAt(page, width, isMobile);
      await page.goto("/");
      await expect(page.locator("#journey .timeline-title").first()).toBeVisible({
        timeout: 15_000,
      });
      const track = page.locator("#journey .timeline-line");
      await expect(track).toBeVisible();
      await expectLevel(page, "#journey h2", "#journey .timeline-dot");

      const lineCenter = await track.evaluate((el) => {
        const line = el.getBoundingClientRect();
        return line.left + line.width / 2;
      });
      const entries = await page.locator("#journey .timeline-entry").evaluateAll((rows) =>
        rows.map((row) => {
          const marker = row.querySelector(".timeline-dot")!.getBoundingClientRect();
          const card = row.querySelector(".timeline-card")!.getBoundingClientRect();
          return { center: marker.left + marker.width / 2, right: marker.right, cardLeft: card.left };
        }),
      );
      for (const entry of entries) {
        expect(Math.abs(entry.center - lineCenter)).toBeLessThanOrEqual(1);
        expect(entry.right).toBeLessThan(entry.cardLeft);
      }
    });

    test(`a README's text is on the gutter, level with its heading, at ${width}px`, async ({
      page,
      isMobile,
    }) => {
      test.skip(site.features?.github === "off", "site.yaml turns the GitHub panels off");
      test.skip(isMobile && width !== IPHONE_WIDTH, NOT_RESIZED);
      await phoneAt(page, width, isMobile);
      await routeFixtureProject(page);
      await page.goto(`/projects/${FIXTURE}`);
      const summary = page.locator("details.readme-disclosure > summary");
      const paragraph = page.locator("#readme .readme-content > p").first();
      await expect(summary.or(paragraph).filter({ visible: true })).toBeVisible({ timeout: 15_000 });
      if (await summary.isVisible()) await summary.click();
      await expect(paragraph).toBeVisible();
      await expectLevel(page, "#readme h2", "#readme .readme-content > p");
    });
  }
});

test.describe("pressed", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: IPHONE_WIDTH, height: PHONE_HEIGHT },
  });
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "pressed states are measured in Chromium, on a touch screen it emulates",
  );

  /** How a control looks, in the properties its pressed state changes. */
  const look = (control: Locator) =>
    control.evaluate((el: HTMLElement) => {
      const style = getComputedStyle(el);
      return {
        backgroundColor: style.backgroundColor,
        color: style.color,
        textDecorationLine: style.textDecorationLine,
        backgroundImage: style.backgroundImage,
        filter: style.filter,
      };
    });

  /**
   * The contrast of a control's label with what shows behind it: its own fill
   * over its ancestors', down to the first opaque one, as the screen mixes them.
   */
  const labelContrast = (control: Locator) =>
    control.evaluate((el: HTMLElement) => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const paint = (color: string) => {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data];
      };
      const fills: string[] = [];
      for (let node: Element | null = el; node; node = node.parentElement) {
        fills.unshift(getComputedStyle(node).backgroundColor);
        ctx.clearRect(0, 0, 1, 1);
        if (paint(fills[0])[3] === 255) break;
      }
      paint("#fff");
      const back = fills.map(paint).at(-1)!;
      const front = paint(getComputedStyle(el).color);
      const luminance = (rgb: number[]) => {
        const [r, g, b] = rgb.slice(0, 3).map((value) => {
          const channel = value / 255;
          return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const [light, dark] = [luminance(front), luminance(back)].sort((a, b) => b - a);
      return (light + 0.05) / (dark + 0.05);
    });

  type Pressable = {
    name: string;
    path: string;
    /** The screen's size, if not the phone's held upright. */
    viewport?: { width: number; height: number };
    /** The routes the page needs that a site may not have, set before it loads. */
    route?: (page: Page) => Promise<unknown>;
    /** What puts the control on the screen, if the page doesn't. */
    reveal?: (page: Page) => Promise<unknown>;
    locate: (page: Page) => Locator;
    /**
     * It sits on a brand's own surface, where the site's pressed fills don't
     * belong, so its label must keep 4.5:1 while it's pressed.
     */
    branded?: true;
  };

  // The menu's controls are found by their classes, not their roles: a press
  // released outside the panel closes it, and a closed dialog has no roles.
  const PRESSABLES: Pressable[] = [
    {
      name: "the menu button",
      path: "/",
      locate: (page) => page.getByRole("button", { name: "Open menu" }),
    },
    {
      name: "the logo",
      path: "/",
      locate: (page) => page.locator("header .nav-logo"),
    },
    // The header's links show from 769px wide, so on a phone only in landscape.
    // Another page's link: the current page's is already in the pressed colour.
    {
      name: "a nav link in landscape",
      path: "/",
      viewport: { width: PHONE_HEIGHT, height: IPHONE_WIDTH },
      locate: (page) => page.locator("header .nav-link:not(.active)").first(),
    },
    {
      name: "a menu link",
      path: "/",
      reveal: openMenu,
      locate: (page) => page.locator(".mobile-menu .mobile-menu-link").first(),
    },
    {
      name: "the menu's close button",
      path: "/",
      reveal: openMenu,
      locate: (page) => page.locator(".mobile-menu .mobile-menu-close"),
    },
    {
      name: "the menu's theme button",
      path: "/",
      reveal: openMenu,
      locate: (page) => page.locator(".mobile-menu .theme-toggle"),
    },
    {
      name: "a footer link",
      path: "/",
      locate: (page) => page.locator("footer.footer a").first(),
    },
    {
      name: "the filled button",
      path: "/",
      locate: (page) => page.locator(".home-hero .btn-primary"),
    },
    {
      name: "the ghost button",
      path: "/",
      locate: (page) => page.locator(".home-hero .btn-ghost"),
    },
    {
      name: "a project row",
      path: "/projects",
      route: routeBrandedProjects,
      locate: (page) => page.locator("a.project-row-link").first(),
    },
    {
      name: "a breadcrumb",
      path: `/projects/${FIXTURE}`,
      route: routeFixtureProject,
      locate: (page) =>
        page.getByRole("navigation", { name: "Breadcrumb" }).locator(".breadcrumb-link").first(),
    },
    {
      name: "the featured card's filled button",
      path: "/projects",
      route: routeBrandedProjects,
      locate: (page) => page.locator(".project-featured .btn-primary"),
      branded: true,
    },
    {
      name: "the featured card's GitHub button",
      path: "/projects",
      route: routeBrandedProjects,
      locate: (page) => page.locator(".project-featured .btn-ghost"),
      branded: true,
    },
    ...OWN_PAGE_BUTTONS.flatMap((own): Pressable[] => [
      {
        name: `${own.name}'s filled button`,
        path: own.path,
        route: routeBrandedProjects,
        locate: (page) => page.locator(`${own.hero} .btn-primary`),
        branded: true,
      },
      {
        name: `${own.name}'s ghost button`,
        path: own.path,
        route: routeBrandedProjects,
        locate: (page) => page.locator(`${own.hero} .btn-ghost`),
        branded: true,
      },
    ]),
  ];

  for (const theme of ["light", "dark"] as const) {
    for (const control of PRESSABLES) {
      test(`${control.name} shows that it is pressed, and nothing for a hover, in ${theme} mode`, async ({
        page,
      }) => {
        await seedTheme(page, theme);
        if (control.viewport) await page.setViewportSize(control.viewport);
        await control.route?.(page);
        await page.goto(control.path);
        await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^$/);
        // The premise: this context can't hover, which is what the hover rules
        // are gated on.
        expect(
          await page.evaluate(() => matchMedia("(hover: none)").matches),
          "a touch screen can't hover",
        ).toBe(true);

        // The page's sections load after it does and push what's below them
        // down, so the control is pressed only once they're in and it's on screen.
        await page.waitForLoadState("networkidle");
        await control.reveal?.(page);
        const target = control.locate(page);
        await expect(target).toBeVisible({ timeout: 15_000 });
        await target.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await expect(target).toBeInViewport();

        const rest = await look(target);
        const box = (await target.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        // A hover's colour fades in (.btn's transition), so the control is read
        // once any fade it started has finished.
        await target.evaluate(async (el) => {
          const fades = el.getAnimations().filter((animation) => "transitionProperty" in animation);
          await Promise.all(fades.map((fade) => fade.finished.catch(() => undefined)));
        });
        expect(await look(target), "a pointer over it shows nothing").toEqual(rest);

        // Pressed shows at once: :active has no transition.
        await page.mouse.down();
        const pressed = await look(target);
        expect(pressed, "pressed looks different from rest").not.toEqual(rest);
        expect(pressed.textDecorationLine, "pressed, it has no underline").toBe("none");
        if (control.branded) {
          expect(await labelContrast(target), "its label stays readable pressed").toBeGreaterThanOrEqual(4.5);
        }

        // Released away from it, so nothing is clicked: no navigation, no
        // theme change.
        await page.mouse.move(0, 0);
        await page.mouse.up();
        await expect.poll(() => look(target), "nothing sticks once released").toEqual(rest);
      });
    }
  }
});

test.describe("insets", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "WebKit's iPhone profile reports every inset as 0, so a notch is only drawn in Chromium",
  );

  type Insets = Partial<Record<"top" | "right" | "bottom" | "left", number>>;

  /** A device's insets on <html>, where the --safe-* names are defined (App.css). */
  const setInsets = (page: Page, insets: Insets) =>
    page.evaluate((values) => {
      for (const [side, pixels] of Object.entries(values)) {
        document.documentElement.style.setProperty(`--safe-${side}`, `${pixels}px`);
      }
    }, insets);

  /**
   * How far the footer's last link ends above the screen's bottom edge, with
   * the page scrolled to its end.
   */
  const footerClearance = (page: Page) =>
    page.evaluate(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      const links = document.querySelectorAll("footer.footer a");
      return window.innerHeight - links[links.length - 1].getBoundingClientRect().bottom;
    });

  /**
   * iPhone 13's numbers (Apple's): top 47 and bottom 34 in portrait; left and
   * right 47 and bottom 21 in landscape.
   */
  const PORTRAIT = { top: 47, bottom: 34 };
  const LANDSCAPE = { left: 47, right: 47, bottom: 21 };

  /** The home page at `size`, with `insets` set, its header showing. */
  async function homeWithInsets(page: Page, size: { width: number; height: number }, insets: Insets) {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("header .nav-logo")).toBeVisible();
    await expect(page.locator("main h1")).toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState("networkidle");
    await setInsets(page, insets);
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
  }

  /**
   * That `measure` reaches `min`. Polled, because the layout can take a frame to
   * follow the insets; where it never does, the poll runs out and fails.
   */
  const expectAtLeast = (measure: () => Promise<number>, min: number, message: string) =>
    expect.poll(measure, { message, timeout: 5_000 }).toBeGreaterThanOrEqual(min);

  const logoBox = async (page: Page) => (await page.locator("header .nav-logo").boundingBox())!;

  /**
   * The header's home link, the page's headings and the footer's text clear the
   * notch's sides, and the footer the home bar.
   */
  async function expectClearOfLandscapeInsets(page: Page) {
    await expectAtLeast(
      async () => (await logoBox(page)).x,
      LANDSCAPE.left,
      "the home link starts clear of the notch",
    );
    await expectAtLeast(
      async () => (await page.locator("main h1").boundingBox())!.x,
      LANDSCAPE.left,
      "the page's text starts clear of the notch",
    );
    await expectAtLeast(
      () => footerClearance(page),
      LANDSCAPE.bottom,
      "the footer's last link clears the home bar",
    );

    // The gutters. The logo and the hero's heading sit well in from the edge on
    // a wide screen whether or not the gutter follows the insets, so they can't
    // show it: the section headings and the footer's text start and end at the
    // gutter. Edges are rounded to a tenth of a pixel, so layout's sub-pixel
    // steps don't decide a comparison.
    const measureGutters = () => page.evaluate(() => {
      const tenth = (value: number) => Math.round(value * 10) / 10;
      const edges = (selector: string) => {
        const boxes = Array.from(document.querySelectorAll(selector), (el) =>
          el.getBoundingClientRect(),
        );
        return {
          count: boxes.length,
          left: tenth(Math.min(...boxes.map((box) => box.left))),
          right: tenth(Math.max(...boxes.map((box) => box.right))),
        };
      };
      return {
        headings: edges(".page-section > h2"),
        footer: edges("footer.footer a, footer.footer p"),
        screen: window.innerWidth,
      };
    });
    const counted = await measureGutters();
    expect(counted.headings.count, "the page has section headings to measure").toBeGreaterThan(0);
    expect(counted.footer.count, "the footer has text and links to measure").toBeGreaterThan(0);
    await expectAtLeast(
      async () => (await measureGutters()).headings.left,
      LANDSCAPE.left,
      "the leftmost section heading starts clear of the notch",
    );
    await expectAtLeast(
      async () => (await measureGutters()).footer.left,
      LANDSCAPE.left,
      "the footer's text starts clear of the notch",
    );
    await expectAtLeast(
      async () => {
        const { footer, screen } = await measureGutters();
        return screen - footer.right;
      },
      LANDSCAPE.right,
      "the footer's text ends clear of the notch on the other side",
    );
  }

  test("portrait: the header, the footer and the menu clear the notch and the home bar", async ({
    page,
  }) => {
    await homeWithInsets(page, { width: IPHONE_WIDTH, height: PHONE_HEIGHT }, PORTRAIT);

    await expectAtLeast(
      async () => (await logoBox(page)).y,
      PORTRAIT.top,
      "the home link starts below the notch",
    );
    await expectAtLeast(
      () => footerClearance(page),
      PORTRAIT.bottom,
      "the footer's last link clears the home bar",
    );

    // The menu's list can be taller than the room, so it scrolls: its end, the
    // theme row, still clears the home bar.
    await openMenu(page);
    await expectAtLeast(
      () =>
        page.locator(".mobile-menu-content").evaluate((el) => {
          el.scrollTop = el.scrollHeight;
          const toggle = el.querySelector(".theme-toggle")!.getBoundingClientRect();
          return window.innerHeight - toggle.bottom;
        }),
      PORTRAIT.bottom,
      "the menu's theme button clears the home bar",
    );
  });

  test("landscape (844 x 390): the header, the page and the footer clear the notch and the home bar", async ({
    page,
  }) => {
    await homeWithInsets(page, { width: 844, height: 390 }, LANDSCAPE);
    await expectClearOfLandscapeInsets(page);
  });

  test("landscape at Playwright's iPhone 13 landscape size (750 x 342): the phone header clears the notch", async ({
    page,
  }) => {
    await homeWithInsets(page, { width: 750, height: 342 }, LANDSCAPE);
    await expectClearOfLandscapeInsets(page);
  });
});

test.describe("env probe", () => {
  test("WebKit's iPhone profile reports every safe-area inset as 0px", async ({
    page,
    browserName,
    isMobile,
  }) => {
    test.skip(browserName !== "webkit" || !isMobile, "this measures WebKit's iPhone profile");
    await page.goto("/");
    // A fallback of 7px would show if env() weren't supported, and a positive
    // value would be a notch the profile models.
    const paddings = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.cssText =
        "position: fixed; visibility: hidden; padding: env(safe-area-inset-top, 7px) env(safe-area-inset-right, 7px) env(safe-area-inset-bottom, 7px) env(safe-area-inset-left, 7px);";
      document.body.append(probe);
      const { paddingTop, paddingRight, paddingBottom, paddingLeft } = getComputedStyle(probe);
      probe.remove();
      return [paddingTop, paddingRight, paddingBottom, paddingLeft];
    });
    expect(paddings, "top, right, bottom, left").toEqual(["0px", "0px", "0px", "0px"]);
  });
});

test.describe("labels", () => {
  test.skip(!SUMMON, "site.yaml turns SUMMON off, so there are no action buttons");

  /** Regeneration answered without calling the model, so the reset button mounts. */
  const stubRegenerate = (page: Page) =>
    page.route("**/api/regenerate", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          content: { about: { about_text: "stubbed regeneration" } },
        }),
      }),
    );

  /** That `button`'s label sits on one line, inside the button. */
  async function expectOneLine(button: Locator, name: string) {
    const { overflow, lines } = await button.evaluate((el: HTMLElement) => {
      const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
      const range = document.createRange();
      if (text) range.selectNodeContents(text);
      return { overflow: el.scrollWidth - el.clientWidth, lines: range.getClientRects().length };
    });
    expect(overflow, `${name}: its label runs past the button`).toBeLessThanOrEqual(0);
    expect(lines, `${name}: its label wraps`).toBe(1);
  }

  test("SUMMON's and the reset button's labels sit on one line at 360px", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the iPhone profile is 390 wide; this runs in Chromium at 360");
    await page.setViewportSize({ width: 360, height: 800 });
    await stubRegenerate(page);
    await page.goto("/");
    await page.waitForSelector(".generate-btn", { timeout: 15_000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await expectOneLine(page.locator(".generate-btn"), "the SUMMON button");

    await page.locator(".generate-btn").click();
    await page.waitForSelector(".reset-btn", { timeout: 10_000 });
    await expectOneLine(page.locator(".reset-btn"), "the reset button");
  });
});

test.describe("home page", () => {
  /** The hero's name: the eyebrow over the headline, or the headline when the tagline gives none. */
  const NAME = ".home-hero :is(.page-eyebrow, h1)";

  for (const width of WIDTHS) {
    test(`the hero's photo is 64px, beside the name, with the headline under both, at ${width}px`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile && width !== IPHONE_WIDTH, NOT_RESIZED);
      await phoneAt(page, width, isMobile);
      await page.goto("/");
      const photo = page.locator(".home-hero img.home-photo");
      const name = page.locator(NAME).first();
      await expect(name).toBeVisible({ timeout: 15_000 });

      const photoBox = (await photo.boundingBox())!;
      const size = { width: photoBox.width, height: photoBox.height };
      expect(size, "the photo's size, its border included").toEqual({ width: 64, height: 64 });

      const nameBox = (await name.boundingBox())!;
      expect(nameBox.x, "the name starts right of the photo").toBeGreaterThan(photoBox.x + photoBox.width);
      const offset = nameBox.y + nameBox.height / 2 - (photoBox.y + photoBox.height / 2);
      expect(Math.abs(offset), "the name's middle is level with the photo's").toBeLessThanOrEqual(2);

      // With an eyebrow, the headline is a line of its own under both, from the photo's left edge.
      if ((await page.locator(".home-hero .page-eyebrow").count()) > 0) {
        const headline = (await page.locator(".home-hero h1").boundingBox())!;
        const under = photoBox.y + photoBox.height;
        expect(headline.y, "the headline is under the photo").toBeGreaterThanOrEqual(under);
        const indent = Math.abs(headline.x - photoBox.x);
        expect(indent, "the headline starts at the photo's left edge").toBeLessThanOrEqual(1);
      }
    });

    test(`the About text is 0.95rem, at a line height of 1.6, at ${width}px`, async ({ page, isMobile }) => {
      test.skip(isMobile && width !== IPHONE_WIDTH, NOT_RESIZED);
      await phoneAt(page, width, isMobile);
      await page.goto("/");
      const text = page.locator("#about .about-text p").first();
      await expect(text).toBeVisible({ timeout: 15_000 });

      const type = await text.evaluate((el) => {
        const style = getComputedStyle(el);
        const size = parseFloat(style.fontSize);
        return {
          rem: size / parseFloat(getComputedStyle(document.documentElement).fontSize),
          lineHeight: parseFloat(style.lineHeight) / size,
        };
      });
      expect(type.rem, "the size, in rem").toBeCloseTo(0.95, 3);
      // Within 0.05, so a line height a browser rounds to whole pixels still reads as 1.6, never 1.7.
      expect(type.lineHeight, "the line height").toBeCloseTo(1.6, 1);
    });
  }

  for (const width of [...WIDTHS, 768]) {
    test(`the player and its box are 152px tall at ${width}px`, async ({ page, isMobile }) => {
      const embed = site.music.embed;
      test.skip(!SECTIONS.some(({ id }) => id === "music") || !embed, "the site shows no player");
      test.skip(isMobile && width !== IPHONE_WIDTH, NOT_RESIZED);
      // Spotify's page is a stand-in: this measures the frame, not what plays in it.
      const origin = new URL(embed!).origin;
      await page.route(
        (url) => url.origin === origin,
        (route) => route.fulfill({ contentType: "text/html", body: "<p>A player.</p>" }),
      );
      await phoneAt(page, width, isMobile);
      await page.goto("/");
      const box = page.locator("#music .spotify-embed");
      await expect(box).toBeAttached({ timeout: 15_000 });

      // What the box holds before the player mounts, then both once it has.
      const held = await box.evaluate((el) => getComputedStyle(el).minHeight);
      expect(held, "the height the box holds").toBe("152px");
      await box.scrollIntoViewIfNeeded();
      const player = box.locator("iframe");
      await expect(player).toBeAttached();
      const heights = {
        box: (await box.boundingBox())!.height,
        player: (await player.boundingBox())!.height,
      };
      expect(heights, "the box and the player, mounted").toEqual({ box: 152, player: 152 });
    });
  }
});
