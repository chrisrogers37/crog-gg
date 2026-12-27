"""Unit tests for the GitHub proxy access-control defense-in-depth (issues #97,
#106).

Coverage:
  - ``get_repository`` drops private repos via the upstream ``private`` flag,
    and makes a single GitHub call — it reuses the metadata the public-repo
    guard already fetched (#106).
  - ``get_readme`` is gated on ``_fetch_public_repo``, which returns the SAME
    generic 404 for a private repo and a missing repo (no existence oracle).
  - Public-repo happy paths still return 200.
  - GitHub's own failures (#195) are 502/503 "GitHub is unavailable right now"
    and are logged, rather than reading as "Repository not found".
  - Only the repos the project files link are served, spelled as linked; any
    other name is a 404 before the rate limiter and GitHub (#313).
  - Every GitHub call takes a slot in a site-wide hourly window, and a full
    window is the 503 without a GitHub call.

``requests.get`` is mocked, so no network access occurs.
"""

import dataclasses
import itertools
import logging
import os
import re
import subprocess
import sys
from pathlib import Path
from unittest.mock import MagicMock, call, patch

import pytest
import requests

# The repos these tests ask for, as project files would link them. The
# fixture's own project files link none, and the proxy serves no other.
_SERVED = frozenset({("octocat", name) for name in ("shuffify", "storydump", "secret", "nope")})


@pytest.fixture(autouse=True)
def _served(monkeypatch):
    from api._lib import github_proxy

    monkeypatch.delenv("GITHUB_VISITOR_HOURLY_MAX", raising=False)
    monkeypatch.setattr(github_proxy, "CONFIG", dataclasses.replace(github_proxy.CONFIG, served_repos=_SERVED))


def _make_response(status_code=200, json_data=None):
    resp = MagicMock()
    resp.status_code = status_code
    resp.ok = 200 <= status_code < 300
    resp.json.return_value = {} if json_data is None else json_data

    def _raise_for_status():
        if status_code >= 400:
            raise requests.HTTPError(response=resp)

    resp.raise_for_status.side_effect = _raise_for_status
    return resp


def _metadata_then_payload(metadata):
    """Build a ``requests.get`` side_effect where the metadata pre-check call
    (``/repos/<owner>/<repo>``) returns ``metadata`` and the follow-up readme
    fetch returns a benign public payload."""

    def _side_effect(url, **kwargs):
        # The readme route asks for the root README.md first and only falls back
        # to GitHub's /readme resolution when that 404s, so both are served here.
        if url.endswith("/contents/README.md") or url.endswith("/readme"):
            return _make_response(200, {"content": "aGVsbG8=", "encoding": "base64"})
        return metadata

    return _side_effect


# --- get_repository --------------------------------------------------------


def test_get_repository_public_returns_200(client):
    payload = {"name": "shuffify", "private": False, "description": "demo"}
    with patch("api.index.requests.get", return_value=_make_response(200, payload)):
        r = client.get("/api/v1/github/repo/shuffify")
    assert r.status_code == 200
    assert r.get_json()["name"] == "shuffify"


def test_get_repository_private_returns_generic_404(client):
    payload = {"name": "secret", "private": True, "description": "nope"}
    with patch("api.index.requests.get", return_value=_make_response(200, payload)):
        r = client.get("/api/v1/github/repo/secret")
    assert r.status_code == 404
    assert r.get_json() == {"error": "Repository not found"}


def test_get_repository_missing_returns_generic_404(client):
    # Truly-nonexistent repo: upstream 404 -> raise_for_status -> except branch.
    # Must return the SAME generic body as a private repo (no existence oracle).
    with patch("api.index.requests.get", return_value=_make_response(404, {})):
        r = client.get("/api/v1/github/repo/nope")
    assert r.status_code == 404
    assert r.get_json() == {"error": "Repository not found"}


def test_get_repository_private_and_missing_no_oracle(client):
    """The repo endpoint must return byte-identical 404s for a private vs a
    missing repo, so it can't be used to confirm which private repo names exist."""
    with patch("api.index.requests.get", return_value=_make_response(200, {"private": True})):
        r_private = client.get("/api/v1/github/repo/secret")
    with patch("api.index.requests.get", return_value=_make_response(404, {})):
        r_missing = client.get("/api/v1/github/repo/nope")
    assert r_private.status_code == r_missing.status_code == 404
    assert r_private.get_json() == r_missing.get_json() == {"error": "Repository not found"}


def test_get_repository_makes_single_github_call(client):
    """The /repo endpoint returns the metadata it fetched for the public-repo
    guard directly, so it must hit GitHub exactly once (#106 — no redundant
    re-fetch of the same repo-root URL)."""
    payload = {"name": "shuffify", "private": False}
    with patch("api.index.requests.get", return_value=_make_response(200, payload)) as mock_get:
        r = client.get("/api/v1/github/repo/shuffify")
    assert r.status_code == 200
    assert mock_get.call_count == 1


