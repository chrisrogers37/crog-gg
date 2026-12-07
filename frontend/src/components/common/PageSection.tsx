import type { ReactNode } from "react";
import { InlineCode } from "./InlineCode";

type PageSectionProps = {
  /** Also the anchor the section can be linked to, e.g. #quickstart. */
  id: string;
  heading: string;
  intro?: string;
  /** Above the heading, inside the section, so a link to the section lands
   *  on it: the contact section's photo strip. */
  aboveHeading?: ReactNode;
  children: ReactNode;
};

/**
 * One of a page's sections (styles/page.css): an h2 that names it, an
 * optional intro, the content.
 */
export function PageSection({ id, heading, intro, aboveHeading, children }: PageSectionProps) {
  const headingId = `${id}-heading`;
  return (
    <section id={id} className="page-section" aria-labelledby={headingId}>
      {aboveHeading}
      <h2 id={headingId}>{heading}</h2>
      {intro && (
        <p className="page-lead">
          <InlineCode text={intro} />
        </p>
      )}
      {children}
    </section>
  );
}
