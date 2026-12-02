import { describe, it, expect } from "vitest";
import { claudfather } from "./claudfather";
import { PLANNED } from "../test/claudfatherRules";
import { strings } from "../test/copy";

describe("Claudfather portfolio copy", () => {
  it("keeps the plain voice and leaves provider inventories to their owners", () => {
    for (const text of strings(claudfather)) {
      expect(text).toMatch(/\S/);
      expect(text).not.toContain("—");
      expect(text).not.toMatch(PLANNED);
      expect((text.match(/`/g) ?? []).length % 2).toBe(0);
    }
    expect(strings(claudfather.hero).join(" ")).not.toMatch(/artemis/i);
  });

  it("pins every role to public evidence and dates it", () => {
    expect(claudfather.family).toHaveLength(3);
    for (const role of claudfather.family) {
      expect(role.source).toMatch(
        /^https:\/\/github\.com\/Claudfather\/\.github\/blob\/[0-9a-f]{40}\/BRAND\.md/,
      );
      expect(role.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(role.asOf))).toBe(false);
    }
  });

  it("says a worker acts as its user, and pins the safety model to a dated commit", () => {
    const { safety } = claudfather.start;
    expect(safety.note).toMatch(/acts as the user who runs it/);
    expect(safety.source).toMatch(
      /^https:\/\/github\.com\/Claudfather\/Claudlobby\/blob\/[0-9a-f]{40}\/README\.md#safety-model$/,
    );
    expect(safety.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number.isNaN(Date.parse(safety.asOf))).toBe(false);
  });

  it("leaves out the private, archived Claudosseum and an ecosystem-wide license", () => {
    expect(strings(claudfather).join(" ")).not.toMatch(
      /everything is open source|claudosseum/i,
    );
  });

  it("labels the current preview and conceptual walkthrough honestly", () => {
    expect(claudfather.hero.status).toMatch(/alpha/i);
    expect(claudfather.workflow.label).toMatch(/illustrative/i);
    expect(claudfather.workflow.caveat).toMatch(
      /not a recorded run or an automatic integration/,
    );
    if (claudfather.website?.state === "preview") {
      expect(claudfather.website.caveat).toMatch(/in private development/i);
      expect(claudfather.website.caveat).toMatch(
        /no sign-up, waitlist or public demo/i,
      );
      expect(claudfather.website.label).not.toMatch(/demo|preview|explore/i);
    }
  });
});
