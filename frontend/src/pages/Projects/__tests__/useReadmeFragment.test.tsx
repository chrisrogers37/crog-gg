import { act, cleanup, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { BrowserRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ownsReadmeFragment, useReadmeFragment } from "../useReadmeFragment";

const footnote = "user-content-fn-ex-1";
const detail = "/projects/example";

function wrapper({ children }: PropsWithChildren) {
  return <BrowserRouter>{children}</BrowserRouter>;
}

function setup(hash: string, available: boolean | undefined = true) {
  window.history.replaceState(null, "", detail + hash);
  const hook = renderHook(({ available }: { available: boolean | undefined }) => useReadmeFragment(available), {
    wrapper,
    initialProps: { available },
  });
  document.body.insertAdjacentHTML("beforeend",
    `<section id="readme"><details><summary>README</summary><h3 id="footnote-label">Footnotes</h3><li id="${footnote}">First note</li></details></section>`);
  const section = document.getElementById("readme")!;
  const disclosure = section.querySelector("details")!;
  const scrolled = vi.fn();
  for (const element of [section, ...section.querySelectorAll("[id]")]) {
    Object.defineProperty(element, "scrollIntoView", { value: scrolled });
  }
  const settle = () => act(() => hook.result.current({ kind: "ready", disclosure }));
  const changeAddress = (url: string) => act(() => {
    window.history.replaceState(null, "", url);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  return { ...hook, section, disclosure, scrolled, settle, changeAddress };
}

afterEach(() => {
  cleanup();
  document.getElementById("readme")?.remove();
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

describe("README fragment navigation", () => {
  it("opens the disclosure when a percent-encoded footnote target finishes loading", () => {
    const { disclosure, scrolled, settle, changeAddress } = setup("#user-content-fn-ex%2D1");
    expect(ownsReadmeFragment()).toBe(true);
    expect(disclosure.open).toBe(false);
    settle();
    expect(disclosure.open).toBe(true);
    expect(scrolled.mock.contexts).toEqual([document.getElementById(footnote)]);
    expect(scrolled).toHaveBeenCalledWith({ block: "start", behavior: "instant" });

    changeAddress(detail + "#footnote-label");
    expect(scrolled).toHaveBeenCalledTimes(1);
    changeAddress(detail + "#built-with");
    expect(ownsReadmeFragment()).toBe(false);
  });

  it("waits for the article even in an open disclosure when the footnote was not yet mounted", () => {
    const { disclosure, scrolled, result, settle, changeAddress } = setup("");
    const requestArticle = vi.fn();
    disclosure.open = true;
    act(() => result.current({ kind: "pending", disclosure, requestArticle }));
    changeAddress(detail + "#" + footnote);
    expect(requestArticle).toHaveBeenCalledOnce();
    expect(scrolled).not.toHaveBeenCalled();
    settle();
    expect(scrolled.mock.contexts).toEqual([document.getElementById(footnote)]);
  });

  it("drops the pending jump if the visitor scrolls while the article loads", () => {
    const { disclosure, scrolled, result, settle } = setup("#" + footnote);
    const requestArticle = vi.fn();
    act(() => result.current({ kind: "pending", disclosure, requestArticle }));
    expect(requestArticle).toHaveBeenCalledOnce();
    window.dispatchEvent(new WheelEvent("wheel"));
    settle();
    expect(disclosure.open).toBe(false);
    expect(scrolled).not.toHaveBeenCalled();
  });

  it("keeps a failed article closed when the visitor already cancelled the jump", () => {
    const { disclosure, scrolled, result } = setup("#" + footnote);
    act(() => result.current({ kind: "pending", disclosure, requestArticle: vi.fn() }));
    window.dispatchEvent(new WheelEvent("wheel"));
    act(() => result.current({ kind: "failed", disclosure }));
    expect(disclosure.open).toBe(false);
    expect(scrolled).not.toHaveBeenCalled();
  });

  it("retargets a pending jump when the hash changes before the README settles", () => {
    const { section, scrolled, settle, changeAddress } = setup("#" + footnote);
    changeAddress(detail + "#readme");
    settle();
    expect(scrolled.mock.contexts).toEqual([section]);
  });

  it("does not jump to a footnote-shaped ID outside the README", () => {
    const { section, disclosure, scrolled, settle } = setup("#" + footnote);
    const note = section.querySelector("li")!;
    document.body.prepend(note);
    try {
      settle();
      expect(scrolled).not.toHaveBeenCalled();
      expect(disclosure.open).toBe(false);
    } finally {
      note.remove();
    }
  });

  it("does not jump when the background response belongs to the previous project", () => {
    const { disclosure, scrolled, settle } = setup("#readme");
    window.history.replaceState(null, "", "/projects/another#readme");
    settle();
    expect(disclosure.open).toBe(false);
    expect(scrolled).not.toHaveBeenCalled();
  });

  it("lands on the README section when loading completes without a disclosure", () => {
    const { disclosure, section, scrolled, result } = setup("#readme");
    disclosure.remove();
    act(() => result.current({ kind: "unavailable" }));
    expect(scrolled.mock.contexts).toEqual([section]);
  });

  it("clears the pending jump when README availability becomes false", () => {
    const { rerender, settle, scrolled } = setup("#readme");
    rerender({ available: false });
    settle();
    expect(scrolled).not.toHaveBeenCalled();
  });

  it.each([
    () => new WheelEvent("wheel"),
    () => new Event("touchmove"),
    () => new KeyboardEvent("keydown", { key: "PageDown" }),
  ])("cancels a pending jump when the visitor intentionally scrolls (%#)", (event) => {
    const { disclosure, scrolled, settle } = setup("#readme");
    window.dispatchEvent(event());
    settle();
    expect(scrolled).not.toHaveBeenCalled();
    expect(disclosure.open).toBe(false);
  });

  it("ignores prevented navigation keys and unrelated keystrokes", () => {
    const { scrolled, settle } = setup("#readme");
    const prevented = new KeyboardEvent("keydown", { key: "Home", cancelable: true });
    prevented.preventDefault();
    window.dispatchEvent(prevented);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    settle();
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it.each([
    { positions: [0, 1, 300], jumps: 1 },
    { positions: [0, 400, 200], jumps: 0 },
  ])("tracks scrollbar movement toward or away from the pending anchor (%#)", ({ positions, jumps }) => {
    const { section, scrolled, settle } = setup("#" + footnote);
    const [start, ...moves] = positions;
    vi.stubGlobal("scrollY", start);
    const scroller = document.documentElement;
    const original = Object.getOwnPropertyDescriptor(document, "scrollingElement");
    Object.defineProperty(document, "scrollingElement", { configurable: true, value: scroller });
    vi.spyOn(scroller, "scrollHeight", "get").mockReturnValue(900);
    vi.spyOn(scroller, "clientHeight", "get").mockReturnValue(500);
    vi.spyOn(section, "getBoundingClientRect").mockImplementation(() => ({ top: 600 - window.scrollY }) as DOMRect);
    try {
      for (const next of moves) {
        vi.stubGlobal("scrollY", next);
        window.dispatchEvent(new Event("scroll"));
      }
      settle();
      expect(scrolled).toHaveBeenCalledTimes(jumps);
    } finally {
      if (original) Object.defineProperty(document, "scrollingElement", original);
      else Reflect.deleteProperty(document, "scrollingElement");
      vi.unstubAllGlobals();
    }
  });
});
