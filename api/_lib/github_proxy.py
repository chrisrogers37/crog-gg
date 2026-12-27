"""Helpers for the /api/v1/github proxy routes (#198 M47), moved from
api/index.py. The routes themselves stay there.

GitHub and the limiter are called through their modules (`requests.get`,
`rate_limit.check_and_consume`), never through names imported from them. The
tests patch those module attributes (`api.index.requests.get` is the same
object), and a `from requests import get` would silently escape the patches.
"""

import logging
import os
import re
from functools import lru_cache

import requests
from flask import Response, jsonify

from api._lib import rate_limit
from api._lib.request_utils import (
    GITHUB_API,
    GITHUB_TIMEOUT_SECONDS,
    Visitor,
    current_visitor,
    github_headers,
    validate_repo_name,
)
from api._lib.site_config import CONFIG

logger = logging.getLogger("crog")

if CONFIG.github_mode != "off" and not CONFIG.served_repos:
    # Once per cold start, for a site with no repos in its listed projects.
    logger.warning("github proxy serves no repo: no project file links one")

GH_RATE_LIMIT_MAX = 30
GH_RATE_LIMIT_WINDOW = 60

# GitHub calls per rolling hour across all visitors, however many there are:
# well under the 5,000 an hour GitHub allows one token.
GH_GLOBAL_HOURLY_MAX = 1000
GH_GLOBAL_WINDOW = 60 * 60
GH_GLOBAL_KEY = "spend:github_hourly"


def _gh_rate_key(visitor: Visitor, endpoint: str) -> str:
    return f"ratelimit:gh:{endpoint}:{visitor.id}"


def _gh_rate_limit_or_429(endpoint: str):
    """Returns a Flask response if rate-limited, else None."""
    key = _gh_rate_key(current_visitor(), endpoint)
    full = rate_limit.check_and_consume({key: GH_RATE_LIMIT_MAX}, GH_RATE_LIMIT_WINDOW, fail_open=True)
    if full:
        return (
            jsonify(
                {
                    "error": "Rate limit exceeded",
                    "message": f"Max {GH_RATE_LIMIT_MAX} requests per minute",
                }
            ),
            429,
        )
    return None


def _guard_repo_request(owner: str, repo_name: str, endpoint: str):
    """Shared entry guard for the single-repo proxy routes: the owner,
    repo-name validation, the repos the project files link, then the per-IP
    rate limit. Returns an error response to short-circuit on, or None to
    proceed.

    Another owner gets the same generic 404 as a missing repo, before any
    GitHub call, so the proxy can't be pointed at the rest of GitHub (#189).
    So does a repo no project file links, or one spelled another way than its
    project file spells it: the page asks for no other, and the edge caches
    each spelling as a URL of its own. All three come before the rate limiter,
    so a refused request reads no Redis either.
    """
    if not CONFIG.allows(owner):
        return jsonify({"error": "Repository not found"}), 404
    is_valid, error_msg = validate_repo_name(repo_name)
    if not is_valid:
        return jsonify({"error": error_msg}), 400
    if (owner, repo_name) not in CONFIG.served_repos:
        return jsonify({"error": "Repository not found"}), 404
    return _gh_rate_limit_or_429(endpoint)


def _github_unavailable(endpoint: str, repo: str, r=None, exc=None):
    """Log an upstream GitHub failure and return the response for it.

    These failures used to come back as "Repository not found", so an expired
    token or a spent quota told visitors that real repos didn't exist, and
    nothing reached the log. They are now logged with what an operator needs
    to tell them apart, and answered with a status that names GitHub, not the
    repo: 503 for 403/429 (GitHub's rate-limit statuses) and 502 for anything
    else. The body is the same for every failure, and GitHub's own status and
    message never reach the visitor, so this can't be used to probe which
    private repos exist (#97).
    """
    status = r.status_code if r is not None else None
    remaining = r.headers.get("X-RateLimit-Remaining") if r is not None else None
    logger.warning(
        "github upstream error: endpoint=%s repo=%s status=%s ratelimit_remaining=%s error=%s",
        endpoint,
        repo,
        status,
        remaining,
        type(exc).__name__ if exc is not None else None,
    )
    return jsonify({"error": "GitHub is unavailable right now"}), 503 if status in (403, 429) else 502


@lru_cache(maxsize=1)
def _visitor_cap(value: str) -> int | None:
    """Only the deployment owner sets this limit. Warn once per invalid setting."""
    if not value:
        return None
    if value.isascii() and value.isdecimal() and len(value) <= len(str(GH_GLOBAL_HOURLY_MAX)):
        cap = int(value)
        if 0 < cap < GH_GLOBAL_HOURLY_MAX:
            return cap
    logger.warning("Invalid GITHUB_VISITOR_HOURLY_MAX, keeping the site-wide budget only")
    return None


def _github_budget_or_error(endpoint: str, repo: str):
    """Charge one upstream call, across endpoints. A refusal spends neither hourly slot."""
    limits = {}
    cap = _visitor_cap(os.environ.get("GITHUB_VISITOR_HOURLY_MAX", ""))
    if cap is not None:
        limits[f"ratelimit:gh_hourly:{current_visitor().id}"] = cap
    limits[GH_GLOBAL_KEY] = GH_GLOBAL_HOURLY_MAX
    full = rate_limit.check_and_consume(limits, GH_GLOBAL_WINDOW, fail_open=True)
    if full == GH_GLOBAL_KEY:
        return _github_budget_spent(endpoint, repo)
    if full is not None:
        return jsonify({"error": "Rate limit exceeded"}), 429
    return None


