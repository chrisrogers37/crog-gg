import type { ReactNode } from "react";
import type { Project } from "../../../types";
import { benzo } from "../../../content/benzo";
import { EXTERNAL } from "../../../content/links";
import { projectSourceRepo, githubUrl, projectVisitUrl } from "../../../utils/projectLinks";
import { OwnPageLoadingHero } from "../../common/OwnPageLoadingHero";
import { PillMark } from "../../common/ProjectMark";
import "../../../styles/ownPage.css";
import "./Benzo.css";

export function BenzoLoadingHero({ children }: { children: ReactNode }) {
  return (
    <OwnPageLoadingHero pageClass="own-page benzo-page" heroClass="own-hero benzo-hero" mark={<PillMark className="benzo-mark" />}>
      {children}
    </OwnPageLoadingHero>
  );
}

export function BenzoPage({ project }: { project: Project }) {
  const repo = projectSourceRepo(project);
  const source = repo ? githubUrl(repo) : undefined;
  const website = projectVisitUrl(project);
  const install = website ? new URL("#before-install", website).href : undefined;

  return (
    <div className="own-page benzo-page">
      <header className="page-hero own-hero benzo-hero">
        <div className="benzo-hero-copy">
          <p className="page-eyebrow">{benzo.eyebrow}</p>
          <h1 className="page-headline">{project.title}<span className="benzo-period">.</span></h1>
          <p className="own-headline benzo-headline">{benzo.headline}</p>
          <p className="own-lead">{benzo.lead}</p>
          <div className="page-ctas">
            {website && <a className="btn btn-primary" href={website} {...EXTERNAL}>{benzo.websiteLabel}<span aria-hidden="true">↗</span></a>}
            {source && <a className="btn btn-ghost" href={`${source}/releases`} {...EXTERNAL}>{benzo.downloadLabel}</a>}
          </div>
          {source && <p className="benzo-download-note">{benzo.downloadNote}</p>}
        </div>
        <div className="benzo-identity">
          <PillMark className="benzo-mark" />
          <p>{benzo.markCaption}</p>
        </div>
      </header>

      <section className="own-split benzo-story" aria-labelledby="benzo-story-title">
        <h2 id="benzo-story-title">{benzo.story.heading}</h2>
        <div><p>{benzo.story.body}</p><p>{benzo.story.context}</p></div>
      </section>

      <div className="own-ruled benzo-features">
        {benzo.features.map((feature) => (
          <section key={feature.title}>
            <h2>{feature.title}</h2>
            <p>{feature.body}</p>
          </section>
        ))}
      </div>

      <section className="benzo-handoff" aria-labelledby="benzo-handoff-title">
        <div>
          <h2 id="benzo-handoff-title">{benzo.handoff.heading}</h2>
          <p>{benzo.handoff.body}</p>
          {website && <a className="own-text-link" href={website} {...EXTERNAL}>{benzo.handoff.label}<span aria-hidden="true"> ↗</span></a>}
        </div>
        <div className="benzo-install-note">
          <p>{benzo.handoff.note}</p>
          {install && <a className="own-text-link" href={install} {...EXTERNAL}>{benzo.handoff.setupLabel}<span aria-hidden="true"> ↗</span></a>}
        </div>
      </section>

      <footer className="benzo-details">
        {project.technologies.length > 0 && <p>{benzo.stackLabel} {project.technologies.join(" · ")}</p>}
        {source && <nav aria-label="Benzo project links"><a href={source} {...EXTERNAL}>{benzo.sourceLabel}</a><a href={`${source}/issues`} {...EXTERNAL}>{benzo.helpLabel}</a></nav>}
      </footer>
    </div>
  );
}
