# Changelog

Notable changes to crog.gg. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The site deploys continuously from `main`, so entries are grouped by date (US Eastern) rather than by version.

## Unreleased

### Fixed

- Stalled content requests reach the existing retry or fallback state. Concurrent GitHub reads share a deadline and a request. Back restores keyboard focus on home project links.
- Empty rewrite sections and ambiguous Redis replies stop before model calls. A failed daily write reports a confirmed cooldown. Redis configuration requires a matching pair of settings.
- Protected smoke checks require a verified deployment pin and validate all six health fields. Operators can configure a per-visitor hourly GitHub limit alongside the site budget.

## 2026-12-15

### Added

- Post-deploy smoke verifies the complete catalogue and the health response. The design audit checks for real test assertions on main, and the fork guide describes smoke eligibility and the required hero labels.
- Journey opens with the lead engineer role at Balyasny Asset Management, starting in November 2026, with the firm's logo.
- On phones, Journey once again connects the cards with a vertical line and circular company markers.

### Changed

- The API reads only listed project files. The build rejects IDs reserved for redirects, and GitHub panels use authored repository links. In development, pages still open when a listed project needs repair.
- About opens with music and travel and leaves the job history to Journey.
- About shows its SUMMON invitation alongside the button. SUMMON offers undo for changes to the displayed bio, including the contact location. A reply with the same displayed text gives feedback and preserves any earlier undo. Cooldown reads use the latest check or a newer SUMMON reply.
- Retrying a failed bio reloads only the bio. Older replies can no longer overwrite newer section data.
- The data platform lead role at Artemis ends in October 2026. The home page's Person schema lists Lead Engineer as the current title.
- Project detail pages defer the Markdown renderer until the README opens and load home content only when visitors enter home. Repository topics expand on request so a slow GitHub response does not move the next section.

### Fixed

- SUMMON stops waiting for unfinished rewrites at its deadline and returns any sections that finished in time.
- API health reports an exhausted site-wide GitHub budget even when GitHub's upstream quota has room.

## 2026-12-12

### Changed

- Project pages and the catalogue load their project data with one request. Projects retain their authored order, and the build reports both filenames if two projects claim the same URL.
- Standard project pages put the full README behind an expandable summary. Really Personal Finance’s page explains its invitation-only access.
- The phone design audit checks that the expected browser captures exist. CI exercises dialog keyboard navigation in WebKit, supports portfolios with a single featured project, and checks a real project URL from the deployed sitemap.
- The raccoon.fm card on the home page and `/projects`, and its page at `/projects/raccoon`, show raccoon.fm's mark, a raccoon's face with lilac eyes on a deep violet tile, in the app's Dusk colors, where they showed a lime shuffle symbol on charcoal. On the card, "view project", the focus ring, and the border and title under a pointer or a press are lilac in the dark theme and a deep lilac in the light one, where they were lime and a deep green. The site's favicon and home-screen icons show the same face on its tile, where they showed a purple pixel alien.

### Fixed

- Returning from a project to the home page’s projects section restores the card the visitor opened. The section shows “all projects” only when more projects remain in the index.

## 2026-12-07

### Changed

- Shuffify is now raccoon.fm. The home page, `/projects`, the projects page's description and its own page name it raccoon.fm, and the page, now at `/projects/raccoon` (`/projects/shuffify` redirects there), links [raccoon.fm](https://raccoon.fm), where it linked shuffify.app. Its description reads "find new songs, keep favorites in rotation, and choose how your Spotify playlists refresh on your schedule.", where it was "keep your Spotify playlists fresh. automatically reorder tracks and pull in songs from playlists you trust, on a schedule."

### Fixed

- On a phone, "say hey" lands on the photo strip with the contact links under it the first time it's tapped too, where it stopped short with the bottom of the music player above the strip. The journey's skill bubbles each keep a place from the start, so the cloud under the journey no longer grows as its entries come into view and pushes everything below it down. The strip opens the contact section, so the menu's contact link and a shared `/#contact` link land on the photos too. A link to a section waits for SUMMON's answer as well as the content files, up to 3 s.

## 2026-12-06

### Added

- Really Personal Finance, a private finance command center, is listed after Shuffify on the home page and `/projects`, with a page at `/projects/really-personal-finance` that says what it does. Its repo is private and sign-up is by invitation, so the page links nowhere. The projects page's description names it.

### Changed

