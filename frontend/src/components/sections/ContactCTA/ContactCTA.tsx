import { useRef, useState } from "react";
import site from "virtual:site-config";
import { socialsIn } from "../../../config/socials";
import { useBio } from "../../../store";
import { ImageShowcase } from "../../common/ImageShowcase";
import { PageSection } from "../../common/PageSection";
import "./ContactCTA.css";

export const CONTACT_ID = "contact";

function EmailAddress() {
  const address = useRef<HTMLSpanElement>(null);
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(site.owner.email);
      setFeedback("email copied");
    } catch {
      if (address.current) window.getSelection()?.selectAllChildren(address.current);
      setFeedback("select and copy the address manually");
    }
  }
  return (
    <div className="contact-address">
      <a href={`mailto:${site.owner.email}`}>
        <span className="sr-only link-row-label">email</span>
        <span ref={address}>{site.owner.email}</span>
      </a>
      <button type="button" onClick={copy} aria-label="Copy email address" title="Copy email address">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <rect x="8" y="8" width="13" height="13" rx="2" />
          <path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1" />
        </svg>
      </button>
      <span role="status">{feedback}</span>
    </div>
  );
}

/** On the project index the address is available without loading the home bio. */
export function ContactCTA({ standalone = false }: { standalone?: boolean }) {
  const bio = useBio();
  if (!standalone && !bio) return null;

  return (
    <PageSection
      id={CONTACT_ID}
      heading={site.contact.heading}
      intro={site.contact.text}
      aboveHeading={!standalone && <ImageShowcase />}
    >
      <div className="link-row">
        <EmailAddress />
        {socialsIn(site, "contact").map((link) => (
          <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer">
            <span className="link-row-label">{link.label}</span>
          </a>
        ))}
      </div>
      {!standalone && bio?.location && <p className="page-note">{bio.location}</p>}
    </PageSection>
  );
}
