"""Exercise the real workflow shell with mocked GitHub and deployment responses.

No deployment is contacted and the fixture credentials are invented.
"""

import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path
from textwrap import dedent

import pytest
import yaml

WORKFLOW = yaml.safe_load((Path(__file__).resolve().parents[1] / ".github/workflows/smoke.yml").read_text())
JOBS = WORKFLOW["jobs"]
SHA = "a" * 40
DEPLOYMENT = "https://fixture-deployment.vercel.app"
PIN = f"chrisrogers37/crog-gg@{SHA} {DEPLOYMENT}"


def sitemap(*paths):
    locations = "".join(f"<url><loc>https://canonical.example{path}</loc></url>" for path in paths)
    return f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{locations}</urlset>'


CATALOGUE = {
    "index.yaml": 'projects: ["file.yaml", "second.yaml"]',
    "file.yaml": 'id: "project-id"',
    "second.yaml": 'id: "second-id"',
}
CATALOGUE_JSON = json.dumps(CATALOGUE)
HEALTH_CHECKS = {
    "openai_key": True,
    "redis_configured": True,
    "redis_ping": False,
    "github_token": False,
    "github_quota": True,
    "github_site_budget": True,
}


DEPLOYED_ASSETS = {
    "/": ["200", "text/html", "<h1>Home</h1>"],
    "/content/projects/index.yaml": ["200", "text/yaml", 'projects: ["file.yaml"]'],
    "/content/projects/file.yaml": ["200", "text/yaml", 'id: "project-id"'],
    "/content/projects/catalogue.json": ["200", "application/json", CATALOGUE_JSON],
    "/content/projects/catalogue.json.sha256.txt": [
        "200",
        "text/plain",
        hashlib.sha256(CATALOGUE_JSON.encode()).hexdigest() + "\n",
    ],
    "/content/bio.yaml": ["200", "text/yaml", "biography: example"],
    "/sitemap.xml": ["200", "application/xml", sitemap("/", "/projects", "/projects/project-id")],
    "/projects/project-id": ["200", "text/html", "<h1>Project</h1>"],
    "/api/health": ["503", "application/json", json.dumps({"ok": False, "checks": HEALTH_CHECKS})],
}


@pytest.fixture
def run_step(tmp_path):
    fake_curl = tmp_path / "curl"
    fake_curl.write_text(f"#!{sys.executable}\n" + dedent(r"""
            import json
            import os
            import sys
            from pathlib import Path

            args = sys.argv[1:]
            url, = [arg for arg in args if arg.startswith("https://")]
            with Path(os.environ["CURL_LOG"]).open("a") as log:
                log.write(url + " " + " ".join(args) + "\n")

            if url.startswith("https://api.github.com/"):
                print(os.environ["BRANCH_REPLY"])
                print(os.environ["BRANCH_CODE"], end="")
                sys.exit(int(os.environ["CURL_EXIT"]))

            if not url.startswith(os.environ["BASE"] + "/"):
                sys.exit("unexpected request outside the selected deployment")
            path = url[len(os.environ["BASE"]):]
            responses = json.loads(os.environ["RESPONSES"])
            status, content_type, body = responses.get(path, ["404", "text/html", "<h1>Not found</h1>"])
            if status == "000":
                sys.exit(7)
            if "-f" in args and int(status) >= 400:
                sys.exit(22)
            if "-I" in args:
                body = "HTTP/2 " + status + "\nContent-Security-Policy: default-src 'self'\n"
            if "-o" in args:
                Path(args[args.index("-o") + 1]).write_text(body)
            else:
                print(body, end="")
            if "-w" in args:
                template = args[args.index("-w") + 1].replace(r"\n", "\n")
                print(template.replace("%{http_code}", status).replace("%{content_type}", content_type), end="")
            """).lstrip())
    fake_curl.chmod(0o755)

    def run(job="eligibility", **overrides):
        output = tmp_path / "output"
        summary = tmp_path / "summary"
        curl_log = tmp_path / "curl-log"
        env = {
            **os.environ,
            "PATH": os.pathsep.join([str(tmp_path), str(Path(sys.executable).parent), os.environ["PATH"]]),
            "GITHUB_OUTPUT": str(output),
            "GITHUB_STEP_SUMMARY": str(summary),
            "ENVIRONMENT": "Preview",
            "REPOSITORY": "chrisrogers37/crog-gg",
            "SHA": SHA,
            "SMOKE_PROTECTED_TARGET": PIN,
            "GH_TOKEN": "fixture-github-credential",
            "DEPLOYMENT_URL": DEPLOYMENT + "/",
            "SITE_URL": "",
            "TRY_BYPASS": "true" if job == "smoke" else "false",
            "BRANCH_REPLY": json.dumps([{"name": "example-branch", "commit": {"sha": SHA}}]),
            "BRANCH_CODE": "200",
            "CURL_EXIT": "0",
            "CURL_LOG": str(curl_log),
            "RESPONSES": json.dumps(DEPLOYED_ASSETS),
            "BASE": DEPLOYMENT,
            "BYPASS": "fixture-bypass-credential",
            **overrides,
        }
        verify, action = JOBS[job]["steps"]
        bypass = env.pop("BYPASS")
        if env["TRY_BYPASS"] == "true":
            subprocess.run(["bash", "-e", "-c", verify["run"]], env=env, cwd=tmp_path, check=True)
        evidence = output.read_text().splitlines() if output.exists() else []
        env["VERIFIED"] = dict(line.split("=", 1) for line in evidence).get("verified", "")
        output.write_text("")
        if job == "smoke":
            env["BYPASS"] = bypass if env["TRY_BYPASS"] == "true" and env["VERIFIED"] else ""
        result = subprocess.run(["bash", "-e", "-c", action["run"]], env=env, cwd=tmp_path, capture_output=True, text=True)
        values = dict(line.split("=", 1) for line in output.read_text().splitlines()) if output.exists() else {}
        return (
            result,
            values,
            summary.read_text() if summary.exists() else "",
            curl_log.read_text() if curl_log.exists() else "",
        )

    return run


