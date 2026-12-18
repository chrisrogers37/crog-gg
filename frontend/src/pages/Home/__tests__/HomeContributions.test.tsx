import { afterEach, describe, expect, it, vi } from "vitest";
import { githubService, type ContributionCalendar } from "../../../services/githubService";
import { useContentStore, useUIStore } from "../../../store";
import { makeBio, makeProject } from "../../../test/builders";
import { renderWithProviders, screen } from "../../../test/utils";
import { HomePage } from "../HomePage";

const INITIAL = useContentStore.getState();
const INITIAL_UI = useUIStore.getState();

/** A made-up day of contributions, all the calendar needs to show. */
const CALENDAR: ContributionCalendar = {
  total: 20,
  weeks: [[{ date: "2025-12-25", count: 20, level: "FOURTH_QUARTILE" }]],
};

afterEach(() => {
  vi.restoreAllMocks();
  useContentStore.setState(INITIAL, true);
  useUIStore.setState(INITIAL_UI, true);
});

describe("the home page's projects section (#369)", () => {
  it("opens with the contribution calendar, between its heading and the cards", async () => {
    vi.spyOn(githubService, "peekContributions").mockReturnValue(undefined);
    vi.spyOn(githubService, "getContributions").mockResolvedValue(CALENDAR);
    useUIStore.setState({ features: { regenerate: false, github: true } });
    useContentStore.setState({
      bio: makeBio(),
      projects: [makeProject({ id: "one", title: "one", featured: true }), makeProject({ id: "two", title: "two" })],
      loads: { ...INITIAL.loads, bio: "ready", projects: "ready" },
    });
    renderWithProviders(<HomePage />, { initialRoute: "/" });

    const calendar = await screen.findByRole("img", { name: "20 contributions in the last year" });
    const section = document.getElementById("projects")!;
    const heading = section.querySelector("h2")!;
    const cards = section.querySelector(".project-featured")!;
    expect(section).toContainElement(calendar);
    expect(heading.compareDocumentPosition(calendar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(calendar.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
