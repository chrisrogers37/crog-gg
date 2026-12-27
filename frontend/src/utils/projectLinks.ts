import type { SiteConfig } from "../config/schema";
import type { Project } from "../types/Project";

/** The destination of the primary link on the project page. */
export const projectVisitUrl = ({ url, demo, github }: Pick<Project, "url" | "demo" | "github">) =>
  url ?? demo ?? github;

/**
 * The repo to show stats and a README for, from the authored `github` link
 * or `url`. Keep dots in the name and remove a trailing `.git`.
 */
export const githubRepo = (
  project: Pick<Project, "github" | "url">,
): { owner: string; name: string } | null => {
  const match = (project.github || project.url)?.match(
    /github\.com\/([\w-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#]|$)/,
  );
  return match ? { owner: match[1], name: match[2] } : null;
};

/** The repo for direct source and release links on a dedicated project page. */
export const projectSourceRepo = (project: Pick<Project, "url" | "demo" | "github">) =>
  githubRepo({ github: project.github, url: projectVisitUrl(project) });

/** A repo's address on GitHub, the one place the site builds it. */
export const githubUrl = ({ owner, name }: { owner: string; name: string }): string =>
  `https://github.com/${owner}/${name}`;

/**
 * Whether the page embeds the project's demo: only when it goes somewhere
 * `url` doesn't, and isn't on github.com.
 */
export const hasLiveDemo = (project: Project): boolean =>
  !!project.demo &&
  !project.demo.includes("github.com") &&
  project.demo.replace(/\/$/, "") !== projectVisitUrl(project)?.replace(/\/$/, "");

/**
 * Whether the API serves this GitHub owner's repos: site.yaml's
 * github.username or one of its allowed_owners, in any case (#189). Any
 * other owner's repo gets the API's 404.
 */
export const isServedOwner = (site: Pick<SiteConfig, "github">, owner: string): boolean =>
  [site.github.username, ...(site.github.allowed_owners ?? [])].some(
    (name) => name.toLowerCase() === owner.toLowerCase(),
  );
