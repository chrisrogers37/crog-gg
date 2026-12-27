import type { RawProject } from "../config/contentSchema";

/** The project's authored fields and whether the index features it. */
export type Project = RawProject & { featured: boolean };