def test_missing_preview_bypass_skips_without_contacting_any_host(run_step):
    result, output, summary, requests = run_step()
    assert result.returncode == 0
    assert output == {"run_smoke": "false", "use_bypass": "false"}
    assert "no deployment checks ran" in summary
    assert "No automation bypass secret" in summary
    assert requests == ""


def test_own_branch_head_is_eligible_for_protected_deployment(run_step):
    result, output, summary, requests = run_step(TRY_BYPASS="true")
    assert result.returncode == 0
    assert output == {"run_smoke": "true", "use_bypass": "true", "base": DEPLOYMENT}
    assert "separate Smoke job" in summary
    assert "branches-where-head" in requests
    assert "fixture-bypass-credential" not in requests + result.stdout + summary


@pytest.mark.parametrize(
    "lookup",
    [
        {"BRANCH_REPLY": "[]"},  # Fork, or a branch that moved to another commit.
        {"BRANCH_REPLY": '{"message":"unavailable"}', "BRANCH_CODE": "503"},
        {"BRANCH_REPLY": '{"name":"branch"}'},
        {"BRANCH_REPLY": '[{"name":"branch","commit":{"sha":"different"}}]'},
        {"BRANCH_REPLY": '[{"name":"branch"},'},
        {"CURL_EXIT": "7"},  # Transport failure even if the body looks usable.
        {"BRANCH_REPLY": "", "BRANCH_CODE": "000", "CURL_EXIT": "7"},
    ],
)
def test_unverified_branch_never_becomes_eligible(run_step, lookup):
    result, output, summary, requests = run_step(TRY_BYPASS="true", **lookup)
    assert result.returncode == 0
    assert output == {"run_smoke": "false", "use_bypass": "false"}
    assert "no deployment checks ran" in summary
    assert "could not be verified" in summary
    assert "fixture-bypass-credential" not in requests + result.stdout + summary


@pytest.mark.parametrize(
    "override",
    [
        {"SMOKE_PROTECTED_TARGET": ""},
        {"SMOKE_PROTECTED_TARGET": PIN.replace(SHA, "b" * 40)},
        {"REPOSITORY": "example/fork"},
        {"DEPLOYMENT_URL": "https://other-project.vercel.app"},
        {"DEPLOYMENT_URL": DEPLOYMENT + ".example"},
        {"DEPLOYMENT_URL": DEPLOYMENT + "/path"},
        {"DEPLOYMENT_URL": DEPLOYMENT + "?preview=1"},
        {"DEPLOYMENT_URL": DEPLOYMENT + "\nuse_bypass=true"},
    ],
)
def test_unpinned_target_skips_before_network_or_bypass(run_step, override):
    result, output, summary, requests = run_step(TRY_BYPASS="true", **override)
    assert result.returncode == 0
    assert output == {"run_smoke": "false", "use_bypass": "false"}
    assert "SMOKE_PROTECTED_TARGET" in summary
    assert requests == ""


