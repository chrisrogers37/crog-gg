# Architecture

How crog.gg is put together, and why. For what each content file does, see [CONTENT.md](CONTENT.md).

## Topology

```
browser ─> Vercel ─┬─ static files from frontend/dist (one prerendered head per landing page)
                   └─ /api/* ─> one Python function, api/index.py (Flask)
                                  ├─ OpenAI          (/api/regenerate)
                                  ├─ GitHub          (the /api/v1/github proxy)
                                  └─ Upstash Redis   (cooldowns, daily caps, a cache)
```

The frontend and the API share one origin, so production needs no CORS. `vercel.json` sends every `/api/*` request to the function, and sets the security headers, CSP included.

## Frontend

- **Routes** (`frontend/src/router.tsx`):
  - `/` is the owner's page, one column of sections (`frontend/src/pages/Home/`).
  - `/projects` and `/projects/:slug` list the projects and show each one. A project whose id `frontend/src/content/ownPages.ts` lists has a page of its own (Claudfather's, Groundskeeper's and Benzo's), which `projectPages.ts` maps it to; the rest share the standard one. The ids sit apart from the pages so the site checks and the E2E specs can ask without loading React components. A page of its own shows no GitHub panels, so its repo may be any owner's. It also describes itself in its own terms (`OWN_PAGE_SCHEMAS` in `seo/site.ts`): Claudfather's as a CreativeWork, without a shared component license or runtime; Benzo's as a SoftwareApplication; and Groundskeeper's as SoftwareSourceCode. Any project's link preview is its file's `share_card` where it names one, else the site's.
  - Each loads as its own chunk.
  - `/about`, where the owner's page was from #173 until the redesign, redirects to `/`: `vercel.json` sends a visit there, and the router a link inside the app.
  - Anything else is the 404 page.
- **The look:** one page layout for the whole site (`frontend/src/styles/page.css`): a hero, then sections, each an h2 and a lead (`PageSection`), with the global `.btn` and `.card`. Each page of its own wears its own colours, from `palette.ts`, scoped to the page (`Claudfather.css`, `Groundskeeper.css` and `Benzo.css`).
- **Prerendering:** the build (`frontend/scripts/vite-prerender.ts`) writes each landing page's `<head>` (title, description, social card: the site's, or the project's own where its file names a `share_card`) into its own HTML file. So `/projects/<id>` is served from `projects/<id>.html`, and a crawler sees the right tags without running JavaScript. An unknown path gets `404.html` with a real 404 status (#174). The sitemap is generated from the same page list, and robots.txt points to it.
- **The owner's identity:** `site/site.yaml`, checked and baked in at build time. The `site()` plugin (`frontend/scripts/vite-site.ts`) serves it to the app as `virtual:site-config`, makes `site/public` the public folder, and defines `__SITE_COMMIT__` (the commit Vercel names) for the footer's source link and `__SITE_DIR__` (the folder, for tests that read its files). `site({ dir })` picks the folder, else `SITE_DIR` does, else it's `site/` (#191). The build's own code (the prerender) can't import the virtual module, because `vite.config.ts` loads before any plugin; it calls `siteConfig()` (`frontend/scripts/site-config.ts`), and `createSeo(site)` (`frontend/src/seo/site.ts`) builds the heads from either (#188).
- **Content:** Layout starts the project catalogue on the first home or project route. The bio, timeline and showcase YAML are fetched on first entry to home. The zustand store (`frontend/src/store/contentStore.ts`) holds the results across in-app navigation. Each page of its own has its copy in a typed module (`frontend/src/content/claudfather.ts`, `groundskeeper.ts` and `benzo.ts`), so a missing field fails the type check.
- Each content file gets 10 seconds for the request and body together. A timeout takes the same retry or optional fallback path as a failed request. Other files keep their own state.
- When a keyboard user opens a home project and returns through its history entry, `projectReturn.ts` restores the link's position and focuses it with `preventScroll`.
- **State:** `contentStore` holds the content, the regeneration and the cooldown the server reported. `uiStore` holds the theme, persisted in localStorage when the browser allows it.
- **Analytics:** Vercel Web Analytics from the same origin, cookieless. `RepoLink` retains the Claudlobby repository front-page meaning; the ecosystem family uses location `family`. Organization/preview/walkthrough links are not repository or activation events. See the README's [Web Analytics](../README.md#web-analytics) for the full event contract.

## API

Every route is in `api/index.py`. Shared helpers are in `api/_lib/`: the underscore keeps Vercel from treating them as functions of their own.
- `prompts.py`: the regenerate prompt pack.
- `github_proxy.py`: the proxy's helpers.
- `rate_limit.py` and `redis_client.py`: the limiter, and the Upstash REST client.
- `request_utils.py`: the visitor's identity and the GitHub settings.
- `site_config.py`: the keys of `site/site.yaml` the API reads (#189): CORS origins, the GitHub owner, the button's label and the rewrite's persona and style rules; and the repos linked by the project files listed in `projects/index.yaml`. vercel.json's `includeFiles` bundles `site/`'s YAML files with the function. Missing configuration files or malformed catalogue YAML fail the import with the filename. CI imports the API with the active site before testing the example site.

### /api/regenerate, gate by gate

1. **The body:** over 64 KB is 413. Anything but a JSON object is 400.
2. **The sections:**
   - `sections` must be a non-empty object;
   - every name must be in the prompt allowlist (`_PROMPTS`);
   - every body must be a non-empty object, and no longer than `MAX_SECTION_CHARS` (400 or 413). Partial objects are allowed.

   Nothing is metered yet, so a rejected request costs nothing (#107).
3. **The key:** no `OPENAI_API_KEY`, or `features.regenerate: off` in `site.yaml`, is 503 with `code: "regeneration_disabled"`, before anything reads Redis (#189).
4. **The cooldown:** 30 s per visitor, claimed atomically. On cooldown is 429, with `limit: "cooldown"` and the time left.
5. **The daily caps:** one slot per section, in two rolling 24 h windows: the visitor's (30) and the site's (300). The page sends one section per press (#190 M07), so a press uses one slot: 30 presses a day per visitor.
   - The visitor's full is 429 (`limit: "daily"`). The site's full is 503 (`limit: "budget"`).
   - Charged before any model call, so a request that then fails still spends its slots (#107), and forcing errors can't buy free generations.
6. **The rewrite:** one lore register is picked per press. The 45 s deadline starts at handler entry, so validation and metering count against the time left for the parallel section rewrites. New OpenAI attempts require time remaining, and a connection failure or OpenAI server error gets at most one retry with at least 10 s left. A read timeout uses no retry. At the deadline the handler stops waiting for rewrites and marks unfinished sections as `deadline_exceeded`. An OpenAI call already in flight may finish after the response.
7. **The checks on what came back:**
   - each rewrite must be recognisably the section it replaces;
   - fields the model must never write are put back from the original (`_UNAUTHORED_KEYS`: `email` and `social_links`, which the page turns into links, #98).
8. **The answer:** 200 with the completed rewrites and any `failed_sections`. It's 500 when every rewrite failed or timed out. Both responses include the cooldown started at step 4.

If Redis is unreachable or returns an ambiguous result at step 4 or 5, the answer is 503 and no model call starts (#113). Metering requires integer results for the window and expiry checks. A successful cooldown claim must also have a positive expiry within the requested interval. If the daily write fails after the claim, the response includes `cooldown_total`. The GitHub endpoints' rate limiter fails open.

### Adding a regenerable section

1. Add its prompt to `_PROMPTS` in `api/_lib/prompts.py`, and its output budget to `_MAX_COMPLETION_TOKENS` in `api/index.py`. A test fails until both name the same sections.
2. List in `_UNAUTHORED_KEYS` any field that reaches an `href`, a `src` or a similar sink. A prompt asking the model to leave a field alone is a request; the table is the enforcement.
3. Send it from the client (`regenerateContent` in `contentStore.ts`), and validate what comes back before it replaces anything on the page.

Each section costs the visitor a daily slot, so send only what the page shows (#190).

### The GitHub proxy

- `/api/v1/github/repo` and `/readme` serve **only public repos of allowed owners**: `github.username` and `github.allowed_owners`. `/repo/<owner>/<name>` and `/readme/<owner>/<name>` name the owner, as the project pages do; the one-segment routes mean `github.username`. Any other owner, and a private or missing repo, get the same 404 before or after GitHub is asked, so the proxy can't reveal which private repos exist (#97, #189).
- They serve only the repos listed project files link (an authored `github` field or `url` on github.com), spelled as the files spell them. Any other name, or a linked repo spelled another way, gets the same 404, before the rate limiter and without calling GitHub.
- Each is limited to 30 requests a minute per visitor (failing open), and a 200 is cached at Vercel's edge for an hour.
- Every GitHub call they make takes a slot in a site-wide window of 1,000 an hour (`spend:github_hourly` in Upstash, beside the rate limits; failing open). Once it is full, a request that would call GitHub gets the 503 "GitHub is unavailable right now" until a slot frees, and the function logs `github budget spent`.
- A public repo with no README answers `/readme` with a 204 and no body, never cached, so a project page leaves its readme section out without logging a failed request. Standard detail pages check README availability and preserve a GitHub source link. They load the Markdown renderer on expansion or a README fragment link.
- `/api/v1/github/contributions` is the home page's contribution calendar (#369): `github.username`'s total for the last year, and each day's date, count and level, read from GitHub's GraphQL API with `GITHUB_CONTRIBUTIONS_TOKEN`. Without the token it answers 204 without calling GitHub. It takes the same per-visitor limit and a slot in the same site-wide window, a 200 is cached at the edge for an hour, and a failed read (GraphQL's own errors, which come with a 200, included) is the same 502 or 503, never cached. The page shows the calendar only for a 200 whose total is above 0, and on phones only its latest 18 weeks.
- With `GITHUB_VISITOR_HOURLY_MAX` configured, each upstream call checks and debits the visitor and site windows in one Redis operation, including each README fallback and redirect. The proxy follows at most one redirect per request to the same resource under GitHub's numeric repository URL. A visitor refusal returns 429 and a site refusal returns 503. Neither refusal spends an hourly slot. Earlier calls that reached GitHub remain charged.
- The browser shares pending reads by endpoint, owner and repository. The deadline includes the JSON body and is 15 seconds for metadata or 35 seconds for a README. Only the current request can populate the five-minute cache.
- A request with a query string is a 400, before the rate limiter and without calling GitHub (`_github_query_refused`). The page never sends one.
- With `features.github: off` in `site.yaml`, every GitHub route answers 404, before its rate limiter and without calling GitHub (`_github_off`, an app-level gate, #189).

### Metering, identity and failures

- **A visitor** is the client address Vercel reports (`x-real-ip`), with an IPv6 /64 counted as one. With `IP_HASH_SALT` set, it's hashed before it reaches a key or a log line; without it, keys and logs name the address, and the function warns once per cold start.
- **`/api/features`** says what this deployment can serve, so the page hides the rest: `regenerate` (an OpenAI key and Upstash's settings, and not `off` in `site.yaml`; the same rule as `/api/regenerate`'s `regeneration_disabled` exit, plus Upstash) and `github` (not `off`). It reads no Redis and calls no GitHub, so a fork with neither still gets an answer. Vercel's edge keeps it for 5 minutes, and the page asks once per visit, giving up after 3 s. Until it answers, the GitHub panels show (as they will where they're served, so a deep link doesn't shift) and SUMMON and its About invitation stay hidden in automatic mode (#189). For the separate `/api/limits` call, the page uses its latest read unless a newer regeneration reply has reported the cooldown.
- **`/api/limits`** reports the cooldown, so the page can count it down. `metering_available: false` means Redis is down. A 200 from it is not a health signal (#162).
- **`/api/health`** answers 200 when the deployment passes its required feature checks and 503 when one fails. SUMMON requires an OpenAI key and a successful Redis ping. SUMMON in `auto` with neither setting and features turned off in `site.yaml` have no effect on the status. The Redis ping can still run with SUMMON off.
  - `checks.github_quota` reports whether GitHub's upstream core quota has room. It is `null` when GitHub is off or the upstream check gives no usable answer. With a configured token, any result other than `true` gives a 503. Tokenless GitHub access may use the shared unauthenticated quota.
  - `checks.github_site_budget` reports whether the site's rolling GitHub window has room for one fresh call. A read-only Redis count excludes expired hits and preserves the window. A confirmed full window gives a 503, including deployments using unauthenticated GitHub. It is `null` when GitHub is off, Redis is unconfigured, or the read fails. An unknown local budget follows the GitHub proxy's fail-open policy. Cached panels may keep working after the budget fills.
  - Both GitHub checks publish booleans or `null` and use no slots in the windows they measure. The function reuses the health result for 30 s.

## Decisions

- **#89:** the content to rewrite reaches the model fenced as data, behind a section allowlist and the body cap.
- **#98:** fields that become links are never model-authored; the server restores them.
- **#107:** validate before metering, and meter before calling the model.
- **#113:** the paid path fails closed when Redis is unavailable.
- **#131:** one request per click, and a failed regeneration never blanks the page.
- **#142:** DISPEL ENCHANTMENT offers to revert only content that actually changed.
- **#144:** the lore varies by form, a register per press.
- **#161:** the About text in paragraphs.
- **#174:** every landing page ships a real head, and unknown paths a real 404.
