"""The contribution calendar route (#369): GET /api/v1/github/contributions.

It reads the owner's calendar for the last year from GitHub's GraphQL API with
GITHUB_CONTRIBUTIONS_TOKEN, and answers with the total and each day's date,
count and level, cached at the edge like the proxy's other replies. Without the
token it answers 204 without calling GitHub, and any failed read is the proxy's
502 or 503, never cached, so the page hides the calendar rather than show zeros.

``requests.post`` is mocked, so no network access occurs. The calendar below is
made up.
"""

import dataclasses
import importlib
import logging
from unittest.mock import MagicMock, call, patch

import pytest
import requests

from api._lib import contributions

_TOKEN = "made-up-contributions-token"
_UNAVAILABLE = {"error": "GitHub is unavailable right now"}

# Two weeks of a made-up calendar, the first starting mid-week as GitHub's does
# a year back from today.
_WEEKS = [
    [
        {"date": "2025-12-18", "contributionCount": 0, "contributionLevel": "NONE"},
        {"date": "2025-12-19", "contributionCount": 3, "contributionLevel": "FIRST_QUARTILE"},
        {"date": "2025-12-20", "contributionCount": 7, "contributionLevel": "SECOND_QUARTILE"},
    ],
    [
        {"date": "2025-12-21", "contributionCount": 12, "contributionLevel": "THIRD_QUARTILE"},
        {"date": "2025-12-22", "contributionCount": 28, "contributionLevel": "FOURTH_QUARTILE"},
    ],
]


def _graphql(total=50, weeks=None):
    weeks = _WEEKS if weeks is None else weeks
    return {
        "data": {
            "user": {
                "contributionsCollection": {
                    "contributionCalendar": {
                        "totalContributions": total,
                        "weeks": [{"contributionDays": days} for days in weeks],
                    }
                }
            }
        }
    }


def _reply(status_code=200, json_data=None):
    resp = MagicMock()
    resp.status_code = status_code
    resp.headers = {}
    resp.json.return_value = _graphql() if json_data is None else json_data
    return resp


@pytest.fixture
def token(monkeypatch):
    monkeypatch.delenv("GITHUB_VISITOR_HOURLY_MAX", raising=False)
    monkeypatch.setattr(contributions, "CONTRIBUTIONS_TOKEN", _TOKEN)


def test_the_calendar_comes_back_as_the_total_and_each_days_count_and_level(client, token):
    with patch("api.index.requests.post", return_value=_reply()) as post:
        r = client.get("/api/v1/github/contributions")
    assert r.status_code == 200
    assert r.get_json() == {
        "total": 50,
        "weeks": [
            [
                {"date": "2025-12-18", "count": 0, "level": "NONE"},
                {"date": "2025-12-19", "count": 3, "level": "FIRST_QUARTILE"},
                {"date": "2025-12-20", "count": 7, "level": "SECOND_QUARTILE"},
            ],
            [
                {"date": "2025-12-21", "count": 12, "level": "THIRD_QUARTILE"},
                {"date": "2025-12-22", "count": 28, "level": "FOURTH_QUARTILE"},
            ],
        ],
    }
    # Cached at the edge for an hour, as the proxy's other replies are.
    assert r.headers["Cache-Control"] == "public, s-maxage=3600"
    post.assert_called_once()


def test_it_asks_graphql_for_the_owners_last_year_with_the_contributions_token(client, token):
    from api._lib.site_config import CONFIG

    with patch("api.index.requests.post", return_value=_reply()) as post:
        client.get("/api/v1/github/contributions")
    (url,), kwargs = post.call_args
    assert url == "https://api.github.com/graphql"
    assert kwargs["headers"]["Authorization"] == f"bearer {_TOKEN}"
    assert kwargs["json"]["variables"] == {"login": CONFIG.github_owner}
    query = kwargs["json"]["query"]
    assert "contributionCalendar" in query
    for field in ("totalContributions", "date", "contributionCount", "contributionLevel"):
        assert field in query
    # No range: GitHub then counts the last year up to now, as the profile does.
    assert "from:" not in query and "to:" not in query
    assert kwargs["timeout"] > 0


def test_a_total_of_zero_comes_back_as_it_is(client, token):
    # The page, not the API, hides a calendar with nothing on it.
    days = [[{"date": "2025-12-18", "contributionCount": 0, "contributionLevel": "NONE"}]]
    with patch("api.index.requests.post", return_value=_reply(json_data=_graphql(0, days))):
        r = client.get("/api/v1/github/contributions")
    assert r.status_code == 200
    assert r.get_json()["total"] == 0


