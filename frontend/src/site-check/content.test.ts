import { describe, expect, it } from "vitest";
import site from "virtual:site-config";
import bioYaml from "@site/public/content/bio.yaml?raw";
import { bioShape } from "../config/contentSchema";
import { parseYaml } from "../utils/contentFile";

/**
 * The site's About copy, read the way the app reads it: held to bio.yaml's
 * shape (#190), so a file that doesn't fit fails here, naming the field.
 */
const bio = parseYaml(bioShape, bioYaml, "content/bio.yaml");

const paragraphs = bio.about_text
  .split(/\n\s*\n/)
  .map((paragraph) => paragraph.trim())
  .filter(Boolean);

describe("the site's About copy", () => {
  /**
   * Parsed with js-yaml rather than matched out of the raw source, so what is
   * checked is the paragraph structure the page depends on, not the block
   * style it is written in: `|`, `|-` and `|2` all render the same paragraphs.
   */
  it("is at least one paragraph", () => {
    expect(paragraphs.length).toBeGreaterThan(0);
  });

  it("names the configured button in the invitation, if present", () => {
    if (bio.regenerate_invitation) {
      expect(bio.regenerate_invitation).toContain(site.regenerate.labels.button);
    }
  });
});
