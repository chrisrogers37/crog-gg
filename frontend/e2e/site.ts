import fs from "node:fs";
import path from "node:path";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import yaml from "js-yaml";
import { projectIndexShape, projectShape } from "../src/config/contentSchema";
import { hasOwnPage } from "../src/content/ownPages";
import type { BioData } from "../src/types/Bio";
import { parseYaml } from "../src/utils/contentFile";
import { PROJECT_CATALOGUE_PATH, readProjects } from "../src/utils/projectLoader";
import { readSiteConfig, siteDir } from "../scripts/site-config";

/**
 * The active site (SITE_DIR, else site/), which the dev and preview servers
 * serve (#191). The specs read it rather than naming the owner's sections and
 * projects, so they pass on any site and fail only on a broken one.
 */
export const site = readSiteConfig();

/** The home page's sections, in site.yaml's order. */
export const SECTIONS = site.sections;

/** The active site's bio.yaml, for what the page shows only when it's set. */
export const bio = yaml.load(
  fs.readFileSync(path.join(siteDir(), "public/content/bio.yaml"), "utf8"),
) as BioData;

/** A file in the active site's content/projects/, checked as the app checks it. */
const projectsFile = (file: string) =>
  fs.readFileSync(path.join(siteDir(), "public/content/projects", file), "utf8");
const projectIndex = parseYaml(projectIndexShape, projectsFile("index.yaml"), "index.yaml");
const project = (file: string) => parseYaml(projectShape, projectsFile(file), file);
const projects = projectIndex.projects.map(project);

/** The authored files that must appear verbatim in the generated catalogue. */
export const authoredCatalogue = () => Object.fromEntries(
  ["index.yaml", ...projectIndex.projects].map((file) => [file, projectsFile(file)]),
);

export { catalogueResponse } from "./fixtures";

/** Whether the site lists Claudfather, whose page is its own (content/ownPages.ts). */
export const CLAUDFATHER = projects.some(({ id }) => id === "claudfather");

/** The link-preview card a page shows: a project's own where its file names one, else the site's. */
export const cardOf = (path: string) =>
  projects.find(({ id }) => path === `/projects/${id}`)?.share_card ?? site.seo.image;

/** The featured project's id, if index.yaml features one. */
export const FEATURED = projectIndex.featured && project(projectIndex.featured).id;

/** The card order and available detail templates of the active site. */
export const REGULAR_PROJECT_COUNT = projects.length - (FEATURED ? 1 : 0);
export const HAS_STANDARD_PROJECT = projects.some(({ id }) => !hasOwnPage(id));
export function firstProjectPath() {
  const id = FEATURED || projects[0]?.id;
  if (!id) throw new Error("This journey needs a listed project");
  return `/projects/${id}`;
}

export function firstProjectLink(page: Page, scope: string) {
  const path = firstProjectPath();
  return page.locator(scope).locator(
    `article.project-featured a[href="${path}"], a.project-row-link[href="${path}"]`,
  );
}

/** The projects as the running site serves them, through the shared reader. */
export const servedProjects = async (request: APIRequestContext) => {
  const response = await request.get(PROJECT_CATALOGUE_PATH);
  expect(response.ok(), PROJECT_CATALOGUE_PATH).toBe(true);
  const files: Record<string, string> = await response.json();
  return readProjects(async (file) => files[file]);
};

/** That `selector`'s top edge is below the sticky header, not under it. */
export async function expectBelowHeader(page: Page, selector: string) {
  const target = page.locator(selector);
  await expect(target).toBeInViewport();
  const header = (await page.locator("header.compact-header").boundingBox())!;
  expect((await target.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height);
}

/**
 * Whether the page can offer SUMMON, given that the specs' API answers that
 * it's served (fixtures.ts): only site.yaml's features.regenerate: off hides
 * it then (#189).
 */
export const SUMMON = site.features?.regenerate !== "off";

/** A section's or link's name, matched whole, whatever characters it has. */
export const named = (label: string) =>
  new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