def test_without_the_token_it_is_a_204_without_a_github_call(client, monkeypatch):
    monkeypatch.setattr(contributions, "CONTRIBUTIONS_TOKEN", None)
    with (
        patch("api.index.requests.post") as post,
        patch("api.index.rate_limit.check_and_consume") as consume,
    ):
        r = client.get("/api/v1/github/contributions")
    assert r.status_code == 204
    assert r.get_data() == b""
    assert "s-maxage" not in r.headers.get("Cache-Control", "")
    post.assert_not_called()
    consume.assert_not_called()


@pytest.mark.parametrize("status_code, expected", [(500, 502), (401, 502), (403, 503), (429, 503)])
def test_a_github_failure_is_the_proxys_502_or_503_never_cached(client, token, status_code, expected):
    with patch("api.index.requests.post", return_value=_reply(status_code, {"message": "upstream says no"})):
        r = client.get("/api/v1/github/contributions")
    assert r.status_code == expected
    assert r.get_json() == _UNAVAILABLE
    assert "s-maxage" not in r.headers.get("Cache-Control", "")


@pytest.mark.parametrize("exc", [requests.Timeout("slow"), requests.ConnectionError("down")])
def test_a_timeout_or_network_error_is_a_502(client, token, exc):
    with patch("api.index.requests.post", side_effect=exc):
        r = client.get("/api/v1/github/contributions")
    assert r.status_code == 502
    assert r.get_json() == _UNAVAILABLE


def test_a_reply_that_isnt_json_is_a_502(client, token):
    reply = _reply()
    reply.json.side_effect = ValueError("not JSON")
    with patch("api.index.requests.post", return_value=reply):
        r = client.get("/api/v1/github/contributions")
    assert r.status_code == 502


def _day(**changes):
    return [[{"date": "2025-12-18", "contributionCount": 1, "contributionLevel": "FIRST_QUARTILE", **changes}]]


@pytest.mark.parametrize(
    "body",
    [
        # GraphQL's own errors come with a 200: a login it can't find, a bad token's scope.
        {"data": {"user": None}, "errors": [{"type": "NOT_FOUND", "message": "Could not resolve"}]},
        {"errors": [{"message": "Something went wrong"}]},
        {**_graphql(), "errors": [{"message": "partial"}]},
        {"data": None},
        [],
        _graphql(total=-1),
        _graphql(total="50"),
        _graphql(total=True),
        _graphql(total=None),
        _graphql(weeks=[]),
        _graphql(weeks=[[]]),
        _graphql(weeks=[_day()[0] * 8]),
        _graphql(weeks=_day(contributionCount=-1)),
        _graphql(weeks=_day(contributionCount=1.5)),
        _graphql(weeks=_day(contributionCount=False)),
        _graphql(weeks=_day(contributionLevel="MOST")),
        _graphql(weeks=_day(contributionLevel=["NONE"])),
        _graphql(weeks=_day(date="Dec 18")),
        _graphql(weeks=_day(date="2025-12-18T00:00:00Z")),
        _graphql(weeks=_day(date="2025-13-01")),
        _graphql(weeks=_day(date="2025-02-30")),
        _graphql(weeks=_day(date=None)),
        _graphql(weeks=[["a day"]]),
        {"data": {"user": {"contributionsCollection": {"contributionCalendar": {"totalContributions": 1}}}}},
        {
            "data": {
                "user": {"contributionsCollection": {"contributionCalendar": {"totalContributions": 1, "weeks": {}}}}
            }
        },
    ],
)
def test_a_reply_of_another_shape_is_a_failed_read(client, token, body):
    with patch("api.index.requests.post", return_value=_reply(json_data=body)):
        r = client.get("/api/v1/github/contributions")
    assert r.status_code == 502
    assert r.get_json() == _UNAVAILABLE
    assert "s-maxage" not in r.headers.get("Cache-Control", "")


def test_only_the_calendars_fields_come_back(client, token):
    # GitHub adds fields (a day's colour, its weekday); the reply names its own.
    weeks = [[{**day, "color": "#216e39", "weekday": 4} for day in _WEEKS[0]]]
    with patch("api.index.requests.post", return_value=_reply(json_data=_graphql(10, weeks))):
        body = client.get("/api/v1/github/contributions").get_json()
    assert set(body) == {"total", "weeks"}
    assert {key for week in body["weeks"] for day in week for key in day} == {"date", "count", "level"}


def test_the_token_reaches_neither_a_reply_nor_the_log(client, token, caplog):
    caplog.set_level(logging.DEBUG)
    answers = [
        _reply(),
        _reply(401, {"message": "Bad credentials"}),
        _reply(json_data={"errors": [{"message": "Your token has not been granted the required scopes"}]}),
    ]
    with patch("api.index.requests.post", side_effect=answers):
        replies = [client.get("/api/v1/github/contributions") for _ in answers]
    for r in replies:
        assert _TOKEN not in r.get_data(as_text=True)
        assert all(_TOKEN not in value for value in r.headers.values())
    assert _TOKEN not in caplog.text


