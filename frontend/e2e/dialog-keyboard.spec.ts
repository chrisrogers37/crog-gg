import { PROJECT_CATALOGUE_PATH } from "../src/utils/projectLoader";
import { catalogueResponse, test, expect } from "./fixtures";

test("mobile navigation contains keyboard focus and restores its trigger", async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Open menu" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Mobile navigation" });
  const close = dialog.getByRole("button", { name: "Close menu" });
  await expect(close).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");

  // A top-layer modal makes even programmatic background focus ineffective.
  await page.locator("header .nav-logo").evaluate((element: HTMLElement) => element.focus());
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: /current theme/i })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
});

test("an embedded demo expands without reloading, then Escape restores focus", async ({ page }) => {
  await page.route(`**${PROJECT_CATALOGUE_PATH}`, (route) => route.fulfill(catalogueResponse({
    "index.yaml": { projects: ["demo-fixture.yaml"] },
    "demo-fixture.yaml": {
      id: "demo-fixture",
      title: "Demo fixture",
      description: "A keyboard fixture.",
      icon: "🧪",
      category: "tools",
      url: "https://example.org/",
      demo: "https://demo.example.org/",
    },
  })));
  await page.route("https://demo.example.org/", (route) => route.fulfill({
    contentType: "text/html", body: '<label>Draft <input aria-label="Draft"></label>',
  }));
  await page.goto("/projects/demo-fixture");
  const input = page.frameLocator(".demo-iframe").getByRole("textbox", { name: "Draft" });
  await input.fill("keep this state");
  const toggle = page.getByRole("button", { name: /fullscreen/ });
  await toggle.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Demo fixture demo" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toBeFocused();
  await expect(input).toHaveValue("keep this state");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveAttribute("aria-modal", "false");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(input).toHaveValue("keep this state");
  await expect(page.getByRole("heading", { name: "live demo", exact: true })).toHaveCount(1);
});
