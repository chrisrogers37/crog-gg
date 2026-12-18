import fs from "node:fs";
import path from "node:path";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Contributions, PHONE_WEEKS } from "../Contributions";
import {
  githubService,
  type ContributionCalendar,
  type ContributionLevel,
} from "../../../../services/githubService";
import { useUIStore } from "../../../../store/uiStore";

const day = (date: string, count: number, level: ContributionLevel) => ({ date, count, level });

/**
 * A made-up calendar: a week that starts on a Thursday, as a year back from
 * today does, then a full week with the 1st of January in it.
 */
const CALENDAR: ContributionCalendar = {
  total: 1000,
  weeks: [
    [day("2025-12-25", 0, "NONE"), day("2025-12-26", 3, "FIRST_QUARTILE"), day("2025-12-27", 7, "SECOND_QUARTILE")],
    [
      day("2025-12-28", 12, "THIRD_QUARTILE"),
      day("2025-12-29", 28, "FOURTH_QUARTILE"),
      day("2025-12-30", 1, "FIRST_QUARTILE"),
      day("2025-12-31", 0, "NONE"),
      day("2026-01-01", 5, "SECOND_QUARTILE"),
      day("2026-01-02", 0, "NONE"),
      day("2026-01-03", 2, "FIRST_QUARTILE"),
    ],
  ],
};

/** The API's answer, and none read before it. */
function answer(calendar: ContributionCalendar | null | Promise<never>) {
  vi.spyOn(githubService, "peekContributions").mockReturnValue(undefined);
  const get = vi.spyOn(githubService, "getContributions");
  return calendar instanceof Promise ? get.mockReturnValue(calendar) : get.mockResolvedValue(calendar);
}

/** Lets the answer land. */
const settle = () => act(async () => {});

const weeks = (container: HTMLElement) => Array.from(container.querySelectorAll(".contributions-week"));
const slots = (week: Element) => Array.from(week.querySelectorAll(".contributions-day, .contributions-blank"));

afterEach(() => {
  vi.restoreAllMocks();
  useUIStore.setState({ features: null });
});

