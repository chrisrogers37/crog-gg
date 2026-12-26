import { useEffect, useRef, type MouseEvent } from "react";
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

export function restoreProjectReturn() {
  if (!eligible || address(window.location) !== eligible.source) return false;
  const { destination, top } = eligible;
  const anchor = Array.from(document.querySelectorAll<HTMLAnchorElement>("#projects a[href]"))
    .find((link) => link.origin === window.location.origin && address(link) === destination);
  if (!anchor) return false;

  const delta = anchor.getBoundingClientRect().top - top;
  window.scrollTo({ top: window.scrollY + delta, behavior: "instant" });
  if (eligible.restoreFocus) anchor.focus({ preventScroll: true });
  return true;
}

/** Restore keyboard navigation as soon as the row mounts. The later hash
 * alignment must leave focus and scroll alone if the visitor has moved on. */
export function useProjectReturn(linksReady: boolean) {
  const restored = useRef(false);
  useEffect(() => {
    if (linksReady && eligible?.restoreFocus && !restored.current) {
      restored.current = restoreProjectReturn();
    }
  }, [linksReady]);

  return () => restored.current || restoreProjectReturn();
}
