import { useEffect, useLayoutEffect, useRef, type MouseEvent } from "react";
import type { Location } from "react-router";

const marker = "crogProjectReturn";

type Snapshot = {
  token: number;
  source: string;
  destination: string;
  top: number;
  restoreFocus: boolean;
};

let nextToken = 0;
let pending: Snapshot | undefined;
let eligible: Snapshot | undefined;
let committed: Location | undefined;
const byDetailEntry = new Map<string, Snapshot>();

function address({ pathname, search, hash }: Pick<Location, "pathname" | "search" | "hash">) {
  return pathname + search + hash;
}

/** Runs before the project's Link hands an ordinary activation to the router. */
export function captureProjectReturn(event: MouseEvent<HTMLElement>) {
  if (
    event.defaultPrevented || event.button !== 0 || event.altKey ||
    event.ctrlKey || event.metaKey || event.shiftKey
  ) return;
  if (!(event.target instanceof Element)) return;
  const anchor = event.target.closest<HTMLAnchorElement>("#projects a[href]");
  if (!anchor || anchor.hasAttribute("target") || anchor.hasAttribute("download")) return;

  const source = window.location;
  const destination = new URL(anchor.href);
  // Keyboard and assistive clicks have no click count. Tabbing down to
  // Projects doesn't set #projects, but Back should still resume there.
  const restoreFocus = event.detail === 0;
  if (
    source.pathname !== "/" || (!restoreFocus && source.hash !== "#projects") ||
    destination.origin !== source.origin || !/^\/projects\/[^/]+$/.test(destination.pathname) ||
    destination.search || destination.hash
  ) return;

  pending = undefined;
  const token = ++nextToken;
  try {
    window.history.replaceState({ ...window.history.state, [marker]: token }, "");
  } catch {
    return;
  }
  pending = {
    token,
    source: address(source),
    destination: destination.pathname,
    top: anchor.getBoundingClientRect().top,
    restoreFocus,
  };
}

/** Pair a source marker with the actual PUSH entry, then recognise its POP. */
export function commitProjectLocation(location: Location, navigation: "POP" | "PUSH" | "REPLACE") {
  if (committed?.key === location.key && address(committed) === address(location)) return;

  if (pending && navigation === "PUSH" && address(location) === pending.destination) {
    byDetailEntry.set(location.key, pending);
  }
  pending = undefined;
  eligible = undefined;
  if (navigation === "POP" && committed) {
    const snapshot = byDetailEntry.get(committed.key);
    if (
      snapshot && address(location) === snapshot.source &&
      window.history.state?.[marker] === snapshot.token
    ) eligible = snapshot;
  }
  committed = location;
}

function alignRow(anchor: Element, top: number) {
  const delta = anchor.getBoundingClientRect().top - top;
  if (delta) window.scrollTo({ top: window.scrollY + delta, behavior: "instant" });
}

function restoreRow(snapshot = eligible) {
  if (!snapshot || address(window.location) !== snapshot.source) return;
  const { destination, top } = snapshot;
  const anchor = Array.from(document.querySelectorAll<HTMLAnchorElement>("#projects a[href]"))
    .find((link) => link.origin === window.location.origin && address(link) === destination);
  if (!anchor) return;

  if (snapshot === pending && document.activeElement !== document.body && document.activeElement !== anchor) return;
  alignRow(anchor, top);
  if (snapshot.restoreFocus) anchor.focus({ preventScroll: true });
  return { anchor, top, y: window.scrollY };
}

export function restoreProjectReturn() {
  return !!restoreRow();
}

/** Restore focus as soon as the links mount. Until the content above them
 * settles, keep the same row in place unless the visitor has moved on. */
export function useProjectReturn(linksReady: boolean, timelineReady: boolean, answered: boolean) {
  const restored = useRef<ReturnType<typeof restoreRow> | "done">();
  useEffect(() => {
    if (linksReady && eligible?.restoreFocus && !restored.current) {
      const row = restoreRow();
      restored.current = row && timelineReady && answered ? "done" : row;
    }
  }, [linksReady, timelineReady, answered]);

  // Back can cancel a lazy detail before the router commits its PUSH. Home
  // stays mounted, but the browser can clear focus after the popstate event.
  useEffect(() => {
    let frame: number;
    const onPop = (event: PopStateEvent) => {
      const snapshot = pending;
      if (!snapshot?.restoreFocus || event.state?.[marker] !== snapshot.token) return;
      frame = requestAnimationFrame(() => {
        if (pending !== snapshot || window.history.state?.[marker] !== snapshot.token) return;
        restored.current = restoreRow(snapshot) ?? "done";
        pending = undefined;
      });
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      cancelAnimationFrame(frame);
    };
  }, []);

  useLayoutEffect(() => {
    const row = restored.current;
    if (!row || row === "done") return;
    if (row.anchor !== document.activeElement || row.y !== window.scrollY) {
      restored.current = "done";
      return;
    }
    alignRow(row.anchor, row.top);
    row.y = window.scrollY;
    if (timelineReady && answered) restored.current = "done";
  }, [timelineReady, answered]);

  return () => !!restored.current || restoreProjectReturn();
}