describe("Contributions (#369)", () => {
  it("says the year's total over the calendar", async () => {
    answer(CALENDAR);
    render(<Contributions />);

    const total = await screen.findByText("1,000");
    expect(total.tagName).toBe("STRONG");
    expect(total.parentElement).toHaveTextContent(/^1,000 contributions in the last year$/);
  });

  it("says 1 contribution, not 1 contributions", async () => {
    answer({ total: 1, weeks: [[day("2025-12-25", 1, "FOURTH_QUARTILE")]] });
    render(<Contributions />);

    expect(await screen.findByText("1")).toHaveTextContent("1");
    expect(screen.getByText(/contribution in the last year$/)).toHaveTextContent(
      /^1 contribution in the last year$/,
    );
  });

  it("is one image to a screen reader, named by its total", async () => {
    answer(CALENDAR);
    render(<Contributions />);

    expect(
      await screen.findByRole("img", { name: "1,000 contributions in the last year" }),
    ).toBeInTheDocument();
  });

  it("draws a column per week and a square per day, each in its weekday's row", async () => {
    answer(CALENDAR);
    const { container } = render(<Contributions />);
    await settle();

    const [first, second] = weeks(container);
    expect(weeks(container)).toHaveLength(2);
    // Sunday to Wednesday of the first week fall before the year it counts.
    expect(slots(first).map((slot) => slot.className)).toEqual([
      ...Array(4).fill("contributions-blank"),
      ...Array(3).fill("contributions-day"),
    ]);
    expect(slots(second).map((slot) => slot.className)).toEqual(Array(7).fill("contributions-day"));
  });

  it("shades each day by GitHub's level, none to most", async () => {
    answer(CALENDAR);
    const { container } = render(<Contributions />);
    await settle();

    const levels = Array.from(container.querySelectorAll(".contributions-week .contributions-day")).map(
      (cell) => cell.getAttribute("data-level"),
    );
    expect(levels).toEqual(["0", "1", "2", "3", "4", "1", "0", "2", "0", "1"]);
  });

  it("names each day's count and date in its title", async () => {
    answer(CALENDAR);
    const { container } = render(<Contributions />);
    await settle();

    const titles = Array.from(container.querySelectorAll(".contributions-week .contributions-day")).map(
      (cell) => cell.getAttribute("title"),
    );
    expect(titles.slice(0, 2)).toEqual(["no contributions on dec 25, 2025", "3 contributions on dec 26, 2025"]);
    expect(titles).toContain("1 contribution on dec 30, 2025");
    expect(titles).toContain("5 contributions on jan 1, 2026");
  });

  it("names a month over the week its 1st falls in", async () => {
    answer(CALENDAR);
    const { container } = render(<Contributions />);
    await settle();

    expect(
      weeks(container).map((week) => week.querySelector(".contributions-month")?.textContent),
    ).toEqual(["", "jan"]);
  });

  it("keys the shades from less to more", async () => {
    answer(CALENDAR);
    const { container } = render(<Contributions />);
    await settle();

    const legend = container.querySelector(".contributions-legend");
    expect(legend).toHaveTextContent(/^less\s*more$/);
    expect(
      Array.from(legend?.querySelectorAll("[data-level]") ?? []).map((swatch) => swatch.getAttribute("data-level")),
    ).toEqual(["0", "1", "2", "3", "4"]);
  });

  it("shows the last answer in its first render, so a page that comes back doesn't move", () => {
    vi.spyOn(githubService, "peekContributions").mockReturnValue(CALENDAR);
    vi.spyOn(githubService, "getContributions").mockReturnValue(new Promise(() => {}));
    render(<Contributions />);

    expect(screen.getByRole("img", { name: "1,000 contributions in the last year" })).toBeInTheDocument();
  });

  describe("hides, never showing zeros or an empty grid,", () => {
    it("while the calendar is on its way", () => {
      answer(new Promise(() => {}));
      const { container } = render(<Contributions />);

      expect(container).toBeEmptyDOMElement();
    });

    it("when the API has no token to read it with (204)", async () => {
      const get = answer(null);
      const { container } = render(<Contributions />);
      await settle();

      expect(get).toHaveBeenCalledOnce();
      expect(container).toBeEmptyDOMElement();
    });

    it("when the read fails", async () => {
      const get = answer(Promise.reject(new Error("Failed to fetch contributions: 502")));
      const { container } = render(<Contributions />);
      await settle();

      expect(get).toHaveBeenCalledOnce();
      expect(container).toBeEmptyDOMElement();
    });

    it("when the year's total is 0", async () => {
      answer({ total: 0, weeks: [[day("2025-12-25", 0, "NONE")]] });
      const { container } = render(<Contributions />);
      await settle();

      expect(container).toBeEmptyDOMElement();
    });

    it("when a fresh read fails after an earlier answer", async () => {
      vi.spyOn(githubService, "peekContributions").mockReturnValue(CALENDAR);
      vi.spyOn(githubService, "getContributions").mockRejectedValue(new Error("Failed to fetch contributions: 503"));
      const { container } = render(<Contributions />);
      await settle();

      expect(container).toBeEmptyDOMElement();
    });

    it("where the deployment serves no GitHub, without asking", async () => {
      useUIStore.setState({ features: { regenerate: false, github: false } });
      const get = answer(CALENDAR);
      const { container } = render(<Contributions />);
      await settle();

      expect(get).not.toHaveBeenCalled();
      expect(container).toBeEmptyDOMElement();
    });

    it("when it can't draw what came back, leaving the rest of the section", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      answer({ total: 5, weeks: "not weeks" } as unknown as ContributionCalendar);
      const { container } = render(
        <section>
          <Contributions />
          <p>the projects</p>
        </section>,
      );
      await settle();

      expect(container.querySelector(".contributions")).toBeNull();
      expect(screen.getByText("the projects")).toBeInTheDocument();
    });
  });
});

describe("Contributions.css", () => {
  // Read from disk: the test runner hands a stylesheet's import over empty.
  const css = fs.readFileSync(path.resolve(__dirname, "../Contributions.css"), "utf8");

  /** The declarations of the first rule whose selector is exactly `selector`. */
  const rule = (selector: string) => {
    const at = css.indexOf(`${selector} {`);
    expect(at, `no rule for ${selector}`).toBeGreaterThanOrEqual(0);
    return css.slice(at, css.indexOf("}", at));
  };
  const shades = (block: string) =>
    [0, 1, 2, 3, 4].map((level) => block.match(new RegExp(`--contributions-${level}: theme\\(([^)]+)\\)`))?.[1]);

  it("shades the levels in the site's blue, the most darkest in the light theme", () => {
    expect(shades(rule(".contributions"))).toEqual([
      "colors.slate.200",
      "colors.primary.200",
      "colors.primary.400",
      "colors.primary.600",
      "colors.primary.800",
    ]);
  });

  it("and brightest in the dark one", () => {
    expect(shades(rule(".dark .contributions"))).toEqual([
      "colors.slate.800",
      "colors.primary.900",
      "colors.primary.700",
      "colors.primary.500",
      "colors.primary.300",
    ]);
  });

  it("gives each level its shade", () => {
    for (const level of [0, 1, 2, 3, 4]) {
      expect(rule(`.contributions [data-level="${level}"]`)).toContain(`background: var(--contributions-${level})`);
    }
  });

  it("shows a phone the latest PHONE_WEEKS weeks, with no motion anywhere", () => {
    const phone = css.slice(css.indexOf("@media (max-width: 640px)"));
    // nth-last-child(n + N) hides every week N or more from the end: N is one past the weeks a phone shows.
    const hidden = phone.match(/\.contributions-week:nth-last-child\(n \+ (\d+)\)/);
    expect(Number(hidden?.[1])).toBe(PHONE_WEEKS + 1);
    expect(css).not.toMatch(/animation|transition/);
  });
});
