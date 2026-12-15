import { useCallback, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router";
import type { ReadmeChange, ReadmeChangeHandler } from "../../components/features/GitHubReadme/GitHubReadme";
import { fragmentId } from "../../utils/fragmentId";

function readmeTarget(hash: string) {
  const id = fragmentId(hash);
  return id === "readme" || id === "footnote-label" || id.startsWith("user-content-fn")
    ? id
    : undefined;
}

/** The detail page's ordinary one-shot hash scroll leaves README targets to this hook. */
export function ownsReadmeFragment() {
  return readmeTarget(window.location.hash) !== undefined;
}

const SCROLL_KEYS = ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "];

/** Track explicit README links while the repo panel, lazy renderer, and fetch load. */
export function useReadmeFragment(available: boolean | undefined) {
  const { pathname, search, key, hash } = useLocation();
  const address = useRef("");
  const pending = useRef<{ id: string; waitingForArticle?: boolean }>();
  const lastScroll = useRef(0);
  const settled = useRef<{ path: string; change: Exclude<ReadmeChange, { kind: "collapse" }> }>();

  const finish = useCallback(() => {
    const jump = pending.current;
    const finished = settled.current;
    if (!jump || !finished || finished.path !== window.location.pathname ||
      readmeTarget(window.location.hash) !== jump.id) return;
    const { id } = jump;
    const { change } = finished;
    const disclosure = change.kind === "unavailable" ? null : change.disclosure;
    const section = document.getElementById("readme");
    if (!section || (disclosure && !section.contains(disclosure))) return;

    if (change.kind === "pending") {
      jump.waitingForArticle = true;
      change.requestArticle();
      return;
    }
    pending.current = undefined;
    // A failed renderer cannot supply a footnote, so land on its fallback.
    const goToSection = id === "readme" || change.kind === "failed";
    const target = goToSection ? section : document.getElementById(id);
    if (!target || !section.contains(target)) return;
    // Native links in an open article already had a target to land on.
    if (!goToSection && disclosure?.open && !jump.waitingForArticle) return;
    if (disclosure) disclosure.open = true;
    target.scrollIntoView({ block: "start", behavior: "instant" });
  }, []);

  const refresh = useCallback(() => {
    const current = window.location;
    const url = current.pathname + current.search + current.hash;
    if (url === address.current) return;
    address.current = url;
    const id = available === false ? undefined : readmeTarget(current.hash);
    pending.current = id ? { id } : undefined;
    lastScroll.current = window.scrollY;
    finish();
  }, [available, finish]);

  useLayoutEffect(() => {
    if (available === false) {
      settled.current = undefined;
      pending.current = undefined;
    }
    refresh();
    window.addEventListener("hashchange", refresh);
    const cancel = () => { pending.current = undefined; };
    const cancelOnKey = (event: KeyboardEvent) => {
      if (!event.defaultPrevented && SCROLL_KEYS.includes(event.key)) cancel();
    };
    const cancelOnScrollAway = () => {
      const previous = lastScroll.current;
      const current = window.scrollY;
      lastScroll.current = current;
      const id = pending.current?.id;
      if (!id || Math.abs(current - previous) <= 1) return;

      // A scrollbar can move the page without input events in the document.
      // Allow native fragment alignment, including smooth movement and a
      // scroll that clamps at the end of the still-collapsed page.
      const target = document.getElementById(id);
      const section = document.getElementById("readme");
      const anchor = target?.getClientRects().length ? target : section;
      const scroller = document.scrollingElement;
      if (!anchor || !scroller) return;
      const margin = parseFloat(getComputedStyle(anchor).scrollMarginTop) || 0;
      const maximum = scroller.scrollHeight - scroller.clientHeight;
      const destination = Math.max(0, Math.min(maximum, current + anchor.getBoundingClientRect().top - margin));
      if (Math.abs(current - destination) > Math.abs(previous - destination) + 1) cancel();
    };
    window.addEventListener("scroll", cancelOnScrollAway, { passive: true });
    window.addEventListener("wheel", cancel, { passive: true });
    window.addEventListener("touchmove", cancel, { passive: true });
    window.addEventListener("keydown", cancelOnKey);
    return () => {
      window.removeEventListener("hashchange", refresh);
      window.removeEventListener("scroll", cancelOnScrollAway);
      window.removeEventListener("wheel", cancel);
      window.removeEventListener("touchmove", cancel);
      window.removeEventListener("keydown", cancelOnKey);
    };
  }, [available, finish, hash, key, pathname, search, refresh]);

  return useCallback<ReadmeChangeHandler>((change) => {
    if (change.kind === "collapse") {
      const current = window.location;
      if (address.current === current.pathname + current.search + current.hash &&
          document.getElementById("readme")?.contains(change.disclosure)) {
        pending.current = undefined;
      }
      return;
    }
    settled.current = { path: pathname, change };
    finish();
  }, [finish, pathname]);
}