def test_a_failed_read_is_logged_without_githubs_message(client, token, caplog):
    caplog.set_level(logging.WARNING, logger="crog")
    with patch("api.index.requests.post", return_value=_reply(403, {"message": "upstream says no"})):
        client.get("/api/v1/github/contributions")
    [record] = [rec for rec in caplog.records if "github upstream error" in rec.getMessage()]
    assert "endpoint=contributions" in record.getMessage()
    assert "status=403" in record.getMessage()
    assert "upstream says no" not in record.getMessage()


def test_a_full_site_wide_window_is_a_503_without_a_github_call(client, token, caplog):
    from api._lib.github_proxy import GH_GLOBAL_KEY

    def consume(limits, window_seconds, cost=1, fail_open=False):
        return GH_GLOBAL_KEY if GH_GLOBAL_KEY in limits else None

    caplog.set_level(logging.WARNING, logger="crog")
    with (
        patch("api.index.rate_limit.check_and_consume", side_effect=consume),
        patch("api.index.requests.post") as post,
    ):
        r = client.get("/api/v1/github/contributions")
    assert r.status_code == 503
    assert r.get_json() == _UNAVAILABLE
    post.assert_not_called()
    assert any("github budget spent: endpoint=contributions" in rec.getMessage() for rec in caplog.records)


def test_each_read_takes_a_slot_in_the_site_wide_window(client, token):
    from api._lib.github_proxy import GH_GLOBAL_HOURLY_MAX, GH_GLOBAL_KEY, GH_GLOBAL_WINDOW

    with (
        patch("api.index.rate_limit.check_and_consume", return_value=None) as consume,
        patch("api.index.requests.post", return_value=_reply()),
    ):
        client.get("/api/v1/github/contributions")
    assert call({GH_GLOBAL_KEY: GH_GLOBAL_HOURLY_MAX}, GH_GLOBAL_WINDOW, fail_open=True) in consume.call_args_list


def test_a_visitor_over_the_per_minute_limit_gets_a_429_without_a_github_call(client, token):
    def consume(limits, window_seconds, cost=1, fail_open=False):
        return next(iter(limits)) if any(key.startswith("ratelimit:gh:contributions:") for key in limits) else None

    with (
        patch("api.index.rate_limit.check_and_consume", side_effect=consume),
        patch("api.index.requests.post") as post,
    ):
        r = client.get("/api/v1/github/contributions")
    assert r.status_code == 429
    post.assert_not_called()


def test_a_visitor_over_the_hourly_limit_gets_a_429_without_a_github_call(client, token, monkeypatch):
    # GITHUB_VISITOR_HOURLY_MAX counts a visitor's GitHub calls across the routes, this one's too.
    monkeypatch.setenv("GITHUB_VISITOR_HOURLY_MAX", "1")

    def consume(limits, window_seconds, cost=1, fail_open=False):
        return next((key for key in limits if key.startswith("ratelimit:gh_hourly:")), None)

    with (
        patch("api.index.rate_limit.check_and_consume", side_effect=consume),
        patch("api.index.requests.post") as post,
    ):
        r = client.get("/api/v1/github/contributions")
    assert r.status_code == 429
    post.assert_not_called()


def test_a_query_string_is_a_400_without_a_github_call(client, token):
    with patch("api.index.requests.post") as post:
        r = client.get("/api/v1/github/contributions?cb=1")
    assert r.status_code == 400
    post.assert_not_called()


def test_github_off_in_site_yaml_is_a_404_without_a_github_call(client, token, monkeypatch):
    import api.index as index

    monkeypatch.setattr(index, "CONFIG", dataclasses.replace(index.CONFIG, github_mode="off"))
    with patch("api.index.requests.post") as post:
        r = client.get("/api/v1/github/contributions")
    assert r.status_code == 404
    post.assert_not_called()


def test_only_get_is_served(client, token):
    with patch("api.index.requests.post") as post:
        assert client.post("/api/v1/github/contributions").status_code == 405
    post.assert_not_called()


def test_the_token_comes_from_its_own_variable_never_from_github_token(monkeypatch):
    # GITHUB_TOKEN must not be able to read private data (CLAUDE.md), so the
    # calendar never falls back to it.
    monkeypatch.setenv("GITHUB_TOKEN", "a-public-only-token")
    monkeypatch.delenv("GITHUB_CONTRIBUTIONS_TOKEN", raising=False)
    try:
        assert importlib.reload(contributions).CONTRIBUTIONS_TOKEN is None
        monkeypatch.setenv("GITHUB_CONTRIBUTIONS_TOKEN", _TOKEN)
        assert importlib.reload(contributions).CONTRIBUTIONS_TOKEN == _TOKEN
    finally:
        monkeypatch.undo()
        importlib.reload(contributions)