@pytest.mark.parametrize(
    "url",
    ["http://fixture.vercel.app", "https://fixture.example", "https://fixture.vercel.app:443",
     "https://fixture.vercel.app@other.vercel.app", DEPLOYMENT + "#ignored", DEPLOYMENT + "/unsafe"],
)
def test_invalid_origin_cannot_be_authorized_even_by_matching_pin(run_step, url):
    result, output, _, requests = run_step(
        TRY_BYPASS="true", DEPLOYMENT_URL=url, SMOKE_PROTECTED_TARGET=PIN.replace(DEPLOYMENT, url)
    )
    assert result.returncode == 0
    assert output == {"run_smoke": "false", "use_bypass": "false"}
    assert requests == ""


@pytest.mark.parametrize("bypass", ["true", "false"])
def test_public_production_fallback_never_uses_bypass(run_step, bypass):
    result, output, _, _ = run_step(
        ENVIRONMENT="Production", SITE_URL="https://public.example/", TRY_BYPASS=bypass, BRANCH_REPLY="[]"
    )
    assert result.returncode == 0
    assert output == {"run_smoke": "true", "use_bypass": "false", "base": "https://public.example"}


def test_public_production_uses_no_credentials_even_with_a_stale_pin(run_step):
    result, output, _, requests = run_step(
        ENVIRONMENT="Production", SITE_URL="https://public.example", TRY_BYPASS="true", SMOKE_PROTECTED_TARGET=""
    )
    assert result.returncode == 0
    assert output == {"run_smoke": "true", "use_bypass": "false", "base": "https://public.example"}
    assert requests == ""


