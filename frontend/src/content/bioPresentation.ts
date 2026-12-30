import type { BioData } from "../types/Bio";

export function splitTagline(tagline = "") {
  // An empty line lets the author set line breaks within the headline.
  const copy = tagline.trim();
  const [headline, ...rest] = copy.split(/\n\s*\n/.test(copy) ? /\n\s*\n/ : "\n");
  return { headline, subheading: rest.join(" ") };
}

export const aboutParagraphs = (text: string) => text.trim().split(/\n\s*\n/);

// Match the page's collapsed spaces without folding nonbreaking spaces.
const collapseInline = (text: string) =>
  text.replace(/[ \t\n\r\f]+/g, " ").replace(/^ | $/g, "");

function renderedBio(bio: BioData) {
  const { headline, subheading } = splitTagline(bio.tagline);
  return [
    collapseInline(bio.display_name),
    collapseInline(headline),
    collapseInline(subheading),
    collapseInline(bio.location ?? ""),
    // About uses pre-line. Collapse spaces on each line and keep the breaks,
    // with one array entry per rendered paragraph.
    ...aboutParagraphs(bio.about_text).map((paragraph) =>
      paragraph.split("\n").map(collapseInline).join("\n"),
    ),
  ];
}

export function renderedBioChanged(prior: BioData, next: BioData) {
  const before = renderedBio(prior);
  const after = renderedBio(next);
  return before.length !== after.length || before.some((text, index) => text !== after[index]);
}