- The headline on Claudfather's page reads "Run a team of AI workers.", where it was "Build a team of AI workers."
- The home page and `/projects` show the projects in a new order: Claudfather first, then Storydump, Shuffify, Really Personal Finance, Dead Redux, Groundskeeper and Benzo. The projects page's description names them in that order.
- The GitHub proxy (`/api/v1/github/repo` and `/readme`) serves only the repos the project files link, spelled as they link them. Any other name gets the 404 a missing repo gets, before the rate limiter and without calling GitHub. Its GitHub calls share a site-wide budget of 1,000 an hour, kept in Upstash with the rate limits; once that is spent, the repo panels get the proxy's 503 until a slot frees. On Vercel, the function now bundles every YAML file under `site/`, the project files included.

### Fixed

- A project page with no `url`, `demo` or `github` leaves out its empty row of links, and its schema names the page, where it said "#".
- `/api/regenerate` answers a body, or a section, nested too deeply for Python's JSON parser or encoder with its own JSON 400, where it answered an HTML 500. Like its other 400s, it comes before the cooldown and the daily caps.

## 2026-12-01

### Added

- Groundskeeper, an open-source skill and plugin pack for agent environments, is listed right below Claudfather on the home page and `/projects`, and has a page of its own at `/projects/groundskeeper`: example questions, its four areas (accounts, sessions, connections and hosts), how each app installs it, what to expect from an early public release, and links to its repo, installation guide, support record and release downloads. The page has its own link-preview card, and the projects page's description names it.

### Changed

- The home page lists every project beside Claudfather, where it listed the next three.

## 2026-11-16

### Changed

- The hero's link to the projects reads "see my projects", where it was "see what i'm building".
- The About text's first paragraph says "coding with AI" and "agent teams that can ship applications", where it said "building with AI" and "agent teams that can build applications".
- Claudfather's description reads "run a team of AI workers, give them useful workflows, and keep what they learn.", where it started "build a team of AI workers". The home page and the projects page show it, and Claudfather's page carries it as its description.
- The projects page's heading reads "what i'm working on", where it was "things i've built.", and the page's description starts "what i'm working on:", where it started "things i've built:".

## 2026-11-04

### Changed

- On a project page, the repository details have the card's background, as the demo and the README do (#304).

### Fixed

- On a touch screen, the featured project's buttons and the buttons at the top of Benzo's page show that they're pressed, and a tap no longer leaves them in their hover look (#300).

## 2026-10-28

### Added

- A Design audit workflow, run by hand on a branch: it builds the branch's frontend and main's, checks every page at 360, 390 and 430 px in both themes for sideways overflow, text under 12 px and axe's color-contrast, target-size, link-name and button-name rules, and holds the branch's Lighthouse median to main's (no more than 2 points lower, CLS no higher) over six runs each.

### Changed

- Storydump's project description leads with reusing past Instagram posts as Stories, alongside Google Drive media. Shuffify's description highlights scheduled reordering and adding songs from chosen playlists. Both descriptions feed the homepage, projects list and project pages.

### Fixed

- The logo, the nav links, the menu links, the breadcrumbs and the project rows no longer underline on hover; a link in running text, such as one in a README, still does.

## 2026-10-27

### Changed

- Project cards on the homepage and projects page use each product's own mark and palette, shorter descriptions and a visible navigation cue. Brand colors, marks and labels share one presentation module; existing fork emoji icons remain supported. Shuffify's stack now correctly names Python instead of Node.js.
- Benzo's project page uses its warm paper, rose and pink pill branding, with the MacBook origin story and clear links to the product site, releases, source and support. Its listing points to benzo.work and describes sleep controls and reported blockers without promising to eliminate heat or battery drain.

## 2026-10-26

### Changed