# --- CDN caching (#194 M33) ------------------------------------------------

_PROXY_ROUTES = ["repo", "readme"]


# The one-segment routes, and the ones that name the owner, as the pages do.
_SHAPES = pytest.mark.parametrize("owner", ["", "octocat/"], ids=["one-segment", "owner"])


@_SHAPES
@pytest.mark.parametrize("route", _PROXY_ROUTES)
def test_a_successful_response_is_cached_by_the_cdn(client, route, owner):
    meta = _make_response(200, {"name": "shuffify", "private": False})
    with patch("api.index.requests.get", side_effect=_metadata_then_payload(meta)):
        r = client.get(f"/api/v1/github/{route}/{owner}shuffify")
    assert r.status_code == 200
    assert r.headers["Cache-Control"] == "public, s-maxage=3600"


@pytest.mark.parametrize(
    "metadata",
    [
        pytest.param(_make_response(404, {}), id="missing"),
        pytest.param(_make_response(200, {"private": True}), id="private"),
        pytest.param(_make_response(500, {}), id="github-down"),
    ],
)
@pytest.mark.parametrize("route", _PROXY_ROUTES)
def test_a_failed_response_is_never_cached(client, route, metadata):
    with patch("api.index.requests.get", return_value=metadata):
        r = client.get(f"/api/v1/github/{route}/shuffify")
    assert r.status_code != 200
    assert "s-maxage" not in r.headers.get("Cache-Control", "")


# --- query strings ---------------------------------------------------------


@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/github/repo/shuffify?cb=1",
        "/api/v1/github/repo/octocat/shuffify?cb=1",
        "/api/v1/github/readme/shuffify?x",
        "/api/v1/github/readme/octocat/shuffify?a=1&b=2",
    ],
)
def test_a_query_string_is_a_400_without_a_github_call(client, path):
    # The CDN caches by full URL, so each new query string would be a miss that
    # spends the token's quota. The page never sends one.
    with (
        patch("api.index.requests.get") as get,
        patch("api.index.rate_limit.check_and_consume") as consume,
    ):
        r = client.get(path)
    assert r.status_code == 400
    assert "s-maxage" not in r.headers.get("Cache-Control", "")
    get.assert_not_called()
    # Before the rate limiter, so not even Redis is asked.
    consume.assert_not_called()


# --- get_readme ------------------------------------------------------------


def test_get_readme_public_returns_200(client):
    meta = _make_response(200, {"name": "shuffify", "private": False})
    with patch("api.index.requests.get", side_effect=_metadata_then_payload(meta)):
        r = client.get("/api/v1/github/readme/shuffify")
    assert r.status_code == 200
    assert r.get_json()["encoding"] == "base64"


def test_get_readme_prefers_root_over_dot_github(client):
    """GitHub's /readme resolves .github/README.md ahead of the root file, which
    surfaces a repo's CI notes as its project documentation. The route must ask
    for the root README.md explicitly (issue #123 D2)."""
    meta = _make_response(200, {"name": "storydump", "private": False})
    requested = []

    def _side_effect(url, **kwargs):
        requested.append(url)
        if url.endswith("/contents/README.md"):
            return _make_response(200, {"path": "README.md", "content": "cm9vdA==", "encoding": "base64"})
        if url.endswith("/readme"):
            return _make_response(
                200,
                {"path": ".github/README.md", "content": "Y2k=", "encoding": "base64"},
            )
        return meta

    with patch("api.index.requests.get", side_effect=_side_effect):
        r = client.get("/api/v1/github/readme/storydump")

    assert r.status_code == 200
    assert r.get_json()["path"] == "README.md"
    assert any(u.endswith("/contents/README.md") for u in requested)
    # the fallback must not be consulted when the root file exists
    assert not any(u.endswith("/readme") for u in requested)


def test_get_readme_falls_back_when_no_root_readme(client):
    """Repos with README.rst, lowercase readme, or docs-only layouts still work."""
    meta = _make_response(200, {"name": "shuffify", "private": False})

    def _side_effect(url, **kwargs):
        if url.endswith("/contents/README.md"):
            return _make_response(404, {"message": "Not Found"})
        if url.endswith("/readme"):
            return _make_response(200, {"path": "README.rst", "content": "cnN0", "encoding": "base64"})
        return meta

    with patch("api.index.requests.get", side_effect=_side_effect):
        r = client.get("/api/v1/github/readme/shuffify")

    assert r.status_code == 200
    assert r.get_json()["path"] == "README.rst"


