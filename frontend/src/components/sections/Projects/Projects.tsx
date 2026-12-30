import { Link } from "react-router";
import { useContentStore, useLoad, useProjects } from "../../../store";
import type { Project } from "../../../types";
import { splitFeatured } from "../../../utils/featured";
import { LoadError } from "../../common/LoadError";
import { FeaturedProject } from "./FeaturedProject";
import { ProjectRow } from "./ProjectRow";
import "./Projects.css";

type ProjectRowsProps = {
  projects: Project[];
  headingLevel?: 2 | 3;
};

/** A single ordered list of project links. */
export function ProjectRows({ projects, headingLevel }: ProjectRowsProps) {
  return (
    // role="list": Safari drops list semantics under list-style: none.
    <ul className="project-rows" role="list">
      {projects.map((project) => (
        <ProjectRow key={project.id} project={project} headingLevel={headingLevel} />
      ))}
    </ul>
  );
}

/**
 * Blank stand-ins in the real ones' boxes while the projects load, so little
 * moves when they land (#246): each line is a blank line of the real one's
 * own type. The featured card's box leads, since index.yaml usually names
 * one; a card stands in with a description of two lines, the usual length.
 */
export function ProjectSkeleton({ count }: { count: number }) {
  return (
    <div className="projects-skeleton" role="status" aria-label="Loading projects">
      <div className="card project-featured skeleton-card" aria-hidden="true">
        <div className="project-featured-copy">
          <p className="page-eyebrow">&nbsp;</p>
          <div className="project-featured-title">&nbsp;</div>
          <p className="project-featured-description">
            &nbsp;
            <br />
            &nbsp;
          </p>
          <ul className="pills">
            {Array.from({ length: 6 }).map((_, j) => (
              <li key={j}>&nbsp;</li>
            ))}
          </ul>
          <div className="page-ctas">
            <span className="btn btn-ghost">&nbsp;</span>
          </div>
        </div>
        <span className="project-mark skeleton-mark" />
      </div>
      <ul className="project-rows" aria-hidden="true">
        {Array.from({ length: count }).map((_, i) => (
          <li key={i} className="project-row skeleton-row">
            <span className="project-mark skeleton-mark" />
            <div className="project-row-body">
              <div className="project-row-head">
                <div className="project-row-title">&nbsp;</div>
              </div>
              <p className="project-row-description">
                &nbsp;
                <br />
                &nbsp;
              </p>
              <p className="project-row-tech">&nbsp;</p>
            </div>
            <span className="project-row-cue">&nbsp;</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type ProjectListProps = {
  /** How many beside the featured one, with a link to the rest; all if left out. */
  limit?: number;
  /** The titles' level: h2 under a page's h1, h3 under a section's h2. */
  headingLevel?: 2 | 3;
  /** A failure's message sized for a section rather than a page. */
  compact?: boolean;
};

/**
 * The projects index.yaml lists: the featured one first and larger, then the
 * others in index order. Home picks override the default limit. An empty list says so
 * in its place, and the rest of the page stays up (#190 M23).
 */
export function ProjectList({ limit, headingLevel = 3, compact = false }: ProjectListProps) {
  const projects = useProjects();
  const load = useLoad("projects");
  const reloadProjects = useContentStore((s) => s.reloadProjects);

  if (projects.length > 0) {
    const { featured, others } = splitFeatured(projects);
    const picks = compact
      ? others.filter((project) => project.home_order)
          .sort((a, b) => a.home_order! - b.home_order!)
      : [];
    const shown = picks.length ? picks : others.slice(0, limit);
    return (
      <>
        {featured && <FeaturedProject project={featured} headingLevel={headingLevel} />}
        {shown.length > 0 && <ProjectRows projects={shown} headingLevel={headingLevel} />}
        {shown.length < others.length && (
          <p className="page-links">
            <Link to="/projects">
              {picks.length ? `all ${projects.length} projects` : "all projects"} <span aria-hidden="true">→</span>
            </Link>
          </p>
        )}
      </>
    );
  }
  if (load === "loading") return <ProjectSkeleton count={limit ?? 6} />;
  if (typeof load === "object") {
    return (
      <LoadError
        compact={compact}
        message={`the projects didn't load: ${load.error}.`}
        onRetry={() => reloadProjects()}
      />
    );
  }
  return <p>no projects yet.</p>;
}
