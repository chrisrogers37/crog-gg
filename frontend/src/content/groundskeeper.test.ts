import { describe, it, expect } from "vitest";
import { groundskeeper } from "./groundskeeper";
import { strings } from "../test/claudfatherRules";

/** What the page must not promise: universal session moves, whole history, hands-off accounts or cleanup. */
const PROMISES = /migrat|transfer|complete history|full history|automatic|unattended|on its own/i;
/** Roadmap ideas, which only the limits' last line may name, as ideas. */
const ROADMAP = /schedul|rebuild/i;

describe("Groundskeeper portfolio copy", () => {
  const { limits, ...rest } = groundskeeper;
  const elsewhere = strings(rest);

  it("is plain text with no em dashes", () => {
    for (const text of strings(groundskeeper)) {
      expect(text).toMatch(/\S/);
      expect(text).not.toContain("—");
    }
  });

  it("promises no session moves, whole history, account switching or cleanup on its own, and names the roadmap only as ideas", () => {
    for (const text of elsewhere) {
      expect(text).not.toMatch(PROMISES);
      expect(text).not.toMatch(ROADMAP);
    }
    const [runtime, notPromised, roadmap] = limits.body;
    expect(runtime).toMatch(/depends on that app’s permissions/);
    expect(notPromised).toMatch(/doesn’t move every session between apps, carry over complete history, switch accounts on its own or clean up unattended/);
    expect(roadmap).toMatch(/^ideas for later, not in the pack today: /);
    expect(roadmap).toMatch(ROADMAP);
  });

  it("names the support record's five routes, and the four areas, for many apps and machines rather than one Mac", () => {
    expect(groundskeeper.routes.items.map((route) => route.name)).toEqual([
      "Claude",
      "Codex",
      "Cursor",
      "Grok Bot",
      "personal Muse",
    ]);
    expect(groundskeeper.routes.intro).toMatch(/not one Mac/);
    expect(groundskeeper.areas.map((area) => area.title)).toEqual(["accounts", "sessions", "connections", "hosts"]);
  });

  it("names the release each route was checked on, the Claude route's three checks, and cleanup as unverified on every app", () => {
    const { routes } = groundskeeper;
    for (const route of routes.items) {
      expect(route.body, route.name).toMatch(/checked on \d+\.\d+\.\d+\b/);
    }
    const claude = routes.items.find((route) => route.name === "Claude")?.body;
    expect(claude).toMatch(/install, update and removal in the terminal/);
    expect(claude).toMatch(/skill calls from a temporary load/);
    expect(claude).toMatch(/hosts skill call in Claude Desktop/);
    expect(routes.intro).toMatch(/applying cleanup is unverified on every app so far\./);
  });

  it("pins the copy to a public commit, a date and a released version", () => {
    const { checked } = groundskeeper;
    expect(checked.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(checked.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number.isNaN(Date.parse(checked.asOf))).toBe(false);
    expect(checked.release).toMatch(/^v\d+\.\d+\.\d+$/);
  });
});