def test_get_readme_204_when_neither_exists(client):
    meta = _make_response(200, {"name": "shuffify", "private": False})

    def _side_effect(url, **kwargs):
        if url.endswith("/contents/README.md") or url.endswith("/readme"):
            return _make_response(404, {"message": "Not Found"})
        return meta

    with patch("api.index.requests.get", side_effect=_side_effect):
        r = client.get("/api/v1/github/readme/shuffify")

    # No body to check: Werkzeug drops a 204's body, whatever the view returns.
    assert r.status_code == 204
    assert "s-maxage" not in r.headers.get("Cache-Control", ""), "a missing README must never be cached"


def test_get_readme_private_returns_generic_404(client):
    meta = _make_response(200, {"name": "secret", "private": True})
    with patch("api.index.requests.get", side_effect=_metadata_then_payload(meta)):
        r = client.get("/api/v1/github/readme/secret")
    assert r.status_code == 404
    assert r.get_json() == {"error": "Repository not found"}


def test_get_readme_missing_returns_generic_404(client):
    meta = _make_response(404, {})
    with patch("api.index.requests.get", side_effect=_metadata_then_payload(meta)):
        r = client.get("/api/v1/github/readme/nope")
    assert r.status_code == 404
    assert r.get_json() == {"error": "Repository not found"}


def test_private_and_missing_are_indistinguishable_no_oracle(client):
    """readme must return byte-identical 404s for a private vs a missing repo,
    so the endpoint is not an oracle for which private repo names exist."""
    private_meta = _make_response(200, {"private": True})
    missing_meta = _make_response(404, {})
    with patch("api.index.requests.get", side_effect=_metadata_then_payload(private_meta)):
        r_private = client.get("/api/v1/github/readme/secret")
    with patch("api.index.requests.get", side_effect=_metadata_then_payload(missing_meta)):
        r_missing = client.get("/api/v1/github/readme/nope")
    assert r_private.status_code == r_missing.status_code == 404
    assert r_private.get_json() == r_missing.get_json() == {"error": "Repository not found"}


# --- upstream failures (#195) ------------------------------------------------
# An expired token or a spent quota used to tell visitors that real repos don't
# exist. GitHub's failures now name GitHub, carry a status an operator can act
# on and reach the log, while a missing or private repo keeps the generic 404.

_UNAVAILABLE = {"error": "GitHub is unavailable right now"}


def _failing(status_code, remaining="0"):
    resp = _make_response(status_code, {"message": "upstream says no"})
    resp.headers = {"X-RateLimit-Remaining": remaining}
    return resp


@pytest.mark.parametrize("status_code", [401, 500, 502])
def test_upstream_401_and_5xx_are_502(client, status_code):
    with patch("api.index.requests.get", return_value=_failing(status_code)):
        r = client.get("/api/v1/github/repo/shuffify")
    assert r.status_code == 502
    assert r.get_json() == _UNAVAILABLE


@pytest.mark.parametrize("status_code", [403, 429])
def test_upstream_rate_limit_is_503(client, status_code):
    with patch("api.index.requests.get", return_value=_failing(status_code)):
        r = client.get("/api/v1/github/repo/shuffify")
    assert r.status_code == 503
    assert r.get_json() == _UNAVAILABLE


@pytest.mark.parametrize("exc", [requests.Timeout("slow"), requests.ConnectionError("down")])
def test_upstream_timeout_and_network_errors_are_502(client, exc):
    with patch("api.index.requests.get", side_effect=exc):
        r = client.get("/api/v1/github/repo/shuffify")
    assert r.status_code == 502
    assert r.get_json() == _UNAVAILABLE


def test_upstream_failure_is_logged(client, caplog):
    caplog.set_level(logging.WARNING, logger="crog")
    with patch("api.index.requests.get", return_value=_failing(403, remaining="0")):
        client.get("/api/v1/github/readme/shuffify")
    [record] = [rec for rec in caplog.records if "github upstream error" in rec.getMessage()]
    assert record.levelname == "WARNING"
    assert "endpoint=readme repo=shuffify status=403 ratelimit_remaining=0" in record.getMessage()
    # GitHub's message is neither returned nor logged.
    assert "upstream says no" not in record.getMessage()


@pytest.mark.parametrize("status_code, expected", [(500, 502), (403, 503), (429, 503)])
def test_sub_resource_failure_is_not_passed_through(client, status_code, expected):
    """The README fetch used to return GitHub's own status code; it now goes
    through the same mapping as the metadata call. A rate-limit reply to the root
    README is GitHub's failure too, not a sign the repo has none: it is neither a
    204 nor a reason to try the fallback."""
    meta = _make_response(200, {"name": "shuffify", "private": False})

    def _side_effect(url, **kwargs):
        if url.endswith("/contents/README.md"):
            return _failing(status_code)
        return meta

    with patch("api.index.requests.get", side_effect=_side_effect):
        r = client.get("/api/v1/github/readme/shuffify")
    assert r.status_code == expected
    assert r.get_json() == _UNAVAILABLE


