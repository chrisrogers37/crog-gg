import { record, text } from "../config/check";
import { parseContent, projectIndexShape, projectShape, type RawProject } from "../config/contentSchema";
import type { Project } from "../types/Project";
import { fetchContent, parseYaml } from "./contentFile";

const CATALOGUE_FILE = "projects/catalogue.json";
export const PROJECT_CATALOGUE_PATH = `/content/${CATALOGUE_FILE}`;
const catalogueShape = record(text);

/** A project as the page shows it: `url` falls back to the demo, then the repo. */
const toProject = ({ url, ...project }: RawProject, featured: boolean): Project => ({
  ...project,
  url: url ?? project.demo ?? project.github ?? "#",
  featured,
});

/** The build and dev server serve the curated projects' exact authored texts. */
export async function loadProjects(): Promise<Project[]> {
  const catalogue = await fetchContent(CATALOGUE_FILE);
  let raw: unknown;
  try {
    raw = JSON.parse(catalogue);
  } catch {
    throw new Error(`content/${CATALOGUE_FILE} contains invalid JSON`);
  }
  const files = parseContent(catalogueShape, raw, `content/${CATALOGUE_FILE}`);
  return readProjects(async (file) => {
    if (!Object.prototype.hasOwnProperty.call(files, file)) {
      throw new Error(`content/${CATALOGUE_FILE} is missing ${file}`);
    }
    return files[file];
  });
}

/**
 * The projects index.yaml lists, in index order. `read` returns a file's text
 * by its name in content/projects/: the catalogue in the browser, the filesystem at
 * build time, where scripts/vite-prerender.ts writes a page per project from
 * this. So a project file that would fail to load fails the build instead of
 * shipping a page.
 */
export const readProjects = async (
  read: (file: string) => Promise<string>,
): Promise<Project[]> => {
  const index = parseYaml(projectIndexShape, await read("index.yaml"), "content/projects/index.yaml");
  const twice = index.projects.find((file, i) => index.projects.indexOf(file) !== i);
  if (twice) throw new Error(`content/projects/index.yaml lists ${twice} twice`);
  if (index.featured && !index.projects.includes(index.featured)) {
    throw new Error(
      `content/projects/index.yaml features ${index.featured}, which it doesn't list`,
    );
  }
  const projects = await Promise.all(
    index.projects.map(async (file) =>
      toProject(
        parseYaml(projectShape, await read(file), `content/projects/${file}`),
        file === index.featured,
      ),
    ),
  );
  const filesById = new Map<string, string>();
  for (const [i, project] of projects.entries()) {
    const file = index.projects[i];
    const previous = filesById.get(project.id);
    if (previous !== undefined) {
      throw new Error(
        `content/projects/${previous} and content/projects/${file} both claim /projects/${project.id}`,
      );
    }
    filesById.set(project.id, file);
  }
  return projects;
};
