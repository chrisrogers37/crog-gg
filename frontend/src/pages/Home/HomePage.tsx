import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import site from "virtual:site-config";
import type { SectionId } from "../../config/schema";
import { splitTagline } from "../../content/bioPresentation";
import { useRegenerateOn, useRegeneration, useScrollToHash } from "../../hooks";
import {
  useBio,
  useContentStore,
  useLoad,
  useRegenerationMessage,
  useShowcase,
  useTimeline,
  useUIStore,
} from "../../store";
import { SEO } from "../../components/SEO";
import { HOME_META } from "../../seo";
import { LinkedText } from "../../components/common/LinkedText";
import { AboutText } from "../../components/AboutText";
import { ActionButtons } from "../../components/ActionButtons";
import { ErrorBoundary } from "../../components/common/ErrorBoundary";
import { LoadError } from "../../components/common/LoadError";
import { PageSection } from "../../components/common/PageSection";
import { useSectionMenu } from "../../components/layout/MobileMenu/sectionMenu";
import {
  ContactCTA,
  CONTACT_ID,
  Music,
  ProjectList,
  Timeline,
} from "../../components/sections";
import { photoSrc, photoSrcSet } from "../../utils/photos";
import { captureProjectReturn, useProjectReturn } from "./projectReturn";
import "./HomePage.css";

/** What the mobile menu links to: site.yaml's sections, then contact. */
const MENU_SECTIONS = [
  ...site.sections,
  { id: CONTACT_ID, label: site.contact.heading },
];

/** How many projects the home page shows beside the featured one. */
const HOME_PROJECTS = 6;

/**
 * The About text, and SUMMON NEW LORE under it where the deployment serves it
 * (#189 M21). Its own component, so a press re-renders this section alone.
 */
function AboutSection({ text, invitation }: { text: string; invitation?: string }) {
  const originalText = useContentStore((state) => state.originalBio?.about_text);
  const regenerateOn = useRegenerateOn();
  const regenerationMessage = useRegenerationMessage();
  const { regenerate, reset, isRegenerating, hasModifiedContent } =
    useRegeneration();
  return (
    <>
      <AboutText text={text} original={text === originalText} />
      {regenerateOn && (
        <>
          {invitation && <p className="regeneration-invitation">{invitation}</p>}
          <ActionButtons
            onRegenerate={() => regenerate(true)}
            onReset={reset}
            isRegenerating={isRegenerating}
            hasModifiedContent={hasModifiedContent}
          />
          {regenerationMessage && (
            <div className="page-note regeneration-notice" role="status">
              {regenerationMessage}
            </div>
          )}
        </>
      )}
    </>
  );
}

/**
 * HomePage: the owner's page, one column in the site's look (styles/page.css):
 * the hero, then site.yaml's sections in order (about, with SUMMON NEW LORE
 * under it; the journey; the projects; the music), the photo strip and the
 * contact links.
 */
export function HomePage() {
  // The head in every state, loading and failed included.
  return (
    <>
      <SEO {...HOME_META} />
      <HomeContent />
    </>
  );
}

