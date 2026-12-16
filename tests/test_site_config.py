"""site_config: the API's reading of site.yaml (#189).

The tests run on site.example (conftest.py sets SITE_DIR), and break copies of
its site.yaml. The owner's own site/site.yaml is only loaded, never read for
its values, since the function ships with it and a fork's edits to it must
not turn these red (#191).
"""

import glob
import json
from pathlib import Path

import pytest

from api._lib import site_config
from api._lib.site_config import REPO_ROOT, SiteConfigError, _linked_repos, _project_files, load

OWNER_SITE = REPO_ROOT / "site" / "site.yaml"
FIXTURE = REPO_ROOT / "site.example" / "site.yaml"


def _with(tmp_path: Path, old: str, new: str) -> Path:
    """site.example's site.yaml with one edit, as a file to load."""
    text = FIXTURE.read_text(encoding="utf-8")
    assert old in text, f"{old!r} isn't in {FIXTURE}"
    path = tmp_path / "site.yaml"
    path.write_text(text.replace(old, new, 1), encoding="utf-8")
    _site_with_projects(tmp_path, {"index.yaml": "projects: []\n"})
    return path


def test_the_shipped_site_yaml_loads():
    config = load(OWNER_SITE)
    assert config.site_url in config.cors_origins
    assert config.allows(config.github_owner)
    assert config.button_label and config.name_variants


def test_the_tests_site_is_the_fixture():
    assert site_config.PATH.parent.name == "site.example"
    assert site_config.CONFIG.github_owner == "octocat"


def test_the_function_ships_with_the_files_it_reads():
    # Vercel bundles what the function imports; data files only through
    # includeFiles. Without site.yaml every /api route fails at import, and
    # without the index or one of its listed projects the import also fails.
    # glob's recursive ** matches zero folders too, as Vercel's does.
    vercel = json.loads((REPO_ROOT / "vercel.json").read_text(encoding="utf-8"))
    pattern = vercel["functions"]["api/index.py"]["includeFiles"]
    shipped = set(glob.glob(pattern, root_dir=REPO_ROOT, recursive=True))
    folder = REPO_ROOT / "site" / "public" / "content" / "projects"
    projects = {(folder / file).relative_to(REPO_ROOT).as_posix() for file in ["index.yaml", *_project_files(folder)]}
    assert "site/site.yaml" in shipped
    assert projects <= shipped


def test_a_missing_file_says_where_vercel_needs_it(tmp_path):
    with pytest.raises(SiteConfigError, match="includeFiles"):
        load(tmp_path / "nowhere.yaml")


def test_a_missing_key_is_named(tmp_path):
    path = _with(tmp_path, "    button: ASK AGAIN\n", "")
    with pytest.raises(SiteConfigError, match=r"regenerate\.labels\.button is missing"):
        load(path)


def test_the_name_rule_needs_a_name(tmp_path):
    path = _with(tmp_path, "    name_variants:\n      - Ada\n", "    name_variants: []\n")
    with pytest.raises(SiteConfigError, match=r"name_variants must name at least one"):
        load(path)


def test_pronouns_are_ones_the_prompt_can_write(tmp_path):
    path = _with(tmp_path, "    pronouns: they\n", "    pronouns: xe\n")
    with pytest.raises(SiteConfigError, match=r"pronouns must be one of he, she, they"):
        load(path)


def test_pronouns_default_to_they(tmp_path):
    path = _with(tmp_path, "    pronouns: they\n", "")
    assert load(path).pronouns["subj"] == "they"


def test_the_owner_must_be_a_github_name(tmp_path):
    for name in ("not/a name", "josé", "x" * 40):
        path = _with(tmp_path, "  username: octocat\n", f"  username: {name}\n")
        with pytest.raises(SiteConfigError, match=r"github\.username must be a GitHub username"):
            load(path)


def test_the_allowed_owners_are_the_username_and_the_extras_lower_cased(tmp_path):
    path = _with(
        tmp_path,
        "  username: octocat\n",
        "  username: OctoCat\n  allowed_owners: [Some-Org]\n",
    )
    config = load(path)
    assert config.github_owner == "OctoCat"
    assert config.allowed_owners == frozenset({"octocat", "some-org"})
    assert config.allows("SOME-ORG") and not config.allows("someone-else")


def test_an_extra_owner_must_be_a_github_name_too(tmp_path):
    path = _with(
        tmp_path,
        "  username: octocat\n",
        "  username: octocat\n  allowed_owners: [not/a name]\n",
    )
    with pytest.raises(SiteConfigError, match=r"github\.allowed_owners\.0 must be a GitHub username"):
        load(path)


def test_style_rules_are_optional(tmp_path):
    path = _with(tmp_path, "  style_rules:\n    - Keep every sentence short.\n", "")
    assert load(path).style_rules == ()


def test_on_and_off_are_text_as_the_frontend_reads_them(tmp_path):
    # PyYAML's default (YAML 1.1) reads on, off, yes and no as booleans;
    # js-yaml, which builds the page, reads them as text (#189).
    path = _with(tmp_path, "    button: ASK AGAIN\n", "    button: off\n")
    assert load(path).button_label == "off"


def test_true_is_still_a_boolean(tmp_path):
    path = _with(tmp_path, "    button: ASK AGAIN\n", "    button: true\n")
    with pytest.raises(SiteConfigError, match=r"regenerate\.labels\.button must be text"):
        load(path)


def test_features_default_to_auto():
    config = load(FIXTURE)
    assert (config.regenerate_mode, config.github_mode) == ("auto", "auto")


