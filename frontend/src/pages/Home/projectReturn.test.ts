import type { MouseEvent } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { captureProjectReturn, commitProjectLocation, restoreProjectReturn } from "./projectReturn";

afterEach(() => {
  window.history.replaceState(null, "", "/");
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("pairs a source marker with its detail PUSH and replays only returns from that detail entry", () => {
  const source = { pathname: "/", search: "?test", hash: "#projects", key: "home", state: null };
  const detail = { pathname: "/projects/example", search: "", hash: "", key: "detail", state: null };
  const index = { ...detail, pathname: "/projects", key: "index" };
  const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  window.history.replaceState({ key: "home", usr: { example: "kept" } }, "", "/?test#projects");
  document.body.innerHTML = '<section id="projects"><a href="/projects/example">Example</a></section>';
  const anchor = document.querySelector("a")!;
  const box = vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue({ top: 300 } as DOMRect);
  const activate = (fields: Partial<MouseEvent<HTMLElement>> = {}) => captureProjectReturn({
    target: anchor,
    button: 0,
    ...fields,
  } as MouseEvent<HTMLElement>);

  commitProjectLocation(source, "POP");
  activate({ ctrlKey: true });
  activate({ defaultPrevented: true });
  activate({ button: 1 });
  expect(window.history.state).not.toHaveProperty("crogProjectReturn");

  activate();
  expect(window.history.state.usr).toEqual({ example: "kept" });
  expect(window.location.href).toContain("/?test#projects");
  commitProjectLocation(detail, "PUSH");
  commitProjectLocation(source, "POP");
  box.mockReturnValue({ top: 375 } as DOMRect);
  expect(restoreProjectReturn()).toBe(true);
  expect(scroll).toHaveBeenLastCalledWith({ top: 75, behavior: "instant" });

  commitProjectLocation(detail, "POP");
  commitProjectLocation(source, "POP");
  expect(restoreProjectReturn()).toBe(true);

  commitProjectLocation(index, "PUSH");
  commitProjectLocation(source, "POP");
  expect(restoreProjectReturn()).toBe(false);

  const secondDetail = { ...detail, key: "second-detail" };
  activate();
  commitProjectLocation(index, "PUSH");
  commitProjectLocation(secondDetail, "PUSH");
  commitProjectLocation(source, "POP");
  expect(restoreProjectReturn()).toBe(false);
});

function activateProjectLink() {
  const event: Partial<MouseEvent<HTMLElement>> = {
    target: document.querySelector("span")!,
    button: 0,
  };
  captureProjectReturn(event as MouseEvent<HTMLElement>);
}

it.each([
  { source: "/?test", href: "/projects/example", attributes: "" },
  { source: "/#projects", href: "/projects/example?view=extra", attributes: "" },
  { source: "/#projects", href: "/projects/example#readme", attributes: "" },
  { source: "/#projects", href: "/projects", attributes: "" },
  { source: "/#projects", href: "https://elsewhere.example/projects/example", attributes: "" },
  { source: "/#projects", href: "/projects/example", attributes: 'target="_blank"' },
  { source: "/#projects", href: "/projects/example", attributes: "download" },
])("ignores a link that does not create an ordinary project entry (%#)", ({ source, href, attributes }) => {
  window.history.replaceState({ key: "home" }, "", source);
  document.body.innerHTML = `<section id="projects"><a href="${href}" ${attributes}><span>Example</span></a></section>`;
  activateProjectLink();
  expect(window.history.state).toEqual({ key: "home" });
});

it("does not restore an identical URL on a different history entry", () => {
  const source = { pathname: "/", search: "", hash: "#projects", key: "original", state: null };
  const detail = { pathname: "/projects/example", search: "", hash: "", key: "example-detail", state: null };
  const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  window.history.replaceState({ key: source.key }, "", "/#projects");
  document.body.innerHTML = '<section id="projects"><a href="/projects/example"><span>Example</span></a></section>';
  commitProjectLocation(source, "POP");
  activateProjectLink();
  commitProjectLocation(detail, "PUSH");
  window.history.replaceState({ key: "another" }, "", "/#projects");
  commitProjectLocation({ ...source, key: "another" }, "POP");
  expect(restoreProjectReturn()).toBe(false);
  expect(scroll).not.toHaveBeenCalled();
});
