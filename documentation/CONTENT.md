# Content

The owner's files live in `site/`, at the repo root:
- **`site/site.yaml`** is who the site is: the name, the URLs, the socials, the page descriptions, the photos and the copy around the content. The build reads and checks it, and bakes it in ([below](#sitesiteyaml)).
- **`site/public/content/`** is the content, as YAML. It ships with the repo. Loaders in `frontend/src/utils/` fetch the bio, timeline and photo strip individually. For projects, the browser fetches one generated catalogue.
- **`site/photos/originals/`** holds the source JPEGs. They stay outside `public/` and are not served. `frontend/scripts/photos/make-variants.py` reads the active site's originals and writes its WebP variants; `SITE_DIR` selects the site as it does for the build. With no originals it does nothing, so the example never borrows the owner's photos.

Everything else in `site/public/` (the photos, the logos, the social card, the icons) is served as is, at the site's root.

The content belongs to the site's owner and isn't covered by the code's MIT licence; see [CONTENT-TERMS.md](../CONTENT-TERMS.md). A fork replaces it.

## Where each file shows

| File | Shows on |
|---|---|
| `site/site.yaml` | every page: who the site is ([below](#sitesiteyaml)) |
| `bio.yaml` | `/`: the name and tagline at the top, the About text, and the location in the contact section |
| `timeline.yaml` | `/`, the journey section |
| `projects/index.yaml` and `projects/*.yaml` | `/projects`, each `/projects/<id>`, and `/`'s projects section |
| `showcase.yaml` | `/`: the photo strip |

Every content file is held to a shape (`frontend/src/config/contentSchema.ts`, #190): by `npm run build`, by `npm run site:check`, and by the page as it loads them. A field that's missing or the wrong kind, or a key the file shouldn't have, fails with the file and the field named. On the page, a file that fails takes only its own part of the site with it, which says so and offers a retry: `bio.yaml` is the home page's, and a broken `showcase.yaml` only hides the photo strip.

## bio.yaml

- **`display_name` and `tagline`:** the top of `/`. The first line is the headline by default. To set line breaks within the headline, leave a blank line before the subheading. Without a tagline the owner’s name is the headline. A rewritten name can appear above the headline.
- **`about_text`:** the About section, as paragraphs separated by blank lines in one block string (`|`). The page keeps the breaks with `white-space: pre-line`, so write each paragraph on one line: a line break inside a paragraph shows on the page.
- **`regenerate_invitation`** (optional): the line beside the regenerate button. Name the button using `regenerate.labels.button`. If a fork mentions the button in `about_text`, move that sentence here and keep the rest of the sign-off in `about_text`. The invitation appears only with the button and stays as authored through rewrites and reset.
- **`location`** (optional): the contact section. It and `tagline` (optional) show only when set.
- The email address and the links are in `site/site.yaml` (#188), not here.
- SUMMON NEW LORE applies a rewrite when it changes the name, tagline, About text or contact location as displayed. Extra spaces that the browser collapses leave the bio and any earlier undo in place. DISPEL restores the original bio when the displayed bio differs from it.
- Retry on a failed home page bio fetches only `bio.yaml`. Each section keeps the result of its latest request.

## timeline.yaml

**`entries`**. The journey section sorts them by `end_date`, newest first, so file order only breaks ties. Each has:
- `type`: `role`, `education` or `milestone`;
- `title`, `organization` and `one_liner`.
- An optional `link` wraps its exact `label` within `one_liner` and points to its HTTPS `url`.
- `start_date` and `end_date`. A date is "Mon YYYY" (a three-letter month, e.g. "Nov 2025"), "YYYY", or `present` (any case). A bare year works quoted or not. Anything else fails, an unquoted ISO date (`2025-03-01`) included.
- `domain` (optional) picks the organisation's logo, `site/public/logos/<domain>.png`, a self-hosted 64 px PNG (#178). The logo appears once in the marker beside the entry. Without a logo, the marker uses the entry's type icon.
- `skills` (optional): these light up as bubbles while the entry is on screen.

**`skill_categories`**, each with a `color` and the `skills` in it.
- `color` is a quoted hex colour, `"#rrggbb"` or `"#rgb"`. Unquoted, YAML reads `#` as the start of a comment. Anything else shows in the default grey.
- A skill in no category shows in grey too.
- A category's `skills` is optional too; a category with no body fails.

If `timeline.yaml` won't load or doesn't fit, the journey section says so, naming the file, with a retry; with no entries, it says there's nothing yet.

## projects/

**`index.yaml`** lists which project files the site shows, in the order it shows them (#190), each as a lowercase file name (`my-project.yaml`), once.
- The site and the API's GitHub repo catalogue read only the listed files.
- But it's still public: everything in `site/public/` is served as is.
- **`featured`** (optional): one of the files it lists, shown first and larger, on `/` and `/projects`. A file it doesn't list fails. The projects' loading skeleton draws a featured card, so a site that features none sees its cards move up as they arrive; `site.example/` features one.

Home shows the featured project first when configured. By default it follows with up to six other projects in index order. If any of those unfeatured projects have a `home_order`, Home shows just the numbered picks in ascending order. A link to the full index appears when more projects are available.

The build validates the index and its listed files with the same reader the browser uses. It writes their exact text into `/content/projects/catalogue.json` and uses the same records for prerendered pages and the sitemap. Vite generates the catalogue on demand during development. If a listed file is invalid, the dev server still serves the page shell and reports the filename in the failed catalogue response. Keep editing the YAML and leave `catalogue.json` to the generator. When the catalogue fails to load, the home section, project index and project details offer a retry.

**Each project file:**
- **`id`:** a lowercase slug (`my-project`) unique among the files in the index. It sets the URL, `/projects/<id>`, and may differ from the YAML filename. A duplicate fails validation and names both files and their shared route. The IDs `claudlobby` and `shuffify` are reserved for redirects to `/projects/claudfather` and `/projects/raccoon`. A collision fails validation and names the file and the redirect destination.
- **`title`, `description` and `category`:** required. The description appears on the standard detail page and in metadata. It also appears in lists unless a blurb overrides it.
- **`blurb`** (optional) gives a project row its own short description and hides the status and technologies in that row.
- **`home_order`** (optional) is a distinct positive integer for a home pick. The full index always follows `index.yaml`.
- **`mark`** (optional) points to local artwork for the list, such as `/logos/mark.svg`. Put the image under `site/public/`. The project title provides its accessible name.
- **`detail_notes`** (optional): a YAML sequence of one or more nonempty plain-text paragraphs, displayed in order below the description on standard detail pages. All project YAML is public.
- **`url`** (optional): the main link, `https`. Without one, the project page's link falls back to `demo`, then `github`. With none of the three, the page shows no link, and its schema names the page itself.
- **`brand`** (optional): a key from `frontend/src/content/projectPresentation.ts`. It supplies default artwork and colors for the lists and standard detail headers. The shared module owns card labels and color bindings, `palette.ts` owns raw colors, and `components/common/ProjectMark.tsx` owns the marks. The dedicated Benzo, Claudfather and Groundskeeper pages reuse those marks too.
- **`icon`** (optional, legacy): one emoji, written as a YAML escape (`icon: "\U0001F680"`). Existing forks still render it when no brand is selected. Without either field, the mark uses the title's first letter. All marks are decorative; project names remain the accessible link names.
- **`technologies`** (optional): rows without a blurb show them all, in order.
- **`github`** (optional): a public repo of the site's GitHub owner (`github.username` in `site/site.yaml`, or one of its `allowed_owners`). The API serves no one else's, so another owner's repo shows no stats or README, and `npm run site:check` fails, unless the project has a page of its own (below), which shows neither. Without `github`, the panels use the authored `url` when it links to a GitHub repo. A `demo` can supply the visit link and never supplies a repo for the panels. The standard page puts the full README in a disclosure alongside a link to its GitHub source. Link to `#readme` to open the disclosure directly.
- **`demo`** (optional): when it differs from `url` and isn't on github.com, the page embeds it. Its exact origin must then be in `frame-src` in `vercel.json`, or the frame is blocked.
- **`status`** (optional): `active`, `archived` or `experimental`, on the project's page; its card in the list names it when it isn't `active`.
- **`share_card`** (optional): the project page's own link preview, where it isn't the site's card: `path` (a PNG in `site/public/`), `width`, `height`, and `alt`, the card's words. Like the site's card, the PNG at `/<name>.png` is rendered from `site/<name>.html` by `node scripts/og-image/render.mjs` (from `frontend/`). `npm run site:check` holds the PNG to its size and, where the site keeps the source, the alt to the source's headline and the line under it (its `h1`, then its `.sub`), and fails on a source that renders a card nothing names.
- **`category`:** on the project's page, beside its status; the raw value is shown.
- Nothing else: `order`, `featured`, `tags` and `image` were never shown and are gone (#190), so a file that still has one fails, naming it. (Which project is featured is `index.yaml`'s call.)
- **A page of its own:** a project whose id `frontend/src/content/ownPages.ts` lists shows its own page (`projectPages.ts`) instead of the standard one, as Claudfather's does. Claudfather's wears its org's look: its mark is Claudfather's avatar cropped to its medallion (`site/photos/originals/claudfather.jpg`, made into `site/public/profile-photos/claudfather-*.webp` like the photos, which `npm run site:check` finds when the site lists Claudfather), and its `share_card` is `site/public/claudfather-card.png`, from `site/claudfather-card.html`.

The standard detail page loads the Markdown renderer on README expansion or when a README fragment is followed. Repository topics, when available, have their own disclosure.

Benzo also has a page of its own. Its evergreen portfolio story lives in `frontend/src/content/benzo.ts`; its card and metadata still use `projects/benzo.yaml`. The page derives its website, Releases, source and issue links from that project file. It uses the product's paper/rose/pill palette from `palette.ts`, within the site's light/dark navigation. Current demo and installation guidance stay on the product site; the portfolio does not embed a second app simulation or fetch the repository README. Keep physical sleep/recovery claims qualified and do not promise heat, fan or battery improvements.

Groundskeeper has a page of its own too. Its copy lives in `frontend/src/content/groundskeeper.ts`; its card and metadata use `projects/groundskeeper.yaml`, whose `share_card` is `site/public/groundskeeper-card.png`, from `site/groundskeeper-card.html`. The page derives its repo, installation guide, support record and latest-release links from that project file's `url`. The repo owns installation, per-app support and releases, so the page describes each app's route in a line and links the support record rather than copying it. Keep its claims qualified: what runs depends on each app's permissions and controls, each route names the release its checks were made on, applying cleanup is called unverified wherever the support record says so, nothing promises moving every session, complete history, automatic account switching or unattended cleanup, and scheduling and whole-machine rebuilds stay ideas for later. `groundskeeper.test.ts` holds those rules and pins the copy to the public commit, date and release it was checked against.

The add-project skill (`.claude/skills/add-project/SKILL.md`) walks through adding a project.

The list uses the reviewed local SVGs for raccoon.fm, Storydump, Benzo and Dead Redux, and a title initial for Outpost. The original detail artwork remains in place.

Brand references for the original artwork checked October 27, 2026: Claudfather uses its existing local avatar and palette; Benzo uses its public design module at `eed0a96`. Storydump's ring and colors come from `landing/src/design/brand.tsx` and `palette.ts` at `1d36e1a0b1023b5f7d425ad5f21199f9291b01e1`. The shuffle mark and lime/charcoal colors of raccoon.fm, as its site shows them, come from `web/public/images/favicon.svg` and `web/src/design/generated/theme.css` in its repo (still named shuffify) at `d84c56dc0535404afbcf57f3fa7d4d779ceed6ac`, checked December 6, 2026. Dead Redux's amber/black colors come from `src/app/globals.css` at `3bfc50a7bbe0b564f0c93b16fe59720ed1e8d2f6`; the record mark is a portfolio illustration. Groundskeeper's repo ships no brand (checked December 1, 2026 at `ff7f9a6335966fed9b2ef2a6e502c8737d49b20e`), so its sprout mark and sage/moss colors are a portfolio illustration too. Really Personal Finance's paper, ink and orange come from its app's design tokens; it ships no mark of its own, so the message mark is a portfolio illustration, and the orange, which the app keeps for something that needs you, is only its dollar sign. Deeper accent shades in `palette.ts` keep text readable on light cards. Product claims were checked against the projects' README/source; these static cards do not imply live service health.

## showcase.yaml

**`images`**, each with:
- `src`: the photo's base path in `site/public/profile-photos/`. To add or change one, see CLAUDE.md's Image Handling.
- `alt`: the image's description.

Two photos appear side by side. With three or more, a static strip supports touch and arrow-key scrolling. A single image or empty list hides the strip.

## site/site.yaml

Read when the dev server, the build or the tests start, checked, and served to the app as `virtual:site-config` (`frontend/scripts/vite-site.ts`). A mistake stops the build with every problem by key, such as `socials.0.url: expected an https URL`; an unknown key is a mistake too.

- **`owner`:** `name` (the header, the footer and the Person schema), `email` (the contact section), `job_title`, `works_for` (optional: `name`, `url`), `image` (a path in `site/public/`) and `knows_about`, for the Person schema.
- **`site.url`:** the canonical origin, `https://` with no path or trailing slash. Every absolute link to the site is built from it.
- **`site.aliases`** (optional): other origins that serve the site, such as the apex that redirects to `www`. The API accepts calls from them and from `site.url` (CORS).
- **`github.username`:** whose public repos the project pages' stats and READMEs come from. The API serves no one else's, unless `github.allowed_owners` (optional) names them.
- **`github.show_counts`** (optional): `false` hides a repo's stars, forks, watchers and open issues on project pages, leaving its language, license, last update and topics. Shown if left out. Low counts can undersell a project, so a site can hide them until they say something.
- **`features`** (optional): whether SUMMON NEW LORE (`regenerate`) and the project pages' GitHub panels (`github`) show. `auto`, the default, shows each where the deployment can serve it, as `GET /api/features` reports (SUMMON needs an OpenAI key and Upstash). `on` shows it regardless; `off` hides it, and the API refuses it too (#189).
- **`seo`:** `site_name` (appended to every title), `image` (the social card: `path`, `width`, `height`, and `alt`, which must match the card's text in `site/og-image.html`), and the `description` of `about` (the home page) and `projects`.
- **`page_copy`:** required owner-written page text. `projects` has `eyebrow`, `heading` and `github_link` (shown only when the site has a GitHub social link). An optional `subtitle` replaces the eyebrow with a line below the heading. An optional `archive` provides a `label` and HTTPS `url` below the list. `not_found` has `heading`, `text` and `home_link`. Every field must be nonempty text. Forks updating from an older version should copy this block from `site.example/site.yaml`, then edit it in their own voice.
- **`socials`:** each has an `id`, a `label` (the link's text and its name to a screen reader), an `icon` (`github`, `linkedin`, `telegram`, `instagram`, `spotify`, `hoobe` or `link`), an `https` `url`, and `show_in`: any of `footer`, `menu`, `contact`, `music` and `schema` (the Person schema's `sameAs`). They show in the order listed.
- **`footer.source_repo_url`** (optional): the repo the site is built from; the footer links to it as "view source", at the commit the site was built from when Vercel names it (`VERCEL_GIT_COMMIT_SHA`).
- **`sections`:** the home page's sections, in order: `about`, `journey`, `projects` and `music`, each with a `label`, its heading. `about` is required, since it's the text SUMMON rewrites; leave another out to hide it.
- **`hero.photos`** lists base paths in `site/public/profile-photos/`. The first portrait appears initially. Activating it cycles through the list.
- **`hero.tagline_links`** and **`hero.about_links`** optionally pair a literal `label` in the subheading or About copy with a listed `section` id. Text renders without HTML parsing.
- **`hero.labels`:** the home hero's link text: `projects` opens `/projects`; `contact` jumps to the contact section. Both labels are required. Forks updating from an older version can copy the `labels` block from `site.example/site.yaml`.
- **`regenerate`:** the rewrite button (SUMMON NEW LORE here), which the API reads too (#189). It stays required with `features.regenerate: off`.
  - `labels`: the button's words, idle (`button`), while it works (`busy`), and the undo (`reset`).
  - `persona`: `name_variants` (the rewritten name keeps one of these) and `pronouns` (`he`, `she` or `they`, the default).
  - `style_rules` (optional): sentences asked of every rewrite, word for word. A request, not a check. Keep them narrow: casing, formality and voice are the register's to choose, so a rule such as "write in lowercase" fights every register the button picks. A mark that is wrong in every register (the owner's em-dash rule) is the kind that works.
- **`contact`:** the contact section's `heading` and `text`.
- **`music.notes`** optionally holds paragraphs with `text` and an optional `link` containing a matching `label` and HTTPS `url`.
- **`music.tracks`** optionally lists a `title`, display `duration`, HTTPS `url` and optional `credit` for each song. With tracks, the intro names the list for screen readers and the embed waits for the listener to open it.
- **`music`:** the music section's `intro`, with `{artist}` where the `artist` name goes; `embed` (optional), the player's URL, whose origin must be in `frame-src` in `vercel.json`; and `embed_title` (optional), the player's name to a screen reader, "music player" if left out.

Claudfather's page's copy isn't here: it's a typed module (`frontend/src/content/claudfather.ts`) with its own rules, shown only on a site that lists the `claudfather` project ([FORKING.md](../FORKING.md)).

That module owns evergreen ecosystem roles, public pinned source/date evidence and the creator explanation. The `website` record supplies the URL, label and caveat wherever the product site is linked. Keep it `preview`, qualified as the site describes itself (today: in private development, with no sign-up, waitlist or public demo), until public launch and actual access are verified; then author `live` with the verified URL and remaining limitations. Set it to `null` if no public destination is available. No runtime health checks or automatic transition. Current demos/onboarding/status belong to the product website; install/reference/releases belong to the component repositories. The portfolio must not copy their changing catalogs. Private components have no source/install link. The ecosystem project uses an organization `url`, no repository `github`, and no GitHub statistics. Other project pages keep the existing `github.show_counts` choice.

The `/projects/claudlobby` compatibility route redirects to `/projects/claudfather`. Keep `quickstart`, `updates`, `roadmap` and `claudlobby` destinations useful for old shared links. Vercel and the client router implement the redirect; only the new page enters the sitemap.

`home` and `about` (which held only `preview_height`) are gone (the redesign: the owner's page is `/`, in one column), so a `site.yaml` that still has either fails, naming the key. `hero.typewriter` is gone too: remove it when updating a fork. The hero now leads straight from its tagline to its links.

## What catches a mistake

- **`npm run build`** checks `site/site.yaml`, and holds `bio.yaml`, `timeline.yaml`, `showcase.yaml` and every project file `index.yaml` lists to their shapes, so a mistake in any fails the build, naming the file and the field.
- **`npm run site:check`** (in `frontend/`, part of `npm run test:run` too) holds the active site to the rules its content must meet (#191):
  - the files `site.yaml` and `index.html` name exist, and every photo at every size, and a logo for each timeline domain;
  - the music player's origin is in the CSP;
  - none of `site.yaml`'s distinctive values (the name, email, host, site name, page descriptions, social URLs and player) is typed into the code;
  - the projects: at least one, each in a category, a supported brand or legacy emoji (or a title initial), repos of the site's owner (a project with a page of its own shows no GitHub panels, so its repo may be anyone's), Claudfather's file naming no other model provider when the site lists it, Groundskeeper's promising no session moves, complete history, automatic account switching or unattended cleanup, and naming no scheduling or rebuilds, when the site lists it, and a `frame-src` entry for an embedded demo;
  - the About copy is at least one paragraph, and `regenerate_invitation` names the button (`regenerate.labels.button`) when authored;
  - each link-preview card, the site's and any project's, is a PNG at the size its head declares; where its source is in `site/`, its alt says what the card says; and neither uses an em-dash;
  - the Person schema's role matches the timeline's current one.
- **The unit tests** read `site.example/`, a fictional site, so they test the code and not anyone's content. A content file that doesn't fit its shape, a project id that can't be a page's URL among them, fails the build and `npm run site:check` (`config/contentSchema.ts`).
- **The e2e tests** run against the active site, and CI runs them on `site.example` too. They fail rather than skip when content is missing (#120), and skip only for a structural reason, such as a site that doesn't list Claudfather.
