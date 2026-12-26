import yaml from "js-yaml";
import type { Check } from "../config/check";
import { parseContent } from "../config/contentSchema";

const CONTENT_TIMEOUT_MS = 10_000;

/**
 * Each file gets one deadline, including the body. Abort the transfer and
 * settle the loader even if the pending read doesn't respond to cancellation.
 */
export async function fetchContent(file: string): Promise<string> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      // A deadline is a timeout even if cancelling the stream raises AbortError.
      const timeout = new DOMException("", "TimeoutError");
      reject(timeout);
      controller.abort(timeout);
    }, CONTENT_TIMEOUT_MS);
  });
  const read = <T>(pending: Promise<T>) =>
    Promise.race([pending, deadline]).catch((error: unknown) => {
      throw new Error(
        `content/${file} couldn't be fetched (${error instanceof Error ? error.message || error.name : String(error)})`,
      );
    });

  try {
    const response = await read(fetch(`/content/${file}`, { signal: controller.signal }));
    if (!response.ok) throw new Error(`content/${file} answered ${response.status}`);
    return await read(response.text());
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A content file's text, parsed and held to `shape` (#190 M22): a syntax
 * error or a field that doesn't fit throws, naming `file`.
 */
export const parseYaml = <T>(shape: Check<T>, text: string, file: string): T =>
  parseContent(shape, yaml.load(text, { filename: file }), file);

/** /content/<file>, fetched, parsed and held to `shape`. */
export const loadContentFile = async <T>(shape: Check<T>, file: string): Promise<T> =>
  parseYaml(shape, await fetchContent(file), `content/${file}`);
