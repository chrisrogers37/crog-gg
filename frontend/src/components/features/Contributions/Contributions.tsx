import { useEffect, useId, useState } from "react";
import site from "virtual:site-config";
import { useGithubOn } from "../../../hooks";
import {
  CONTRIBUTION_LEVELS,
  githubService,
  type ContributionCalendar,
} from "../../../services/githubService";
import { ErrorBoundary } from "../../common/ErrorBoundary";
import "./Contributions.css";

type Day = ContributionCalendar["weeks"][number][number];

/** How many of the latest weeks a phone shows; Contributions.css hides the rest. */
export const PHONE_WEEKS = 18;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const NUMBER = new Intl.NumberFormat("en-US");

/** A YYYY-MM-DD date's parts, read as written, so no time zone moves the day. */
function dateParts(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day, weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay() };
}

/** "3 contributions on dec 26, 2025". */
function dayTitle({ date, count }: Day) {
  const { year, month, day } = dateParts(date);
  const what =
    count === 0 ? "no contributions" : `${NUMBER.format(count)} contribution${count === 1 ? "" : "s"}`;
  return `${what} on ${MONTHS[month - 1]} ${day}, ${year}`;
}

/** The month whose 1st falls in the week, which names the week's column. */
function monthStarting(week: Day[]) {
  const first = week.map(({ date }) => dateParts(date)).find(({ day }) => day === 1);
  return first ? MONTHS[first.month - 1] : "";
}

/** A week's seven days, Sunday first, with none where the calendar has none. */
function byWeekday(week: Day[]) {
  const slots: (Day | undefined)[] = Array(7).fill(undefined);
  for (const day of week) slots[dateParts(day.date).weekday] = day;
  return slots;
}

function Calendar({ calendar }: { calendar: ContributionCalendar }) {
  const totalId = useId();
  return (
    <div className="contributions">
      <p className="contributions-total" id={totalId}>
        <strong>{NUMBER.format(calendar.total)}</strong>{" "}
        {calendar.total === 1 ? "contribution" : "contributions"} in the last year
      </p>
      {/* One image to a screen reader, named by the total over it. */}
      <div className="contributions-grid" role="img" aria-labelledby={totalId}>
        {calendar.weeks.map((week) => (
          <div className="contributions-week" key={week[0].date}>
            <span className="contributions-month">{monthStarting(week)}</span>
            {byWeekday(week).map((day, weekday) =>
              day ? (
                <span
                  key={weekday}
                  className="contributions-day"
                  data-level={CONTRIBUTION_LEVELS.indexOf(day.level)}
                  title={dayTitle(day)}
                />
              ) : (
                <span key={weekday} className="contributions-blank" />
              ),
            )}
          </div>
        ))}
      </div>
      <div className="contributions-foot" aria-hidden="true">
        <span className="contributions-window">the last {PHONE_WEEKS} weeks</span>
        <span className="contributions-legend">
          less
          {CONTRIBUTION_LEVELS.map((level, index) => (
            <span key={level} className="contributions-swatch" data-level={index} />
          ))}
          more
        </span>
      </div>
    </div>
  );
}

/**
 * The calendar for github.username, once it's in. Until then, and for good
 * where the API has no token to read it with, the read fails or the year's
 * total is 0, nothing shows: never zeros, never an empty grid. A page that
 * comes back draws the last answer in its first render, so the cards under it
 * are where they'll stay when the page puts back the visitor's place.
 */
function OwnersCalendar() {
  const githubOn = useGithubOn(site.github.username);
  const [calendar, setCalendar] = useState(() => githubService.peekContributions() ?? null);

  useEffect(() => {
    if (!githubOn) return;
    let current = true;
    void githubService.getContributions().then(
      (answer) => {
        if (current) setCalendar(answer);
      },
      () => {
        if (current) setCalendar(null);
      },
    );
    return () => {
      current = false;
    };
  }, [githubOn]);

  if (!githubOn || !calendar || calendar.total === 0) return null;
  return <Calendar calendar={calendar} />;
}

/**
 * The owner's GitHub contributions for the last year, as their profile shows
 * them (#369): the total, then a square per day shaded by GitHub's level, under
 * the months' names, with a less-to-more key. A phone shows the latest weeks.
 * A calendar it can't draw hides it alone, not the section it opens.
 */
export function Contributions() {
  return (
    <ErrorBoundary fallback={() => null}>
      <OwnersCalendar />
    </ErrorBoundary>
  );
}
