import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeBio } from "../../test/builders";
import { deferred } from "../../test/deferred";
import { PROJECT_CATALOGUE_PATH } from "../../utils/projectLoader";
import { useContentStore } from "../contentStore";

const state = useContentStore.getState;
const bio = makeBio();
const catalogue = {
  "index.yaml": JSON.stringify({ projects: ["example.yaml"] }),
  "example.yaml": JSON.stringify({ id: "example", title: "Example", description: "Fixture", category: "tool" }),
};

describe("content read deadlines (#374)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    useContentStore.setState(useContentStore.getInitialState());
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("settles stalled headers and the optional showcase while healthy sections stay ready", async () => {
    // Deliberately ignore abort so a late answer can arrive after the retry.
    const held = deferred<Response>();
    const request = vi.fn(async (url: string, _init: RequestInit) => {
      if (url === PROJECT_CATALOGUE_PATH) return Response.json(catalogue);
      if (url === "/content/timeline.yaml") return Response.json({ entries: [] });
      return held.promise;
    });
    vi.stubGlobal("fetch", request);

    const loading = state().loadContent();
    await vi.advanceTimersByTimeAsync(9_999);
    expect(state().loads).toEqual({ bio: "loading", timeline: "ready", projects: "ready" });
    expect(state().showcase).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(state().loads.bio).toEqual({ error: expect.stringMatching(/bio\.yaml.*TimeoutError/) });
    expect(state().showcase).toEqual([]);
    await loading;
    for (const [url, init] of request.mock.calls) {
      expect(init.signal?.aborted).toBe(url === "/content/bio.yaml" || url === "/content/showcase.yaml");
    }

    request.mockClear().mockResolvedValueOnce(Response.json(bio));
    await state().reloadBio();
    expect(request.mock.calls.map(([url]) => url)).toEqual(["/content/bio.yaml"]);
    expect(state().loads).toEqual({ bio: "ready", timeline: "ready", projects: "ready" });
    const recovered = state();
    held.resolve(Response.json(makeBio({ display_name: "Old" })));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(state()).toBe(recovered);
    expect(state().originalBio).toEqual(bio);
    expect(request.mock.calls[0][1].signal?.aborted).toBe(false);
  });

  it("includes body time in the catalogue deadline and gives the retry a fresh one", async () => {
    const headers = deferred<Response>();
    const body = deferred<string>();
    const response = new Response();
    const read = vi.spyOn(response, "text").mockReturnValue(body.promise);
    const request = vi.fn<typeof fetch>().mockReturnValueOnce(headers.promise);
    vi.stubGlobal("fetch", request);

    const loading = state().reloadProjects();
    await vi.advanceTimersByTimeAsync(9_000);
    headers.resolve(response);
    await vi.advanceTimersByTimeAsync(999);
    expect(read).toHaveBeenCalledOnce();
    expect(state().loads.projects).toBe("loading");
    await vi.advanceTimersByTimeAsync(1);
    expect(state().loads.projects).toEqual({ error: expect.stringMatching(/catalogue\.json.*TimeoutError/) });
    expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await loading;

    request.mockResolvedValueOnce(Response.json(catalogue));
    await state().reloadProjects();
    expect(state().loads.projects).toBe("ready");
    body.resolve(JSON.stringify({ "index.yaml": "projects: []" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(state().projects.map(({ id }) => id)).toEqual(["example"]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
