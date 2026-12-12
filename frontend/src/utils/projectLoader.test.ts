import { afterEach, describe, it, expect, vi } from "vitest";
import { PROJECT_CATALOGUE_PATH, loadProjects, readProjects } from "./projectLoader";

const SPA_HTML = '<!doctype html><html lang="en"><body><div id="root"></div></body></html>';

const PROJECT_YAML = "id: shared\ntitle: Shared\ndescription: A fixture\nicon: x\ncategory: tool\n";
const INDEX_YAML = "featured: second.yaml\nprojects: [first.yaml, second.yaml]\n";
const FILES = {
  "index.yaml": INDEX_YAML,
  "second.yaml": PROJECT_YAML.replace("shared", "other"),
  "first.yaml": PROJECT_YAML,
  "unlisted.yaml": PROJECT_YAML,
};

function serve(body: string, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status === 200,
    status,
    text: async () => body,
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("loadProjects", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("normalizes indexed files in their curated order with a single catalogue request", async () => {
    const fetchMock = serve(JSON.stringify(FILES));

    const projects = await loadProjects();

    expect(projects.map(({ id, featured, url }) => [id, featured, url])).toEqual([
      ["shared", false, "#"],
      ["other", true, "#"],
    ]);
    expect(fetchMock.mock.calls).toEqual([[PROJECT_CATALOGUE_PATH]]);
  });

  it("refuses a non-ok catalogue response", async () => {
    serve("", 404);

    await expect(loadProjects()).rejects.toThrow("content/projects/catalogue.json answered 404");
  });

  it.each([SPA_HTML, '{"index.yaml":'])("refuses invalid JSON from the catalogue: %s", async (body) => {
    serve(body);

    await expect(loadProjects()).rejects.toThrow("content/projects/catalogue.json contains invalid JSON");
  });

  it("rejects a catalogue with non-string values", async () => {
    serve(JSON.stringify({ ...FILES, "first.yaml": { id: "shared" } }));

    await expect(loadProjects()).rejects.toThrow(/catalogue\.json.*\n +- first\.yaml: expected text/);
  });

  it("rejects a catalogue that lacks an indexed file", async () => {
    serve(JSON.stringify({ "index.yaml": INDEX_YAML, "first.yaml": PROJECT_YAML }));

    await expect(loadProjects()).rejects.toThrow("content/projects/catalogue.json is missing second.yaml");
  });

  it("names the authored file if its contents fail validation", async () => {
    serve(JSON.stringify({ ...FILES, "first.yaml": SPA_HTML }));

    await expect(loadProjects()).rejects.toThrow(
      /content\/projects\/first\.yaml has 1 problem\(s\):\n {2}- the file: expected a mapping/,
    );
  });

  it("rejects a catalogue with duplicate routes", async () => {
    serve(JSON.stringify({ ...FILES, "second.yaml": PROJECT_YAML }));

    await expect(loadProjects()).rejects.toThrow(
      "content/projects/first.yaml and content/projects/second.yaml both claim /projects/shared",
    );
  });
});

