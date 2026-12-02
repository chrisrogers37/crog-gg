import { describe, it, expect } from "vitest";
import { benzo } from "./benzo";
import { strings } from "../test/claudfatherRules";

describe("Benzo portfolio copy", () => {
  it("has no em dashes", () => {
    for (const text of strings(benzo)) {
      expect(text).not.toContain("—");
    }
  });
});
