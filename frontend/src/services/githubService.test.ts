import { afterEach, describe, it, expect, beforeEach, vi } from "vitest";
import { makeRepository } from "../test/builders";
import { deferred } from "../test/deferred";
import { githubService, type ReadmeResponse } from "./githubService";

const REPO = makeRepository({
  name: "shuffify",
  full_name: "chrisrogers37/shuffify",
  stargazers_count: 42,
  forks_count: 5,
  language: "Python",
  topics: ["spotify"],
  license: { name: "MIT License", spdx_id: "MIT" },
});

/** What getRepository gives RepoStats from REPO: the fields it reads. */
const FIGURES = {
  stargazers_count: 42,
  forks_count: 5,
  watchers_count: 1,
  open_issues_count: 0,
  language: "Python",
  license: { spdx_id: "MIT" },
  pushed_at: "2026-09-01T00:00:00Z",
  topics: ["spotify"],
};

/** A /readme reply, GitHub's body passed through. */
const readmeReply = (content: string): ReadmeResponse => ({
  content,
  encoding: "base64",
  sha: "abc123",
  html_url: "https://github.com/chrisrogers37/shuffify/blob/main/README.md",
  download_url: "https://raw.githubusercontent.com/chrisrogers37/shuffify/main/README.md",
});

/** A fetch that answers every request with `json`. */
const answer = (json: unknown) => vi.fn(async () => Response.json(json));

