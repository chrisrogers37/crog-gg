"""Exercise the real workflow shell with mocked GitHub and deployment responses.

No deployment is contacted and the fixture credentials are invented.
"""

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


def sitemap(*paths):
    locations = "".join(f"<url><loc>https://canonical.example{path}</loc></url>" for path in paths)
    return f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{locations}</urlset>'


DEPLOYED_ASSETS = {
    "/": ["200", "text/html", "<h1>Home</h1>"],
    "/content/projects/index.yaml": ["200", "text/yaml", 'projects: ["file.yaml"]'],
    "/content/projects/file.yaml": ["200", "text/yaml", 'id: "project-id"'],
    "/content/projects/catalogue.json": [
        "200",
        "application/json",
        json.dumps({"index.yaml": 'projects: ["file.yaml"]', "file.yaml": 'id: "project-id"'}),
    ],
    "/content/bio.yaml": ["200", "text/yaml", "biography: example"],
    "/sitemap.xml": ["200", "application/xml", sitemap("/", "/projects", "/projects/project-id")],
    "/projects/project-id": ["200", "text/html", "<h1>Project</h1>"],
    "/api/health": ["503", "application/json", '{"checks": {}}'],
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
            "SHA": "example-commit",
            "GH_TOKEN": "fixture-github-credential",
            "DEPLOYMENT_URL": "https://deployment.example/",
            "SITE_URL": "",
            "HAS_BYPASS": "false",
            "BRANCH_REPLY": '[{"name":"example-branch"}]',
            "BRANCH_CODE": "200",
            "CURL_EXIT": "0",
            "CURL_LOG": str(curl_log),
            "RESPONSES": json.dumps(DEPLOYED_ASSETS),
            "BASE": "https://deployment.example",
            "BYPASS": "fixture-bypass-credential",
            **overrides,
        }
        script = JOBS[job]["steps"][0]["run"]
        result = subprocess.run(["bash", "-e", "-c", script], env=env, cwd=tmp_path, capture_output=True, text=True)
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
    result, output, summary, requests = run_step(HAS_BYPASS="true")
    assert result.returncode == 0
    assert output == {"run_smoke": "true", "use_bypass": "true", "base": "https://deployment.example"}
    assert "separate Smoke job" in summary
    assert "branches-where-head" in requests
    assert "fixture-bypass-credential" not in requests + result.stdout + summary


@pytest.mark.parametrize(
    "lookup",
    [
        {"BRANCH_REPLY": "[]"},  # Fork, or a branch that moved to another commit.
        {"BRANCH_REPLY": '{"message":"unavailable"}', "BRANCH_CODE": "503"},
        {"BRANCH_REPLY": "", "BRANCH_CODE": "000", "CURL_EXIT": "7"},
    ],
)
def test_unverified_branch_never_becomes_eligible(run_step, lookup):
    result, output, summary, requests = run_step(HAS_BYPASS="true", **lookup)
    assert result.returncode == 0
    assert output == {"run_smoke": "false", "use_bypass": "false"}
    assert "no deployment checks ran" in summary
    assert "could not be verified" in summary
    assert "fixture-bypass-credential" not in requests + result.stdout + summary


@pytest.mark.parametrize("bypass", ["true", "false"])
def test_public_production_fallback_never_uses_bypass(run_step, bypass):
    result, output, _, _ = run_step(
        ENVIRONMENT="Production", SITE_URL="https://public.example/", HAS_BYPASS=bypass, BRANCH_REPLY="[]"
    )
    assert result.returncode == 0
    assert output == {"run_smoke": "true", "use_bypass": "false", "base": "https://public.example"}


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
    assert "https://deployment.example" not in requests
    assert "fixture-bypass-credential" not in requests + result.stdout + summary


def test_only_the_conditional_smoke_job_receives_the_bypass_secret():
    assert WORKFLOW["permissions"] == {"contents": "read"}
    assert "BYPASS" not in JOBS["eligibility"]["env"]
    assert JOBS["smoke"]["needs"] == "eligibility"
    assert JOBS["smoke"]["if"] == "needs.eligibility.outputs.run_smoke == 'true'"
    assert JOBS["smoke"]["env"]["BYPASS"] == (
        "${{ needs.eligibility.outputs.use_bypass == 'true' && secrets.VERCEL_AUTOMATION_BYPASS_SECRET || '' }}"
    )


def assert_protected_requests_stay_on_deployment(requests):
    protected = [request for request in requests.splitlines() if "fixture-bypass-credential" in request]
    assert protected
    assert all(request.split()[0].startswith("https://deployment.example/") for request in protected)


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
    assert "ok    /content/projects/catalogue.json contains an index and project text" in result.stdout
    assert f"ok    a project deep link ({path}) returns 200" in result.stdout
    assert f"https://deployment.example{path}\n" in requests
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
            "/content/projects/catalogue.json is missing a usable catalogue",
        ),
        (
            "/content/projects/catalogue.json",
            ["200", "application/json", "{}"],
            "/content/projects/catalogue.json is missing a usable catalogue",
        ),
        (
            "/content/projects/catalogue.json",
            ["200", "application/json", '{"index.yaml": "projects: []"}'],
            "/content/projects/catalogue.json is missing a usable catalogue",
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
    assert "ok    /api/health answers JSON (503)" in result.stdout
    if path in {"/content/projects/index.yaml", "/content/projects/catalogue.json"}:
        assert "ok    a project deep link (/projects/project-id) returns 200" in result.stdout
    assert_protected_requests_stay_on_deployment(requests)
