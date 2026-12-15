import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { githubService } from "../../../../services/githubService";
import { GitHubReadme } from "../GitHubReadme";

afterEach(() => vi.restoreAllMocks());

it.each(["missing", "failed"] as const)("keeps the current README when the previous repository responds late as %s", async (result) => {
  type ReadmeResponse = Awaited<ReturnType<typeof githubService.getReadme>>;
  let resolvePrevious!: (response: ReadmeResponse) => void;
  let rejectPrevious!: (reason: Error) => void;
  const previous = new Promise<ReadmeResponse>((resolve, reject) => {
    resolvePrevious = resolve;
    rejectPrevious = reject;
  });
  vi.spyOn(githubService, "getReadme")
    .mockReturnValueOnce(previous)
    .mockResolvedValueOnce({
      text: "Current project notes",
      htmlUrl: "https://github.com/example/current/blob/main/README.md",
      downloadUrl: "https://raw.githubusercontent.com/example/current/main/README.md",
    });
  const onMissing = vi.fn();
  const onSettled = vi.fn();
  const { rerender } = render(
    <GitHubReadme owner="example" repoName="previous" onMissing={onMissing} onSettled={onSettled} />,
  );
  rerender(<GitHubReadme owner="example" repoName="current" onMissing={onMissing} onSettled={onSettled} />);
  const current = await screen.findByText("read full README");
  expect(onSettled).toHaveBeenCalledExactlyOnceWith(current.closest("details"), expect.any(Function));

  await act(async () => {
    if (result === "missing") resolvePrevious(null);
    else rejectPrevious(new Error("Previous repository is unavailable"));
  });

  expect(screen.getByText("read full README")).toBe(current);
  expect(screen.queryByText("Unable to load README")).not.toBeInTheDocument();
  expect(onMissing).not.toHaveBeenCalled();
  expect(onSettled).toHaveBeenCalledTimes(1);
});
