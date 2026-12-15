import type { Element, Root } from "hast";
import { expect, it } from "vitest";
import { readmeDocument } from "../readmeDocument";

it("keeps footnote-only documents and connections to literal-percent IDs local", () => {
  const source = "https://github.com/example/project/blob/main/README.md";
  const localLink: Element = { type: "element", tagName: "a", properties: { href: "#100%" }, children: [] };
  const sourceLink: Element = { type: "element", tagName: "a", properties: { href: "#project-contents" }, children: [] };
  const label: Element = {
    type: "element",
    tagName: "h2",
    properties: { id: "footnote-label", className: ["sr-only"] },
    children: [{ type: "text", value: "Footnotes" }],
  };
  const definition: Element = {
    type: "element",
    tagName: "li",
    properties: { id: "100%" },
    children: [localLink, sourceLink],
  };
  const tree: Root = { type: "root", children: [label, definition] };
  readmeDocument(source)(tree);
  expect(label).toMatchObject({
    tagName: "h3",
    properties: { id: "footnote-label", className: ["sr-only", "readme-heading-2"] },
  });
  expect(localLink.properties.href).toBe("#100%");
  expect(sourceLink.properties.href).toBe(source + "#project-contents");
});