describe("githubService", () => {
  beforeEach(() => {
    // Clear cache before each test
    githubService.clearCache();
    vi.clearAllMocks();
  });

  describe("pending reads", () => {
    afterEach(() => vi.useRealTimers());

    it("shares each read by endpoint, owner and name, including an absent README", async () => {
      const request = vi.fn<typeof fetch>()
        .mockResolvedValueOnce(Response.json(REPO))
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
        .mockResolvedValueOnce(Response.json({ ...REPO, forks_count: 2 }))
        .mockResolvedValueOnce(Response.json({ ...REPO, forks_count: 3 }));
      globalThis.fetch = request;

      const results = await Promise.all([
        githubService.getRepository("a", "one"),
        githubService.getReadme("a", "one"),
        githubService.getRepository("b", "one"),
        githubService.getRepository("a", "two"),
        githubService.getRepository("a", "one"),
        githubService.getReadme("a", "one"),
      ]);
      expect(results).toEqual([
        FIGURES, null, { ...FIGURES, forks_count: 2 }, { ...FIGURES, forks_count: 3 }, FIGURES, null,
      ]);
      expect(await githubService.getReadme("a", "one")).toBeNull();
      expect(request).toHaveBeenCalledTimes(4);
    });

    it("releases the shared request on failure and again when a successful entry expires", async () => {
      vi.useFakeTimers();
      globalThis.fetch = vi.fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(Response.json(REPO))
        .mockResolvedValueOnce(Response.json({ ...REPO, forks_count: 12 }));
      const read = () => githubService.getRepository("owner", "one");
      const results = await Promise.allSettled([read(), read()]);
      expect(results.map(({ status }) => status)).toEqual(["rejected", "rejected"]);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(await read()).toEqual(FIGURES);
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(300_000);
      expect((await read()).forks_count).toBe(12);
    });

    it("aborts stalled headers and releases all waiting callers for retry", async () => {
      vi.useFakeTimers();
      const held = deferred<Response>();
      const request = vi.fn<typeof fetch>()
        .mockReturnValueOnce(held.promise)
        .mockResolvedValueOnce(Response.json(REPO));
      globalThis.fetch = request;
      const read = () => githubService.getRepository("owner", "one");
      const results = Promise.allSettled([read(), read()]);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
      expect((await results).map(({ status }) => status)).toEqual(["rejected", "rejected"]);
      expect(await read()).toEqual(FIGURES);
      held.resolve(Response.json({ ...REPO, forks_count: 12 }));
      await vi.advanceTimersByTimeAsync(0);
      expect(await read()).toEqual(FIGURES);
      expect(request).toHaveBeenCalledTimes(2);
    });

    it("bounds a README's JSON within the original deadline even if the body ignores abort", async () => {
      vi.useFakeTimers();
      const headers = deferred<Response>();
      const body = deferred<ReadmeResponse>();
      const response = new Response();
      const json = vi.spyOn(response, "json").mockReturnValue(body.promise);
      const request = vi.fn<typeof fetch>()
        .mockReturnValueOnce(headers.promise)
        .mockResolvedValueOnce(new Response(null, { status: 204 }));
      globalThis.fetch = request;
      const read = () => githubService.getReadme("owner", "one");
      const result = Promise.allSettled([read()]);
      await vi.advanceTimersByTimeAsync(30_000);
      headers.resolve(response);
      await vi.advanceTimersByTimeAsync(4_999);
      expect(json).toHaveBeenCalledOnce();
      expect(request.mock.calls[0][1]?.signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
      expect((await result)[0].status).toBe("rejected");
      expect(await read()).toBeNull();
      body.resolve(readmeReply(btoa("old")));
      await vi.advanceTimersByTimeAsync(0);
      expect(await read()).toBeNull();
      expect(request).toHaveBeenCalledTimes(2);
    });

    it("does not let a pre-clear result populate the cache or evict the new pending read", async () => {
      const first = deferred<Response>();
      const second = deferred<Response>();
      globalThis.fetch = vi.fn<typeof fetch>()
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);
      const read = () => githubService.getRepository("owner", "one");
      const before = read();
      githubService.clearCache();
      const after = read();
      first.resolve(Response.json({ ...REPO, forks_count: 12 }));
      await before;
      const concurrent = read();
      second.resolve(Response.json(REPO));
      expect(await Promise.all([after, concurrent])).toEqual([FIGURES, FIGURES]);
      expect(fetch).toHaveBeenCalledTimes(2);
    });
  });

  describe("getRepository", () => {
    it("fetches repository data", async () => {
      globalThis.fetch = answer(REPO);

      const result = await githubService.getRepository("owner", "shuffify");

      expect(result).toEqual(FIGURES);
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/github/repo/owner/shuffify"),
        expect.any(Object),
      );
    });

    it("throws error on failed fetch", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      });

      await expect(githubService.getRepository("owner", "nonexistent")).rejects.toThrow(
        "Failed to fetch repository: 404",
      );
    });

    it("takes fields it doesn't read, and GitHub's nulls, as they come", async () => {
      globalThis.fetch = answer({ ...REPO, language: null, license: null, visibility: "public" });

      expect(await githubService.getRepository("owner", "shuffify")).toEqual({
        ...FIGURES,
        language: null,
        license: null,
      });
    });

    it("takes a null topics as none, as the proxy sends a field GitHub left out (#272)", async () => {
      globalThis.fetch = answer({ ...REPO, topics: null });

      expect(await githubService.getRepository("owner", "shuffify")).toEqual({
        ...FIGURES,
        topics: [],
      });
    });

    it("fails on a reply of another shape, as on a 5xx (#272)", async () => {
      // The panel reads topics.length and each count's toLocaleString().
      globalThis.fetch = answer({ ...REPO, topics: "spotify", stargazers_count: "42" });

      await expect(githubService.getRepository("owner", "shuffify")).rejects.toThrow(
        "The repository reply has 2 problem(s):\n" +
          "  - reply.stargazers_count: expected a whole number, 0 or more\n" +
          "  - reply.topics: expected a list",
      );
    });

    it("fails on a last push that isn't a date, which would render \"Invalid Date\" (#272)", async () => {
      globalThis.fetch = answer({ ...REPO, pushed_at: "soon" });

      await expect(githubService.getRepository("owner", "shuffify")).rejects.toThrow(
        "reply.pushed_at: expected a date",
      );
    });

    it("caches repository data", async () => {
      globalThis.fetch = answer(REPO);

      // First call
      await githubService.getRepository("owner", "test-repo");
      // Second call should use cache
      await githubService.getRepository("owner", "test-repo");

      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("asks by owner, and caches each owner's repo apart (#189)", async () => {
      globalThis.fetch = answer(REPO);

      await githubService.getRepository("ada", "same-name");
      await githubService.getRepository("octocat", "same-name");

      expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
        "/api/v1/github/repo/ada/same-name",
        "/api/v1/github/repo/octocat/same-name",
      ]);
    });
  });

  describe("getReadme", () => {
    it("fetches and decodes README content", async () => {
      const mockReadme = readmeReply(btoa("# Test README\n\nThis is a test."));
      globalThis.fetch = answer(mockReadme);

      const result = await githubService.getReadme("owner", "shuffify");

      expect(result).toEqual({
        text: "# Test README\n\nThis is a test.",
        htmlUrl: mockReadme.html_url,
        downloadUrl: mockReadme.download_url,
      });
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/github/readme/owner/shuffify"),
        expect.any(Object),
      );
    });

    it("decodes the README as UTF-8, so emoji and symbols survive", async () => {
      // Headings from two project READMEs, which rendered
      // as "ð The Story", "â ï¸ Disclaimer" and "Â·" before #178.
      const text = "## 📖 The Story\n## 🎯 Overview\n## ⚠️ Disclaimer\na — b · c";
      const utf8 = String.fromCharCode(...new TextEncoder().encode(text));
      // GitHub wraps its base64 at 60 columns.
      globalThis.fetch = answer(readmeReply(btoa(utf8).replace(/(.{60})/g, "$1\n")));

      expect((await githubService.getReadme("owner", "emoji-readme"))?.text).toBe(text);
    });

    it("fails on a reply without its content or https links, as on a 5xx (#272)", async () => {
      // The links are what the README's relative links resolve against.
      globalThis.fetch = answer({ ...readmeReply(""), content: undefined, html_url: "http://x" });

      await expect(githubService.getReadme("owner", "shuffify")).rejects.toThrow(
        "The README reply has 2 problem(s):\n" +
          "  - reply.content: missing\n" +
          "  - reply.html_url: expected an https URL",
      );
    });

    it("fails on a README that isn't base64, as GitHub sends one over 1 MB (#272)", async () => {
      // Encoding "none" with empty content, which would render as a blank README.
      globalThis.fetch = answer({ ...readmeReply(""), encoding: "none" });

      await expect(githubService.getReadme("owner", "big-readme")).rejects.toThrow(
        "reply.encoding: expected one of base64",
      );
    });

    it("asks by owner, and caches each owner's README apart (#189)", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, status: 204 });

      await githubService.getReadme("ada", "same-name");
      await githubService.getReadme("octocat", "same-name");

      expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
        "/api/v1/github/readme/ada/same-name",
        "/api/v1/github/readme/octocat/same-name",
      ]);
    });

    it("returns null when the repo has no README, which the proxy answers with a 204", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 204,
      });

      const result = await githubService.getReadme("owner", "no-readme-repo");

      expect(result).toBeNull();
    });

    it("throws error on a 404, a repo the proxy doesn't serve rather than one with no README", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      });

      await expect(githubService.getReadme("owner", "no-such-repo")).rejects.toThrow(
        "Failed to fetch README: 404",
      );
    });

    it("throws error on other failures", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
      });

      await expect(githubService.getReadme("owner", "error-repo")).rejects.toThrow(
        "Failed to fetch README: 500",
      );
    });
  });

  describe("clearCache", () => {
    it("clears the cache", async () => {
      globalThis.fetch = answer(REPO);

      // First call
      await githubService.getRepository("owner", "test-repo");

      // Clear cache
      githubService.clearCache();

      // Second call should fetch again
      await githubService.getRepository("owner", "test-repo");

      expect(fetch).toHaveBeenCalledTimes(2);
    });
  });
});

