# CLAUDE.md - Project Instructions for Claude Code

## Project Overview

**crog.gg** (formerly Choose Your Own Chris) - Chris's personal site with AI-regenerated content, on `/`, and his projects on `/projects`, with Claudfather (his ecosystem of tools for AI teams, workflows and knowledge) featured and on a page of its own. React + TypeScript frontend, Flask backend deployed as a single Vercel Python Function.

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Zustand for state
- **Backend**: Flask (`api/index.py`) on Vercel Python runtime, OpenAI API, Upstash Redis for rate limiting
- **Testing**: Vitest + React Testing Library (unit), Playwright (E2E), pytest (API)
- **Deployment**: Full Vercel — frontend (static) + Python API functions (`api/index.py`) on crog.gg, rate-limit/cooldown state in Upstash Redis

**Read before you change.** `/api/regenerate`, the GitHub proxy or metering: [documentation/ARCHITECTURE.md](documentation/ARCHITECTURE.md). The content YAML: [documentation/CONTENT.md](documentation/CONTENT.md). The checks CI runs, and how to link issues: [CONTRIBUTING.md](CONTRIBUTING.md). Environment variables: the README's [table](README.md#environment-variables).

## Development Workflow

1. Make changes
2. Run typecheck: `cd frontend && npm run typecheck` (the app, unit tests and e2e; `npm run build` checks the app, `vite.config.ts` and `scripts/`, not the tests)
3. Run tests: `cd frontend && npm run test:run`
4. Lint before committing: `cd frontend && npm run lint`
5. Before creating a PR: run every row of the table in CONTRIBUTING.md's "Before you open a PR" (the API rows only if the Python side changed)