@pytest.mark.parametrize("status_code, expected", [(500, 502), (403, 503)])
def test_a_failing_fallback_readme_is_not_a_missing_one(client, status_code, expected):
    """Only a 404 from the last candidate means the repo has no README (a 204).
    The /readme fallback failing any other way is GitHub's failure, and answers
    as one."""
    meta = _make_response(200, {"name": "shuffify", "private": False})

    def _side_effect(url, **kwargs):
        if url.endswith("/contents/README.md"):
            return _make_response(404, {"message": "Not Found"})
        if url.endswith("/readme"):
            return _failing(status_code)
        return meta

    with patch("api.index.requests.get", side_effect=_side_effect):
        r = client.get("/api/v1/github/readme/shuffify")
    assert r.status_code == expected
    assert r.get_json() == _UNAVAILABLE


def test_sub_resource_network_error_is_502(client):
    meta = _make_response(200, {"name": "shuffify", "private": False})

    def _side_effect(url, **kwargs):
        if url.endswith("/contents/README.md"):
            raise requests.ConnectionError("down")
        return meta

    with patch("api.index.requests.get", side_effect=_side_effect):
        r = client.get("/api/v1/github/readme/shuffify")
    assert r.status_code == 502
    assert r.get_json() == _UNAVAILABLE


def _not_json(status_code=200):
    resp = _make_response(status_code)
    resp.json.side_effect = requests.exceptions.JSONDecodeError("Expecting value", "", 0)
    resp.headers = {}
    return resp


def test_repo_metadata_that_is_not_json_is_502(client):
    with patch("api.index.requests.get", return_value=_not_json()):
        r = client.get("/api/v1/github/repo/shuffify")
    assert r.status_code == 502
    assert r.get_json() == _UNAVAILABLE


def test_sub_resource_reply_that_is_not_json_is_502(client):
    meta = _make_response(200, {"name": "shuffify", "private": False})

    def _side_effect(url, **kwargs):
        return _not_json() if url.endswith("/contents/README.md") else meta

    with patch("api.index.requests.get", side_effect=_side_effect):
        r = client.get("/api/v1/github/readme/shuffify")
    assert r.status_code == 502
    assert r.get_json() == _UNAVAILABLE


@pytest.mark.parametrize("route, endpoint", [("repo", "repo"), ("readme", "readme")])
def test_a_full_rate_limit_window_is_a_429_before_github_is_called(client, salted, route, endpoint):
    # Salted, so the key names the visitor by tag: one built from the raw
    # address would not match (#199 M75).
    from api._lib.request_utils import Visitor
    from api._lib.github_proxy import GH_RATE_LIMIT_MAX, GH_RATE_LIMIT_WINDOW, _gh_rate_key

    key = _gh_rate_key(Visitor.from_ip("127.0.0.1"), endpoint)
    with patch("api.index.rate_limit.check_and_consume", return_value=key) as consume:
        with patch("api.index.requests.get") as github:
            r = client.get(f"/api/v1/github/{route}/shuffify")
    assert r.status_code == 429
    assert r.get_json()["error"] == "Rate limit exceeded"
    consume.assert_called_once_with({key: GH_RATE_LIMIT_MAX}, GH_RATE_LIMIT_WINDOW, fail_open=True)
    github.assert_not_called()


def test_repo_name_with_a_trailing_newline_is_rejected(client):
    # `$` also matches before a final newline, so a name ending in one passed
    # validation and would split the upstream-error log line.
    with patch("api.index.requests.get") as mock_get:
        r = client.get("/api/v1/github/repo/shuffify%0A")
    assert r.status_code == 400
    mock_get.assert_not_called()


# --- what /repo exposes (#199) -----------------------------------------------


@pytest.mark.parametrize(
    "license_in, license_out",
    [
        (
            {"key": "mit", "name": "MIT License", "spdx_id": "MIT", "url": "https://api.github.com/licenses/mit"},
            {"name": "MIT License", "spdx_id": "MIT"},
        ),
        (None, None),
    ],
    ids=["license", "no-license"],
)
def test_repo_returns_only_the_repository_fields(client, license_in, license_out):
    from api._lib.github_proxy import _REPO_FIELDS

    payload = {
        "name": "shuffify",
        "private": False,
        "stargazers_count": 3,
        "permissions": {"admin": True, "push": True},
        "security_and_analysis": {"secret_scanning": {"status": "enabled"}},
        "license": license_in,
    }
    with patch("api.index.requests.get", return_value=_make_response(200, payload)):
        r = client.get("/api/v1/github/repo/shuffify")

    body = r.get_json()
    assert set(body) == set(_REPO_FIELDS) and len(_REPO_FIELDS) == 16
    assert body["stargazers_count"] == 3
    assert body["license"] == license_out
    assert "permissions" not in body and "security_and_analysis" not in body


