import { Link } from "react-router";
import type { Project } from "../../../types";
import { projectBrandStyle, projectLabels } from "../../../content/projectPresentation";
import { ProjectMark } from "../../common/ProjectMark";
import "./Projects.css";

type ProjectRowProps = {
  project: Project;
  /** The title's level: under the page's h1 (/projects), or a section's h2. */
  headingLevel?: 2 | 3;
};

/** Keep the whole row clickable while the link is named by its title alone. */
export function ProjectRow({ project, headingLevel = 3 }: ProjectRowProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <li className="project-row" data-brand={project.brand} style={projectBrandStyle(project.brand)}>
      {project.mark ? (
        <span className="project-mark" aria-hidden="true">
          <img src={project.mark} alt="" width={50} height={50} />
        </span>
      ) : (
        <ProjectMark brand={project.brand} icon={project.icon} title={project.title} />
      )}
      <div className="project-row-body">
        <div className="project-row-head">
          <Heading className="project-row-title">
            <Link to={`/projects/${project.id}`} className="project-row-link">
              {project.title}
            </Link>
          </Heading>
          {!project.blurb && project.status && project.status !== "active" && (
            <span className="badge project-row-status">{project.status}</span>
          )}
        </div>
        <p className="project-row-description">{project.blurb ?? project.description}</p>
        {!project.blurb && project.technologies.length > 0 && (
          <p className="project-row-tech">
            <span className="sr-only">{projectLabels.builtWith} </span>
            {project.technologies.join(" · ")}
          </p>
        )}
      </div>
      <span className="project-row-cue" aria-hidden="true">
        <span className="sr-only">{projectLabels.view}</span>
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="m7 4 6 6-6 6" />
        </svg>
      </span>
    </li>
  );
}