**Linking issues (#169):** `Closes #N` only for a full fix; otherwise `Refs #N`, with no closing keyword for #N anywhere in the PR (even a negated one), and an issue naming what's left. Details: CONTRIBUTING.md.

**Docs travel with the change:** a PR that changes behaviour, an environment variable, a command or a limit updates the doc that owns the fact (CONTRIBUTING.md lists which), and adds a CHANGELOG.md line for anything a visitor or a forker would notice.

## Git Hooks

Husky pre-commit and pre-push hooks enforce quality locally, once installed: run `npm install` at the root of each checkout or worktree (husky's `prepare` sets git's `core.hooksPath` to `.husky/_`, which isn't committed, so a new worktree has none). Without that, git runs neither hook, and CI is the only gate.

- **Pre-commit**: `lint-staged` runs ESLint on staged `.ts`/`.tsx` files
- **Pre-push**: Runs `npm run lint`, `npm run typecheck`, `npm run build` and `npm run test:run` when `frontend/`, `site/` or `site.example/` changed, as CI's lint, unit-test and build jobs do, and CI's API Lint and API Tests commands when the Python side changed (exact paths and commands in `.husky/pre-push`)
- A missing Python tool fails the push: `pip install -r requirements-dev.txt`, or `SKIP_PY_CHECKS=1 git push` to skip just that half (CI still runs it)
- Bypass with `--no-verify` when needed (e.g., WIP commits)

## Commands Reference

```sh
# Frontend commands (run from /frontend directory)
npm run dev              # Start dev server (localhost:5173)
npm run build            # TypeScript check + Vite build
npm run lint             # ESLint
npm run typecheck        # tsc over the app, unit tests and e2e (tsconfig.test.json)
npm run test             # Vitest in watch mode
npm run test:run         # Vitest single run
npm run test:coverage    # Vitest with coverage
npm run test:e2e         # Playwright E2E tests
npm run test:e2e:headed  # E2E tests with visible browser

# Repo root
npm run site:init        # A fork's first step: site/ becomes a copy of site.example/ (FORKING.md)

# Backend commands (run from repo root)
python3 -m api.index     # Start Flask dev server on :5001 (Vite proxies /api to it)
pip install -r requirements-dev.txt  # Install Python deps plus pytest, flake8, black and isort

# Git workflow
git status              # Check current state
git diff                # Review changes before commit
```

## Code Style & Conventions

### TypeScript/React

- Prefer `type` over `interface`; never use `enum` (use string literal unions instead)
- Use functional components with hooks
- Keep components small and focused
- Use Zustand for global state management
- Follow existing patterns in the codebase

### Python/Flask (`api/`)

- Follow PEP 8 style guide; enforced via `flake8 api --max-line-length=120 --ignore=E501,W503`
- Format with `black --line-length=120 api` and `isort --profile black api` (CI checks both)
- Use type hints where possible (Python 3.10+ syntax like `tuple[str, str | None]` is fine — CI runs 3.12)
- Keep Flask routes clean and focused
- Share helpers via `api/_lib/` (underscore prefix so Vercel doesn't treat them as separate functions)

### General

- Use descriptive variable names
- Write tests for new functionality
- Handle errors explicitly, don't swallow them
- Keep functions small and focused

## Things Claude Should NOT Do

- Don't use `any` type in TypeScript without explicit approval
- Don't skip error handling
- Don't commit without running tests first
- Don't make breaking API changes without discussion
- Don't modify .env files or commit secrets
- Don't add dependencies without discussing why
- Don't use `enum` in TypeScript - use string literal unions instead

## Project-Specific Patterns

### State Management

- Use Zustand stores in `frontend/src/store/`
- Follow existing store patterns for consistency

### API Integration

- Frontend calls always use same-origin `/api/*` (Flask on the same Vercel domain, or the local Vite proxy). `VITE_API_URL` is retired and ignored; there is no separate browser-facing API origin.
- For local dev: run `python3 -m api.index` from the repo root (port 5001); Vite dev proxy in `vite.config.ts` forwards `/api` requests there. `python api/index.py` fails with `ModuleNotFoundError`.
- Rate-limit/cooldown state lives in Upstash Redis (`api/_lib/redis_client.py`). The paid `/api/regenerate` path fails closed (503) when Redis is unavailable or not configured, so it can never run unmetered (#113). The GitHub endpoints' rate limiter fails open. Don't "fix" a 503 by making the paid path fall open.

#### Backend Endpoints

| Endpoint                                 | Method | Description                                         |
| ---------------------------------------- | ------ | --------------------------------------------------- |
| `/api/regenerate`                        | POST   | AI content regeneration (30 s cooldown per visitor) |
| `/api/features`                          | GET    | What this deployment serves (SUMMON, GitHub panels) |
| `/api/limits`                            | GET    | Current cooldown status                             |
| `/api/health`                            | GET    | Health checks for uptime monitors (200 / 503)       |
| `/api/v1/github/repo/[<owner>/]<name>`   | GET    | GitHub repo details (allowed owners only)           |
| `/api/v1/github/readme/[<owner>/]<name>` | GET    | GitHub README content (allowed owners only)         |
| `/api/v1/github/contributions`           | GET    | The owner's contribution calendar, the last year    |

### Styling

- Use Tailwind CSS classes
- CSS variables for theming defined in global styles
- Use Framer Motion for animations

### Testing

- Unit tests sit beside the code they test: a sibling `*.test.ts(x)` file, or a file in a `__tests__` directory
- E2E tests in `frontend/e2e/`
- Mock external APIs in tests
- Unit tests read the fictional `site.example/` (#191), through `virtual:site-config` and `@site/...`; never import the owner's `site/` by path, and set what a test needs on the fixture (its sections, a feature) instead of assuming it. The owner's content rules live in `src/site-check/` (`npm run site:check`, the active site)

### E2E Test Philosophy (IMPORTANT)

Tests should verify **structure and behavior**, not specific content:

- **DO**: Test that elements exist (headings, buttons, inputs)
- **DO**: Test that interactions work (clicking toggles state, forms accept input)
- **DO**: Use flexible selectors that match patterns, not exact classes
- **DO**: Skip tests gracefully when genuinely optional data (external APIs, live GitHub stats) isn't available
- **DO**: Take sections, the bio and the projects from `e2e/site.ts` (the active site), and skip with a structural reason when a site lacks what a test needs (a project it doesn't list, a section it hides)
- **DON'T**: Test for exact text content that changes frequently
- **DON'T**: Hard-code copy like "hey there!" or "Welcome to my site"
- **DON'T**: Skip or vacuously pass when repo-shipped content is missing - YAML under `site/public/content/` ships with the repo, so a page rendering without it is a bug to fail on, not an environment to tolerate (see #120, where skip-gates hid a live production bug)

Example - Bad:

```typescript
await expect(page.getByText(/hey there!/i)).toBeVisible();
```

Example - Good:

```typescript
await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
```

### Content Files

- Who the site is (the owner, the URLs, the socials, the copy around the content) is `site/site.yaml`, checked at build time and read through `virtual:site-config` (#188; fields: documentation/CONTENT.md). Don't type an owner value into the code: `npm run site:check` fails on its distinctive ones (the name, email, host, descriptions and URLs). Code that `vite.config.ts` imports can't import the virtual module; it calls `siteConfig()` (`frontend/scripts/site-config.ts`). The API reads the same file (`api/_lib/site_config.py`, #189): its CORS origins, GitHub owner, the button's label, the rewrite's persona, and the `features` that hide SUMMON and the GitHub panels where the deployment can't serve them (`GET /api/features`)
- Content lives in `site/public/content/` as YAML files
- Exception: Claudfather's page copy (`/projects/claudfather`) is `frontend/src/content/claudfather.ts`, a typed module bundled at build time. The portfolio owns evergreen purpose, component roles and creator context. The product site owns current demos/onboarding/status; repositories own installation/reference/releases. `website` is one authored preview/live/null destination with its label and caveat: switch it only after verifying public access and actual launch claims, or set it to null to hide an unavailable preview. No health polling or launch timers. Role descriptions, and the safety note under the setup link, carry public commit-pinned sources and dates. The website implementation is private: no source/install link for it, and no blanket ecosystem license claims. A component that goes private or is archived leaves the family. `claudfather.test.ts` enforces plain copy, evidence and preview honesty. The old `/projects/claudlobby` redirects with queries and useful fragments preserved.
- Benzo also has a dedicated portfolio page (`content/benzo.ts` and `components/sections/Benzo/`). Its links come from the project YAML; its colors live in `palette.ts`. Keep the personal origin story here and current demo/install guidance on the product site.
- Groundskeeper has one too (`content/groundskeeper.ts` and `components/sections/Groundskeeper/`). Its repo, install guide, support record and latest-release links come from the project YAML; its colors live in `palette.ts`. The repo owns installation, per-app support and releases: link them, don't copy a support matrix. `groundskeeper.test.ts` keeps the copy from promising session moves, complete history, automatic account switching or unattended cleanup, has each route name the release it was checked on, and pins it to a public commit and release.
- Project cards on `/` and `/projects` share `content/projectPresentation.ts` and `common/ProjectMark.tsx`. Select a `brand` in project YAML; keep copy and destinations in that same file. Raw colors belong in `palette.ts`. Reuse the marks in detail pages, and preserve legacy `icon` support for forks.
- Bio, experience, education, skills, timeline, showcase, projects all loaded from YAML
- Projects are in `site/public/content/projects/` directory
- `contentStore.loadContent` calls `utils/*Loader.ts`. The bio, timeline and showcase loaders fetch YAML directly. The projects loader fetches `/content/projects/catalogue.json`, which Vite generates from the curated project index and listed YAML for build and dev. The build uses the shared reader for prerendered project pages and the sitemap. `config/contentSchema.ts` checks the rendered content in the browser, build and `site:check`. A failure stays within its content section
- Each file's fields, where it shows and its gotchas: [documentation/CONTENT.md](documentation/CONTENT.md)

## Design System

the site runs on a small, deliberate visual system. work inside it instead of defaulting to generic ui.

### Color Source of Truth

- the palette is defined ONCE in `frontend/src/styles/palette.ts` (the `primary` / `accent` / `slate` / `danger` ramps).
- `frontend/tailwind.config.js` imports that palette, so every `bg-primary-600` / `text-slate-500` utility resolves back to the one file. tailwind is the canonical palette surface.
- `frontend/src/App.css` turns palette shades into css variables through tailwind's `theme()`, and they switch with the theme. new component css should read those vars, or the palette through `theme()`, rather than hard-code a hex value. a stylesheet that calls `theme()` starts with `@reference` to `src/index.css`, or the build fails.
- never hand-edit a color outside `palette.ts`: change it there, and the utilities, the `theme()` calls and `App.css`'s variables follow.
- `index.css` owns body layout and typography, using the configured sans font and theme variables. `ActionButtons.css` owns SUMMON/reset styling, including disabled opacity and game effects. README fences share an explicit themed code surface in `GitHubReadme.css`, which also adapts the imported light syntax theme for dark mode.
- tailwind 4 puts its base styles and utilities in css cascade layers, and the site's own css isn't in one, so it beats them whatever the specificity. keep `index.css`'s `.btn` and `.card` out of `@layer`: in a layer, `App.css`'s plain `a` rule would restyle every link-button.

### Core Tokens

- read exact values from source, don't restate them here (a second copy drifts): color ramps in `frontend/src/styles/palette.ts`, spacing from tailwind's default scale, fonts/type in `frontend/tailwind.config.js` (`fontFamily`).

### Do's and Don'ts (from design review)

- one filled primary button and one ghost / secondary button. don't add a third button style.
- one corner radius: 8px (`rounded-lg`). don't introduce new radii.
- subtract before you add. remove chrome that hasn't earned its place instead of layering more on.
- keep shadows minimal. whitespace separates sections, not stacked drop-shadows.
- icon-only buttons need an `aria-label`.
- respect the existing light / dark theming. every color has to work in both.

## Deployment

Deployed on Vercel. Every push to `main` auto-deploys to production at https://www.crog.gg, the canonical host (the apex `crog.gg` 308s to it, a Vercel domain setting); every push to any other branch gets a preview URL posted on the PR.

Every absolute self-URL (canonical, `og:url`, `og:image`, JSON-LD, sitemap, robots) comes from `site.url` in `site/site.yaml`, through `createSeo` in `frontend/src/seo/site.ts`; don't hard-code the host anywhere else. `sitemap.xml` is generated at build time from the prerendered page list, and `robots.txt` beside it points to it, so there are no static copies in `public/`.

### Layout

- Frontend: `frontend/` — Vite build, output at `frontend/dist`, served as static assets
- The owner's files: `site/` (`site.yaml`, `photos/originals/`, and `public/`, which Vite serves as the site's root)
- Every route is prerendered to its own HTML file carrying that page's title, description, canonical, Open Graph/Twitter tags and JSON-LD (`frontend/scripts/vite-prerender.ts`; page list in `frontend/src/seo/prerender.ts`, tags in `frontend/src/seo/site.ts`, which the `SEO` component also renders from). `vercel.json` serves them with `cleanUrls` and has **no SPA catch-all**, so an unknown path is a real 404 (`404.html`). A new route needs a prerendered page or it 404s in production; `src/router.test.tsx` fails until it has one, and `e2e/prerender.spec.ts` (its own Playwright project, run against `vite preview` of a real build) checks the heads the build actually wrote.
- Link-preview card: `site/public/og-image.png`, rendered from `site/og-image.html` (`node scripts/og-image/render.mjs` in `frontend/`). Keep its text in step with `seo.image.alt` in `site/site.yaml`.
- Backend: `api/index.py` — Flask app deployed as a single Vercel Function under Fluid Compute; all `/api/*` routes are rewritten to it by `vercel.json`
- Shared helpers: `api/_lib/`, one module per concern (listed in [documentation/ARCHITECTURE.md](documentation/ARCHITECTURE.md#api))
- Python deps: edit `requirements.in` / `requirements-dev.in`, then regenerate the hash-pinned `requirements.txt` / `requirements-dev.txt` with the `uv pip compile` command in each file's header

### Vercel project env vars

The README's [table](README.md#environment-variables) lists them all. The token's scope matters enough to keep here:

- `GITHUB_TOKEN` (optional): it raises the REST rate limit for the repo and README endpoints. Use a token that can only read public data: a classic PAT with **no scopes**, or a fine-grained token set to "Public repositories (read-only)". Any authenticated token gets the 5000/hr REST quota, so no scope is needed. Don't use `public_repo` (it can push to your public repos) or `repo`. The proxy endpoints (`repo` / `readme`) enforce a public-only check in code as defense-in-depth, but the token itself must not be able to read private repos.
- `GITHUB_CONTRIBUTIONS_TOKEN` (optional): the home page's contribution calendar (`/api/v1/github/contributions`). A classic PAT of the owner's with **only `read:user`**, which lets the total count private contributions as the profile does; never `repo`. It is sent to GitHub alone: no reply carries it and no log line names it. Without it the endpoint answers 204 and the calendar stays hidden.

### CI

- **CI** (`ci.yml`) runs on pushes and PRs to `main`; the README's [CI/CD](README.md#cicd) lists its jobs. The post-deploy workflow (`smoke.yml`) checks deployment eligibility, then runs a separate Smoke job when a safe target is available. A skipped Smoke job means no deployment checks ran; see the eligibility summary.
- No separate deploy workflow; Vercel handles deploys directly from the Git integration

## Site copy style (crog.gg instance; forks replace this)

The site has two voices (#179):

- **Claudfather's page (`/projects/claudfather`): platform voice.** Plain, specific and honest, with no jokes or self-deprecation, because it asks developers to trust an autonomous tool with their repos. Sentence case. Copy is `frontend/src/content/claudfather.ts`.
- **Everything else (the owner's page at `/`, and the projects): personal voice.** Lowercase, headings, labels, buttons and the nav included, but names and acronyms keep their capitals: Spotify, macOS, AI, SEO, NYC. The SUMMON button's labels keep their all-caps game style. Casual and conversational, not corporate; jokes welcome, SUMMON NEW LORE included. Example: "alright, here goes..." not "Here's what makes me tick—". Copy is `site/public/content/*.yaml`, and the contact and music lines in `site/site.yaml`.
- **Claims on Claudfather's page stay honest.** Label the illustrative workflow, and the website as in private development. Link to owners for current capabilities; do not imply automatic integration or real hosted execution. The enforced rules are listed under Content Files.
- **Both voices: NEVER use em-dashes** (—). Use a regular dash, a comma or an ellipsis instead. `claudfather.test.ts`, `groundskeeper.test.ts` and `benzo.test.ts` enforce it on Claudfather's, Groundskeeper's and Benzo's pages, and `site-check/cards.test.ts` on the link-preview cards; elsewhere it's a convention. The regenerate prompt asks the model for the same (`regenerate.style_rules` in `site/site.yaml`): a request, not a check.

## Image Handling

When working with images:

- **DON'T rotate images** unless explicitly requested - images are usually oriented correctly
- Use **CSS `object-position`** for cropping (e.g., `object-position: top` to hide bottom of image)
- Use **CSS `object-fit: cover`** for responsive image sizing
- Profile photos are served from `site/public/profile-photos/` as WebP variants. The originals are in `site/photos/originals/`, outside the served folder: to add or change a photo, edit there and run `python frontend/scripts/photos/make-variants.py`. `SITE_DIR` selects another site for both input and output, absolute or relative to the repo root. The generator's synthetic-image checks run with `python frontend/scripts/photos/check_variants.py` (both commands require Pillow).

Example - cropping with CSS (not image manipulation):

```css
.profile-photo {
  object-fit: cover;
  object-position: top; /* Shows top of image, crops bottom */
}
```
