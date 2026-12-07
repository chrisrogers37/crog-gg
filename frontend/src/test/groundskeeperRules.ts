/**
 * Groundskeeper's copy rules, shared by its page's copy test
 * (content/groundskeeper.test.ts) and the site check on its project file, which
 * the project cards and the page's head show (site-check/projects.test.ts).
 */

/** What the page must not promise: universal session moves, whole history, hands-off accounts or cleanup. */
export const PROMISES = /migrat|transfer|complete history|full history|automatic|unattended|on its own/i;
/** Roadmap ideas, which only the limits' last line may name, as ideas. */
export const ROADMAP = /schedul|rebuild/i;