def test_repo_fields_match_the_frontend_type():
    """_REPO_FIELDS copies the frontend's Repository type; fail when they drift."""
    from api._lib.github_proxy import _REPO_FIELDS

    source = (Path(__file__).resolve().parents[1] / "frontend/src/services/githubService.ts").read_text()
    block = source.split("export interface Repository {", 1)[1].split("\n}", 1)[0]
    assert sorted(re.findall(r"^  (\w+)\??:", block, flags=re.M)) == sorted(_REPO_FIELDS)
    license_block = block.split("license: {", 1)[1].split("}", 1)[0]
    assert sorted(re.findall(r"^    (\w+)\??:", license_block, flags=re.M)) == ["name", "spdx_id"]


def _import(module, env):
    """What importing ``module`` in a fresh interpreter writes to stderr."""
    return subprocess.run(
        [sys.executable, "-c", f"import {module}"],
        cwd=Path(__file__).resolve().parents[1],
        env=env,
        capture_output=True,
        text=True,
        check=True,
    ).stderr


def test_missing_token_is_logged_once_at_import():
    env = {k: v for k, v in os.environ.items() if k != "GITHUB_TOKEN"}
    assert _import("api._lib.request_utils", env).count("github token missing") == 1
    assert "github token missing" not in _import("api._lib.request_utils", {**env, "GITHUB_TOKEN": "x"})


# --- owners (#189) ----------------------------------------------------------


def test_the_one_segment_routes_serve_the_sites_own_owner(client):
    from api._lib.site_config import CONFIG

    payload = {"name": "shuffify", "private": False}
    with patch("api.index.requests.get", return_value=_make_response(200, payload)) as get:
        r = client.get("/api/v1/github/repo/shuffify")
    assert r.status_code == 200
    assert get.call_args.args[0].endswith(f"/repos/{CONFIG.github_owner}/shuffify")


@pytest.mark.parametrize("route", _PROXY_ROUTES)
@pytest.mark.parametrize("path", ["OCTOCAT/shuffify", "octocat/Shuffify"], ids=["owner-case", "name-case"])
def test_a_linked_repo_spelled_another_way_is_a_404_without_a_github_call(client, route, path):
    # GitHub reads both spellings as the linked repo, but the page asks only
    # for the one its project file writes.
    with patch("api.index.requests.get") as get:
        r = client.get(f"/api/v1/github/{route}/{path}")
    assert r.status_code == 404
    assert r.get_json() == {"error": "Repository not found"}
    get.assert_not_called()


@_SHAPES
@pytest.mark.parametrize("route", _PROXY_ROUTES)
def test_a_repo_no_project_file_links_is_a_404_before_the_rate_limiter(client, route, owner):
    with (
        patch("api.index.requests.get") as get,
        patch("api.index.rate_limit.check_and_consume") as consume,
    ):
        r = client.get(f"/api/v1/github/{route}/{owner}crog-gg")
    assert r.status_code == 404
    assert r.get_json() == {"error": "Repository not found"}
    get.assert_not_called()
    # Before the rate limiter, so not even Redis is asked.
    consume.assert_not_called()


@pytest.mark.parametrize("owner", ["someone-else", "not_a.name", "x" * 40])
def test_another_owner_gets_the_generic_404_without_a_github_call(client, owner):
    with patch("api.index.requests.get") as get:
        repo = client.get(f"/api/v1/github/repo/{owner}/shuffify")
        readme = client.get(f"/api/v1/github/readme/{owner}/shuffify")
    for r in (repo, readme):
        assert r.status_code == 404
        assert r.get_json() == {"error": "Repository not found"}
    get.assert_not_called()


def test_a_look_alike_of_an_allowed_owner_is_refused(client, monkeypatch):
    # The Kelvin sign lower-cases to "k": only the ASCII rule keeps
    # "\u212aelvin" from passing as an allowed "kelvin".
    import dataclasses

    from api._lib import github_proxy

    allowed = dataclasses.replace(
        github_proxy.CONFIG,
        allowed_owners=frozenset({"kelvin"}),
        served_repos=frozenset({("kelvin", "shuffify")}),
    )
    monkeypatch.setattr(github_proxy, "CONFIG", allowed)
    payload = {"name": "shuffify", "private": False}
    with patch("api.index.requests.get", return_value=_make_response(200, payload)) as get:
        assert client.get("/api/v1/github/repo/kelvin/shuffify").status_code == 200
        get.reset_mock()
        r = client.get("/api/v1/github/repo/\u212aelvin/shuffify")
    assert r.status_code == 404
    get.assert_not_called()