- On a phone, the menu's links, the hamburger, the theme button, the footer's links, the contact and music links, a project page's breadcrumbs and a demo's buttons are at least 44 px to tap, every button and link shows that it's pressed, and the page keeps clear of a notched iPhone's notch and home bar, in portrait and landscape (#96).
- On a phone, the journey's entries and a project's README run edge to edge with their text on the page's gutter, and the journey's dots and line are gone there; the repository details sit tighter when they wrap (#96).

## 2026-10-25

### Changed

- Claudfather's page links [claudfather.ai](https://claudfather.ai), which is in private development, with no sign-up, waitlist or public demo yet, where it linked a synthetic development preview on `claudfather-ai.vercel.app`. The link is in the hero only: Get started now leads with the Claudlobby setup guide, for running a team today. The walkthrough's last step no longer offers evaluation tools.
- The home page's description in search results and link previews reads "Chris Rogers. Data and AI engineering. Side projects, side quests and whatever comes next.", where it was "Chris Rogers leads the data platform at Artemis, after Citadel and Meta. Music, travel, books in Maine and the side projects on this site."

### Removed

- Claudosseum is gone from Claudfather's family: it's private and archived. The roles now cite the brand reference as of 2026-10-24.
- The home page's Person schema has no `worksFor`, where it named Artemis.

## 2026-10-23

### Added

- Claudfather's page says, under its setup link, that a worker acts as the user who runs it, and links Claudlobby's safety model for what bounds a worker and how to tighten that.

### Changed

- `/projects`' description in search results and link previews names what the page lists, Claudfather first, where it spoke of "web apps to mobile development".

### Fixed

- A project page whose repo has no README leaves out its readme section, where it showed an empty box and logged a failed request. `/api/v1/github/readme` answers such a repo with a 204 and no body, in place of a 404.

## 2026-10-19

### Changed

- The line under the home page's headline reads "data, agents, music.", where it was "data, agent fleets and music."
- The link-preview card's line under the headline reads "data, agents, music.", where it was "data, agent fleets and music."

## 2026-10-15

### Changed

- The CSS is built with Tailwind CSS 4, through its Vite plugin; `autoprefixer` and the PostCSS config are gone. Pages look the same, but Tailwind 4 targets Safari 16.4, Chrome 111, Firefox 128 and newer, so older browsers may show pages partly unstyled. Keyboard focus rings are a solid 2px outline in the accent color in every browser, where Tailwind 3 left the browser's own ring style. A fork's stylesheet that calls `theme()` needs an `@reference` to `src/index.css` (CLAUDE.md).
- `App.css`'s theme variables read `palette.ts` through `theme()`, so a color changed there reaches them too; there's no hand-kept copy to update.
- The GitHub panels check the proxy's replies. A reply missing what a panel shows (the counts, the last push, the README's content, links or encoding) gets the panel's error state, where the stats could break their section and a README over 1 MB showed blank.
- E2E also runs the home and project specs in WebKit on an iPhone-sized screen, and CI fails when unit-test coverage drops below today's floor. A fork's first E2E run needs `npx playwright install chromium webkit`.

## 2026-10-14

### Changed

- The timeline's AI-maxxing entry names the job it followed (Citadel) and the tools it used (Cursor, then Claude).
- The timeline's Citadel entry describes the analytics automation and the expense data model.
- The timeline's Meta, Columbia, Memorial Sloan Kettering, VillageMD and Cornell master's entries are reworded, and no entry shows a GPA.
- The VillageMD entry's skills are SAS and SQL, and the first Memorial Sloan Kettering role's are SQL, R and Tableau. SAS joins the languages category.

## 2026-10-12

### Removed

- The "all links" link to the owner's hoo.be page, from the contact and music sections. The `hoobe` icon is still supported, so a site can list one in `socials`.

## 2026-10-10

### Changed

- `/api/health` reports `github_quota` (true or false) in place of `github_core_remaining`, so the public endpoint no longer shows how much GitHub quota the token has left. A monitor that read the count should read the flag.
- The GitHub proxy (`/api/v1/github/*`) answers 400 to a request with a query string, before its rate limiter and without calling GitHub. The page never sends one.
- Feature Claudfather with an ecosystem portfolio page, an honest illustrative workflow, qualified preview links, public component sources and a matching share card. Preserve old Claudlobby URLs and section links; leave GitHub popularity counts hidden.

## 2026-10-08

### Changed
- The About heading and its menu link say "a bit about me". The body leads with AI and work, clarifies the interest in agents improving their own workflows, and distinguishes past music-making from current audio engineering and DJing. The music section introduces earlier releases and the hope of returning to making music.
- README code blocks have readable text and syntax colors in both themes, with the same keyboard-scrollable surface for tagged and untagged fences. Shared body and SUMMON styles have one owner, and error/reset colors use the shared palette.
- Build tooling updates `source-map-js` to 1.2.2 and the root `lint-staged` hook to 17.6.0. ESLint applies the same source rules from the hook and the frontend directory. The README highlighter is now a direct dependency at the already-shipped version; its runtime code is unchanged.
- Mobile navigation and fullscreen demos use native modal dialogs for keyboard focus, Escape and background isolation. Section motion respects reduced-motion preferences, and the photo strip shows each photo once with manual scrolling.
- Post-deploy smoke separates eligibility from testing, so an untested preview has a skipped Smoke check with a reason instead of a successful Smoke check. Protected checks still require automation bypass setup (#195).
- Frontend API calls always use same-origin `/api/*`, through Vite's local proxy or Vercel. The unsupported `VITE_API_URL` override is retired and ignored.
- The About section describes the owner's interest in AI agent teams more plainly.
- The project-index and 404 copy now lives in `page_copy` in `site.yaml`, with neutral example text. The owner's displayed words are unchanged; existing forks should add the required block from `site.example/site.yaml`.
- Photo originals live in `site/photos/originals/`, so `npm run site:init` replaces them too. The variant generator reads and writes only the active `SITE_DIR`, creates its output folder, and leaves a site with no originals alone.
- The hero's links say "see what i'm building" and "say hey". Their text comes from `hero.labels` in `site.yaml`, with neutral labels in `site.example`; forks can set their own words.

### Removed
- The hero's typewriter, its blinking cursor and reserved space. The project and contact links follow the tagline directly. `hero.typewriter` is removed from `site.yaml` and `site.example`; forks updating the code should remove that key too.

## 2026-10-05

### Changed
- The header takes its colours from the theme's variables, so its dark-mode overrides are gone; in the dark theme its inactive links are the palette's slate 400, where they were a grey from outside it (#255).
- CONTRIBUTING.md says there's no formal code of conduct (#255).

### Removed
- The résumé files nothing showed, `experience.yaml`, `education.yaml` and `skills.yaml` (and `site.example`'s), with their loaders, store slices and types, and the API's `portfolio` rewrite section. A page loads three fewer files; the journey still shows the roles, degrees and skills (#255).
- The API routes nothing called, `/api/v1/github/languages`, `/languages/<repo>` and `/contributions`, with their client methods, the unmounted contribution graph and the cache behind them. `GITHUB_TOKEN` is optional now: it only raises the rate limit for the repo figures and READMEs (#255).
- `styles/tokens.ts`, which nothing imported, the Tailwind typography plugin and four unused CSS classes (#255).

## 2026-10-04

### Changed
- `/projects` and the home page's projects: the featured card stands out in the site's accent (a heavier border, and its label), and the projects after it are compact cards in the same family, each with its emoji, name, whole description and what it's built with, where they were bare rows (#253).
- The projects are in order of how much went into them, Storydump and Shuffify first (#253).
- Headlines balance their lines, so the home page's no longer leaves "things." alone on the second (#253).
- Shuffify's and Benzo's pages link their public repos, with the repo's figures and README (#253).
- A project whose repo went private no longer links it, since its GitHub panel could only fail (#253).
- That project is off the site (#254).
- Project pages leave out a repo's stars, forks, watchers and open issues when `github.show_counts` in site.yaml is `false`, as it now is here: low counts undersold the projects. The language, license, last update and topics still show (#254).

## 2026-10-03

### Changed
- Claudlobby's page is for solo founders and small teams running a fleet of AI workers, not only a software dark factory (#250). After its hero come the jobs its workers do (engineer, product strategist, SEO optimizer, Shopify manager, content and ads, customer service), each from Claudlobby's library, which the section cites at a pinned commit; the dark factory is the example under "How it works". Its project card and link-preview card say the same.
- The music section's intro is plainer, and points at Spotify (#250).
- The tagline is "building things that build things", where it was "i build things that build things": the home page's headline, every page's title and the link-preview card (#250).
- The About text names artemis without its domain (#250).
- The owner's pages are lowercase, and names keep their capitals: the nav, the buttons and labels, the error, loading and empty states, the project descriptions, the journey and the About text (#251). Claudlobby's page stays in sentence case, and the SUMMON button in its all-caps.
- `/projects` and the home page's projects section list the projects after the featured card as rows: a name, the whole description and what it's built with, where they were cards with emoji tiles, two-line descriptions and pills (#251). The GitHub card is now a "more on GitHub" link closing the list.

### Removed
- `gradient` in project files: nothing shows it since the cards went (#251).

## 2026-10-02

### Added
- A "view source" link in the footer, and no rights claim beside it (#236).
- Docs: how the site works, what each content file does, contributing, forking, this changelog, and PR and issue templates (#237).
- The owner's identity lives in one folder, `site/`: `site/site.yaml`, checked at build time, and `site/public/`. The footer's source link comes from it (#239).
- `home: profile` in `site/site.yaml` puts the personal page at `/` for a fork, with no landing page (#240).
- The featured card's GitHub link counts as a repo click when it's Claudlobby's (`repo_click`, location `featured`), as the links on Claudlobby's page do (#248).

### Changed
- A SUMMON NEW LORE press rewrites only the About section, the one the page shows, so it uses one daily slot (#234).
- The e2e tests wait for conditions instead of sleeping, and a flaky test fails CI (#230).
- The add-project skill matches the code, and a test holds the shipped projects to it (#231).
- The pre-push hook runs CI's Python checks, and fails when a tool is missing (#232, closes #171).
- One router package, dev-only type packages, and no dependencies at the root (#233).
- The prompt pack and the GitHub proxy's helpers moved from `api/index.py` into `api/_lib/` (#235).
- The unit tests and e2e are type-checked, in CI and before a push (#238).
- The contact card's labels are lowercase, like the footer's and the menu's (#239).
- "view source" opens the repo at the commit the site was built from (#240).
- The unit tests read a fictional site, `site.example/`, so a fork's edits can't turn them red; `npm run site:check` holds a site's own content to its rules, and CI runs the e2e tests on both sites (#241).
- The API reads who the site is from `site/site.yaml`: the CORS origins, the GitHub owner (project pages can link another allowed owner's repos), and the rewrite's button label, persona and style rules. It adds PyYAML, and its tests run on `site.example/` (#242).
- SUMMON NEW LORE and the project pages' GitHub panels show only where the deployment can serve them (`GET /api/features`), and `features` in `site/site.yaml` can turn either off; a keyless fork no longer shows a button that fails (#243).
- The content files the site renders are checked by the build, by `npm run site:check` and as they load, naming the file and the field; a file that fails takes only its own section down, and `projects/index.yaml` alone sets the projects' order. `order`, `featured`, `tags` and `image` are gone from project files, and links must be https (#244).
- `npm run site:init` starts a fork from the fictional `site.example/`, and FORKING.md is the checklist from a copy of the repo to a deployed site (#245).
- The owner's page is the home page (#247), in the look Claudlobby's page set, one column: a hero with a photo, then about (with SUMMON NEW LORE under it), the journey, the projects, music, the photo strip and the contact links. The tabs, the section navigator and the About preview's clamp are gone, the menu links each section, and `/about` redirects to `/`.
- Claudlobby is the featured project (#247): first and larger on `/` and `/projects`, with its own page at `/projects/claudlobby`. That page is Claudlobby's alone: the site's tagline, the owner's résumé line and "More about me" are off it, and the header, menu and footer link nothing of Claudlobby's.
- `/projects` (#247) is the featured card and a grid of cards, with no search or category filters; each project's page is in the same look, with its repo's figures, what it's built with and its README.
- The share card is the owner's (#247): the tagline and a photo, where it was Claudlobby's.
- `site.yaml` and the project index (#247): `home` and `about` (which held only `preview_height`) are gone, so a `site.yaml` that still has either fails, naming the key; `sections` is the home page's, in order; `featured` in `projects/index.yaml` names the project shown first. The About text renders from the store, so the store's events for the old About component and `react-transition-group` are gone (#198 PR 2).
- The 404 and error pages, and a section that fails to load, are in the same look, with the site's one radius and its buttons; so is the photo strip (#247).
- Only the standard project page loads the README renderer, so Claudlobby's page doesn't, and the music section loads Spotify's player once it's near the screen rather than with the page (#247).
- Claudlobby's page wears its GitHub org's look, Claudfather's: the org's avatar as its mark, its charcoal, cream and orange, and its own link-preview card. A project file can name a link-preview card of its own (`share_card`), and `npm run site:check` holds every card to its size, and to its source's words where the site keeps one. Claudlobby's head describes it as source code, with its repository and license (#249).

### Fixed
- A project page fits a phone: a README's wide table scrolls in a box of its own, and a long URL wraps. Pages take their width from the layout, not from their content, so `/projects` no longer widens as its projects arrive (#246).
- Filled buttons and active tabs use the one filled-button colour in both themes, white on primary-600 as on the home page's button, so their text meets WCAG AA in the dark theme too. So do the tech pills and the skill bubbles, and a README's task-list checkboxes are named (#246).
- The project stats and the `/projects` tiles keep their size when they load, and `/projects` shows its filters while it loads (#246).
- A link followed while an in-page link's smooth scroll is still moving opens the next page at the top; in Chromium the scroll carried on down the new page (#247).
- On a phone, the journey's skills follow the timeline. Above it, the cloud grew as entries scrolled in and pushed the one being read down (#247).
- A project page's skeleton holds the breadcrumbs' row, so the hero lands where its stand-in stood; and the "Project not found" view has the page's top padding, as the 404 page does (#249).

### Removed
- 96 dead App.css rules, seven unused files and the symbols nothing used (#229).

## 2026-10-01

### Added
- crog.gg is the front door for Claudlobby; the personal page moved to `/about` (#202).
- A platform voice on `/`, a personal voice on `/about`, and an honest maturity statement (#203).
- Cookieless Vercel Web Analytics, with repo and quickstart events (#204).
- Release updates through GitHub's notifications (#205).
- A smoke test of every successful deployment (#215).

### Changed
- Node 24 and Python 3.12 are pinned, and Python dependencies install from hashed locks (#214).

### Fixed
- `/api/regenerate`:
  - the cooldown is claimed in one atomic step (#213);
  - a site-wide daily ceiling, a section size cap, and one IPv6 /64 per visitor (#216);
  - each model call is bounded (#217);
  - every press is answered within a 45 s deadline (#218);
  - partial bio rewrites merge, and the server drives the cooldown (#223).
- Rate-limit keys and logs name visitors by an anonymous tag (#219).
- The CDN caches repo pages (#222).
- A deep link waits for the content instead of saying "Project Not Found" (#224).
- The About tab opens on the first click, and project cards open their pages (#225).
- The site loads with site data blocked, the "system" theme follows the OS, and project stats never show the previous project's (#226).
- Presentation fixes: the typewriter's start delay, skill colours checked as the timeline loads, and one Projects header (#228).

### Security
- The frontend's `npm audit` is clean (#227).

## 2026-09-30

### Added
- Each route ships a prerendered head (title, description, social card), and unknown paths get a real 404 (#184, closes #174).
- `/api/health`, for uptime monitoring (#210).
- An MIT licence, content terms and third-party notices (#200).

### Fixed
- One canonical host, a generated sitemap, working README links, compressed images, self-hosted logos and accessibility fixes (#185).
- A refused Redis write fails closed instead of reading as allowed (#207).
- Empty completions, crashed workers and GitHub outages are reported instead of hidden (#209).
- Provider text stays out of responses, and `/repo` returns only its fields (#212).

## 2026-08-18

### Fixed
- The About preview's fade follows the copy, and "see more" survives a collapse (#163, #166, #167).
- An unreadable cooldown reports as unknown, not zero (#164).

## 2026-08-13

### Changed
- The About text is in paragraphs (#161).

## 2026-08-07

### Changed
- The lore varies by form, a different register each press, and the prompt states what a rewrite may not move (#144).

### Fixed
- DISPEL ENCHANTMENT is offered only when a rewrite actually changed something (#155).

## 2026-08-03

### Changed
- SUMMON NEW LORE moved off the deprecated `gpt-3.5-turbo` (#134).

### Security
- The paid endpoint fails closed when Redis is unavailable, so it can never run unmetered (#134, closes #113).

## 2026-08-01

### Fixed
- One request per click, so a full regeneration can't race itself (#131).

### Security
- The model can't rewrite the social links or the email address: the server puts them back (#122, #132).

## 2026-07-30

### Changed
- The `/languages` aggregate is cached in Redis, so a burst of visits can't spend the GitHub token's quota (#127).

### Security
- `/api/regenerate` validates its input, fences the content as data in the prompt, and meters before it calls the model (#116).

## 2026-06-28

### Security
- The GitHub proxy serves only the owner's public repos (#100).

## 2026-05-29

### Security
- `/api/regenerate` has a daily cap per visitor (#92).
- Tighter CORS, and errors that no longer echo internals or the model's raw output (#93, #95).
- Security headers, including the Content-Security-Policy (#94).

## 2026-05-27

### Changed
- Moved to Vercel: the frontend as static files, and the Flask API as one Python function, with Upstash Redis for rate limits (#83, #85).