def test_a_feature_mode_must_be_one_the_api_knows(tmp_path):
    path = _with(tmp_path, "\nregenerate:\n", "\nfeatures:\n  github: sometimes\nregenerate:\n")
    with pytest.raises(SiteConfigError, match=r"features\.github must be one of auto, on, off"):
        load(path)


def test_off_and_on_set_a_feature_as_written(tmp_path):
    # Unquoted, as a fork writes them: PyYAML's YAML 1.1 default read off as
    # False, which counted as unset, so regeneration stayed on.
    path = _with(tmp_path, "\nregenerate:\n", "\nfeatures:\n  regenerate: off\n  github: on\nregenerate:\n")
    config = load(path)
    assert (config.regenerate_mode, config.github_mode) == ("off", "on")


def test_a_mode_of_false_is_a_mistake_not_auto(tmp_path):
    # schema.ts rejects it too: "off" is the word (#243's review).
    path = _with(tmp_path, "\nregenerate:\n", "\nfeatures:\n  regenerate: false\nregenerate:\n")
    with pytest.raises(SiteConfigError, match=r"features\.regenerate must be one of auto, on, off"):
        load(path)


# --- the repos the project files link -----------------------------------------


def _site_with_projects(tmp_path: Path, files: dict[str, str]) -> Path:
    """A site folder whose project files are ``files``, by file name."""
    folder = tmp_path / "public" / "content" / "projects"
    folder.mkdir(parents=True, exist_ok=True)
    for name, text in files.items():
        (folder / name).write_text(text, encoding="utf-8")
    return tmp_path


LINK_CASES = json.loads((Path(__file__).parent / "fixtures" / "project-links.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("entry", LINK_CASES, ids=[entry["case"] for entry in LINK_CASES])
def test_the_linked_repos_are_read_as_the_project_page_reads_them(tmp_path, entry):
    site = _site_with_projects(
        tmp_path,
        {"index.yaml": "projects: [project.yaml]\n", "project.yaml": "{}\n" if not entry["yaml"] else entry["yaml"]},
    )
    repo = entry["repo"]
    expected = frozenset({(repo["owner"], repo["name"])}) if repo else frozenset()
    assert _linked_repos(site, frozenset({"octocat"})) == expected


def test_a_link_to_an_owner_the_site_doesnt_allow_is_left_out(tmp_path):
    site = _site_with_projects(
        tmp_path,
        {"index.yaml": "projects: [project.yaml]\n", "project.yaml": "github: https://github.com/someone-else/repo\n"},
    )
    assert _linked_repos(site, frozenset({"octocat"})) == frozenset()


@pytest.mark.parametrize(
    "link",
    ["https://github.com/octocat/café", "|\n  https://github.com/octocat/name\n"],
    ids=["non-ascii-name", "trailing-newline"],
)
def test_a_link_the_pages_pattern_doesnt_match_links_no_repo(tmp_path, link):
    # In JavaScript, \w is ASCII and $ matches only at the very end.
    site = _site_with_projects(
        tmp_path, {"index.yaml": "projects: [project.yaml]\n", "project.yaml": f"github: {link}\n"}
    )
    assert _linked_repos(site, frozenset({"octocat"})) == frozenset()


def test_unlisted_drafts_do_not_supply_links_or_break_the_site_until_listed(tmp_path):
    path = _with(tmp_path, "    button: ASK AGAIN\n", "    button: ASK ONCE MORE\n")
    _site_with_projects(
        tmp_path,
        {"draft.yaml": "title: [unfinished\n", "hidden.yaml": "github: https://github.com/octocat/hidden\n"},
    )
    assert not load(path).served_repos

    _site_with_projects(tmp_path, {"index.yaml": "projects: [draft.yaml]\n"})
    with pytest.raises(SiteConfigError, match=r"draft\.yaml"):
        load(path)


@pytest.mark.parametrize(
    "index, error",
    [
        (None, "index.yaml"),
        ("projects: [unfinished\n", "index.yaml"),
        ("[]", "expected a mapping"),
        ("projects: project.yaml", "projects must be a list"),
        ("projects: [../draft.yaml]", r"projects\.0 must name a project file"),
        ("projects: [index.yaml]", r"projects\.0 must name a project file"),
        ("projects: [one.yaml, one.yaml]", "lists one.yaml twice"),
        ("projects: []\nfeatured: draft.yaml", "features draft.yaml"),
        ("projects: []\nunknown: true", "unknown is an unknown key"),
        ("projects: [missing.yaml]", "missing.yaml"),
    ],
)
def test_invalid_index_or_missing_listed_file_is_named(tmp_path, index, error):
    site = _site_with_projects(tmp_path, {"index.yaml": index} if index is not None else {})
    with pytest.raises(SiteConfigError, match=error):
        _linked_repos(site, frozenset({"octocat"}))


@pytest.mark.parametrize(
    "source, error",
    [("[]", "expected a mapping"), ("github: [link]", "github must be text"), ("url: true", "url must be text")],
)
def test_invalid_values_in_a_listed_file_are_named(tmp_path, source, error):
    site = _site_with_projects(tmp_path, {"index.yaml": "projects: [project.yaml]", "project.yaml": source})
    with pytest.raises(SiteConfigError, match=rf"project\.yaml: {error}"):
        _linked_repos(site, frozenset({"octocat"}))


def test_load_reads_the_project_files_beside_site_yaml(tmp_path):
    (tmp_path / "site.yaml").write_text(FIXTURE.read_text(encoding="utf-8"), encoding="utf-8")
    _site_with_projects(
        tmp_path,
        {"index.yaml": "projects: [project.yaml]", "project.yaml": "github: https://github.com/octocat/hello-world"},
    )
    assert load(tmp_path / "site.yaml").served_repos == frozenset({("octocat", "hello-world")})