def test_production_smoke_contacts_only_public_origin_without_credentials(run_step):
    healthy = {"ok": True, "checks": HEALTH_CHECKS | {"redis_ping": True}}
    assets = DEPLOYED_ASSETS | {"/api/health": ["200", "application/json", json.dumps(healthy)]}
    result, _, _, requests = run_step(
        job="smoke", ENVIRONMENT="Production", TRY_BYPASS="false",
        BASE="https://public.example", RESPONSES=json.dumps(assets)
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "fixture-bypass-credential" not in requests
    assert "fixture-github-credential" not in requests
    assert all(line.startswith("https://public.example/") for line in requests.splitlines())


def test_owner_production_without_a_safe_target_fails(run_step):
    result, output, summary, _ = run_step(ENVIRONMENT="Production")
    assert result.returncode == 1
    assert output["run_smoke"] == "false"
    assert "Production can't be checked" in summary


def test_a_forks_production_can_skip_when_not_configured(run_step):
    result, output, summary, _ = run_step(ENVIRONMENT="Production", REPOSITORY="example/fork")
    assert result.returncode == 0
    assert output["run_smoke"] == "false"
    assert "no deployment checks ran" in summary


def test_smoke_rechecks_branch_head_before_sending_a_header(run_step):
    result, _, summary, requests = run_step(job="smoke", BRANCH_REPLY="[]")
    assert result.returncode == 1
    assert "branch-head verification failed" in summary
    assert "branches-where-head" in requests
    assert DEPLOYMENT not in requests
    assert "fixture-bypass-credential" not in requests + result.stdout + summary


@pytest.mark.parametrize(
    "change",
    [
        {"BASE": "https://other.vercel.app"},
        {"DEPLOYMENT_URL": "https://other.vercel.app"},
        {"SMOKE_PROTECTED_TARGET": ""},
        {"SHA": "b" * 40},
        {"BYPASS": ""},
    ],
)
def test_smoke_revalidates_the_exact_target_at_send_time(run_step, change):
    result, _, summary, requests = run_step(job="smoke", **change)
    assert result.returncode == 1
    assert "verification failed" in summary
    assert all(line.startswith("https://api.github.com/") for line in requests.splitlines())
    assert "fixture-bypass-credential" not in requests + result.stdout + summary


def test_only_the_conditional_smoke_job_receives_the_bypass_secret():
    assert WORKFLOW["permissions"] == {"contents": "read"}
    assert "BYPASS" not in JOBS["eligibility"]["env"]
    assert JOBS["smoke"]["needs"] == "eligibility"
    assert JOBS["smoke"]["if"] == "needs.eligibility.outputs.run_smoke == 'true'"
    assert JOBS["smoke"]["env"]["TRY_BYPASS"] == "${{ needs.eligibility.outputs.use_bypass }}"
    verify, smoke = JOBS["smoke"]["steps"]
    assert verify == JOBS["eligibility"]["steps"][0]
    assert verify["if"] == "env.TRY_BYPASS == 'true'"
    assert verify["env"]["SMOKE_PROTECTED_TARGET"] == "${{ vars.SMOKE_PROTECTED_TARGET }}"
    assert "BYPASS" not in verify["env"] and "BYPASS" not in JOBS["smoke"]["env"]
    assert smoke["env"]["BYPASS"] == (
        "${{ needs.eligibility.outputs.use_bypass == 'true' && steps.verify.outputs.verified != '' "
        "&& secrets.VERCEL_AUTOMATION_BYPASS_SECRET || '' }}"
    )


def assert_protected_requests_stay_on_deployment(requests):
    protected = [request for request in requests.splitlines() if "fixture-bypass-credential" in request]
    assert protected
    assert all(request.split()[0].startswith(DEPLOYMENT + "/") for request in protected)


@pytest.mark.parametrize(
    "index, record, slug",
    [
        ('projects: ["file.yaml"]', 'id: "project-id"', "project-id"),
        ("projects:\n  - file.yaml", "id: on", "on"),
    ],
)
def test_smoke_uses_the_sitemap_path_on_the_verified_host(run_step, index, record, slug):
    path = f"/projects/{slug}"
    assets = {
        **DEPLOYED_ASSETS,
        "/content/projects/index.yaml": ["200", "text/yaml", index],
        "/content/projects/file.yaml": ["200", "text/yaml", record],
        "/sitemap.xml": ["200", "application/xml", sitemap("/", "/projects", path)],
        path: ["200", "text/html", "<h1>Project</h1>"],
    }
    result, _, _, requests = run_step(job="smoke", RESPONSES=json.dumps(assets))
    assert result.returncode == 0, result.stdout + result.stderr
    assert "ok    /content/projects/catalogue.json matches the build's validated catalogue" in result.stdout
    assert f"ok    a project deep link ({path}) returns 200" in result.stdout
    assert f"{DEPLOYMENT}{path}\n" in requests
    assert "/content/projects/file.yaml" not in requests
    assert "canonical.example" not in requests
    assert_protected_requests_stay_on_deployment(requests)


@pytest.mark.parametrize(
    "path, response, failure",
    [
        ("/sitemap.xml", ["200", "application/xml", ""], "no valid project detail path"),
        ("/sitemap.xml", ["200", "application/xml", sitemap("/", "/projects")], "no valid project detail path"),
        ("/sitemap.xml", ["200", "application/xml", "<broken"], "no valid project detail path"),
        ("/sitemap.xml", ["200", "application/xml", "<urlset/>"], "no valid project detail path"),
        (
            "/sitemap.xml",
            ["200", "application/xml", sitemap("/projects/nested/id", "/projects/id?query", "/projects/id#fragment")],
            "no valid project detail path",
        ),
        ("/sitemap.xml", ["503", "text/plain", ""], "/sitemap.xml could not be downloaded"),
        ("/sitemap.xml", ["000", "", ""], "/sitemap.xml could not be downloaded"),
        ("/content/projects/index.yaml", ["404", "text/plain", ""], "/content/projects/index.yaml returns 200"),
        ("/content/projects/index.yaml", ["200", "text/html", ""], "/content/projects/index.yaml is served as HTML"),
        ("/content/projects/index.yaml", ["200", "", ""], "/content/projects/index.yaml has no content type"),
        ("/content/projects/catalogue.json", ["404", "text/plain", ""], "/content/projects/catalogue.json returns 200"),
        (
            "/content/projects/catalogue.json",
            ["200", "application/json", '{"index.yaml":'],
            "/content/projects/catalogue.json does not match the build's validated catalogue",
        ),
        (
            "/content/projects/catalogue.json",
            ["200", "application/json", "{}"],
            "/content/projects/catalogue.json does not match the build's validated catalogue",
        ),
        (
            "/content/projects/catalogue.json",
            ["200", "application/json", '{"index.yaml": "projects: []"}'],
            "/content/projects/catalogue.json does not match the build's validated catalogue",
        ),
        (
            "/content/projects/catalogue.json",
            [
                "200",
                "application/json",
                json.dumps({key: value for key, value in CATALOGUE.items() if key != "second.yaml"}),
            ],
            "/content/projects/catalogue.json does not match the build's validated catalogue",
        ),
        (
            "/content/projects/catalogue.json",
            ["200", "application/json", json.dumps(CATALOGUE | {"second.yaml": "title: ["})],
            "/content/projects/catalogue.json does not match the build's validated catalogue",
        ),
        (
            "/content/projects/catalogue.json.sha256.txt",
            ["404", "text/plain", ""],
            "/content/projects/catalogue.json.sha256.txt returns 200",
        ),
        ("/projects/project-id", ["404", "text/html", ""], "a project deep link (/projects/project-id) returns 200"),
    ],
)
def test_smoke_reports_errors_and_keeps_checking(run_step, path, response, failure):
    result, _, _, requests = run_step(job="smoke", RESPONSES=json.dumps({**DEPLOYED_ASSETS, path: response}))
    assert result.returncode == 1, result.stdout + result.stderr
    assert f"FAIL  {failure}" in result.stdout
    assert "ok    /content/bio.yaml returns 200" in result.stdout
    assert "ok    an unknown path returns 404" in result.stdout
    assert "ok    /api/health answers with its health contract (503)" in result.stdout
    if path in {"/content/projects/index.yaml", "/content/projects/catalogue.json"}:
        assert "ok    a project deep link (/projects/project-id) returns 200" in result.stdout
    assert_protected_requests_stay_on_deployment(requests)


@pytest.mark.parametrize(
    ("status", "environment", "ok", "override", "valid"),
    [
        ("200", "Production", True, {"redis_ping": True}, True),
        ("200", "Preview", True, {"redis_ping": True, "github_site_budget": None}, True),
        ("200", "Production", True, {"redis_ping": True, "github_site_budget": False}, False),
        ("200", "Production", True, {"redis_ping": True, "github_site_budget": 0}, False),
        ("200", "Production", True, {"redis_ping": True, "github_site_budget": "unknown"}, False),
        ("200", "Production", True, {"redis_ping": True, "github_local_availability": True}, False),
        ("200", "Production", True, {"redis_ping": True, "github_token": True, "github_quota": False}, False),
        ("200", "Production", True, {"redis_ping": True, "github_token": True, "github_quota": None}, False),
        ("200", "Preview", True, {"github_token": True, "github_quota": None, "github_site_budget": None}, True),
        ("200", "Preview", True, {"redis_configured": False, "redis_ping": True}, False),
        ("200", "Preview", True, {"redis_ping": True, "github_quota": False}, True),
        ("503", "Preview", False, {"redis_ping": True, "github_site_budget": False}, True),
        ("503", "Preview", False, {"github_site_budget": "empty"}, False),
        ("503", "Preview", False, {"redis_ping": True}, False),
        ("503", "Preview", False, {}, True),
        ("503", "Production", False, {}, False),
        ("503", "Preview", True, {}, False),
        ("200", "Preview", False, {}, False),
        ("404", "Preview", True, {}, False),
        ("200", "Production", 1, {}, False),
        ("200", "Production", True, {"redis_ping": 1}, False),
        ("200", "Production", True, {"unexpected": float("nan")}, False),
        ("503", "Preview", False, {"github_quota": "empty"}, False),
        ("503", "Preview", False, None, False),
    ],
)
def test_health_contract(run_step, status, environment, ok, override, valid):
    body = (
        json.dumps({"ok": ok, "checks": HEALTH_CHECKS | override})
        if override is not None
        else '<html>Unavailable: "checks"</html>'
    )
    assets = {**DEPLOYED_ASSETS, "/api/health": [status, "application/json", body]}
    result, _, _, _ = run_step(job="smoke", ENVIRONMENT=environment, RESPONSES=json.dumps(assets))
    assert (result.returncode == 0) is valid, result.stdout + result.stderr

@pytest.mark.parametrize("missing", HEALTH_CHECKS)
def test_green_health_requires_every_check(run_step, missing):
    checks = HEALTH_CHECKS | {"redis_ping": True}
    del checks[missing]
    response = ["200", "application/json", json.dumps({"ok": True, "checks": checks})]
    assets = {**DEPLOYED_ASSETS, "/api/health": response}
    result, _, _, _ = run_step(job="smoke", ENVIRONMENT="Production", RESPONSES=json.dumps(assets))
    assert result.returncode == 1
    assert "FAIL  /api/health failed its health contract" in result.stdout
