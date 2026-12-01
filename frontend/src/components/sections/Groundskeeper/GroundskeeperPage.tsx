import type { ReactNode } from "react";
import type { Project } from "../../../types";
import { groundskeeper } from "../../../content/groundskeeper";
import { EXTERNAL } from "../../../content/links";
import { githubRepo } from "../../../utils/projectLinks";
import { SproutMark } from "../../common/ProjectMark";
import "./Groundskeeper.css";

export function GroundskeeperLoadingHero({ children }: { children: ReactNode }) {
  return (
    <div className="gk-page">
      <div className="page-hero gk-hero" aria-hidden="true">
        <div>{children}</div>
        <SproutMark className="gk-mark" />
      </div>
    </div>
  );
}

export function GroundskeeperPage({ project }: { project: Project }) {
  const repo = githubRepo(project);
  const source = repo ? `https://github.com/${repo.owner}/${repo.name}` : undefined;
  const { examples, areas, routes, limits, release } = groundskeeper;

  return (
    <div className="gk-page">
      <header className="page-hero gk-hero">
        <div className="gk-hero-copy">
          <p className="page-eyebrow">{groundskeeper.eyebrow}</p>
          <h1 className="page-headline">{project.title}</h1>
          <p className="gk-headline">{groundskeeper.headline}</p>
          <p className="gk-lead">{groundskeeper.lead}</p>
          {source && (
            <>
              <div className="page-ctas">
                <a className="btn btn-primary" href={source} {...EXTERNAL}>{groundskeeper.githubLabel}<span aria-hidden="true">↗</span></a>
                <a className="btn btn-ghost" href={`${source}/blob/main/docs/install.md`} {...EXTERNAL}>{groundskeeper.installLabel}</a>
              </div>
              <p className="gk-release">
                {release.note}, {groundskeeper.checked.release}.{" "}
                <a className="gk-text-link" href={`${source}/releases/latest`} {...EXTERNAL}>{release.label}<span aria-hidden="true"> ↗</span></a>
              </p>
            </>
          )}
        </div>
        <SproutMark className="gk-mark" />
      </header>

      <section className="gk-split" aria-labelledby="gk-examples-title">
        <h2 id="gk-examples-title">{examples.heading}</h2>
        <ul className="gk-examples">
          {examples.items.map((question) => (
            <li key={question}>“{question}”</li>
          ))}
        </ul>
      </section>

      <div className="gk-areas">
        {areas.map((area) => (
          <section key={area.title}>
            <h2>{area.title}</h2>
            <p>{area.body}</p>
          </section>
        ))}
      </div>

      <section className="gk-split" aria-labelledby="gk-routes-title">
        <div>
          <h2 id="gk-routes-title">{routes.heading}</h2>
          <p>{routes.intro}</p>
          {source && (
            <a className="gk-text-link" href={`${source}/blob/main/docs/support.md`} {...EXTERNAL}>{routes.supportLabel}<span aria-hidden="true"> ↗</span></a>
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

      <section className="gk-split gk-limits" aria-labelledby="gk-limits-title">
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
