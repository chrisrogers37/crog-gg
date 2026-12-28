# crog.gg (formerly Choose Your Own Chris)

[![CI](https://github.com/chrisrogers37/crog-gg/actions/workflows/ci.yml/badge.svg)](https://github.com/chrisrogers37/crog-gg/actions/workflows/ci.yml)

crog.gg is Chris Rogers's site:
- **`/` is his page**: who he is, a career timeline, his projects, his music and how to reach him, in one column. Its About section can be rewritten on demand by an AI model, as lore in a different register each time.
- **`/projects`** lists the projects, with [Claudfather](https://github.com/Claudfather), an ecosystem of tools for AI teams, workflows and knowledge, featured. Its detailed portfolio page explains the family, shows an illustrative workflow and links to [claudfather.ai](https://claudfather.ai) (in private development) and public setup guides. crog.gg remains Chris's personal site.

For how it's built, and what each content file does, see the [documentation index](documentation/README.md). To work on it, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Make it yours

**Use this template** (GitHub's green button) for a repo of your own, then run `npm run site:init` at its root: it swaps this site's content, which isn't yours to publish ([CONTENT-TERMS.md](CONTENT-TERMS.md)), for a fictional one to start from. [FORKING.md](FORKING.md) is the checklist, to a deployed site. A deploy needs no settings: with none, SUMMON NEW LORE is hidden, and the GitHub panels call GitHub without a token.

## Features

### The home page (`/`)

- **One column:** a hero with a photo, then About, Journey (a career timeline whose skill bubbles light up as you scroll), Projects (the GitHub contribution calendar for the last year, then the featured one first), Music (a Spotify embed and links), a photo strip and the contact links. `/about`, where the page lived from #173 until the redesign, redirects here.
- **SUMMON NEW LORE** rewrites the About section (the name at the top, the tagline, the text, and the location in the contact section) with OpenAI's `gpt-5.6-luna` (the `OPENAI_MODEL` environment variable overrides it), told in a randomly picked register each press: a tavern song, a bestiary entry, sworn testimony. The model is told to keep the facts and numbers, and the email and links are put back after every rewrite. **DISPEL ENCHANTMENT** restores the original.
- **Rate limits** on `/api/regenerate`: a 30 s cooldown, plus daily caps of 30 rewrites per visitor and 300 site-wide. A press rewrites one section, so it uses one of each. An IPv6 /64 counts as one visitor. They're backed by Upstash Redis, and the paid endpoint refuses to run without it (see [Troubleshooting](#troubleshooting)).

### Projects (`/projects`)

- The featured project first and larger, set off in the site's accent, then a compact card for each other, and a page per project with live GitHub stats and the repo's full README in an expandable section with a separate GitHub source link, fetched through a same-origin proxy that serves public repos only.
- **Claudfather's page** (`/projects/claudfather`) has typed copy in `frontend/src/content/claudfather.ts`. Its single website destination record owns the preview/live link and qualification; current product details stay with the product site and repositories. Old `/projects/claudlobby` links redirect, preserving query strings and useful fragments.

### Under the hood

- **One origin:** the static frontend and the Flask API (`/api/*`) are served from the same Vercel domain, so there's no CORS in production.
- **One folder for the owner:** `site/site.yaml` holds who the site is, checked at build time, and `site/public/` holds the content and images ([CONTENT.md](documentation/CONTENT.md#sitesiteyaml)).
- **Prerendered heads:** each landing page ships its own title, description and social card, and the build generates the sitemap from the same page list (robots.txt points to it).
- **Light and dark themes:** light by default; the toggle cycles light, dark and system, which follows the OS.
- **Quality gates:** lint, type checks and tests on both halves, run by Husky locally and by [CI](#cicd) on every PR.

## Tech Stack

### Frontend

- React 18
- TypeScript
- Vite
- Tailwind CSS + CSS Variables for theming
- Framer Motion for animations
- Zustand for state, react-router for routing

### Backend

- Flask (`api/index.py`) deployed as a single Vercel Python Function under Fluid Compute
- OpenAI API
- Python 3.12 (`.python-version`). `requirements.in` lists `flask`, `flask-cors`, `openai`, `requests` and `pyyaml` (the API reads `site/site.yaml`, #189); `requirements.txt` is the hash-pinned lock generated from it
- Upstash Redis (via Vercel Marketplace) for rate-limit and cooldown state

## Local Development Setup

Run `npm install` once at the repo root: it installs the git hooks ([CONTRIBUTING](CONTRIBUTING.md#setup)). The frontend has its own install, below.

### Prerequisites

- Node.js 24 for the complete contributor setup, including git hooks. CI reads `.nvmrc` and Vercel reads `engines.node` in the root `package.json`, so bump both together. Avoid 25+, whose built-in localStorage breaks the jsdom unit tests
- Python 3.12 (`.python-version`; CI and Vercel use it)
- (Optional) OpenAI API key, for the AI regeneration (`/api/regenerate`)
- (Optional) GitHub PAT, which raises the rate limit for the repo figures and READMEs
- (Optional) Upstash Redis credentials, which `/api/regenerate` needs (see [Troubleshooting](#troubleshooting))

### Backend Setup

1. From the repo root, create a virtual environment and activate it:

   ```bash
   python3 -m venv .venv
   source .venv/bin/activate  # On Windows: .venv\Scripts\activate
   ```

2. Install dependencies. `requirements-dev.txt` adds pytest, flake8, black and isort to the runtime lock in `requirements.txt`:

   ```bash
   pip install -r requirements-dev.txt
   ```

3. Set env vars. All of them are optional: copy [`.env.example`](.env.example) to `.env` (git-ignored), fill in what you need, then load it with `set -a; source .env; set +a`.

4. Start the Flask dev server from the repo root. It binds to `:5001`, and Vite proxies `/api/*` to it. Run it as a module; `python api/index.py` fails with `ModuleNotFoundError: No module named 'api'`:

   ```bash
   python3 -m api.index
   ```

### Frontend Setup

1. Navigate to the frontend directory:

   ```bash
   cd frontend
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. No frontend `.env` file is needed. The browser always calls same-origin `/api/*`; the dev server proxies those requests to Flask on `:5001` (see `frontend/vite.config.ts`). The old `VITE_API_URL` override is no longer read and can be removed from local or Vercel settings.

4. Start the development server:

   ```bash
   npm run dev
   ```

5. Open your browser and visit `http://localhost:5173`

## Testing

The checks CI runs, and where to run each, are the table in [CONTRIBUTING.md](CONTRIBUTING.md#before-you-open-a-pr). Below are the variants for development.

### Running Unit Tests

```bash
cd frontend

# Run tests in watch mode
npm run test

# Run tests once (CI mode)
npm run test:run

# Type-check the app, the unit tests and e2e (CI runs this too)
npm run typecheck

# Run tests with coverage report
npm run test:coverage
```

### Running the API Tests

`conftest.py` stubs Redis, so pytest needs no secrets. From the repo root, with `requirements-dev.txt` installed:

```bash
python3 -m pytest -q
```

### Running E2E Tests

```bash
cd frontend

# Install Playwright browsers (first time only)
npx playwright install --with-deps chromium webkit

# Run E2E tests
npm run test:e2e

# Run E2E tests with UI
npm run test:e2e:ui

# Run E2E tests in headed mode (visible browser)
npm run test:e2e:headed
```

### CI/CD

GitHub Actions runs CI (`.github/workflows/ci.yml`) on every push to `main` and every pull request into it. It needs no secrets.

1. **Frontend Lint**: ESLint and the type check (`npm run typecheck`).
2. **Frontend Unit Tests**: Vitest, with a coverage report. It fails if coverage drops below the floor in `frontend/vitest.config.ts`.
3. **Frontend E2E Tests** run Playwright in Chromium, with additional WebKit coverage on an iPhone-sized screen for home, projects, project navigation, and the phone spec. WebKit also exercises mobile menu focus containment and demo expansion, including Escape, focus restoration and preservation of typed input.
4. **Frontend Build**: the production build, including the prerendered heads.
5. **API Lint**: flake8, black and isort on `api/`.
6. **API Tests**: pytest.
7. **CI Success**: passes only when all of the above do.

**Post-deploy smoke** (`.github/workflows/smoke.yml`) first runs **Smoke eligibility**. Production can use the public HTTPS origin in the `SITE_URL` Actions variable without credentials. Production in this repository fails eligibility if neither the public nor protected path is available. Other ineligible deployments skip **Smoke** and record the reason in the eligibility summary.

Protected checks require `VERCEL_AUTOMATION_BYPASS_SECRET` and a separate `SMOKE_PROTECTED_TARGET` Actions variable for one deployment. Independently confirm the project, source repository, full lowercase commit SHA and immutable deployment URL in Vercel. The variable format is `owner/repo@<40-character SHA> https://<exact-deployment>.vercel.app`, with one space and no trailing slash. Use the deployment's own hostname, never a moving alias. Rerun the workflow for that deployment after pinning it. Both jobs check the pin and confirm that the SHA still heads a branch here before the final step can send the bypass header. A new deployment requires its own verification.

Smoke checks the deployed projects index and bio assets, compares the served catalogue bytes with the build's SHA-256 digest of the catalogue validated by the shared reader, and opens a project detail from the deployed sitemap. It sends only the detail path to the verified deployment host, even when sitemap URLs name the canonical production host. Health must return the API's JSON response with a healthy 200 in production. Previews can also report a degraded 503 with the same response shape.

**Design audit** (`.github/workflows/design-audit.yml`) runs by hand on a chosen branch, from the Actions tab ("Use workflow from"). It builds that branch's frontend and main's, serves both with the API's answers fixed, and checks every page at 360, 390 and 430 px in both themes for sideways overflow, text under 12 px and axe's color-contrast, target-size, link-name and button-name rules. Its Lighthouse gate runs both builds six times: the branch's median performance must be no more than 2 points below main's, and its median CLS no higher. It compares `/` and a project page at 1440 px in both themes against main using Pixelmatch with a perceptual threshold of 0.1. Set `desktop_unchanged` to fail the run when that comparison detects any differences. Otherwise the report records the comparison. The branch's phone spec also runs against main. At least one case must complete, and when the branch adds cases, at least one must fail a test-body assertion on main. The report lists passes, skips and failures, and the gate fails on timeouts, interruptions, setup failures or missing reports. The device gate requires WebKit's version, four-sided inset readings in portrait and landscape, and all 24 required screenshots across the WebKit and Chromium profiles. A failed browser installation leaves a prerequisite diagnostic in the job summary and artifact. Once the audit starts, completed screenshots and the report are retained in the run's `design-audit` artifact.

GitHub treats a skipped job as successful for branch protection, so it does not block merging. Check the Smoke job's conclusion and summary when reviewing deployment evidence.

There is no manually-triggered deploy workflow. Vercel deploys directly from the Git integration.

## Production Deployment

Deployed on Vercel. Every push to `main` auto-deploys to https://www.crog.gg (the canonical host; the apex `crog.gg` 308s to it); every push to any branch gets a preview URL posted on the PR.

### Layout

- Frontend: `frontend/` → Vite build → `frontend/dist`, served as static assets by Vercel. The build writes one HTML file per route with that page's meta/OG tags (`frontend/scripts/vite-prerender.ts`), `vercel.json` serves them with `cleanUrls`, and anything else is a real 404 (`404.html`).
- Backend: `api/index.py` — Flask app deployed as a single Vercel Python Function under Fluid Compute. `vercel.json` rewrites `/api/(.*)` → `/api/index` so Flask handles all internal routing.
- Shared helpers: `api/_lib/`, one module per concern ([ARCHITECTURE](documentation/ARCHITECTURE.md#api)). The underscore prefix keeps Vercel from treating them as separate functions.
- Python deps: edit `requirements.in` (runtime) or `requirements-dev.in` (tools), then regenerate the hash-pinned `requirements.txt` and `requirements-dev.txt` with the `uv pip compile` command in each file's header. CI and local installs check the hashes. Vercel installs the same pinned versions, but its builder converts `requirements.txt` into a uv project and drops the hashes.

### Environment variables

Production's are set in the Vercel project's settings (`FLASK_DEBUG` and `SITE_DIR` aren't set there). This table is the list the other docs point to; local development needs none of them ([`.env.example`](.env.example) is the template).

| Var                                     | Required          | Notes                                                                                                                                                                                           |
| --------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`                        | for SUMMON        | SUMMON NEW LORE; without it the button doesn't show, and `/api/regenerate` answers 503 `regeneration_disabled`                                                                                  |
| `GITHUB_TOKEN`                          | recommended       | raises the REST rate limit for the repo figures and READMEs. Use a token that can only read public data (CLAUDE.md has the settings) |
| `GITHUB_CONTRIBUTIONS_TOKEN`            | optional          | the home page's contribution calendar, read from GitHub's GraphQL API: a classic token of the owner's with only the `read:user` scope, so the total counts private contributions, as a profile that shows them does (CLAUDE.md has the settings). Without it, or when GitHub doesn't answer, the calendar stays hidden |
| `GITHUB_VISITOR_HOURLY_MAX` | optional | Per-visitor limit on upstream GitHub calls across routes, from 1 to 999 per rolling hour. Unset by default. An invalid value logs a warning and leaves the existing site and per-minute limits in place. |
| `KV_REST_API_URL` + `KV_REST_API_TOKEN` | for SUMMON | The Upstash Marketplace supplies this pair. Setting either `UPSTASH_REDIS_REST_URL` or `UPSTASH_REDIS_REST_TOKEN` selects the direct pair and requires both values. A partial pair disables rewrites. |
| `IP_HASH_SALT`                          | recommended       | A random secret (32+ characters) that keys the anonymous visitor tag used in rate-limit keys, log lines and `/api/regenerate`'s `safety_identifier`. Without it, keys and logs name visitors by address. Setting or changing it resets every visitor's rate-limit windows once. It's set in Production only: previews sit behind Vercel's login, so the only addresses they see are the owner's and automation's. Previews that serve the public need it too, with a different value. |
| `OPENAI_MODEL`                          | optional          | Overrides the rewrite model (`gpt-5.6-luna`). Changing it means checking `OPENAI_SAMPLING` in `api/index.py`, which depends on the model. `REGEN_GLOBAL_DAILY_MAX` is sized from the default model's worst-case cost |
| `SITE_DIR`                              | optional          | The site folder (`site.yaml`, `public/`) that the build, dev server, tests, photo and card scripts and API read: absolute or relative to the repo root, `site` when unset. CI also runs `site.example`, and the API's tests always do. Leave it unset on Vercel: the function bundles only `site/`'s YAML files. |
| `FLASK_DEBUG`                           | local only        | `true` runs the local Flask server in debug mode and adds the Vite dev server's localhost origins to CORS. The Vite proxy makes local calls same-origin anyway. Never set it in Vercel.         |

### Bounding OpenAI spend

- Caps are charged before any OpenAI call, and without Redis the endpoint answers 503 rather than run unmetered ([ARCHITECTURE](documentation/ARCHITECTURE.md#apiregenerate-gate-by-gate), #113).
- The per-visitor cap (`REGEN_DAILY_MAX`) bounds one address; the site-wide cap (`REGEN_GLOBAL_DAILY_MAX`) bounds all of them together, so many addresses can't multiply the spend past it.
- Both caps live in this code and in Redis. Set a **monthly budget in the OpenAI billing dashboard**, and check that it stops requests rather than only alerting: it's the one limit outside this infrastructure, so it holds even if a cap is raised by mistake.
- Previews share production's Upstash database, so a press on a preview spends production's site-wide daily slots (#139). Preview has its own OpenAI key. If Preview uses Production's `IP_HASH_SALT` (or neither sets one), it also spends the presser's own daily slots and cooldown.

### Provisioning Upstash Redis

1. Vercel → project → **Storage** → **Create Database** → **Marketplace** → **Upstash for Redis**
2. Pick the free tier (or Pay As You Go with **Auto Upgrade off** to bound cost)
3. Region: us-east-1 (matches Vercel `iad1`)
4. Connect to the project, all 3 environments (Production / Preview / Development)
5. Redeploy so the function picks up the new env vars

### Web Analytics

Pageviews and the CTA events go to Vercel Web Analytics through `frontend/src/services/analytics.ts`. `repo_click` still means a visit to the Claudlobby repository front page: the ecosystem uses location `family`; `hero`, `quickstart` and `featured` remain supported for existing callers. `updates_click` still means the Claudlobby releases link. `quickstart_click` remains a legacy event and is not emitted by the new walkthrough. Organization, claudfather.ai website, setup-guide and illustrative-anchor clicks do not count as these events or as product activation. Analytics sets no cookies; its script and beacons are served from the site's own origin (`/_vercel/insights/*`). Reported URLs retain only the path and `utm_*` query parameters, with no fragment.

1. Vercel → project → **Analytics** → **Enable**, before the first deploy that ships `@vercel/analytics`. The `/_vercel/insights/*` routes exist from the next deployment on; until then every page requests a script that 404s.
2. Custom events need the **Pro** plan. On Hobby only pageviews are recorded, up to the plan's monthly event cap.

### Rollback

Vercel keeps every deployment. Roll back from the Deployments tab → ⋯ → Promote to Production on any prior build.

### Troubleshooting

| Symptom                                                                                | Likely cause                                                                                                                            |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/regenerate` returns 503 `regeneration_disabled`                                  | `OPENAI_API_KEY` missing in Vercel env vars (or the last deploy predates it: set it and redeploy), or `features.regenerate: off` in `site/site.yaml`|
| SUMMON NEW LORE or the GitHub panels don't show                                        | `GET /api/features` says this deployment can't serve them (SUMMON needs an OpenAI key and Upstash), `site/site.yaml`'s `features` turns them off, the API didn't answer within 3 s, or (for the GitHub panels) the repo's owner isn't `github.username` or one of `github.allowed_owners` |
| `/api/regenerate` returns 503 `"Regeneration temporarily unavailable"`                 | Upstash env vars missing or DB not connected to the project. The paid endpoint fails closed on Redis errors (the GitHub endpoints' rate limiter fails open), so fix Upstash, not the endpoint |
| `/api/regenerate` returns 503 `"Daily regeneration budget reached"`                   | The site-wide daily ceiling (`REGEN_GLOBAL_DAILY_MAX` in `api/index.py`) is used up; each refusal logs `regenerate.global_cap_reached`. It frees up as the rolling 24 h window moves. Raise it only if the OpenAI budget allows |
| `/api/regenerate` failures with reason `model_error`                                    | The OpenAI key is invalid, or its quota or budget is used up. Check the OpenAI usage page.                                               |
| Project pages show "Unable to load README" or no repo stats                            | A GitHub API error: `GITHUB_TOKEN` expired or rate-limited, or GitHub is down. The proxy answers 502, or 503 when GitHub rate-limits it, with "GitHub is unavailable right now", and logs `github upstream error`. |
| GitHub endpoints ignore rate limits                                                    | Upstash is unavailable. Their rate limiter fails open by design.                                                                  |
| Frontend calls a separate API origin instead of same-origin                            | An older frontend build is still deployed or cached; current builds always use `/api/*` and ignore the retired `VITE_API_URL` setting |

## License

The code is released under the [MIT License](LICENSE). The personal content (bio, career history, photos and personal copy) isn't covered by it and stays all rights reserved; see [CONTENT-TERMS.md](CONTENT-TERMS.md). Third-party assets are credited in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
