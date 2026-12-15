import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { githubService } from "../../../../services/githubService";
import { GitHubReadme } from "../GitHubReadme";
// Load the renderer for these DOM assertions. The production browser test
// verifies the real request stays deferred until expansion.
import "../ReadmeArticle";

describe("GitHubReadme", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    [
      // What the contents API gives an empty README.
      "an empty README",
      {
        text: "  \n",
        htmlUrl: "https://github.com/chrisrogers37/example/blob/main/README.md",
        downloadUrl:
          "https://raw.githubusercontent.com/chrisrogers37/example/main/README.md",
      },
    ],
    ["a repo with none", null],
  ])("renders nothing for %s, and calls onMissing once", async (_, reply) => {
    vi.spyOn(githubService, "getReadme").mockResolvedValue(reply);
    const onMissing = vi.fn();

    const { container } = render(
      <GitHubReadme owner="someone" repoName="example" onMissing={onMissing} />,
    );

    // The loading stand-in goes, and nothing takes its place: no message, no link.
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(onMissing).toHaveBeenCalledTimes(1);
  });

  it("still shows 'Unable to load README' when the fetch fails, and doesn't call onMissing", async () => {
    vi.spyOn(githubService, "getReadme").mockRejectedValue(new Error("offline"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onMissing = vi.fn();

    render(<GitHubReadme owner="someone" repoName="example" onMissing={onMissing} />);

    expect(await screen.findByText("Unable to load README")).toBeInTheDocument();
    // The project's own owner, not one the component knows.
    expect(screen.getByRole("link", { name: /github/i })).toHaveAttribute(
      "href",
      "https://github.com/someone/example",
    );
    expect(onMissing).not.toHaveBeenCalled();
  });

  it("names a task list's checkboxes, and puts a table in a box that scrolls", async () => {
    vi.spyOn(githubService, "getReadme").mockResolvedValue({
      text: "- [x] shipped\n- [ ] planned\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n",
      htmlUrl: "https://github.com/someone/example/blob/main/README.md",
      downloadUrl: "https://raw.githubusercontent.com/someone/example/main/README.md",
    });

    render(<GitHubReadme owner="someone" repoName="example" />);

    const summary = await screen.findByText("read full README");
    expect(summary.closest("details")).not.toHaveAttribute("open");
    expect(document.querySelector(".readme-content")).toBeNull();
    fireEvent.click(summary);
    expect(await screen.findByRole("checkbox", { name: /done/i })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /to do/i })).not.toBeChecked();
    const table = screen.getByRole("table");
    // A box a keyboard can reach, since it may need scrolling sideways.
    expect(table.parentElement).toHaveClass("readme-table");
    expect(table.parentElement).toHaveAttribute("tabindex", "0");
  });
  it.each([1, 2])("places an authored h%s at level 3 and keeps footnote targets local", async (rank) => {
    const htmlUrl = "https://github.com/someone/example/blob/main/README.md";
    vi.spyOn(githubService, "getReadme").mockResolvedValue({
      text: `${"#".repeat(rank)} A **title**

[Contents](#a-title) and [encoded](#footnote%2Dlabel).

First[^note] and again[^note].

${"#".repeat(rank + 1)} Nested

###### Deep

[^note]: Extra information.`,
      htmlUrl,
      downloadUrl: "https://raw.githubusercontent.com/someone/example/main/README.md",
    });
    render(<GitHubReadme owner="someone" repoName="example" />);
    const source = await screen.findByRole("link", { name: "read on GitHub" });
    expect(source).toHaveAttribute("href", htmlUrl);
    expect(source).toHaveAttribute("target", "_blank");
    fireEvent.click(screen.getByText("read full README"));

    expect(await screen.findByRole("heading", { name: "A title", level: 3 })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Nested", level: 4 })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Deep", level: 9 - rank })).toBeInTheDocument();
    const contents = screen.getByRole("link", { name: "Contents" });
    expect(contents).toHaveAttribute("href", `${htmlUrl}#a-title`);
    expect(contents).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("link", { name: "encoded" })).toHaveAttribute("href", "#footnote%2Dlabel");
    const label = document.getElementById("footnote-label");
    expect(label).toHaveClass("sr-only");
    const references = screen.getAllByRole("link", { name: "1" });
    for (const [index, reference] of references.entries()) {
      expect(reference).not.toHaveAttribute("target");
      expect(reference).toHaveAttribute("href", "#user-content-fn-note");
      expect(reference).toHaveAccessibleDescription("Footnotes");
      expect(reference).toHaveAttribute("data-footnote-ref");
      const definition = document.getElementById("user-content-fn-note");
      const backlink = definition?.querySelectorAll("[data-footnote-backref]")[index];
      expect(backlink).toHaveAttribute("href", `#${reference.id}`);
      expect(backlink).toHaveAccessibleName(index === 0 ? "Back to reference 1" : "Back to reference 1-2");
      expect(backlink).not.toHaveAttribute("target");
    }
  });
});