def test_a_private_repo_of_an_allowed_owner_is_still_hidden(client):
    from api._lib.site_config import CONFIG

    payload = {"name": "secret", "private": True}
    with patch("api.index.requests.get", return_value=_make_response(200, payload)):
        r = client.get(f"/api/v1/github/repo/{CONFIG.github_owner}/secret")
    assert r.status_code == 404
    assert r.get_json() == {"error": "Repository not found"}


def _redirect(location):
    moved = _make_response(301)
    moved.headers = {"Location": location}
    return moved


def test_a_repo_that_redirects_to_another_owner_is_hidden(client):
    payload = {"name": "shuffify", "private": False, "owner": {"login": "someone-else"}}
    replies = [_redirect("https://api.github.com/repositories/42"), _make_response(200, payload)]
    with patch("api.index.requests.get", side_effect=replies * 2):
        repo = client.get("/api/v1/github/repo/octocat/shuffify")
        readme = client.get("/api/v1/github/readme/octocat/shuffify")
    for r in (repo, readme):
        assert r.status_code == 404
        assert r.get_json() == {"error": "Repository not found"}


def test_a_repo_still_with_an_allowed_owner_is_served(client):
    payload = {"name": "shuffify", "private": False, "owner": {"login": "OctoCat"}}
    with patch("api.index.requests.get", return_value=_make_response(200, payload)):
        assert client.get("/api/v1/github/repo/octocat/shuffify").status_code == 200


@pytest.mark.parametrize("visitor_cap, expected", [(1, 429), (2, 503)])
def test_a_redirect_cannot_spend_a_second_slot_without_room(
    client, real_limiter, fake_upstash, salted, monkeypatch, visitor_cap, expected
):
    from api._lib import github_proxy as proxy
    from api._lib.request_utils import Visitor

    monkeypatch.setenv("GITHUB_VISITOR_HOURLY_MAX", str(visitor_cap))
    monkeypatch.setattr(proxy, "GH_GLOBAL_HOURLY_MAX", 3)
    previous = 2 if expected == 503 else 0
    if previous:
        proxy.rate_limit.check_and_consume({proxy.GH_GLOBAL_KEY: 3}, proxy.GH_GLOBAL_WINDOW, cost=previous)
    ip = "192.0.2.1"

    # Exercise requests' actual redirect handling without opening a socket.
    def response(request, **kwargs):
        result = requests.Response()
        result.request = request
        result.url = request.url
        result.status_code = 301 if "/repos/" in request.url else 200
        result.headers["Location"] = "https://api.github.com/repositories/42"
        result._content = b'{"private": false, "owner": {"login": "octocat"}}'
        result._content_consumed = True
        return result

    with patch("requests.adapters.HTTPAdapter.send", side_effect=response) as send:
        result = client.get("/api/v1/github/repo/shuffify", headers={"X-Real-IP": ip})
    assert send.call_count == 1
    assert result.status_code == expected
    assert fake_upstash.zcard(proxy.GH_GLOBAL_KEY) == previous + 1
    assert fake_upstash.zcard(f"ratelimit:gh_hourly:{Visitor.from_ip(ip).id}") == 1


def test_a_renamed_repo_charges_every_metadata_and_readme_hop(client, real_limiter, fake_upstash, salted, monkeypatch):
    from api._lib import github_proxy as proxy
    from api._lib.request_utils import Visitor

    monkeypatch.setenv("GITHUB_VISITOR_HOURLY_MAX", "4")
    target = "https://api.github.com/repositories/42"
    readme = target + "/contents/README.md"
    ip = "192.0.2.1"
    meta = _make_response(200, {"private": False, "owner": {"login": "octocat"}})
    with patch(
        "api.index.requests.get", side_effect=[_redirect(target), meta, _redirect(readme), _make_response()]
    ) as get:
        result = client.get("/api/v1/github/readme/shuffify", headers={"X-Real-IP": ip})
    assert result.status_code == 200
    assert all(c.kwargs["allow_redirects"] is False for c in get.call_args_list)
    assert [c.args[0] for c in get.call_args_list[1::2]] == [target, readme]
    assert get.call_count == fake_upstash.zcard(proxy.GH_GLOBAL_KEY) == 4
    assert fake_upstash.zcard(f"ratelimit:gh_hourly:{Visitor.from_ip(ip).id}") == 4


@pytest.mark.parametrize(
    "location, calls",
    [
        ("https://example.org/repositories/42", 1),
        ("https://api.github.com/repositories/42/readme", 1),
        ("https://api.github.com/repositories/42", 2),
    ],
)
def test_only_one_github_redirect_to_the_same_resource_is_allowed(client, location, calls):
    with patch("api.index.requests.get", return_value=_redirect(location)) as get:
        result = client.get("/api/v1/github/repo/shuffify")
    assert result.status_code == 502
    assert get.call_count == calls


