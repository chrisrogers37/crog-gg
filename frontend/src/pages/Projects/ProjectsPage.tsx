import { Link } from "react-router";
import site from "virtual:site-config";
import { ContactCTA, ProjectList } from "../../components/sections";
import { SEO } from "../../components/SEO";
import { useScrollToHash } from "../../hooks";
import { PROJECTS_META } from "../../seo";
import { useLoad } from "../../store";

const github = site.socials.find((social) => social.icon === "github");
const hasMusic = site.sections.some(({ id }) => id === "music");
const copy = site.page_copy.projects;

export function ProjectsPage() {
  const load = useLoad("projects");
  useScrollToHash(load !== "loading");

  return (
    <>
      <SEO {...PROJECTS_META} />
      <div className="page projects-page">
        <header className="page-hero">
          {!copy.subtitle && <p className="page-eyebrow">{copy.eyebrow}</p>}
          <h1 className="page-headline">{copy.heading}</h1>
          {copy.subtitle && <p className="page-sub">{copy.subtitle}</p>}
        </header>
        <section aria-label="Projects">
          <ProjectList headingLevel={2} />
          <p className="page-links">
            {hasMusic && <Link to="/#music">music by {site.music.artist}</Link>}
            {copy.archive && (
              <a href={copy.archive.url} target="_blank" rel="noopener noreferrer">
                {copy.archive.label}
              </a>
            )}
            {github && (
              <a href={github.url} target="_blank" rel="noopener noreferrer">
                {copy.github_link}
              </a>
            )}
          </p>
        </section>
        <ContactCTA standalone />
      </div>
    </>
  );
}