def _github_get(owner: str, repo: str, endpoint: str, resource: str = ""):
    """Budget each request, including a rename to GitHub's numeric repository URL."""
    url = f"{GITHUB_API}/repos/{owner}/{repo}{resource}"
    for hop in range(2):
        if (error := _github_budget_or_error(endpoint, repo)) is not None:
            return None, error
        try:
            response = requests.get(
                url, headers=github_headers(), timeout=GITHUB_TIMEOUT_SECONDS, allow_redirects=False
            )
        except requests.RequestException as exc:
            return None, _github_unavailable(endpoint, repo, exc=exc)
        if response.status_code not in (301, 302, 307, 308):
            return response, None
        # Follow at most once, on this API only, for exactly the same resource.
        target = response.headers.get("Location", "").removeprefix(GITHUB_API)
        if hop or not re.fullmatch(r"/repositories/[0-9]+" + re.escape(resource), target):
            return None, _github_unavailable(endpoint, repo, r=response)
        url = GITHUB_API + target


def _github_budget_spent(endpoint: str, repo: str):
    """The answer once the site-wide budget is spent: the body every GitHub
    failure gets, with a 503, and a log line saying which limit it was."""
    logger.warning("github budget spent: endpoint=%s repo=%s", endpoint, repo)
    return jsonify({"error": "GitHub is unavailable right now"}), 503


def _fetch_public_repo(owner: str, repo_name: str, endpoint: str):
    """Fetch an allowed owner's repo metadata, enforcing the public-only guard.

    Returns ``(data, None)`` when ``repo_name`` is a public repo of the owner,
    else ``(None, <error response>)``. This is the single source of truth for the
    private-repo guard (defense-in-depth so the proxy never serves private-repo
    data even if GITHUB_TOKEN is over-scoped), and returning the fetched
    metadata lets the /repo endpoint reuse it instead of making a second,
    identical GitHub call.

    A missing repo and a private repo both yield the SAME generic 404, so the
    proxy can't be used as an oracle for private repo names. Any other upstream
    failure is GitHub's, not the repo's, and goes to ``_github_unavailable``.
    """
    r, error = _github_get(owner, repo_name, endpoint)
    if error is not None:
        return None, error
    if r.status_code == 404:
        return None, (jsonify({"error": "Repository not found"}), 404)
    if r.status_code != 200:
        return None, _github_unavailable(endpoint, repo_name, r=r)
    try:
        data = r.json()
    except ValueError as e:
        return None, _github_unavailable(endpoint, repo_name, r=r, exc=e)
    if not isinstance(data, dict):
        return None, _github_unavailable(endpoint, repo_name, r=r)
    if data.get("private"):
        return None, (jsonify({"error": "Repository not found"}), 404)
    # After a rename or transfer, the new owner must still be one we serve.
    login = (data.get("owner") or {}).get("login")
    if isinstance(login, str) and not CONFIG.allows(login):
        return None, (jsonify({"error": "Repository not found"}), 404)
    return data, None


def _cdn_cached(response: Response) -> Response:
    """Let Vercel's CDN cache a successful proxy response for an hour, so repeat
    views of a project page skip the function, GitHub and Redis entirely (#194
    M33). Repos change slowly, and a repo made private drops out within the
    hour. Only a 200 is marked: errors and refusals are never cached.

    The GitHub routes refuse any query string
    with a 400 (_github_query_refused in index.py), and any repo or spelling
    the project files don't link with a 404 (_guard_repo_request), before the
    rate limiter or GitHub is asked. What reaches GitHub is then the linked
    repos' misses and their uncached answers, such as a 204, and the
    hourly windows (_github_budget_or_error) bound those.
    """
    response.headers["Cache-Control"] = "public, s-maxage=3600"
    return response


def _proxy_sub_resource(
    owner: str,
    repo_name: str,
    path: str | tuple[str, ...],
    endpoint: str,
):
    """GET a sub-resource of an already-validated public repo. ``path`` is
    appended to the repo URL (e.g. ``/readme``), and a tuple of paths is tried in
    order so a caller can prefer a specific file over GitHub's own resolution and
    still fall back when it is absent. A repo with none of them is answered 204
    with no body, never cached: a 404 would show in the browser as a failed
    request, for a repo that simply has no such resource. Any failure other than
    the resource being absent goes to ``_github_unavailable``."""
    candidates = (path,) if isinstance(path, str) else path
    for i, candidate in enumerate(candidates):
        r, error = _github_get(owner, repo_name, endpoint, candidate)
        if error is not None:
            return error
        # A 404 on any but the last candidate just means "try the next one";
        # only the final candidate's absence is the resource being missing.
        if r.status_code == 404 and i < len(candidates) - 1:
            continue
        if r.status_code == 404:
            return "", 204
        if r.status_code != 200:
            return _github_unavailable(endpoint, repo_name, r=r)
        try:
            return _cdn_cached(jsonify(r.json()))
        except ValueError as e:
            return _github_unavailable(endpoint, repo_name, r=r, exc=e)


# The fields of the frontend's `Repository` type (githubService.ts), and all
# that /repo returns. GitHub's full body, fetched with the server's token, also
# carries token-specific fields such as `permissions`, which a public endpoint
# has no reason to repeat (#199).
_REPO_FIELDS = (
    "name",
    "full_name",
    "description",
    "html_url",
    "homepage",
    "stargazers_count",
    "forks_count",
    "watchers_count",
    "open_issues_count",
    "language",
    "topics",
    "created_at",
    "updated_at",
    "pushed_at",
    "license",
    "default_branch",
)


def _repository_fields(data: dict) -> dict:
    fields = {key: data.get(key) for key in _REPO_FIELDS}
    if isinstance(fields["license"], dict):
        fields["license"] = {"name": fields["license"].get("name"), "spdx_id": fields["license"].get("spdx_id")}
    return fields