@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/github/repo/shuffify",
        "/api/v1/github/readme/octocat/shuffify",
    ],
)
def test_github_off_in_site_yaml_is_a_404_without_a_github_call(client, monkeypatch, path):
    import dataclasses

    import api.index as index

    monkeypatch.setattr(index, "CONFIG", dataclasses.replace(index.CONFIG, github_mode="off"))
    with (
        patch("api.index.requests.get") as get,
        patch("api.index.rate_limit.check_and_consume") as consume,
    ):
        r = client.get(path)
    assert r.status_code == 404
    get.assert_not_called()
    # Before the rate limiter, so not even Redis is asked.
    consume.assert_not_called()


def test_a_proxy_with_no_repo_to_serve_says_so_once_at_import(tmp_path):
    fixture = Path(__file__).resolve().parents[1] / "site.example"
    env = {k: v for k, v in os.environ.items() if k != "SITE_DIR"}
    no_repo = "github proxy serves no repo"
    assert _import("api._lib.github_proxy", {**env, "SITE_DIR": str(fixture)}).count(no_repo) == 1
    (tmp_path / "site.yaml").write_text((fixture / "site.yaml").read_text(encoding="utf-8"), encoding="utf-8")
    projects = tmp_path / "public" / "content" / "projects"
    projects.mkdir(parents=True)
    (projects / "index.yaml").write_text("projects: [project.yaml]\n", encoding="utf-8")
    (projects / "project.yaml").write_text("github: https://github.com/octocat/hello-world\n", encoding="utf-8")
    assert no_repo not in _import("api._lib.github_proxy", {**env, "SITE_DIR": str(tmp_path)})


# --- the site-wide hourly window ---------------------------------------------


def _site_window(answers):
    """A check_and_consume with room in every window but the site-wide one,
    which gives ``answers`` in turn: None for a slot, its key once full."""
    from api._lib.github_proxy import GH_GLOBAL_KEY

    answers = iter(answers)

    def consume(limits, window_seconds, cost=1, fail_open=False):
        return next(answers) if GH_GLOBAL_KEY in limits else None

    return consume


@pytest.mark.parametrize("route", _PROXY_ROUTES)
def test_a_full_site_wide_window_is_a_503_without_a_github_call(client, caplog, route):
    from api._lib.github_proxy import GH_GLOBAL_KEY

    caplog.set_level(logging.WARNING, logger="crog")
    with (
        patch("api.index.rate_limit.check_and_consume", side_effect=_site_window(itertools.repeat(GH_GLOBAL_KEY))),
        patch("api.index.requests.get") as get,
    ):
        r = client.get(f"/api/v1/github/{route}/octocat/shuffify")
    assert r.status_code == 503
    assert r.get_json() == _UNAVAILABLE
    assert "s-maxage" not in r.headers.get("Cache-Control", "")
    get.assert_not_called()
    assert any(f"github budget spent: endpoint={route} repo=shuffify" in rec.getMessage() for rec in caplog.records)


def test_a_window_that_fills_between_calls_stops_the_next_one(client):
    from api._lib.github_proxy import GH_GLOBAL_KEY

    meta = _make_response(200, {"name": "shuffify", "private": False})
    # A slot for the metadata call, then none for the README.
    with (
        patch("api.index.rate_limit.check_and_consume", side_effect=_site_window([None, GH_GLOBAL_KEY])),
        patch("api.index.requests.get", side_effect=_metadata_then_payload(meta)) as get,
    ):
        r = client.get("/api/v1/github/readme/octocat/shuffify")
    assert r.status_code == 503
    assert r.get_json() == _UNAVAILABLE
    assert get.call_count == 1


def test_each_github_call_takes_a_slot_in_the_site_wide_window(client):
    from api._lib.github_proxy import GH_GLOBAL_HOURLY_MAX, GH_GLOBAL_KEY, GH_GLOBAL_WINDOW

    meta = _make_response(200, {"name": "shuffify", "private": False})

    def _no_readme(url, **kwargs):
        # The repo, and a 404 for every README it might have.
        return meta if url.endswith("/repos/octocat/shuffify") else _make_response(404, {"message": "Not Found"})

    with (
        patch("api.index.rate_limit.check_and_consume", return_value=None) as consume,
        patch("api.index.requests.get", side_effect=_no_readme) as get,
    ):
        r = client.get("/api/v1/github/readme/octocat/shuffify")
    assert r.status_code == 204
    site_wide = [c for c in consume.call_args_list if GH_GLOBAL_KEY in c.args[0]]
    assert get.call_count == len(site_wide) == 3
    assert all(c == call({GH_GLOBAL_KEY: GH_GLOBAL_HOURLY_MAX}, GH_GLOBAL_WINDOW, fail_open=True) for c in site_wide)