describe("githubService.getContributions (#369)", () => {
  /** A made-up calendar: a week that starts on a Thursday, as a year back from today does, then a full one. */
  const CALENDAR = {
    total: 50,
    weeks: [
      [
        { date: "2025-12-18", count: 0, level: "NONE" },
        { date: "2025-12-19", count: 3, level: "FIRST_QUARTILE" },
        { date: "2025-12-20", count: 7, level: "SECOND_QUARTILE" },
      ],
      [
        { date: "2025-12-21", count: 12, level: "THIRD_QUARTILE" },
        { date: "2025-12-22", count: 28, level: "FOURTH_QUARTILE" },
      ],
    ],
  };

  beforeEach(() => {
    githubService.clearCache();
  });

  it("reads the calendar from the API's own route", async () => {
    globalThis.fetch = answer(CALENDAR);

    await expect(githubService.getContributions()).resolves.toEqual(CALENDAR);
    expect(fetch).toHaveBeenCalledWith("/api/v1/github/contributions", expect.any(Object));
  });

  it("gives null for the 204 the API answers without a token", async () => {
    globalThis.fetch = vi.fn(async () => new Response(null, { status: 204 }));

    await expect(githubService.getContributions()).resolves.toBeNull();
  });

  it("fails on an error status", async () => {
    globalThis.fetch = vi.fn(async () => Response.json({ error: "GitHub is unavailable right now" }, { status: 502 }));

    await expect(githubService.getContributions()).rejects.toThrow("Failed to fetch contributions: 502");
  });

  it.each([
    ["a level GitHub doesn't name", { ...CALENDAR, weeks: [[{ date: "2025-12-18", count: 1, level: "MOST" }]] }],
    ["a negative count", { ...CALENDAR, weeks: [[{ date: "2025-12-18", count: -1, level: "NONE" }]] }],
    ["a date of another form", { ...CALENDAR, weeks: [[{ date: "Dec 18", count: 1, level: "NONE" }]] }],
    ["a month that doesn't exist", { ...CALENDAR, weeks: [[{ date: "2025-13-01", count: 1, level: "NONE" }]] }],
    ["a total that isn't a count", { ...CALENDAR, total: "50" }],
    ["no weeks", { total: 50, weeks: [] }],
    ["an empty week", { total: 50, weeks: [[]] }],
  ])("fails on a reply with %s, as on an error status", async (_case, reply) => {
    globalThis.fetch = answer(reply);

    await expect(githubService.getContributions()).rejects.toThrow("The contributions reply has");
  });

  it("asks once in five minutes, and lets a page read the last answer at once", async () => {
    globalThis.fetch = answer(CALENDAR);
    expect(githubService.peekContributions()).toBeUndefined();

    await githubService.getContributions();
    await githubService.getContributions();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(githubService.peekContributions()).toEqual(CALENDAR);
  });

  it("keeps no failed read for a page to show", async () => {
    globalThis.fetch = vi.fn(async () => new Response(null, { status: 503 }));

    await expect(githubService.getContributions()).rejects.toThrow();
    expect(githubService.peekContributions()).toBeUndefined();
  });
});
