import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useScrollToHash } from "./useScrollToHash";

describe("useScrollToHash", () => {
  let target: HTMLElement;
  let scrolled: Mock<Element["scrollIntoView"]>;

  const at = (hash: string, id: string) => {
    window.history.replaceState(null, "", `/${hash}`);
    target = document.createElement("section");
    target.id = id;
    scrolled = vi.fn<Element["scrollIntoView"]>();
    target.scrollIntoView = scrolled;
    document.body.append(target);
  };

  beforeEach(() => {
    window.history.replaceState(null, "", "/");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    target?.remove();
    window.history.replaceState(null, "", "/");
  });

  function waitForPage(restore?: () => boolean) {
    const { rerender } = renderHook(({ ready }) => useScrollToHash(ready, restore), {
      initialProps: { ready: false },
    });
    return () => rerender({ ready: true });
  }

  function moveTo(y: number) {
    vi.stubGlobal("scrollY", y);
    window.dispatchEvent(new Event("scroll"));
  }

  function navigate(hash: string) {
    window.history.replaceState(null, "", `/${hash}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }

  it("scrolls to the section once the page is ready, not before", () => {
    at("#contact", "contact");
    target.remove();
    const finish = waitForPage();
    expect(scrolled).not.toHaveBeenCalled();
    document.body.append(target);
    finish();
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it.each([
    () => window.dispatchEvent(new WheelEvent("wheel")),
    () => window.dispatchEvent(new Event("touchmove")),
    () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown" })),
    () => moveTo(180),
    // Position changed but the scroll event is still queued when content arrives.
    () => vi.stubGlobal("scrollY", 180),
  ])("drops a pending jump after scroll input or movement (%#)", (scroll) => {
    at("#contact", "contact");
    target.remove();
    const finish = waitForPage();
    scroll();
    document.body.append(target);
    finish();
    expect(scrolled).not.toHaveBeenCalled();
  });

  it("ignores resize, pixel jitter and keys that don't scroll", () => {
    at("#contact", "contact");
    const finish = waitForPage();
    vi.stubGlobal("scrollY", 60);
    window.dispatchEvent(new Event("resize"));
    moveTo(61);
    const prevented = new KeyboardEvent("keydown", { key: "End", cancelable: true });
    prevented.preventDefault();
    window.dispatchEvent(prevented);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    finish();
    expect(scrolled).toHaveBeenCalledOnce();
  });

  it.each([false, true])("honors a new link and native smooth scroll unless the visitor scrolls away (%s)", (away) => {
    at("#music", "contact");
    const finish = waitForPage();
    window.dispatchEvent(new WheelEvent("wheel"));
    navigate("#contact");
    vi.spyOn(target, "getBoundingClientRect").mockImplementation(
      () => ({ top: 600 - window.scrollY }) as DOMRect,
    );
    moveTo(100);
    moveTo(400);
    if (away) moveTo(200);
    finish();
    expect(scrolled).toHaveBeenCalledTimes(away ? 0 : 1);
  });

  it.each([
    { type: "reload", y: 239, timing: "initial", jumps: 1 },
    { type: "reload", y: 239, timing: "scroll", jumps: 1 },
    { type: "reload", y: 239, timing: "queued", jumps: 1 },
    { type: "reload", y: 239, timing: "wheel", jumps: 0 },
    { type: "reload", y: 120, timing: "initial", jumps: 0 },
    { type: "reload", y: 120, timing: "queued", jumps: 0 },
    { type: "back_forward", y: 239, timing: "initial", jumps: 0 },
    { type: "back_forward", y: 239, timing: "queued", jumps: 0 },
  ])("distinguishes a short loading page on reload from a restored offset (%#)", ({
    type, y, timing, jumps,
  }) => {
    at("#projects", "projects");
    target.remove();
    vi.stubGlobal("performance", {
      now: performance.now.bind(performance),
      getEntriesByType: () => [{ type, name: window.location.href }],
    });
    vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(812);
    const height = vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(1051);
    vi.stubGlobal("scrollY", timing === "initial" ? y : 0);
    const finish = waitForPage();
    if (timing === "wheel") window.dispatchEvent(new WheelEvent("wheel"));
    if (timing === "scroll") moveTo(y);
    else vi.stubGlobal("scrollY", y);
    height.mockReturnValue(5000);
    document.body.append(target);
    finish();
    expect(scrolled).toHaveBeenCalledTimes(jumps);
  });

  it("leaves a browser-restored position alone and still offers page restoration", () => {
    at("#projects", "projects");
    vi.stubGlobal("scrollY", 240);
    const restore = vi.fn(() => false);
    const finish = waitForPage(restore);
    finish();
    expect(restore).toHaveBeenCalledOnce();
    expect(scrolled).not.toHaveBeenCalled();
  });

  it("scrolls once per page: a part reloading later doesn't pull the visitor back", () => {
    at("#music", "music");
    const { rerender } = renderHook(({ ready }) => useScrollToHash(ready), {
      initialProps: { ready: true },
    });
    // A retry: the part loads again, and the page is ready again.
    rerender({ ready: false });
    rerender({ ready: true });
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])("gives a page-specific restoration first chance (handled: %s)", (handled) => {
    at("#projects", "projects");
    const restore = vi.fn(() => handled);
    renderHook(() => useScrollToHash(true, restore));
    expect(restore).toHaveBeenCalledOnce();
    expect(scrolled).toHaveBeenCalledTimes(handled ? 0 : 1);
  });

  it("finds an id by its encoded name", () => {
    at("#caf%C3%A9", "café");
    renderHook(() => useScrollToHash(true));
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it("takes a fragment that isn't percent-encoding as written, rather than throwing", () => {
    at("#50%", "50%");
    expect(() => renderHook(() => useScrollToHash(true))).not.toThrow();
    expect(scrolled).toHaveBeenCalledTimes(1);
  });
});
