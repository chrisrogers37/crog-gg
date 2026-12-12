import type { Element, Root } from "hast";
import { fragmentId } from "../../../utils/fragmentId";

/**
 * Adapt the rendered Markdown tree to the portfolio page. Inspect its IDs
 * before rewriting links so GFM footnotes keep their own local destinations.
 */
export function readmeDocument(htmlUrl: string) {
  return (tree: Root) => {
    const elements: Element[] = [];
    const ids = new Set<string>();
    const headings: { element: Element; rank: number }[] = [];
    const walk = (parent: Root | Element) => {
      for (const child of parent.children) {
        if (child.type !== "element") continue;
        elements.push(child);
        const id = child.properties.id;
        if (typeof id === "string") ids.add(id);
        if (/^h[1-6]$/.test(child.tagName)) {
          headings.push({ element: child, rank: Number(child.tagName[1]) });
        }
        walk(child);
      }
    };
    walk(tree);

    const shallowest = Math.min(
      ...headings.filter(({ element }) => element.properties.id !== "footnote-label")
        .map(({ rank }) => rank),
    );
    for (const { element, rank } of headings) {
      const level = element.properties.id === "footnote-label" ? 3 : 3 + rank - shallowest;
      const classNames = element.properties.className;
      const classes = Array.isArray(classNames) ? classNames : typeof classNames === "string" ? [classNames] : [];
      element.properties.className = [...classes, `readme-heading-${rank}`];
      element.tagName = level <= 6 ? `h${level}` : "div";
      if (level > 6) {
        element.properties.role = "heading";
        element.properties.ariaLevel = level;
      }
    }

    for (const { tagName, properties } of elements) {
      const href = properties.href;
      if (tagName === "a" && typeof href === "string" && href.startsWith("#") &&
        !ids.has(fragmentId(href))) {
        properties.href = new URL(href, htmlUrl).href;
      }
    }
  };
}
