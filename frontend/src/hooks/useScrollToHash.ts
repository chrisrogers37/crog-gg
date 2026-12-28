import { useEffect, useRef, useState } from "react";
import { fragmentId } from "../utils/fragmentId";

const scrollKeys = ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "];

// On reload the browser can hit the bottom of the loading placeholder
// before it has enough space to restore the previous scroll position.
function reloadLimit(hash: string) {
  if (!hash || document.getElementById(fragmentId(hash))) return;
  const navigation = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (navigation?.type !== "reload" || navigation.name.split("#")[0] !== window.location.href.split("#")[0]) {
    return;
  }
  const root = document.documentElement;
  return root.scrollHeight - root.clientHeight;
}

function atLimit(y: number, limit: number | undefined) {
  return limit !== undefined && Math.abs(limit - y) <= 1;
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
  // Sample before the first commit can replace the route's loading placeholder.
  const [arrival] = useState(() => {
    const { hash } = window.location;
    return { hash, y: window.scrollY, limit: reloadLimit(hash) };
  });
  const restored = arrival.y > 1 && !atLimit(arrival.y, arrival.limit);
  const cancelled = useRef(restored ? arrival.hash : undefined);

  useEffect(() => {
    if (ready || done.current) return;
    let { hash, y: previous } = arrival;
    // A queued scroll event can arrive after the section has replaced the
    // loading page. Remember its limit while that page is still measurable.
    let limit = reloadLimit(hash) ?? arrival.limit;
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
        : previous <= 1 && atLimit(current, limit);
      if (!aligning) cancel();
      previous = current;
    };
    const onResize = () => {
      previous = window.scrollY;
      limit = reloadLimit(hash);
    };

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
  }, [ready, arrival]);

  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    if (restore?.() || cancelled.current === window.location.hash) return;
    const id = fragmentId(window.location.hash);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, [ready, restore]);
}
