import type { ReactNode } from "react";

/**
 * A page of its own's hero while the projects load (content/projectPages.ts):
 * its frame and mark already, around the lines the project page's skeleton
 * gives it, so a direct visit doesn't flash from the site's light bars to the
 * page's own look. The skeleton's status names what's loading, so the frame is
 * hidden from assistive technology.
 */
export function OwnPageLoadingHero({
  pageClass,
  heroClass,
  bodyClass,
  mark,
  children,
}: {
  /** The page's root, as on the page itself: its colours come from there. */
  pageClass: string;
  /** The hero's own classes, beside .page-hero. */
  heroClass: string;
  /** A class for the lines' box, when the hero's layout needs one. */
  bodyClass?: string;
  mark: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={pageClass}>
      <div className={`page-hero ${heroClass}`} aria-hidden="true">
        <div className={bodyClass}>{children}</div>
        {mark}
      </div>
    </div>
  );
}
