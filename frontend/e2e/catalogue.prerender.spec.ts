import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { build, createServer } from "vite";
import { prerender } from "../scripts/vite-prerender";
import { siteDir } from "../scripts/site-config";
import { PROJECT_CATALOGUE_PATH } from "../src/utils/projectLoader";
import { site } from "./site";

test("a broken listed project leaves the dev shell and catalogue retry available", async ({ request }) => {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), "crog-catalogue-"));
  const content = path.join(root, "public", "content");
  const projects = path.join(content, "projects");
  const project = path.join(projects, "fixture.yaml");
  const shell = "<!DOCTYPE html><html><head><!--seo-head--></head><body><div id=\"root\"></div></body></html>";
  const valid = "id: fixture\ntitle: Example fixture\ndescription: A test project\ncategory: tool\n";
  const config = { configFile: false as const, root, logLevel: "silent" as const };
  try {
    await fs.mkdir(projects, { recursive: true });
    await fs.writeFile(path.join(root, "index.html"), shell);
    await fs.writeFile(path.join(projects, "index.yaml"), "projects: [fixture.yaml]\n");
    await fs.writeFile(project, "title: [unfinished\n");
    await Promise.all(["bio.yaml", "timeline.yaml", "showcase.yaml"].map((name) =>
      fs.copyFile(path.join(siteDir(), "public", "content", name), path.join(content, name)),
    ));

    const server = await createServer({
      ...config,
      plugins: prerender(),
      server: { host: "127.0.0.1", port: 0, ws: false },
    });
    try {
      await server.listen();
      const address = server.httpServer?.address();
      if (!address || typeof address === "string") throw new Error("Vite has no TCP address");
      const origin = `http://127.0.0.1:${address.port}`;
      for (const pathname of ["/", "/projects", "/projects/fixture"]) {
        const response = await request.get(origin + pathname);
        expect(response.status(), pathname).toBe(200);
        expect(await response.text(), pathname).toContain('id="root"');
      }
      const home = await request.get(origin + "/");
      expect(await home.text()).toContain(`href="${site.site.url}/"`);

      const catalogue = await request.get(origin + PROJECT_CATALOGUE_PATH);
      expect(catalogue.status()).toBe(500);
      expect(await catalogue.text()).toContain("content/projects/fixture.yaml");
      await expect(build({
        ...config, plugins: prerender(), build: { write: false },
      })).rejects.toThrow("content/projects/fixture.yaml");

      await fs.writeFile(project, valid);
      const retry = await request.get(origin + PROJECT_CATALOGUE_PATH);
      expect(retry.status()).toBe(200);
      expect(await retry.json()).toHaveProperty(["fixture.yaml"], valid);
      const detail = await request.get(`${origin}/projects/fixture`);
      expect(await detail.text()).toContain("Example fixture");
    } finally {
      await server.close();
    }
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
