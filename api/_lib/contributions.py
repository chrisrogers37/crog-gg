"""The owner's GitHub contribution calendar for the last year, for the home
page's projects section (#369): the total, and each day's date, count and level.

It is read from GitHub's GraphQL API with GITHUB_CONTRIBUTIONS_TOKEN, a token
of the owner's with the ``read:user`` scope, so the total counts private
contributions as the profile does. The token is sent to GitHub alone: no reply
carries it and no log line names it. Without it, the route answers 204 without
calling GitHub, and the page shows no calendar.

GitHub and the limiter are called through their modules (``requests.post``,
``rate_limit.check_and_consume``), as in github_proxy.py, so the tests' patches
reach them.
"""

import os
import re
from datetime import date

import requests
from flask import jsonify

from api._lib import rate_limit
from api._lib.github_proxy import (
    GH_GLOBAL_HOURLY_MAX,
    GH_GLOBAL_KEY,
    GH_GLOBAL_WINDOW,
    _cdn_cached,
    _gh_rate_limit_or_429,
    _github_budget_spent,
    _github_unavailable,
)
from api._lib.request_utils import GITHUB_API, GITHUB_TIMEOUT_SECONDS, github_headers
from api._lib.site_config import CONFIG

CONTRIBUTIONS_TOKEN = os.environ.get("GITHUB_CONTRIBUTIONS_TOKEN")

GRAPHQL_URL = f"{GITHUB_API}/graphql"

# No from or to: GitHub then counts the year up to now, as the profile does.
QUERY = """
query ($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
  }
}
"""

# GitHub's ContributionLevel, from none to the most; the page colours by it.
LEVELS = ("NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE")

_DATE = re.compile(r"\d{4}-\d{2}-\d{2}", re.ASCII)


def _count(value) -> bool:
    """A whole number, 0 or more. JSON's true is an int to Python, not a count."""
    return isinstance(value, int) and not isinstance(value, bool) and value >= 0


def _calendar_date(value) -> bool:
    """A day of the calendar as YYYY-MM-DD, and a real one."""
    if not isinstance(value, str) or _DATE.fullmatch(value) is None:
        return False
    try:
        date.fromisoformat(value)
    except ValueError:
        return False
    return True


def _day(day) -> bool:
    return (
        _calendar_date(day["date"])
        and _count(day["count"])
        and isinstance(day["level"], str)
        and day["level"] in LEVELS
    )


def _calendar(body) -> dict | None:
    """The calendar in GitHub's reply, limited to the fields the page reads, or None
    for any other reply: GraphQL's errors (which come with a 200), a user it
    can't find, a field of another type, or a calendar with no days."""
    if not isinstance(body, dict) or body.get("errors"):
        return None
    try:
        calendar = body["data"]["user"]["contributionsCollection"]["contributionCalendar"]
        total = calendar["totalContributions"]
        weeks = [
            [
                {"date": day["date"], "count": day["contributionCount"], "level": day["contributionLevel"]}
                for day in week["contributionDays"]
            ]
            for week in calendar["weeks"]
        ]
    except (KeyError, TypeError):
        return None
    if not (_count(total) and weeks and all(1 <= len(week) <= 7 and all(map(_day, week)) for week in weeks)):
        return None
    return {"total": total, "weeks": weeks}


def contributions_reply():
    """GET /api/v1/github/contributions: the calendar, cached at the edge for an
    hour like the proxy's other replies; 204 without the token; the proxy's 502
    or 503 for a failed read, never cached. A total of 0 comes back as it is:
    the page hides a calendar with nothing on it."""
    if not CONTRIBUTIONS_TOKEN:
        return "", 204
    if (resp := _gh_rate_limit_or_429("contributions")) is not None:
        return resp
    owner = CONFIG.github_owner
    # A slot in the same site-wide window as every other GitHub call (_github_get).
    if rate_limit.check_and_consume({GH_GLOBAL_KEY: GH_GLOBAL_HOURLY_MAX}, GH_GLOBAL_WINDOW, fail_open=True):
        return _github_budget_spent("contributions", owner)
    try:
        r = requests.post(
            GRAPHQL_URL,
            json={"query": QUERY, "variables": {"login": owner}},
            headers={**github_headers(), "Authorization": f"bearer {CONTRIBUTIONS_TOKEN}"},
            timeout=GITHUB_TIMEOUT_SECONDS,
        )
    except requests.RequestException as e:
        return _github_unavailable("contributions", owner, exc=e)
    if r.status_code != 200:
        return _github_unavailable("contributions", owner, r=r)
    try:
        body = r.json()
    except ValueError as e:
        return _github_unavailable("contributions", owner, r=r, exc=e)
    calendar = _calendar(body)
    if calendar is None:
        return _github_unavailable("contributions", owner, r=r)
    return _cdn_cached(jsonify(calendar))
