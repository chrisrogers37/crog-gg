import { useCallback, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router";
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
  const pending = useRef<string>();
  const settled = useRef<{ path: string; disclosure: HTMLDetailsElement | null }>();

  const finish = useCallback(() => {
    const id = pending.current;
    const finished = settled.current;
    if (!id || !finished || finished.path !== window.location.pathname ||
      readmeTarget(window.location.hash) !== id) return;
    pending.current = undefined;

    const { disclosure } = finished;
    const section = document.getElementById("readme");
    if (!section || (disclosure && !section.contains(disclosure))) return;

    const target = id === "readme" ? section : document.getElementById(id);
    if (!target || !section.contains(target)) return;
    if (id !== "readme" && disclosure?.open) return; // Native footnote links already land locally.
    if (disclosure) disclosure.open = true;
    target.scrollIntoView({ block: "start", behavior: "instant" });
  }, []);

  const refresh = useCallback(() => {
    const current = window.location;
    const url = current.pathname + current.search + current.hash;
    if (url === address.current) return;
    address.current = url;
    pending.current = available === false ? undefined : readmeTarget(current.hash);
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
    window.addEventListener("wheel", cancel, { passive: true });
    window.addEventListener("touchmove", cancel, { passive: true });
    window.addEventListener("keydown", cancelOnKey);
    return () => {
      window.removeEventListener("hashchange", refresh);
      window.removeEventListener("wheel", cancel);
      window.removeEventListener("touchmove", cancel);
      window.removeEventListener("keydown", cancelOnKey);
    };
  }, [available, finish, hash, key, pathname, search, refresh]);

  return useCallback((disclosure: HTMLDetailsElement | null) => {
    settled.current = { path: pathname, disclosure };
    finish();
  }, [finish, pathname]);
}