function HomeContent() {
  const [photo, setPhoto] = useState(0);
  const profilePhoto = site.hero.photos[photo];

  // The page waits on bio.yaml alone; the journey waits on timeline.yaml, and
  // says so in its own section when it fails (#190 M23).
  const bioLoad = useLoad("bio");
  const timelineLoad = useLoad("timeline");
  const projectsLoad = useLoad("projects");
  const bio = useBio();
  const timeline = useTimeline();
  const showcase = useShowcase();
  const reloadBio = useContentStore((s) => s.reloadBio);
  const reloadTimeline = useContentStore((s) => s.reloadTimeline);
  const answered = useUIStore((s) => s.features !== null);

  // Before the early returns, so the menu lists the sections while loading.
  useSectionMenu(MENU_SECTIONS);

  const restoreProjectReturn = useProjectReturn(
    bioLoad === "ready" && projectsLoad === "ready",
    timelineLoad !== "loading",
    answered,
  );

  // A link to a section (/#music) lands on it once every file above it is in
  // and SUMMON has its answer, since its button sits under the About text:
  // until then, the sections it sits under are still growing. One followed
  // before then (the hero's, tapped as the page opens) is made again once they
  // are. The photo strip opens the contact section: in before the jump, it
  // doesn't push the heading down after it.
  useScrollToHash(
    bioLoad === "ready" &&
      timelineLoad !== "loading" &&
      projectsLoad !== "loading" &&
      showcase !== null &&
      answered,
    restoreProjectReturn,
  );

  if (bioLoad === "loading" || !bio) {
    // A failed bio.yaml is fatal: there's no page without it.
    if (typeof bioLoad === "object") {
      return (
        <div className="page">
          <LoadError
            message={`this page didn't load: ${bioLoad.error}.`}
            onRetry={reloadBio}
          />
        </div>
      );
    }
    return <HomeSkeleton />;
  }

  const { headline, subheading } = splitTagline(bio.tagline);

  // One renderer per section id site.yaml can name, so an id with no
  // component fails the type check rather than rendering nothing.
  const sectionContent: Record<SectionId, () => ReactNode> = {
    about: () => (
      <AboutSection text={bio.about_text} invitation={bio.regenerate_invitation} />
    ),
    journey: () =>
      typeof timelineLoad === "object" ? (
        <LoadError
          compact
          message={`the journey didn't load: ${timelineLoad.error}.`}
          onRetry={() => reloadTimeline()}
        />
      ) : (
        <Timeline data={timeline} />
      ),
    projects: () => <ProjectList limit={HOME_PROJECTS} compact />,
    music: () => <Music />,
  };

  return (
    <div className="page home-page" onClickCapture={captureProjectReturn}>
      <section className="page-hero home-hero" aria-labelledby="home-heading">
        <button
          type="button"
          className="home-portrait"
          aria-label={`Next photo of ${bio.display_name}`}
          disabled={site.hero.photos.length < 2}
          onClick={() => setPhoto((current) => (current + 1) % site.hero.photos.length)}
        >
          <img
            alt={`${bio.display_name}'s profile photo`}
            className="home-photo"
            width={240}
            height={240}
            loading="eager"
            sizes="(max-width: 619px) 140px, (max-width: 1040px) 21vw, 220px"
            srcSet={photoSrcSet(profilePhoto)}
            src={photoSrc(profilePhoto)}
          />
        </button>
        <div>
          {headline ? (
            <>
              {bio.display_name !== site.owner.name && (
                <p className="page-eyebrow">{bio.display_name}</p>
              )}
              <h1 id="home-heading" className="page-headline">
                {headline}
              </h1>
              {subheading && (
                <p className="page-sub">
                  <LinkedText text={subheading} links={site.hero.tagline_links} />
                </p>
              )}
            </>
          ) : (
            <h1 id="home-heading" className="page-headline">
              {bio.display_name}
            </h1>
          )}
          <div className="page-ctas">
            <Link to="/projects" className="btn btn-primary">
              {site.hero.labels.projects}
            </Link>
            <a href={`#${CONTACT_ID}`} className="btn btn-ghost">
              {site.hero.labels.contact}
            </a>
          </div>
        </div>
      </section>

      {site.sections.map(({ id, label }) => (
        <PageSection key={id} id={id} heading={label}>
          <ErrorBoundary compact>{sectionContent[id]()}</ErrorBoundary>
        </PageSection>
      ))}

      <ContactCTA />
    </div>
  );
}

/** The hero's boxes while bio.yaml loads, so nothing moves when it lands. */
function HomeSkeleton() {
  return (
    <div className="page home-page home-skeleton" role="status" aria-label="Loading">
      <div className="page-hero home-hero" aria-hidden="true">
        <div className="home-photo home-photo--loading" />
        <div>
          <div className="page-skeleton page-skeleton--headline" />
          <div className="page-skeleton" />
        </div>
      </div>
    </div>
  );
}
