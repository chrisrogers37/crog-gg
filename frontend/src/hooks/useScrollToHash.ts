import { useEffect, useRef, useState } from "react";
import { fragmentId } from "../utils/fragmentId";

const scrollKeys = ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "];

// On reload the browser can hit the bottom of the loading placeholder
// before it has enough space to restore the previous scroll position.
function atReloadLimit(hash: string, y: number) {
  if (!hash || y <= 1 || document.getElementById(fragmentId(hash))) return false;
  const navigation = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (navigation?.type !== "reload" || navigation.name.split("#")[0] !== window.location.href.split("#")[0]) {
    return false;
  }
  const root = document.documentElement;
  return Math.abs(root.scrollHeight - root.clientHeight - y) <= 1;
}

// A link followed during loading can start a native smooth scroll. Keep its
// final alignment while moving toward the section, even at the end of the page.
function movingToward(hash: string, previous: number, current: number) {
  const target = document.getElementById(fragmentId(hash));
  if (!target) return false;
  const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const offset = target.getBoundingClientRect().top - margin;
  return Math.abs(offset) <= Math.abs(offset + current - previous) + 1;
}

/**
 * Brings a link's #section into view once the page has rendered it. The
 * browser looks for the target when the page loads, before content that
 * waits on a fetch exists, so a shared link to a section would otherwise
 * open at the top.
 *
 * Once per mount: a part that reloads later (a retry) makes `ready` false and
 * true again, and by then the visitor has moved on. A fragment that isn't
 * valid percent-encoding (`#50%`) is looked up as it is, as the browser does,
 * rather than throwing.
 */
export function useScrollToHash(ready: boolean, restore?: () => boolean) {
  const done = useRef(false);
  // A nonzero position on arrival may already have been restored by the browser.
  const [arrival] = useState(() => {
    const { hash } = window.location;
    const y = window.scrollY;
    return y > 1 && !atReloadLimit(hash, y) ? hash : undefined;
  });
  const cancelled = useRef(arrival);

  useEffect(() => {
    if (ready || done.current) return;
    let hash = window.location.hash;
    let previous = window.scrollY;
    let freshLink = false;

    // The URL can change before the browser delivers hashchange.
    const refresh = () => {
      if (hash === window.location.hash) return;
      hash = window.location.hash;
      previous = window.scrollY;
      freshLink = true;
      cancelled.current = undefined;
    };
    const cancel = () => {
      refresh();
      cancelled.current = hash;
    };
    const onKey = (event: KeyboardEvent) => {
      if (!event.defaultPrevented && scrollKeys.includes(event.key)) cancel();
    };
    const onScroll = () => {
      refresh();
      const current = window.scrollY;
      if (!hash || cancelled.current === hash || Math.abs(current - previous) <= 1) return;
      const aligning = freshLink
        ? movingToward(hash, previous, current)
        : previous <= 1 && atReloadLimit(hash, current);
      if (!aligning) cancel();
      previous = current;
    };
    const onResize = () => { previous = window.scrollY; };

    const controller = new AbortController();
    const options = { passive: true, signal: controller.signal };
    window.addEventListener("hashchange", refresh, options);
    window.addEventListener("resize", onResize, options);
    window.addEventListener("scroll", onScroll, options);
    window.addEventListener("wheel", cancel, options);
    window.addEventListener("touchmove", cancel, options);
    window.addEventListener("keydown", onKey, options);
    return () => {
      controller.abort();
      // Readiness can beat a queued scroll event, including history restoration.
      onScroll();
    };
  }, [ready]);

  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    if (restore?.() || cancelled.current === window.location.hash) return;
    const id = fragmentId(window.location.hash);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, [ready, restore]);
}