describe("readProjects", () => {
  const readOne = (yaml: string) =>
    readProjects(async (file) =>
      file === "index.yaml" ? "projects:\n  - broken.yaml\n" : yaml,
    );

  const VALID = "id: a-b\ntitle: A\ndescription: B\nicon: x\ncategory: c\n";

  it("rejects an id that can't be one URL segment, naming the file", async () => {
    await expect(readOne(VALID.replace("id: a-b", "id: a/b"))).rejects.toThrow(
      /content\/projects\/broken\.yaml has 1 problem\(s\):\n {2}- id: expected a lowercase id/,
    );
  });

  it("rejects a project without a description, naming the file (#190 M22)", async () => {
    // Search lower-cased every description, so one without took the page down.
    await expect(readOne(VALID.replace("description: B\n", ""))).rejects.toThrow(
      /content\/projects\/broken\.yaml has 1 problem\(s\):\n {2}- description: missing/,
    );
  });

  it("names every problem in a file, and a key it doesn't know (#190 M22)", async () => {
    const error = await readOne(`${VALID}order: 2\nurl: http://a.example\n`).catch((e) => e);
    expect(error.message).toContain("  - order: unknown key");
    expect(error.message).toContain("  - url: expected an https URL");
  });

  it("falls back from url to the demo, then the repo", async () => {
    const [repoOnly] = await readOne(`${VALID}github: https://github.com/a/b\n`);
    expect(repoOnly.url).toBe("https://github.com/a/b");
    const [both] = await readOne(`${VALID}demo: https://d.example\ngithub: https://github.com/a/b\n`);
    expect(both.url).toBe("https://d.example");
    const [explicit] = await readOne(`${VALID}url: https://u.example\ndemo: https://d.example\ngithub: https://github.com/a/b\n`);
    expect(explicit.url).toBe("https://u.example");
    const [noLinks] = await readOne(VALID);
    expect(noLinks.url).toBe("#");
  });

  it("checks links where the browser has no URL.canParse (Safari 16)", async () => {
    const canParse = URL.canParse;
    Object.defineProperty(URL, "canParse", { value: undefined, configurable: true });
    try {
      const [project] = await readOne(`${VALID}url: https://a.example\n`);
      expect(project.url).toBe("https://a.example");
    } finally {
      Object.defineProperty(URL, "canParse", { value: canParse, configurable: true });
    }
  });

  it("refuses an index that lists a file twice", async () => {
    await expect(
      readProjects(async (file) =>
        file === "index.yaml" ? "projects:\n  - a.yaml\n  - a.yaml\n" : VALID,
      ),
    ).rejects.toThrow("content/projects/index.yaml lists a.yaml twice");
  });

  it.each(["Shared", "Different"])(
    "rejects two filenames with the same ID, even when the second title is %s",
    async (title) => {
      let resolveFirst!: (source: string) => void;
      let resolveSecond!: (source: string) => void;
      const first = new Promise<string>((resolve) => { resolveFirst = resolve; });
      const second = new Promise<string>((resolve) => { resolveSecond = resolve; });
      const read = vi.fn(async (file: string) => {
        if (file === "index.yaml") return INDEX_YAML;
        return file === "first.yaml" ? first : second;
      });
      const result = readProjects(read);
      await vi.waitFor(() => expect(read.mock.calls).toEqual([
        ["index.yaml"], ["first.yaml"], ["second.yaml"],
      ]));
      resolveSecond(PROJECT_YAML.replace("title: Shared", `title: ${title}`));
      resolveFirst(PROJECT_YAML);

      await expect(result).rejects.toThrow(
        "content/projects/first.yaml and content/projects/second.yaml both claim /projects/shared",
      );
    },
  );

  it("ignores an unlisted draft with the same ID as a listed project", async () => {
    const files: Record<string, string> = FILES;
    const read = vi.fn(async (file: string) => files[file]);
    const projects = await readProjects(read);
    expect(projects.map(({ id }) => id)).toEqual(["shared", "other"]);
    expect(read).not.toHaveBeenCalledWith("unlisted.yaml");
  });

  it("keeps index.yaml's order", async () => {
    const files: Record<string, string> = {
      "index.yaml": "projects:\n  - zeta.yaml\n  - alpha.yaml\n  - mid.yaml\n",
      "zeta.yaml": VALID.replace("a-b", "zeta"),
      "alpha.yaml": VALID.replace("a-b", "alpha"),
      "mid.yaml": VALID.replace("a-b", "mid"),
    };
    const projects = await readProjects(async (file) => files[file]);
    expect(projects.map((project) => project.id)).toEqual(["zeta", "alpha", "mid"]);
  });

  it("marks the one project index.yaml features, and only that one", async () => {
    const files: Record<string, string> = {
      "index.yaml": "featured: b.yaml\nprojects:\n  - a.yaml\n  - b.yaml\n",
      "a.yaml": VALID.replace("a-b", "a"),
      "b.yaml": VALID.replace("a-b", "b"),
    };
    const projects = await readProjects(async (file) => files[file]);
    expect(projects.map((project) => [project.id, project.featured])).toEqual([
      ["a", false],
      ["b", true],
    ]);
  });

  it("features nothing when index.yaml names none", async () => {
    const projects = await readOne(VALID);
    expect(projects.map((project) => project.featured)).toEqual([false]);
  });

  it("refuses to feature a file the index doesn't list", async () => {
    await expect(
      readProjects(async (file) =>
        file === "index.yaml" ? "featured: z.yaml\nprojects:\n  - a.yaml\n" : VALID,
      ),
    ).rejects.toThrow("content/projects/index.yaml features z.yaml, which it doesn't list");
  });
});
