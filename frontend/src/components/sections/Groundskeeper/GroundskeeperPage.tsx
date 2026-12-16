import type { ReactNode } from "react";
import type { Project } from "../../../types";
import { groundskeeper } from "../../../content/groundskeeper";
import { EXTERNAL } from "../../../content/links";
import { projectSourceRepo, githubUrl } from "../../../utils/projectLinks";
import { OwnPageLoadingHero } from "../../common/OwnPageLoadingHero";
import { SproutMark } from "../../common/ProjectMark";
import "../../../styles/ownPage.css";
import "./Groundskeeper.css";

export function GroundskeeperLoadingHero({ children }: { children: ReactNode }) {
  return (
    <OwnPageLoadingHero pageClass="own-page gk-page" heroClass="own-hero gk-hero" mark={<SproutMark className="gk-mark" />}>
      {children}
    </OwnPageLoadingHero>
  );
}

export function GroundskeeperPage({ project }: { project: Project }) {
  const repo = projectSourceRepo(project);
  const source = repo ? githubUrl(repo) : undefined;
  const { examples, areas, routes, limits, release } = groundskeeper;

  return (
    <div className="own-page gk-page">
      <header className="page-hero own-hero gk-hero">
        <div className="gk-hero-copy">
          <p className="page-eyebrow">{groundskeeper.eyebrow}</p>
          <h1 className="page-headline">{project.title}</h1>
          <p className="own-headline gk-headline">{groundskeeper.headline}</p>
          <p className="own-lead gk-lead">{groundskeeper.lead}</p>
          {source && (
            <>
              <div className="page-ctas">
                <a className="btn btn-primary" href={source} {...EXTERNAL}>{groundskeeper.githubLabel}<span aria-hidden="true">↗</span></a>
                <a className="btn btn-ghost" href={`${source}/blob/main/docs/install.md`} {...EXTERNAL}>{groundskeeper.installLabel}</a>
              </div>
              <p className="gk-release">
                {release.note}, {groundskeeper.checked.release}.{" "}
                <a className="own-text-link" href={`${source}/releases/latest`} {...EXTERNAL}>{release.label}<span aria-hidden="true"> ↗</span></a>
              </p>
            </>
          )}
        </div>
        <SproutMark className="gk-mark" />
      </header>

      <section className="own-split gk-split" aria-labelledby="gk-examples-title">
        <h2 id="gk-examples-title">{examples.heading}</h2>
        <ul className="gk-examples">
          {examples.items.map((question) => (
            <li key={question}>“{question}”</li>
          ))}
        </ul>
      </section>

      <div className="own-ruled gk-areas">
        {areas.map((area) => (
          <section key={area.title}>
            <h2>{area.title}</h2>
            <p>{area.body}</p>
          </section>
        ))}
      </div>

      <section className="own-split gk-split" aria-labelledby="gk-routes-title">
        <div>
          <h2 id="gk-routes-title">{routes.heading}</h2>
          <p>{routes.intro}</p>
          {source && (
            <a className="own-text-link" href={`${source}/blob/main/docs/support.md`} {...EXTERNAL}>{routes.supportLabel}<span aria-hidden="true"> ↗</span></a>
          )}
        </div>
        <dl className="gk-routes">
          {routes.items.map((route) => (
            <div key={route.name}>
              <dt>{route.name}</dt>
              <dd>{route.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="own-split gk-split gk-limits" aria-labelledby="gk-limits-title">
        <h2 id="gk-limits-title">{limits.heading}</h2>
        <div>
          {limits.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </section>
    </div>
  );
}