@pytest.mark.parametrize("route", _PROXY_ROUTES)
def test_with_redis_down_a_linked_repo_is_still_served(client, redis_down, route, monkeypatch):
    monkeypatch.setenv("GITHUB_VISITOR_HOURLY_MAX", "5")
    meta = _make_response(200, {"name": "shuffify", "private": False})
    with patch("api.index.requests.get", side_effect=_metadata_then_payload(meta)):
        r = client.get(f"/api/v1/github/{route}/octocat/shuffify")
    assert r.status_code == 200


def test_the_site_wide_window_is_counted_in_redis_and_holds_at_its_cap(client, real_limiter, fake_upstash):
    from api._lib import rate_limit
    from api._lib.github_proxy import GH_GLOBAL_HOURLY_MAX, GH_GLOBAL_KEY, GH_GLOBAL_WINDOW

    payload = {"name": "shuffify", "private": False}
    with patch("api.index.requests.get", return_value=_make_response(200, payload)) as get:
        assert client.get("/api/v1/github/repo/octocat/shuffify").status_code == 200
        assert fake_upstash.zcard(GH_GLOBAL_KEY) == 1
        # The rest of the hour's budget, spent by other visitors' calls.
        rest = GH_GLOBAL_HOURLY_MAX - 1
        assert rate_limit.check_and_consume({GH_GLOBAL_KEY: GH_GLOBAL_HOURLY_MAX}, GH_GLOBAL_WINDOW, cost=rest) is None
        get.reset_mock()
        r = client.get("/api/v1/github/repo/octocat/shuffify")
    assert r.status_code == 503
    get.assert_not_called()
    assert fake_upstash.zcard(GH_GLOBAL_KEY) == GH_GLOBAL_HOURLY_MAX


def test_one_visitor_cannot_spend_the_last_site_slot_across_routes(
    client, real_limiter, fake_upstash, salted, monkeypatch
):
    from api._lib import github_proxy as proxy
    from api._lib.request_utils import Visitor

    monkeypatch.setenv("GITHUB_VISITOR_HOURLY_MAX", "2")
    monkeypatch.setattr(proxy, "GH_GLOBAL_HOURLY_MAX", 3)
    first = {"X-Real-IP": "192.0.2.1"}
    second = {"X-Real-IP": "192.0.2.2"}
    third = {"X-Real-IP": "192.0.2.3"}
    meta = _make_response(200, {"private": False})
    with patch("api.index.requests.get", side_effect=_metadata_then_payload(meta)) as get:
        assert client.get("/api/v1/github/repo/shuffify", headers=first).status_code == 200
        # Metadata spends this visitor's second slot. The README itself must wait.
        refused = client.get("/api/v1/github/readme/storydump", headers=first)
        assert refused.status_code == 429
        assert "s-maxage" not in refused.headers.get("Cache-Control", "")
        assert get.call_count == fake_upstash.zcard(proxy.GH_GLOBAL_KEY) == 2
        assert client.get("/api/v1/github/repo/storydump", headers=second).status_code == 200
        # Both windows full: the visitor's refusal takes precedence.
        assert client.get("/api/v1/github/repo/shuffify", headers=first).status_code == 429
        assert client.get("/api/v1/github/repo/shuffify", headers=third).status_code == 503
        assert get.call_count == fake_upstash.zcard(proxy.GH_GLOBAL_KEY) == 3

    for headers, count in [(first, 2), (second, 1), (third, 0)]:
        visitor = Visitor.from_ip(headers["X-Real-IP"])
        assert fake_upstash.zcard(f"ratelimit:gh_hourly:{visitor.id}") == count


@pytest.mark.parametrize("value", ["", "0", "-1", "1.5", "1000", "unknown"])
def test_invalid_visitor_cap_keeps_the_site_backstop(client, monkeypatch, value, caplog):
    from api._lib.github_proxy import GH_GLOBAL_HOURLY_MAX, GH_GLOBAL_KEY

    monkeypatch.setenv("GITHUB_VISITOR_HOURLY_MAX", value)
    with (
        patch("api.index.rate_limit.check_and_consume", side_effect=_site_window([GH_GLOBAL_KEY])) as consume,
        patch("api.index.requests.get") as get,
    ):
        assert client.get("/api/v1/github/repo/shuffify").status_code == 503
    assert consume.call_args.args[0] == {GH_GLOBAL_KEY: GH_GLOBAL_HOURLY_MAX}
    assert ("GITHUB_VISITOR_HOURLY_MAX" in caplog.text) == bool(value)
    get.assert_not_called()
