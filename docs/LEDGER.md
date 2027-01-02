# Build ledger

**Status:** Complete. Gate 13 rebuilt the front page as a grid of eight bold
claims with five new pages behind it; the kernel pin is unchanged.
**Last updated:** 2026-12-06
**Where things stand:** The site is built, checked and reproducible. A clean-room rebuild
reaches a populated, themed, working site in 22.5 seconds from destroyed volumes, and every
gate passes against it. What stands between this repository and https://trovato.rs serving
it is DNS, a host, and the decisions in `docs/LAUNCH.md`.

This file is the run's memory. Each gate attempt is recorded below with its per-check
result, the loop count, any blockers, and the commit that closed the phase. A session
that starts cold reads this file and continues from the first unmet gate.

## Pinned facts

| Fact | Value |
|---|---|
| Kernel release | `v0.107.0` (commit `51bb44c2fad7b1371346ddd12d2e74501d4a5bf5`), since C39 |
| Kernel image | `ghcr.io/jeremyandrews/trovato:0.107.0` |
| Site plugin | None since C39. Until C39 the site ran `trovato_site` (`api_version` `0.106`) |
| Previous release | `v0.106.0` (commit `c151a776fc1a34b4d17b9e20d7afabfff62f358d`), from C27 until C39; `v0.105.0` (commit `61f72a130fe51d8e02f68b1aa81230d74c63f761`), until C27; `v0.102.0` (commit `20baa121810b5c656b3f80028335770069fab5e0`), until Gate 14; `v0.101.0` (commit `5304a68`) until Gate 11 |
| Documentation mirror | `v0.106.0` since C27, kept at C39 (see the C39 entry) (kernel `main` at `b3b2c0c2` from C21, `25e12179` from C15, `v0.105.0` before), `docs_ref` in `kernel-release.toml`, written into `REF` in `tools/src/docs_import.rs` by `scripts/sync-kernel-release.sh` |
| Compose project | `trovato-site` |
| Site port (local) | `127.0.0.1:3080` |
| Proxy port (local, Phase 8) | `127.0.0.1:8443` |
| Base URL | `https://trovato.rs` |
| Scratch kernel clone | `../trovato-scratch` through Gate 9; `../trovato` for Gate 11. Read-only in both cases, and every kernel fact in this file is read from a tag (`git show v0.102.0:…`) rather than from a working tree |

## Gate 0 — baseline and preflight

**Attempt 1 — 2026-08-24 — PASS (0 fix loops)**

| Check | Result |
|---|---|
| `gh auth status` succeeds | PASS — account `jeremyandrews`, scopes `gist, read:org, repo, workflow` |
| Repository exists with bootstrap commit pushed | PASS — created this run, see commit below |
| Newest release tag determined and recorded | PASS — `v0.101.0` |
| Image pulls from ghcr | PASS — `sha256:cf9c7580b4e3…`, arm64, 72 MB |
| Bare kernel serves against Postgres and Redis | PASS — `/health` 200 with `postgres:true, redis:true`; `/` 303 to `/install` |
| Project name and ports recorded and free | PASS — `trovato-site`, 3080 and 8443 both unbound |
| Scratch clone in place at the tag | PASS — `git describe` = `v0.101.0` |
| CI stubbed | PASS — `.github/workflows/ci.yml` |
| Ledger started and pushed | PASS — this file |

### Findings

- **GitHub Releases lags the tags.** `gh release list` shows `v0.99.0` as Latest, but
  `v0.100.0` and `v0.101.0` both exist as tags and `0.101.0` is published to ghcr.
  Determining the newest release from tags rather than from the Releases page is what
  found this. Kernel-side housekeeping, not a blocker.
- **Headless install works.** A fresh kernel redirects `/` to `/install`. The two
  installer POSTs (`/install/admin`, `/install/site`) carry no CSRF token, so the whole
  install is scriptable with `curl`. This is what makes the clean-room rebuild in Phase 9
  possible without a human at a browser. Verified against 0.101.0 during preflight.
- **No documentation of the overlay pattern.** `PLUGINS_DIR`, `TEMPLATES_DIR` and
  `STATIC_DIR` as colon-separated search paths appear in `crates/kernel/src/config.rs`
  and its tests, but in no file under `docs/`. An external site is the pattern's main
  consumer and has nothing to read. Kernel-side documentation gap; recorded, not fixed.


## Gate 1 — skeleton

**Attempt 1 — 2026-08-24 — PASS (2 fix loops)**

Run against a stack built from empty volumes by `./scripts/run.sh --fresh`.

| Check | Result |
|---|---|
| Site plugin enables on the released kernel | PASS — `trovato_site 0.1.0 enabled`, api_version `0.101` against kernel `0.101` |
| Config and seed content import cleanly | PASS — 19 entities: 1 gather_query, 6 items, 9 menu_links, 2 url_aliases, 1 variable |
| Front page renders the recent-posts listing | PASS — 4 items, newest first, news and blog interleaved, server-rendered |
| Front page renders the search box | PASS — `<form action="/search" method="get" role="search">`, no JavaScript involved |
| `/news` lists the seed posts | PASS — all three, newest first |
| A blog post renders with SEO tags in `<head>` | PASS — description, canonical, og:title, og:type, og:url, og:site_name, og:description, twitter:card |
| The contact page serves its no-JavaScript form | PASS — POST to `/contact` with `_token`, name, email, subject, message |
| An anonymous visitor gets 200s across the public page set | PASS — `/`, `/news`, `/blog`, `/why`, `/contact`, `/search`, `/health` all 200 |
| CI green | PASS — run on `348ba22`, fmt + clippy `-D warnings` + 21 tests + wasm build |

### The two fix loops

1. **`operator does not exist: uuid = text`.** The front-page listing joins `item`
   to `url_alias` on the stage. `20260216000004_create_url_alias.sql` creates
   `stage_id` as `VARCHAR(50) DEFAULT 'live'`, so the first version of the query
   compared it against text. On a migrated database the column is `uuid`; a later
   migration changed it and the create-table file is no longer what the schema
   says. Postgres refuses the comparison rather than coercing it, so the tap
   returned nothing and the front page rendered with no listing and no visible
   error. Fixed by comparing both sides as `uuid` from one parameter, and pinned
   by a test that fails if either side stops using it.

2. **Imported config is not live until the server reads it again.** After
   `config import`, `/news` answered `{"error":"query not found"}` and the main
   menu rendered empty. Gather queries and menu links are read into their
   registries at startup, so a query written to the database while the server is
   running is not routable. `scripts/run.sh` now restarts the site after import,
   which is why the whole thing is one command rather than a command plus a note
   telling somebody to remember this.

### Findings

Site-side decisions and kernel-side observations, none of them fixed in the
Trovato tree.

- **A `gather_query` tile is inert.** `TileService::render_tile_html` emits
  `<div class="tile-gather" data-query-id="…"></div>` and stops. No file under
  `static/js/` mentions `tile-gather`, so nothing ever fills it. A tile of this
  type renders an empty div in every region. *Trovato-side.*
- **A template cannot reach Gather.** `ThemeEngine` registers Tera filters and no
  functions, so there is no way to run a query from a template. Together with the
  tile above, this leaves `tap_item_view` as the only way to put a live listing on
  a page the site controls. *Trovato-side; the site works with it rather than
  around it.*
- **Config import cannot promote content.** `ConfigItem` has no `promote` or
  `sticky` field and `DirectConfigStorage::save_item` writes `0` for both. The
  kernel's default front page is the promoted-items listing, so a site whose
  content is defined in config can never reach it. This is why the front page is
  an item with a plugin-rendered listing rather than the built-in one.
  *Trovato-side.*
- **`trovato_blog` declares a tap it does not export.** Its `.info.toml` lists
  `tap_item_view` under `[taps].implements`, but `src/lib.rs` defines no such
  function. Every item view logs `tap invocation failed … tap 'tap_item_view' not
  exported` at ERROR. Harmless to render, noisy in logs, and it means an ERROR
  line in this kernel's log is not by itself a signal. *Trovato-side.*
- **Seventeen plugins log a route warning at startup.** `menu entry declares a
  callback but handler_type is not "api"; the kernel will never dispatch it and
  this path will 404` — from `trovato_blog`, `trovato_media`, `trovato_comments`
  and others, for paths including `/blog` itself. `/blog` nonetheless serves 200,
  because the path is reached through the blog plugin's gather query rather than
  through the callback. *Trovato-side.*
- **Field naming is inconsistent, and it shows.** The kernel's `page` type calls
  its field `body`; `trovato_blog` calls its field `field_body`. The kernel's own
  `gather/query--blog_listing.html` and its promoted-items renderer both read
  `fields.body`, so a blog post's teaser renders with a title, a date and no text
  at all. Verified on this site: `/blog` shows the post's title and none of its
  body. The site's own types use `body`, matching the kernel type and the
  templates rather than the blog plugin. *Trovato-side; the site sidesteps it.*
- **`SITE_URL` is the single base URL, and it already exists.** Canonicals, Open
  Graph URLs and everything else absolute resolve against it, defaulting to
  `http://localhost:{PORT}`. The compose file sets it to `https://trovato.rs`, so
  the local stack emits production URLs and there is no second setting to forget.
  Verified: a local blog post's canonical reads `https://trovato.rs/item/…`.

### Deferred to later phases

- Seed items link as `/item/{uuid}` in the front listing because they have no
  aliases yet. The LEFT JOIN that picks an alias up is in place and proven by the
  fallback; per-item aliases land in Phase 3.
- `/news` rows render titles and dates but no summaries: the stock
  `gather/row.html` reads `row.summary`, and a news item's summary is in
  `fields.summary`. The listing template override lands in Phase 3.


## Gate 2 — theme and brand

**Attempt 1 — 2026-08-24 — PASS (3 fix loops)**

| Check | Result |
|---|---|
| Key pages render at 360px and 1280px in both schemes | PASS — 28 screenshots (7 pages x 2 widths x 2 schemes), all 200 |
| Layout intact, nav usable at both widths | PASS — at 360px the nav is a `<details>` disclosure that opens on Enter and exposes all 5 links; at 1280px the links are shown and the toggle is hidden |
| No horizontal scroll at 360px | PASS — measured, `scrollWidth <= clientWidth` on all 28 |
| Dark mode actually dark everywhere | PASS — body background `rgb(26, 21, 18)` on every dark shot, and an automated sweep of every visible element found nothing carrying a background from the wrong scheme |
| Computed contrast of every token pairing passes WCAG AA | PASS — 7 tests in the `checks` crate over 24 declared pairings; the checker was verified to fail by breaking a token and by deleting a dark override |
| Fonts load from the site's own origin | PASS — `200 http://127.0.0.1:3080/static/fonts/Inter-{Regular,SemiBold}.woff2`, and a request interceptor recorded zero off-origin requests across all 28 loads |

### The three fix loops

1. **The main menu vanished on a desktop.** `page--front.html` overrode a
   `{% block main %}` nested inside `page.html`'s `content` block. Tera resolves a
   nested block overridden from a grandchild by dropping its siblings in the
   parent, so the front page rendered an empty `<header>` while every other page
   kept its own — silently, with the element present. Fixed by keeping each block
   one level of inheritance deep.

2. **Content bodies rendered as escaped source.** The seed items were written
   `format: full_html`. The item render path uses `FilterPipeline::for_format_safe`,
   which permits `plain_text` and `filtered_html` and downgrades anything else to
   `plain_text` — so the front page displayed its own markup as text. Fixed by
   using `filtered_html`, which then turned up the constraint below.

3. **Controls the site does not own were unthemed.** The contact form's submit was
   a browser-default white box on a dark page, and the search widget's button was
   navy `#1a3a5c` on cream. Both were found by the automated sweep rather than by
   looking. Fixed by styling bare `button`/`input[type=submit]` and by mapping the
   fourteen `--scolta-*` custom properties onto the site's tokens. The widget's
   button text is hard-coded white, which measures 2.65:1 on the dark scheme's
   Clay Light fill, so that one is overridden by id.

### Findings

- **Static assets are rate-limited as API calls, and the limits are not
  configurable.** `categorize_path` puts every GET that is not login, register,
  upload, search, comment or `/api/` into the `api` bucket — including
  `/static/*`. The bucket is 100 per minute per IP, hard-coded in
  `RateLimitConfig::default()` with no environment knob. Measured: the 101st
  consecutive request for `/static/css/site.css` returns `429` with
  `retry-after: 60`. A page of this site pulls about ten subresources, so a
  visitor reading ten pages in a minute has their fonts throttled and the page
  falls back to Times — which is exactly what happened here during a screenshot
  run. *Trovato-side.* It also settles a Phase 8 decision: the production front
  proxy serves `/static` itself, so static never reaches the kernel and never
  counts against anybody's budget.
- **The default CSP is looser than any page needs.** The kernel sends
  `script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net`,
  `style-src … https://fonts.googleapis.com` and
  `font-src 'self' https://fonts.gstatic.com`. This site requests nothing
  off-origin — verified across all 28 page loads — so three external origins are
  permitted that nothing uses. *Trovato-side;* Phase 8's proxy tightens it for
  this deployment.
- **A content body cannot carry a styling hook.** `filtered_html` allows `href`,
  `title` and `target` on a link, `src`/`alt`/`title`/`width`/`height` on an image
  and `colspan`/`rowspan` on a cell. Everything else, `class` included, is
  stripped. So the front page's lede is styled by position (`p:first-child`) and
  its two calls to action are rendered by the site plugin, because a link written
  in the body cannot be given a button class. Not a defect — it is what a
  filtered format is for — but it decides how a themed site is built.
- **Config import does not update an existing item's dates.** `save_item`'s
  `ON CONFLICT` clause updates `title`, `fields`, `status` and `language` and
  leaves `created` and `changed` as first written. Correcting a seed item's date
  in config and re-importing therefore changes nothing; it took a `--fresh`
  rebuild. *Trovato-side.* Consistent with the Gate 1 finding that import cannot
  set `promote` either: the item importer writes a subset of the row.
- **Clay on Cream measures 4.95:1, not the 3-to-4.5 the plan assumed.** It clears
  AA for body text. Body text is still Ink at 15.67:1, because a page of
  terracotta prose is unpleasant whatever it passes — but link color did not need
  to be darkened for the page background. It was darkened anyway: on
  `--surface-sunken` the lighter clay measures 4.42:1 and fails, and one link
  color that passes everywhere beats two that each pass in one place.

### What the theme is

Palette and lockups from `assets/brand/BRAND.md`, unchanged. Inter and JetBrains
Mono, self-hosted from `static/fonts/` with their licenses, five files and 548 KB
in total, `font-display: swap` and real fallback stacks behind them. A minor-third
type scale with the two largest steps fluid. Mobile-first, one breakpoint at 48rem.
Motion is a chevron rotation and a button hover, both behind
`prefers-reduced-motion`. No inline `<style>` anywhere: `templates/base.html` is
overridden precisely because the kernel's carries 350 lines of blue-palette CSS
that no block could reach.


## Gate 3 — content architecture and IA

**Attempt 1 — 2026-08-24 — PASS (2 fix loops)**

| Check | Result |
|---|---|
| Every IA route serves with the intended template | PASS — all 14 destinations plus 3 documents return 200; a crawl of 37 pages found no raw-dump fallbacks |
| Menus correct on every page | PASS — 7 main and 10 footer links from config, `aria-current="page"` on the active one, both navs labelled |
| Breadcrumbs correct on every page | PASS — `Home › News › Trovato 0.101.0` on an item, `Home › News` on a listing, `Home › Why Trovato` on a page |
| Feeds validate and autodiscover | PASS — `/rss/news.xml` and `/rss/blog.xml` are well-formed XML (`xmllint`), carry absolute URLs and correct `pubDate`s, and both appear as `<link rel="alternate">` in every page's head |
| Sitemap covers the public set with absolute URLs | PASS — 16 entries at `/sitemap/pages.xml`, every `<loc>` absolute under `https://trovato.rs`, well-formed XML |
| From a clean database, `config import` stands the whole structure up | PASS — `./scripts/run.sh --fresh` from empty volumes; 51 entities import and the site is complete |
| Export/import round-trip | PASS — `./scripts/check-roundtrip.sh`: all 51 declared entities appear in an export with every declared key unchanged |

### The two fix loops

1. **A breadcrumb template that did not parse served a raw dump.** The first
   version used a Tera object literal (`{% set m = {"News": "/news"} %}`). Tera
   has none, and a template that fails to parse is not an error: the kernel falls
   back to writing the item's fields into a bare `<html><body>` with no head, no
   navigation and no styling, and returns it with a 200. The page looked fine to
   a status-code check. This is why `scripts/crawl.mjs` checks for the shape of a
   document rather than only its status, and why it caught the second loop.

2. **Two broken links on the login page.** `/user/register` 404'd because
   registration was off, and "Forgot password?" pointed at `/user/password-reset`,
   which is registered POST-only — a GET returns 405. The human-facing recovery
   page is `/user/recover`. Fixed by enabling registration (pulled forward from
   Phase 6, see below) and by overriding the login template.

### Findings

- **The kernel's `sitemap.xml` emits relative URLs.** `<loc>/news</loc>`, where
  the sitemap protocol requires an absolute URL. It also lists items only, so
  every listing route is missing. *Trovato-side.* The site cannot fix it in place:
  the kernel registers `/sitemap.xml` and axum panics on a duplicate route, so a
  plugin declaring it would take the process down at startup. The site serves a
  correct one at `/sitemap/pages.xml` instead, and Phase 8's proxy maps
  `/sitemap.xml` onto it.
- **The kernel's login page ships an inline script its own CSP blocks.** The
  passkey ceremony is an inline `<script>`; the CSP is
  `script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net` with no
  `'unsafe-inline'`. Verified in a browser: the console reports the violation and
  the passkey button stays hidden. Passkey sign-in does not work on a default
  install. *Trovato-side.* The site's login override serves the same code from
  `/static/js/passkey-login.js`, where `'self'` covers it.
- **"Forgot password?" is a dead link in the kernel.** It points at
  `/user/password-reset`, which `password_reset::router` registers as `post` only.
  `/user/recover` is the page a person is meant to reach. *Trovato-side.*
- **Gather cannot link to a friendly URL.** A relationship joins on column
  equality, and the alias join is an expression
  (`url_alias.source = '/item/' || item.id::text`); `includes` matches on plain
  fields too, and no Tera filter resolves an alias. So every gather listing links
  to `/item/{uuid}` — the kernel's own `query--blog_listing.html` does exactly
  that. *Trovato-side.* What the site does about it: canonical URLs and every
  sitemap entry are the alias, so what a crawler indexes is the friendly path; and
  the front page's listing, which the site plugin renders rather than Gather,
  does link to aliases. That asymmetry is the demonstration that the data is
  there and only the query layer cannot reach it.
- **`elements/comments.html` is not in the image.** `trovato_comments` is enabled
  by default and the kernel logs `failed to render the comment thread … Template
  'elements/comments.html' not found` on every item view. *Trovato-side;* Phase 6
  supplies the template.
- **The kernel's field naming, again.** Its own `gather/row.html` reads
  `row.summary`, a top-level key no item has — a summary lives at
  `row.fields.summary`. Both listing templates are overridden partly for this.

### Decisions

- **`/learn` will use `trovato_book`.** It gives an ordered hierarchy with
  previous, next and up links, which is what a documentation series is, and the
  alternative is a docs content type that reimplements it. The tradeoff: a book's
  tree lives in the plugin's `book_page` table, which is not a config entity, so
  `/learn`'s structure is not reproducible by `config import` alone. It is
  reproduced by re-running the Phase 4 documentation refresh, which is idempotent
  and which has to run anyway — the pages themselves are generated from the kernel
  repository and could never have been config either.
- **Registration was enabled in this phase, not Phase 6.** One config variable,
  to close a 404 the site's own login page linked to. Phase 6 still owns what
  registration then does: verification posture, rate limits, and what a new
  account may post.
- **Author pages are a page, not a query.** A gather query filtered by author
  would need the author's UUID, which the installer assigns and which therefore
  differs on every install — it cannot appear in config or in a template. So
  `/authors/jeremy-andrews` is a page item and the blog byline links to it by path.
- **The blog archive groups by year in the template.** Gather has no `GROUP BY`
  and no aggregates. The rows arrive newest-first, so the template emits a heading
  when the year changes — a presentation decision made where presentation
  decisions belong.

### Deferred

- Page copy is `PLACEHOLDER-PHASE-5` on `/get-started`, `/learn`, `/rust`,
  `/community`, `/accessibility`, `/comment-policy`, `/authors/jeremy-andrews`
  and `/why`. Gate 5 greps for that marker.


## Gate 4 — documentation import and the machine-readable surface

**Attempt 1 — 2026-08-24 — PASS (2 fix loops)**

| Check | Result |
|---|---|
| All documentation pages render with highlighting | PASS — 36 pages; `bash`, `rust`, `json`, `sql`, `toml` and `yaml` all tokenised, an unknown language renders as plain code |
| Internal links between documentation pages resolve | PASS — a crawl of 181 pages found zero 404s; 62 links were rewritten to site paths and 54 left pointing at GitHub, and the crawl followed every one of the 62 |
| Raw-markdown URLs serve | PASS — `/learn/raw/{slug}` returns `text/markdown; charset=utf-8` for all 36 |
| The refresh job re-run produces no spurious diff | PASS — `docs-import --check` reports 0 files written, 0 stale; `git status config/docs` is clean after a second run |
| llms.txt serves and its links resolve | PASS — `text/plain; charset=utf-8`, 59 lines, 79 site URLs, all reached by the crawl |
| JSON-LD still emitted | PASS — the SEO plugin's `Article` block is unchanged on item pages |
| Config round-trip, including the generated set | PASS — 51 hand-written and 72 generated entities, every declared key unchanged |

### The two fix loops

1. **Two queries had a literal backslash where a line continuation belonged.**
   Postgres answered `syntax error at or near "\"`, the tap logged and returned
   nothing, and `/llms.txt` rendered "The documentation has not been imported
   yet" over a database holding 36 documents. Silent, and it looked like an empty
   result rather than a broken query. There is now a test asserting no query
   string contains a backslash or a newline.

2. **One paragraph pushed the page sideways at 360px.** A mirrored tutorial had a
   long unbreakable token in prose — an inline `code` holding a path — measuring
   455px inside a 328px column. `overflow-wrap: break-word` on the body and
   `anywhere` on inline code; code blocks keep `normal` and scroll inside their
   own box, so the source stays copyable.

### How the mirror works, and why

The mirror is a native Rust binary, `tools/src/docs_import.rs`, run by CI and by
hand. It fetches each document from `raw.githubusercontent.com` at the pinned tag,
renders it, and writes items and aliases into `config/docs/`, which is committed.
A deploy imports them like any other config. Production therefore depends on
nothing that runs on this machine, and `--check` in CI fails the build if the
mirror has drifted from the tag.

Three designs were tried and abandoned first, each for a concrete reason:

- **A `tap_cron` job in the site plugin.** The natural answer, and it needs to
  write items. The `item-api` host interface declares `get-item` and `save-item`,
  but the SDK ships no bindings for either and no plugin in the kernel tree uses
  them, so this would have meant hand-writing the ABI against a documented but
  unexercised surface. *Trovato-side finding.*
- **Rendering markdown in a template with the kernel's `markdown` filter.** The
  filter runs pulldown-cmark and then `ammonia::clean` with ammonia's defaults,
  which strip `class` from `<code>` and from every `<span>`. Verified directly
  against ammonia 4: `<pre><code class="language-rust">` comes back as
  `<pre><code>`. So the filter cannot produce highlighted code and cannot even
  preserve the language hint a client-side highlighter would need.
  *Trovato-side finding.*
- **Storing pre-rendered HTML in an item body.** `full_html` on the item render
  path is downgraded to `plain_text` and escaped; `filtered_html` strips the
  classes. And a field holding raw markdown cannot simply be ignored, because
  `routes/item.rs` renders *every* field, a bare string included, as
  `<div class="field"><strong>label</strong>: …`.

What works is that a template receives `item` and can read `item.fields` directly.
`elements/item--docs.html` ignores `children` entirely and renders
`item.fields.html | safe`. The consequence, worth knowing: a `tap_item_view`
output would not appear on a documentation page either.

Highlighting is syntect used as a lexer with its themes discarded —
`ClassedHTMLGenerator` emits `tok-`-prefixed scope classes and `static/css/code.css`
colors them from the site's tokens. So code follows the reader's color scheme, and
the seven code colors in each scheme are checked by the same `cargo test` as the
rest of the palette. A syntect theme baked into the HTML could do neither.

### Findings

- **`mime_from_path` has no case for `.md`, `.txt`, `.xml` or `.webp`.** They are
  served as `application/octet-stream`, which a browser downloads rather than
  opens. So a site cannot serve markdown, plain text or a feed from `static/` with
  a usable content type. *Trovato-side.* Both the raw-markdown URLs and `llms.txt`
  are plugin routes for this reason, not static files.
- **`item-api` has no SDK binding.** `get-item` and `save-item` are documented in
  `crates/plugin-sdk/src/host_errors.rs` and registered by
  `crates/kernel/src/host/item.rs`, and nothing in the SDK or in any shipped
  plugin calls them. *Trovato-side.*
- **The rate limiter makes the site hard to verify.** A 181-page crawl and a
  36-screenshot pass both tripped the 100-per-minute limit repeatedly, because
  static assets count. The crawler now fetches documents only and aborts every
  subresource, and both it and the screenshot pass honour `retry-after`. That is a
  reasonable thing for a crawler to do anyway; it is a workaround here.

### Decision reversed

**`/learn` does not use `trovato_book`.** Phase 3 chose it for the ordered
hierarchy. Once the documentation became generated items whose order is known at
generation time, the book bought nothing: the generator writes each page's
previous, next and up links into its own fields, so navigation is static, needs no
query, and — unlike `book_page` — round-trips through `config export`. The
hierarchy trovato_book would have provided is one level deep here, which is a list.


## Gate 5 — copy

**Attempt 1 — 2026-08-24 — PASS (1 fix loop)**

| Check | Result |
|---|---|
| Every page has real copy | PASS — nine pages written: the front page hero and its two proof blocks, `/why`, `/get-started`, `/rust`, `/community`, `/accessibility`, `/comment-policy`, `/authors/jeremy-andrews`, and `/search` |
| Zero lorem, zero TODO markers | PASS — a test over the whole config set fails on `PLACEHOLDER`, `TODO`, `Lorem ipsum`, `FIXME` or `XXX` in any reader-visible copy |
| Claims audit: superlatives | PASS — a grep across every page for `blazingly`, `enterprise-grade`, `batteries included`, `lightning`, `10x`, `world-class`, `cutting-edge`, `best-in-class`, `revolutionary` and `seamless` returns nothing |
| Claims audit: numbers | PASS — every number in the copy enumerated and traced. Release versions and dependency versions read from the kernel's `Cargo.toml`; PostgreSQL 16 and Redis 7 from its INSTALL; ports 3000 and 3001 from its README; 360 and 1280 are the widths the screenshot pass actually uses; WCAG 2.2 is the target named. No performance number appears anywhere |
| Register spot-check | PASS — read next to the kernel's README and CONTRIBUTING; first person where it is Jeremy's history, plain declaratives, and the honesty sections kept |
| Crawl still clean | PASS — 183 pages, no 404s, no raw dumps |

### The fix loop

**`/why` served a placeholder while its copy sat at a URL nothing linked to.**
The copy was written into a new item rather than into the item the `/why` alias
points at, so the site had two pages titled "Why Trovato": the old one with the
alias and the new one with the words. Every file involved was valid; the set was
wrong, and no per-file check could have seen it.

`checks/tests/content.rs` now holds six checks over the set as a whole: every
alias points at an item that exists, no item is orphaned (an item with no alias
is still reachable at `/item/{uuid}` and still appears in the sitemap), no two
items share a title, no two aliases share a path, no placeholder survives, and no
published prose carries dash punctuation.

### Decisions

- **No em dashes, en dashes or double hyphens in published copy.** They read as
  machine writing, and this site is written in one person's voice. Two exemptions,
  both in the test: a mirrored document is somebody else's prose reproduced, and
  repunctuating it would make it a paraphrase; and a YAML comment is written for
  whoever edits the file, never served, and follows the kernel repository's own
  style, which uses em dashes freely (96 of them in its CHANGELOG). A double
  hyphen inside `<code>` or `<pre>` is a command-line flag and is exempt for that
  reason, which the test implements by blanking code spans before it looks.
- **Search is called search.** The widget's class names carry a product name that
  belongs to Tag1; none of it reaches anything a reader sees. Whether the site
  should use that name in its copy is Jeremy's to decide and is in the completion
  report as a gate, not assumed either way.
- **The `/search` page says what actually leaves the browser.** Keyword search
  runs locally in WebAssembly against a static index and sends nothing anywhere.
  Without JavaScript the form submits to a server-side full-text query. The two AI
  stages run on the server and send the query and the retrieved snippets to the
  configured provider. The page says all three separately, and says that this site
  has no provider configured today, so those two stages do not run.
- **Code samples in CMS-authored copy are not syntax-highlighted.** `filtered_html`
  allows `pre` and `code` and strips every class, so a token span cannot survive.
  The mirrored documentation is highlighted because it is generated and rendered
  by the site's own template. The two look slightly different, and the difference
  is real rather than an oversight.

### Findings

- **An unmeasured claim in the plan turned out to be wrong.** The plan said Clay
  on Cream passes for large text and buttons only. Measured, it is 4.95:1, which
  clears AA for body text. Recorded at Gate 2, and worth repeating here: the
  claims audit is not only about the copy.


## Gate 6 — community: accounts, comments, moderation

**Attempt 1 — 2026-08-24 — PASS (2 fix loops)**

| Check | Result |
|---|---|
| A fresh registered account can comment | PASS — registered through the form, logged in, and the comment form is offered; an anonymous visitor gets the log-in prompt instead |
| The comment is held pending | PASS — stored at status 2, and the author is told it is waiting |
| Invisible to anonymous | PASS — the marker does not appear on the page for a visitor with no session |
| Visible in the admin queue | PASS — `/admin/content/comments` lists it with Approve and Spam controls |
| Approval publishes it into the rendered thread | PASS — status 1, and an anonymous visitor then sees it with its author's name |
| The fail-closed test passes | PASS — `./scripts/check-moderation.sh`; and it exits 1 when the guarantee is broken, verified by flipping `comment_default_status` to `published` and watching it catch that |
| Rate limits on registration | PASS — measured: the fourth registration from one IP returns 429 with `retry-after: 3600` |
| Rate limits on comment POSTs | PASS — measured: four comments succeed, the fifth returns 429 |

### How the moderation pipeline is put together

Everything except one template already shipped in the kernel image, so this phase
enabled and configured rather than built:

- `trovato_comments` provides the threaded comments, the admin queue and the
  permissions.
- `trovato_spam` provides the pipeline the plan describes, tap for tap:
  `tap_comment_insert` pushes a classification job, `tap_cron` drains it, and
  `tap_queue_worker` runs under the background principal
  (`ai_background = true`, `host_interfaces = ["logging", "queue", "ai-api", "db"]`,
  `db_tables = ["comment"]`, no `raw_sql`) and writes the verdict back.
- The trust ladder is the kernel's, with the threshold the plan asked for as its
  default: `comment_trust_threshold` is 3, and the classifier still runs on a
  trusted account's comments and can unpublish one afterwards.

What the site added: `comment_default_status: pending`, the trust threshold, the
`post comments` and `edit own comments` permissions on the registered-user role,
and `elements/comments.html`, which the kernel resolves for every item page and
does not ship.

### Fail closed, demonstrated rather than asserted

This stack has no AI provider configured, which is the failure the policy is about.
Observed: the job is queued, the queue worker traps, `plugin_queue` records
`tap_queue_worker failed (trap or error result)`, and the comment stays at status
2. Nothing publishes.

`scripts/check-moderation.sh` performs that sequence and asserts it: register (or
reuse), log in, post, drain the queue, then check three things — the comment was
stored, it is not published, and an anonymous visitor cannot see it. It was then
verified to fail: with `comment_default_status` flipped to `published` it exits 1
with "the comment was PUBLISHED after the classifier failed", and with the value
restored it exits 0.

### The two fix loops

1. **A role file without `created` takes the whole import down.** `ConfigItem` and
   the other entities give `created` a serde default; the role deserializer does
   not. The error is `missing field 'created'`, and because import validates the
   whole set before writing anything, one role file failed 54 entities.
   *Trovato-side.*

2. **The round-trip check failed on a permission list that had only been
   reordered.** The exporter writes permissions sorted; a hand-written file lists
   them in whatever order made sense. A role's permissions are a set, so the
   checker now compares that one key order-insensitively. Everything else keeps
   its order, because a gather query's `sorts` and `filters` do not mean the same
   thing rearranged.

### Findings

- **Email verification cannot be completed without SMTP, by design.** Registration
  creates a blocked account and logs `SMTP not configured; verification email not
  sent`. The database stores only the token's *hash*, so there is no way to
  recover the link from the server: the plaintext existed only in the email. That
  is correct, and it means the account activation in `check-moderation.sh` is the
  one step in that script a visitor could not perform. Real SMTP credentials are
  a Jeremy gate.
- **No AI provider is configured, so classification never returns a verdict.** The
  pipeline is enabled and inert, which is the state the plan asked for. Which
  provider, at what token budget, is a Jeremy gate. Until it is answered, every
  comment from an unproven account waits for a person, and the site says so on
  `/comment-policy`.
- **A registration attempt is rate-limited per IP at three an hour.** Reasonable
  for a public site and awkward for a check that registers: `check-moderation.sh`
  reuses one fixed account for that reason, and clears its comments first so the
  trust ladder cannot make the check pass for the wrong reason.


## Gate 7 — accessibility and performance posture

**Attempt 1 — 2026-08-25 — PASS (3 fix loops)**

| Check | Result |
|---|---|
| An axe job runs in CI against the compose site and passes on the full page set | PASS — a `site` job stands the stack up with `run.sh --fresh --proxy` and runs the crawl, axe, the render pass, the moderation check and the config round-trip; `npm run a11y` reports no violations on 18 page renders |
| Every template family covered | PASS — front page, content page, both listings, documentation index, documentation page, contact form, search, log-in; each in both colour schemes |
| Cache-control on anonymous pages, confirmed by header inspection | PASS — `public, max-age=60, stale-while-revalidate=600` with `Vary: Cookie`; a request carrying a session gets `private, no-store`; documents get an hour; the site's static files an hour and its fonts a week |
| Every claim on /accessibility is one this run verified | PASS — the page was rewritten against what the build now checks, and what it cannot check is listed as such |

### What axe found, and what was wrong

Sixteen violations on the first run, five distinct causes, all real:

1. **`link-name`, on nine page renders.** The site name was the alternative text
   of an image, and the branding link holds two images: one for each colour
   scheme, with the other hidden by CSS. In dark mode the stylesheet hid the only
   image that had a name, so the link had no accessible text at all. Fixed by
   putting the text in the link and making both images decorative. A name that
   depends on which stylesheet rule won is not a name.
2. **`empty-heading`, on the front page in dark mode.** The same mistake in the
   `<h1>`, which is the wordmark. Same fix.
3. **`page-has-heading-one`, on the contact page.** A themed plugin response hands
   the kernel a title and a body, and `render_page` puts the title in the context
   and leaves it to the theme. The kernel's own `page.html` does not render it
   either, so *every* themed plugin page on a stock install ships without a
   level-one heading. Fixed with `templates/page--contact.html`, which is what the
   theme engine resolves for that path. *Trovato-side finding.*
4. **`scrollable-region-focusable`, on documentation pages.** A code block that
   scrolls sideways could not be scrolled without a mouse. Fixed with
   `tabindex="0"` and a name.
5. **`landmark-unique`, twice.** Two search landmarks on the search page with no
   names, and then, after the fix above, a hundred code blocks each marked
   `role="region"` with the same name. Fixed by labelling the two search forms and
   by dropping `role="region"`: a scrollable region has to be focusable, it does
   not have to be a landmark, and a page with a hundred landmarks does not have a
   landmark list.

### The front proxy

Three things the kernel cannot do for itself, so the proxy does them, and it is
the same `deploy/Caddyfile` locally and in production with two environment
variables changed:

- **It serves the site's own `/static`.** Measured: 150 consecutive requests for a
  stylesheet through the proxy, all 200. Direct to the kernel the 101st is a 429.
  Anything the site does not carry falls through to the kernel, which is where the
  image's own css and js live.
- **It sets Cache-Control on HTML**, which the kernel sets on static files and on
  nothing else.
- **It maps `/sitemap.xml`** onto the one the site generates, since the kernel owns
  that route and emits relative `<loc>` values.

### The three fix loops

1. **The moderation check could not run after the other checks.** Its first
   request is a GET, and a crawl and a screenshot pass had already spent the
   hundred-a-minute budget. It now retries a 429 the way the header asks, as the
   crawler and the screenshot pass already did. Its first retry helper also
   swallowed the response body by owning `-o`, which cost three registration
   attempts against a three-an-hour limit before that was noticed.
2. **The proxy shared one rate-limit bucket with everybody.** Behind a proxy every
   request arrives from the proxy, so the whole site was one bucket of 100 a
   minute. Fixed with `TRUSTED_PROXIES` naming the proxy, which needs a fixed
   address, which needs a fixed subnet: all three are now in the compose files.
3. **A wrong conclusion, corrected.** The first reading of the evidence was that
   the kernel honours `X-Forwarded-For` from an untrusted peer, which would have
   been a security defect worth reporting. It does not. Requests reaching a
   container through a published port arrive from the network gateway rather than
   from `127.0.0.1`, so the peer really was trusted; and Caddy replaces a client's
   `X-Forwarded-For` with the address it saw, so the spoofed headers in the test
   were correctly discarded. Both halves behave as documented. What the test was
   measuring was one client with three names.

### Findings

- **A themed plugin page has no level-one heading.** See above. *Trovato-side.*
- **The contact form does not associate its errors with its fields.** A failed
  submission renders a `<ul class="contact-errors">` above the form; the fields
  carry no `aria-invalid` and no `aria-describedby`, and the list has no
  `role="alert"`, so a screen reader is told there is a problem and not which
  field has it. The markup belongs to `trovato_contact` and this site does not
  patch the kernel. *Trovato-side; scoped out and stated on /accessibility.*
- **The kernel measures request time and never sends it.**
  `middleware::query_profiler::track_request_timing` sets a `Server-Timing` header
  and logs slow requests, it is exported from `middleware::mod`, and nothing
  applies it to the router. Verified: no `Server-Timing` header is sent, on any
  response. *Trovato-side.*
- **A render-time footer is therefore not possible.** The template context carries
  fifteen keys and none of them is a duration, and the header that would carry one
  is not sent. Where that information belongs for an operator is the proxy's
  access log, which has it. No performance number appears anywhere in the copy.
- **`TRUSTED_PROXIES` takes addresses, not ranges.** Fine for a fixed proxy;
  awkward for anything autoscaled, and worth knowing before the hosting decision.
  *Trovato-side.*

### For the deployment

**The kernel's port must not be published in production.** Locally it is bound to
127.0.0.1 so that `run.sh` can drive the installer and the checks can reach it.
In production only the proxy listens, because a caller that can reach the kernel
directly is a caller whose forwarded address the kernel has no reason to doubt.
docs/DEPLOY.md carries this.


## Gate 8 — deployment for trovato.rs

**Attempt 1 — 2026-08-25 — PASS (2 fix loops)**

| Check | Result |
|---|---|
| The production profile boots locally end to end through the proxy | PASS — `./scripts/check-production.sh`: every page 200 over TLS, HSTS set, anonymous HTML cacheable for a minute, a page with a session marked private, fonts served by the proxy for a week, `/sitemap.xml` absolute, www redirecting 301 to the apex, plain HTTP redirecting to HTTPS |
| Only the proxy publishes a port | PASS — asserted against the merged production configuration, not against a running container |
| Every env knob is in the example file | PASS — 10 values marked `CHANGE ME`, every `${…}` the production compose files read is set |
| Every env knob is referenced in DEPLOY.md | PASS — a settings table naming each one, what it does, and what goes wrong when it is not set |
| A cold reader could deploy from the doc alone | PASS — see below |

### What the adversarial read found

Read back as somebody who has this repository and nothing else:

- **Nine commands were not copy-pasteable.** They said `docker compose ... exec
  -T postgres …`, with a literal ellipsis where two `-f` flags and an
  `--env-file` belonged. Replaced by defining a `dc` shell function once at the
  top and using it everywhere, which is shorter to read as well as runnable.
- **"This needs a Rust toolchain on the host" did not say how to get one.** Now
  it carries the rustup line, and says that `rust-toolchain.toml` pins the version
  and the wasm target so nothing else has to be chosen.
- **Fifteen settings were in the example file and mentioned nowhere in the
  procedure.** Now there is a table of every one.
- **Two counts were wrong.** "Four images" is five. The documentation set is 72
  files, which the doc now says, because an operator watching a 72-file import
  should be able to tell it finished.

### The two fix loops

1. **The check declared the kernel's port published when it was not.** It asked
   `docker compose port site 3000` without the production override files, so it
   was asking about the development stack. Now it reads the merged configuration
   and asserts that `proxy` is the only service with any published port at all.
2. **The check called a 502 healthy.** Its readiness loop accepted any response,
   and the proxy answers 502 the instant it is up and the kernel is restarting
   behind it. So it declared the site up a second after a restart and then
   reported every page as broken. It now waits for a 200.

### How production differs from local, and why each difference exists

`docker-compose.production.yml` is an override of the same base file the local
stack uses, so what runs in production is what was tested plus these differences
and no others:

- **Nothing but the proxy publishes a port.** The kernel believes
  `X-Forwarded-For` from an address in `TRUSTED_PROXIES`, and the proxy is in that
  list; a caller able to reach the kernel directly could claim to be any client
  and mint rate-limit buckets without limit. `check-production.sh` asserts it.
- **`restart: always`** rather than `unless-stopped`.
- **A real hostname and a real certificate.** `deploy/Caddyfile.production` adds
  the hostname, HSTS and the www redirect; everything about how the site is served
  is in `deploy/shared.caddy`, which both entry points import. One copy, so the
  two cannot drift.
- **HSTS without `preload`.** A year is a long promise and preloading is
  effectively irreversible. That is a decision to make on purpose.

The local proof runs the production files as written and changes three things a
laptop cannot have: the hostname is `localhost`, the certificate comes from
Caddy's own authority, and the ports are high ones. It runs in its own compose
project so it cannot disturb anything else, and it tears itself down.

### Findings

- **The site plugin has to be built before deploying, and that needs Rust on the
  host.** There is no published artifact for it, because there is no plugin
  registry and no package format — the same gap `/why` describes. The document
  says the build can happen anywhere and the two-file `overlay/` copied across.
- **First boot is not fully scriptable, on purpose.** The installer sets the
  administrator's password, and a password that came from a file in a public
  repository is a password everybody has. It is the one browser step.


## Gate 9 — final review, translations, and the report

**Attempt 1 — 2026-08-25 — PASS (4 fix loops)**

| Check | Result |
|---|---|
| Copy reconciled against what shipped | PASS — `/comment-policy` rewritten: it described a classifier that runs and a provider that receives text, and neither happens today; `/accessibility` was already reconciled in Phase 7 |
| Italian translations of the core pages | PARTIAL — four of five. `/it/why`, `/it/get-started`, `/it/community`, `/it/accessibility` all serve translated titles and bodies. The front page cannot be translated on this kernel; see below |
| Full-site crawl, both languages | PASS — 191 pages from `/`, `/llms.txt` and the Italian entry point: no 404s, no 5xx, no raw dumps, every page themed and navigable |
| Clean-room rebuild | PASS — every container and volume destroyed, then `./scripts/run.sh --fresh --proxy`: 24 seconds to a populated site, and every gate re-run against it |
| The scratch Trovato clone is clean | PASS — `git status --porcelain` empty, still at `v0.101.0`. No file in the Trovato tree was modified at any point |
| Launch checklist committed | PASS — `docs/LAUNCH.md`, 18 ticked with the command that checks each one, 16 unticked and attributed |
| Report written and pushed | PASS — this ledger, and the completion report |

### Translations: what works, and the three things that do not

The Italian pages work. What they cost was finding out that three separate parts
of the translation story are missing on v0.101.0, each verified rather than
inferred:

1. **Nothing can write a translation.** The kernel reads `item_translation` and
   overlays it correctly. Nothing populates it. `config import` stores a
   per-language field map verbatim in the item's own `fields`, where the item
   renderer looks for a `value` key, finds a language code, and renders the field
   as nothing *in every language* — observed: putting the tutorial's own
   `{en: …, it: …}` shape into a page blanked the English page too. The two admin
   routes are registered `GET` only, and both 500 because their templates are not
   in the image. There is no API endpoint. *Trovato-side.*

   What the site does: the translations live in a config variable and the site
   plugin's `tap_cron` copies them into `item_translation`, writing only what
   changed and removing what configuration no longer declares. That is the one
   kernel table this plugin writes and it is declared in `db_tables`.

2. **A plugin cannot read a variable outside its own namespace.**
   `variables_get` prefixes every key with `plugin.{plugin_name}.` before looking
   it up, so `config/variable.site_base_url.yml` was a file nothing ever read. It
   fails silently: the call returns the default that was passed in, and the
   default happened to be the right answer, so the sitemap was correct for four
   phases by luck. Both variables are now named `plugin.trovato_site.…`.
   *Trovato-side, and the thing worth knowing is the silence.*

3. **The front page cannot be translated at all.** `routes/front.rs` renders the
   configured front-page item without calling `apply_translation_overlay`, which
   `routes/item.rs` does call. So a front page is always in the default language
   however the reader asked. The Italian front page was written and then removed
   from configuration rather than left as data nothing reads. *Trovato-side.*

### Two more, found while trying to link the languages together

- **`<html lang>` is always the default language.** `routes/item.rs` inserts the
  resolved `active_language` into the context and then calls
  `inject_site_context`, which overwrites it with the site default. The comment
  there says "route handlers may override active_language"; the handler sets it
  first and the helper clobbers it. Observed: an Italian page whose body is
  Italian declares itself `lang="en"`. `text_direction` is clobbered the same way,
  which would matter more for a right-to-left language than it does here.
  *Trovato-side.* The consequence for a theme is total: no template can render
  anything conditional on the language, which is why the Italian pages link to
  each other in their own copy rather than through a footer block.
- **`hreflang` alternates cannot be built.** The kernel has
  `build_hreflang_links`, which produces exactly them, and nothing calls it: it is
  reachable only from its own tests, so `hreflang_links` is never defined.
  Building them in a template needs the page's reader-facing path, and for an item
  page the context does not carry one — `routes/item.rs` resolves the alias into a
  local `canonical_path`, uses it for the absolute `page_meta.canonical`, and
  inserts only the absolute form. Emitting alternates pointing at `/item/{uuid}`
  would tell a crawler that a page's canonical URL and its alternates are
  different addresses, which is worse than emitting none. *Trovato-side; the site
  emits none and says why in the template.*

### The four fix loops

1. **A per-language field map blanked the page in both languages.** The shape the
   kernel's own tutorial uses in config is not the shape the item renderer reads.
2. **The translation sync read an empty variable and did nothing, silently.** The
   namespacing above. It took adding a log line saying how many bytes it had read
   to see it: "read 2 bytes", which is `{}`, the default.
3. **`tap_cron` with the wrong signature runs and does nothing.** The first
   version was `fn tap_cron() -> String`. It compiled, exported, was dispatched,
   and the kernel logged `tap_cron completed` — with the body never running. Every
   cron tap in the kernel tree is `fn tap_cron(input: CronInput) -> Value`.
4. **Two template edits served a raw field dump.** Both were unbalanced Tera after
   a scripted replacement, and both were caught by size: a page that should be
   12 KB came back as 5 KB. This is the failure mode the crawler was built for in
   Phase 3 and it is still the easiest one to cause.

### The clean-room rebuild

```
docker compose -p trovato-site -f docker-compose.yml -f docker-compose.proxy.yml \
    down -v --remove-orphans
rm -rf overlay
./scripts/run.sh --fresh --proxy
```

24 seconds. Then, against that build: 8 test suites green, 191 pages crawled
clean, axe with no violations on 18 renders, 36 screenshots with no overflow and
nothing off-origin, moderation failing closed, 126 config entities round-tripping
unchanged, and the documentation mirror matching the pinned tag.

`run.sh` now runs cron once before it finishes, so the translations are in place
when the command returns rather than up to a minute later.

## Gate 10 — the visual rework

**Goal:** the site was text-heavy and visually flat. Rework it with imagery and a
more modern surface without breaking a single existing gate: same palette, same
tokens-only stylesheet discipline, same origin policy, same behaviour with
JavaScript off and motion reduced.

### What was built

- **An illustration system, generated.** `static/art/gen_art.py` draws fourteen
  SVGs in the mark's own language: monoline strokes, round caps, and exactly one
  filled clay circle per piece — the found-dot. Text inside a drawing is greeked
  (drawn as strokes), so one file serves English and Italian alike. Each standalone
  file carries its own `prefers-color-scheme` block, verified to apply even when
  the SVG is loaded through `<img>`, which is how every filtered body has to load
  it. The script is the source of truth, exactly as `assets/brand/gen_final.py`
  is for the brand; the SVGs are output.
- **A front page with a hero, three claim cards, a screenshot band, and three
  illustrated proofs.** The hero's illustration is the one inline SVG (in
  `elements/item--front_page.html`, template-owned markup): it draws with the new
  `--art-*` tokens and plays the page's one entrance — the search path draws
  itself, the dot lands. The screenshot band is honest about what it is: three
  *sketches* of the admin screens, captioned as sketches, linking to the tutorial
  for the real pixels.
- **Per-page banners through template suggestions.** The kernel resolves
  `elements/item--page--{id}` before `item--page` (theme/engine.rs), and item ids
  are fixed in config, so five pages get an illustrated header from a template of
  their own while their bodies stay `filtered_html`. Translations overlay fields
  on the same item id, which is why the Italian pages get the banners for free.
- **Cards for every listing** — blog, news, the docs index, the front page's
  recent posts — with the found-dot in the corner that takes the accent on hover.
  The recent-posts markup belongs to the site plugin and was not touched; the
  cards hang entirely off the classes it already emits.
- **Credit where credit is due.** Every component in the stack table on /rust now
  links to its home, a paragraph below it credits the site's own additions
  (Inter, JetBrains Mono, syntect, pulldown-cmark, axe-core, Playwright), and the
  footer carries a linked "Built with" list on every page.
- **The modern surface, behind guards.** Cross-document view transitions
  (`@view-transition`, header and footer pinned by name), a sticky translucent
  header (wide screens only — on a phone the wrapped header would eat a third of
  the viewport), `color-mix` with an `@supports` fallback, `text-wrap: pretty`,
  scroll-snap for the screenshot band on narrow screens, `::selection` in peach.
  The reduce block now also switches off the view-transition pseudo-elements,
  which the `*` selector does not reach.

### What the gates caught, and one thing they taught

1. **The dash test caught the first version of the front page.** The proofs
   inlined their diagrams as SVG painted with `var(--art-…)`, and a custom
   property's double hyphen inside served config prose is exactly what
   `the_copy_uses_no_dash_punctuation` flags. Same for two BEM modifier classes
   (`proof--split`). The fix was better than an exemption: the diagrams became
   `<img>` (their standalone files already carry both schemes), the classes
   became `proof-split`/`proof-flip`, and the em dashes in new copy were
   rewritten into this site's punctuation. The test read the new copy the way it
   reads everything, and it was right twice.
2. **Scroll-driven reveals were tried and rejected.** `animation-timeline:
   view()` fades sections in as they scroll into view — and leaves every
   below-fold section transparent in `shoot.mjs`'s full-page captures, because
   `captureBeyondViewport` renders without scrolling. A gate artifact nobody can
   read is worse than a page that does not shimmer. The one entrance the front
   page keeps finishes in about a second and a half and ends at the page at
   rest; both browser gates now wait it out before measuring.
3. **Two overflows at 360px, found at exactly the width the gate guards.** A
   grid item's `min-width: auto` let a code block's longest line set the proof
   column's floor (fixed with `min-width: 0`), and the stack table grew past the
   viewport the moment its components carried links (fixed with the same
   scroll-in-its-own-box treatment the docs tables already had).

### Checked here, and what still needs the real stack

Run against a template-level preview render (Jinja2 standing in for Tera, mock
context, the real stylesheets and art):

- axe-core, WCAG 2.0/2.1/2.2 A+AA plus best-practice, front page and seven other
  templates, both schemes: no violations.
- Horizontal overflow at 360 and 1280, both schemes, all previewed pages: none.
- The 36 `@contrast` annotations in tokens.css, re-computed independently: all
  pass; the dark scheme still overrides every role; the new `--art-*` tokens are
  literal hex in both schemes and carry no annotations, like `--border`,
  because decorative line work is not a control.
- The dash, placeholder and class-modifier sweeps over `config/`, re-implemented
  to the test's own algorithm: clean.

A preview render is not the kernel. Before this gate can be called passed, the
full set must run against a real build: `cargo test --all`, `npm run crawl`,
`npm run a11y`, `npm run shoot`, the moderation and roundtrip checks, and the
docs-import check. Nothing in this rework touches the plugin, the config
entities' shapes, or any route, so the risk concentrates in the two browser
gates — which is where the checking above concentrated too.

### Gate 10, revised: real screenshots, and the bug behind them

The sketch "screenshots" did not survive review: drawn screens read as fluff
where real ones would carry weight. Chasing the replacement surfaced two real
defects in the documentation mirror, both older than this gate:

1. **The tutorial's images were never mirrored.** Every tutorial part
   references its screenshots as `images/part-NN/…`, relative to
   `docs/tutorial/` in the kernel repository, and nothing here ever fetched
   them — so all nine parts have been serving broken images since the mirror
   existed. `docs-import` now fetches every image a mirrored document
   references from the same pinned tag, writes it under
   `static/docs/images/`, rewrites the `<img src>` to match, and sweeps that
   directory for stale files like it sweeps `config/docs/`. Forty-one images,
   14 MB, committed like the rest of the mirror.
2. **The links wrapping those images pointed at a GitHub path that does not
   exist.** `resolve_link`'s fallback rewrote `images/part-01/foo.png` to
   `blob/{tag}/images/part-01/foo.png` — missing the `docs/tutorial/` the
   files actually live under — so every screenshot's click-through was a 404.
   An image link now resolves to the mirrored copy, the same place its
   `<img>` points.

The config under `config/docs/` was regenerated to match by applying the
identical rewrite to the committed files; `docs-import -- --check` against a
real toolchain must confirm the tool reproduces them byte for byte before
this gate closes.

With real pixels available, the sketches came out everywhere they pretended
to be screenshots: the front-page gallery now shows the tutorial's admin
content list, the Gather queries admin, and Ritrovo's themed front page,
cropped to card ratio from the top with the full capture a click away; Get
started shows the installer's actual welcome step where its copy describes
it; Why shows the real Gather admin. The line drawings that never claimed to
be screenshots — the hero, the three diagrams, the three banners, the three
icons — stay, and the four browser-and-terminal sketches are gone from the
generator and the tree.

### Gate 10, third finding: the index sorted its weights as strings

Reviewing the rework live surfaced a bug older than it: `/learn` opened its
tutorial section at Part 7, with Parts 1 through 6 filed at the bottom under
repeated section headings. Gather sorts `fields.weight` through a JSONB text
extraction, so the index renders in string order, and in string order `100`
(Part 7) sorts before `20` (Building your first site) sorts before `90`
(Part 6). The importer had been assigning `position * 10` — 0 through 350 —
since the mirror existed; the scramble was simply never looked at.

Fixed where the site can fix it: the importer now assigns `100 + position *
10`, so every weight is three digits and string order and numeric order are
the same order. A new test in `checks/tests/content.rs` pins the property,
because it silently breaks the day the manifest grows past ninety documents,
and a loud test beats a quietly shuffled index.

## Gate 11 — the kernel bump to 0.102.0

**Attempt 1 — 2026-09-18 — PASS (1 fix loop)**

This gate was run on a branch taken before Gate 10, the visual rework, was merged,
which is why the numbering steps over it rather than reusing the number. The two
are on one branch now, and the notes above and below both stand.

**Goal:** move the site from `v0.101.0` to `v0.102.0`, find out what the release
fixed, take out the workarounds it replaced, and find out what moving a release
costs when the plugin contract is frozen.

| Check | Result |
|---|---|
| The pin moves as one triple | PASS — SDK rev `20baa121810b5c656b3f80028335770069fab5e0`, tag `v0.102.0`, image `0.102.0`, `api_version` `0.102`, recorded above the pin in `Cargo.toml` |
| The plugin builds against the new SDK unchanged | PASS — no source change, `cargo build --release --target wasm32-wasip1 -p trovato_site` in 2.04s |
| The plugin loads on the new kernel | PASS — `trovato_site 0.1.0`, `api_version` `0.102` against kernel `0.102` |
| Clean-room rebuild | PASS — volumes destroyed and `overlay/` removed, then `./scripts/run.sh --fresh --proxy`: 22.5s, against 24.7s measured the same way on 0.101.0 minutes earlier |
| Findings 4, 5 and 18 fixed, and the workarounds out | PASS — three workarounds removed, each with the page as evidence |
| Finding 14 settled | PASS — could not reproduce, and now positively disproved |
| Every status on the twenty-two re-derived | PASS — 3 fixed, 18 open, 1 could not reproduce, all from the source at the tag |
| The Italian pages unchanged or better | PASS — same prose, minus the hand-built link paragraph; `lang`, alternates, canonical, switcher and menus all better |
| Every gate re-run | PASS — see the numbers below |
| The kernel was not edited | PASS — read-only throughout, every kernel fact taken from `git show v0.102.0:…` |

### What 0.102.0 fixed, and what came out of the site

Three of the twenty-two, and each one had a workaround with a name.

1. **Finding 4, `<html lang>` always the site default.** `inject_site_context`
   now fills the language in only when the route has not already set it. What
   came out: `templates/page.html` carried one hardcoded Italian link in the
   footer of every page, with a comment explaining that a per-page switcher was
   impossible because a template could not tell which language it was rendering.
   It is a real switcher now, built from `available_translations`, labelled in the
   language it points at, with the nav's `aria-label` following the page. The
   proof that the old comment was right and is now wrong: two `{% if %}`
   conditions on `active_language` that render differently on `/why` and
   `/it/why`.
2. **Finding 5, the front page never translated.** `routes/front.rs` applies the
   overlay now. What came out: the absence itself. The Italian front page was
   written during Gate 9 and deliberately not committed, because it would have
   been configuration nothing read, and the comment in
   `variable.plugin.trovato_site.site_translations.yml` said so. It is in
   configuration now, its two fields as bare strings because that is the shape the
   front-page item stores, and `/it/` serves it. Also out: the crawler's
   `--lang it` start path, which was `/it/why` because a bare language prefix was
   a 404 on 0.101.0 and the front page could not be translated anyway. It is
   `/it/` now, which is the address a reader who clicks the switcher lands on.
3. **Finding 18, `build_hreflang_links` reachable only from its own tests.** Both
   routes call it now. What came out: the `{# No alternate-language links. #}`
   block in `templates/base.html`, which is the site's own `base.html` overriding
   the kernel's and had dropped the tags the kernel's emitted; and the paragraph
   of hand-written cross-language links at the bottom of all four Italian bodies,
   `<strong>In italiano:</strong>` followed by three Italian links and an
   `<a hreflang="en">English</a>`. Those were the site's hand-built `hreflang`
   links, and they are what a reader saw instead of a switcher. A test now fails
   if a translation carries either string again.

### The fix loop: an alternate that named `/item/{uuid}`

Removing the base.html block emitted the kernel's alternates, and on the
language-prefixed pages they were wrong:

```
/it/why  <link rel="alternate" hreflang="en"  href="/item/0193b000-0003-…">
         <link rel="alternate" hreflang="it"  href="/it/item/0193b000-0003-…">
         <link rel="canonical"                href="https://trovato.rs/item/0193b000-0003-…">
```

Which is precisely the harm the removed comment had warned about: telling a
crawler that a page's canonical address and its alternates are different
addresses. `/why` was correct at the same moment, which is what made it findable.

Root cause, and it is the site's own omission rather than a kernel defect. The
item route resolves a page's canonical address with
`get_canonical_alias_with_context(source, stage, language)`, which filters
`url_alias` by the request's language exactly. Every alias this site declares
carries `language: en`. So on an `it` request the lookup found nothing and fell
back to `/item/{uuid}`, and 0.102.0 then built the alternates, the switcher and
the canonical out of that fallback. The forward lookup that serves the request,
`find_by_alias_with_context`, does fall back to `en`, which is why `/it/why`
served the right page the whole time and only its metadata was wrong.

The fix is four files: the four translated pages' aliases declared a second time
with `language: it`. The table's unique key is `(alias, language, stage_id)`, so
one path in two languages is the shape it is built for. Afterwards:

```
/it/why  <link rel="alternate" hreflang="en"        href="/why">
         <link rel="alternate" hreflang="it"        href="/it/why">
         <link rel="alternate" hreflang="x-default" href="/why">
         <link rel="canonical"                      href="https://trovato.rs/why">
```

`/it/why`'s canonical was `https://trovato.rs/item/0193b000-…` on 0.101.0 too, so
this loop fixed a defect that had shipped rather than one the bump introduced.

Two tests came out of it. `no_two_aliases_claim_the_same_path` is now keyed on
`(alias, language)`, which is what its own comment always said the database
constraint was. And `every_translated_page_has_an_alias_in_its_own_language`
fails if a translation arrives without its alias, which is the trap this loop
fell into.

### Two more things the bump paid for, unasked

- **The active navigation trail works on aliased pages.** `requested_path` is new
  in 0.102.0: the address as asked for, before a language prefix was stripped and
  before an alias was resolved. The site's own navigation matched on
  `current_path`, which on an aliased item is `/item/{uuid}` and equals no menu
  link, so `aria-current="page"` and the active class were absent on every page
  except the listings. Both appear now, on `/why`, `/get-started` and their
  Italian addresses, with a fallback for a route that does not set it.
- **A reader who logs in to comment comes back to the page.** Not a change here,
  a consequence of the alias fix: the comment form's return address was
  `/item/{uuid}` on a prefixed page and is the page's alias now. It is also why
  the crawl is three addresses shorter.

### Findings

New, all of them phrased for the kernel's backlog, none fixable from here, and
all seven recorded in `docs/REPORT.md` under "What the bump revealed":

1. `get_canonical_alias_with_context` has no default-language fallback while
   `find_by_alias_with_context` has one and documents why. The asymmetry is what
   the fix loop above cost.
2. A gather listing and a themed plugin page get no `available_translations`, so a
   theme can offer no per-page switcher on `/news`, `/blog`, `/learn`, `/search`
   or `/contact`. The site offers an entry-point link there instead.
3. `tap_item_view` is not told the language the page is served in, and
   `Item.language` is the item's own, so a plugin's output cannot follow the page.
   Visible as an English listing heading on the Italian front page.
4. A translated menu link keeps its default-language label unless the label is the
   target's exact default title, and nothing lets a site supply the translated
   label. Visible as "Why" over an Italian address.
5. `render_thread` builds its own context, with the item's default-language
   canonical and no `requested_path`, so the login link on `/it/why` returns a
   reader to `/why`.
6. `trovato_seo`'s JSON-LD carries the untranslated title on a translated page.
7. The site name and slogan are not translatable, so an Italian page carries an
   English slogan.

Three of the original twenty-two were themselves wrong in part, and the
corrections are recorded with the findings rather than quietly applied: finding
10's claim that import does not update `changed` (it does, from the file), finding
19's claim that no plugin uses `item-api` (`plugins/argus` hand-rolls a binding,
and did at 0.101.0), and finding 13's count of seventeen plugins (16 plugins, 22
menu entries, and the cause is that the frozen SDK's `MenuDefinition` has no
`handler_type` field at all). Finding 11's "every other entity defaults that
field" is imprecise too: they carry a bare `i64`, and `Role` is the outlier
because its `created` is a `DateTime<Utc>`.

Finding 14 is settled in the other direction. `elements/comments.html` is in the
0.102.0 image at `/app/templates/elements/comments.html`, and in the 0.101.0
image as well, so the original finding was wrong rather than fixed. The site still
supplies its own copy, which wins the name collision and is the markup the theme
is built around.

### What did not move

Eighteen of the twenty-two are open, and the reason is visible in the release
itself: `git diff --stat v0.101.0 v0.102.0` does not touch `middleware/rate_limit.rs`,
`host/variables.rs`, `routes/sitemap.rs`, `routes/static_files.rs`,
`middleware/security_headers.rs`, `middleware/query_profiler.rs`, the config
storage, the theme engine, `templates/user/login.html` or `trovato_blog`. Every
finding rooted in those files is unchanged by construction. 0.102.0 is the AI
assistant and the multilingual half; the rest of the list was not in its scope.

One of them reproduced itself during this gate: the accessibility pass and the
crawl both hit 429 on static assets and had to wait a minute, which is finding 1,
at 0.102.0, measured without trying to.

Finding 16 is open at 0.102.0 and fixed on kernel main 21 commits past the tag, so
it will arrive in the next release.

### The numbers, against Gate 9's

Both columns measured on the same machine in the same session, the 0.101.0 column
re-run rather than quoted, so the comparison is not against a remembered figure.

| Gate | 0.101.0 | 0.102.0 |
|---|---|---|
| Clean-room rebuild, volumes destroyed and `overlay/` removed | 24.7s | **22.5s** |
| Plugin build against the pinned SDK | — | 2.04s, no source change |
| Test suites | 8 green | **8 green**, 67 tests |
| Crawl from `/` and `/llms.txt` | 191 pages, clean | **188 pages, clean** |
| Crawl including the Italian entry point | 191 pages, clean | **188 pages, clean**, entered at `/it/` rather than `/it/why` |
| axe-core, one page per template family, both colour schemes | 18 renders, no violations | **18 renders, no violations** |
| Screenshots, both widths, both schemes | 36, no overflow, nothing unthemed, nothing off-origin | **36, same** |
| Config round-trip | 126 entities at Gate 9 | **133 entities** (61 in `config/`, 72 in `config/docs/`); 129 of them are Gate 9's set, and the four new ones are this gate's Italian alias rows |
| Moderation fails closed | PASS | **PASS** |
| Production profile over TLS, `./scripts/check-production.sh` | PASS | **PASS** — TLS, HSTS, the caching policy, the private session, the absolute sitemap, the www redirect, the HTTP redirect, and only the proxy publishing a port |
| Documentation mirror matches its pinned tag | PASS | **PASS** — 36 documents, 0 stale, still `v0.101.0` |

The three fewer crawled addresses are explained above: four
`/user/login?destination=/item/{uuid}` addresses collapsed onto the aliases they
should always have been, and `/it/` became a page.

Nothing broke on the bump. The one thing that had to be fixed was a defect of the
site's own that 0.102.0 made visible by building new output out of it, and the
plugin that the whole repository exists to ship compiled against the new SDK
without a line changing.

## Gate 12: the v24 copy, a sentence audit, and a review site on k3s

**Attempt 1, 2026-11-23: copy applied, loop stopped at its cap of 12 rounds**

**Goal:** every sentence the site renders says what a thing is and why a reader
cares before how it works, carries no stock writing tells, and is factually right
against the kernel at `v0.102.0`; and the site runs on the home k3s cluster for
review. The kernel and its pin are unchanged.

| Check | Result |
|---|---|
| The v24 copy on the seven main pages and the six other items | Applied; the five Italian overlays retranslated |
| "This site runs on a released Trovato" dated 2026-09-18 | Done (`created: 1789689600`) |
| Every sentence the repository authors audited | Done: 13 items, 5 overlays, templates, menu and Gather strings, plugin strings, alt text and captions |
| Writing loop (facts, newcomer reader, voice) | 12 rounds, must fixes by round: 70, 26, 7, 9, 7, 9, 5, 5, 6, 4, 1, 1; no two clean rounds in a row before the cap; round 12's one must fix applied and checked in the closing facts pass |
| Fact errors fixed beyond the appendix | Among them: the search explainer (search here is server-side PostgreSQL full-text only), the security reporting route (the advisory form is disabled), the config counts (72 more in `config/docs/`), the manifest length (42 lines), what 0.101.0 enabled, the four parts of the frozen contract, `plugin-api` and `request-context` descriptions |
| No dash in shipped prose | PASS, `checks/tests/content.rs` |
| `cargo fmt`, `clippy -D warnings`, `cargo test`, `docs-import --check`, wasm build | PASS locally and in CI |
| About at `/about` | Done: a second alias, canonical, with `/authors/jeremy-andrews` still answering; the plugin's queries join only each item's canonical alias, so nothing is listed twice |
| Review site | `deploy/k3s/`: namespace `trovato-site`, site, Postgres and Redis with their own volumes, LoadBalancer on `10.20.250.17` with `externalTrafficPolicy: Local`; crawl, a11y, shoot, round-trip and moderation run against it with `deploy/k3s/gate.sh` |

### Left open

- The appendix note that a normal web page must work without custom SQL is not
  solved by copy: the front-page listing still needs `raw_sql`, and fixing that
  is plugin or kernel work.
- `docs/REPORT.md` still says the documentation mirror is at `v0.101.0`; it is
  at `v0.102.0`.
- The `/learn` pages mirrored from the kernel were read with the same checklist
  and not edited; the findings belong in the kernel repository.

## Gate 13: a bold, visual front page and five claim pages

**Attempt 1, 2026-11-25: done in one pass**

**Goal:** the front page becomes a short, visual page: one lede, one supporting
line, a grid of eight bold claims with art, and the existing gallery and calls
to action, in English and Italian. Five new pages back the claims that need
more than a sentence. The kernel pin is unchanged.

| Check | Result |
|---|---|
| The feature paragraph, three cards and the `proof` deep dives | Replaced by a grid of eight claims (performance, security, privacy, languages, AI, search, openness, editors), each an icon, a headline and one sentence, the whole card a link |
| New pages | `/performance`, `/privacy`, `/languages`, `/ai`, `/search` (shipped at `/ai-search`; `/search` is the kernel's own live search route and could not be reused, see below) |
| New art | `icon-performance.svg`, `icon-privacy.svg`, `icon-languages.svg`, `icon-ai.svg`, `icon-search.svg`, drawn in `static/art/gen_art.py` in the existing illustration language; the four `shot-*.svg` cards now carry the gallery in place of the three real screenshots |
| Word count above the gallery | 176 words (hero and all eight claims) |
| Italian | The hero, all eight claims, the four gallery captions and all five new pages translated in `variable.plugin.trovato_site.site_translations.yml` |
| `checks/tests/content.rs` | `the_translated_pages_are_the_ones_that_were_promised` now expects ten; the config-count sentence in "This site runs on a released Trovato" moved from 20 to 30 URL aliases and from 13 to 18 content items, the only two prefixes the five new pages and their aliases touch |
| No dash in shipped prose | PASS |
| `cargo fmt`, `clippy -D warnings`, `cargo test --all` | PASS |

### Left open

- **`/search` was promised, `/ai-search` shipped.** The kernel registers
  `/search` directly (`.route("/search", get(search_page))`), not through
  `url_alias`; a claim page at the same path would either never resolve or
  shadow the site's working search feature. The claim card links to
  `/ai-search` instead.
- **No published performance number backs "ten pages to ten million."** Per
  `docs/LAUNCH.md`, no benchmark has been run; the EPYC harness exists and
  has not.
- **The AI claim and the search claim both depend on a provider nobody has
  configured yet.** Per `docs/LAUNCH.md`, without an AI provider, model and
  budget, the two AI stages of search do not run (search is keyword-only) and
  the assistant has nothing to call. Both fail safe, and `/ai` and
  `/ai-search` say what the feature does once a provider is set, not that one
  is set today.

## Gate 13b: the C7 front page, deployed and seen

**Attempt 1, 2026-11-25:** redeployed the review site on C7 and looked at it
in Chrome at 1440 and 390, light and dark. The community banner in the claim
grid rendered as a sliver inside a 56px square, so claim icons now share a
height and take their width from the art; the footer's Rust link answered
301 and now names `https://rust-lang.org/`; the browser gates take
`PLAYWRIGHT_CHANNEL=chrome`, because the bundled Chromium on the Studio has no
Local Network access. `deploy/k3s/gate.sh` passes all five gates, every front
page link answers 200, and the screenshots are in `docs/screenshots/c7/`
(`/search` is the kernel's search page; the search claim is `/ai-search`).
CI's shoot gate went red on main with C7: its front page loads twelve more
images, the kernel's limit of 100 requests a minute answered `site.css` with a
429 on the dark 1280 front page, and the unstyled search box read as unthemed.
Shoot now treats a 429 on any request a page makes as it already treated one on
the document: it waits as the header asks and reloads, and fails the page if
the limit still holds.
Two more gaps in the same retry: it stopped listening once the page reached
network idle, so an image requested while the page settled or was captured
could be refused and missed; and it read Retry-After with `Number()`, which
turns the header's HTTP-date form into an immediate retry. Load, settle,
measurement and capture now retry as one unit, and `scripts/ratelimit.mjs`
reads both forms of the header for shoot, a11y and crawl. `npm test` covers
both, with a fixture server, and runs in CI.

## C10: the review site moved off ks1, to kw3

**Attempt 1, 2026-11-26:** the review site's pods sat on ks1 (the manifests
required arm64 and excluded ks2 and ks3) and used 1.37 cores while idle. A
load-test arm that waits for ks1 to be quiet had failed that check about 100
times since 2026-11-25 21:52Z. All of it was the `site` container (1370m by
`kubectl top`). Two of its tokio worker threads were in state R with no system
call in progress, so they were spinning in user space, and each had about
24,000 s of CPU time. Postgres used 7m and Redis 13m.

**What spun.** The logs and the kernel source (v0.102.0, `20baa12`) tell the
same story. At 21:47:14Z ks1's kernel logged a SYN flood on port 8080, and
the site's Redis connections and DNS lookups failed for the next minute or
two. The cron run that began at 21:49:03 logged its first three cleanups and
never logged `processed queue items`. It was stuck in `process_queues`
(`crates/kernel/src/cron/tasks.rs:271`), whose `pop`
(`crates/kernel/src/cron/queue.rs:62`) opens a multiplexed Redis connection
with no timeout. The Redis client is opened without connect or response
timeouts (`crates/kernel/src/state.rs:276`, redis 0.27). The spinning was
inside that await, which never resolved; the redis crate itself was not read.
For the same reason the run's heartbeat (`crates/kernel/src/cron/mod.rs:622`,
`run_heartbeat`) kept renewing `cron:lock` to 300 s each minute. The lock
never expired, so every later tick logged only `cron triggered via HTTP` and
skipped the run (the skip logs at `debug`), and the cron poker's 30 s curl
timed out. Nothing in this repository's config causes or cures it. The fix
belongs in the kernel: a timeout on each cron task and on every Redis call,
and a cap on how long the heartbeat may keep a lock alive. That is reported
here and not patched.

**The move.** In order:
- `pg_dump -Fc` (54 items, 2 users), Redis's `dump.rdb` (checksum matched) and
  the uploads volume (empty: no files and no `file_managed` rows) copied to
  the Studio. Then every workload was scaled to zero. ks1 was clear of the
  namespace at 07:33:06Z.
- kw3 was chosen over kw2 because it had more CPU free after requests (920m
  against 670m). Both have room for the site's requests in memory.
- The image was built for linux/amd64 from main at `147aa39`, the squash of the
  C7b branch whose `30c7d1e` the site had been serving. The Dockerfile only
  copies files onto the multi-arch kernel image, so nothing was emulated.
- Every manifest, including the moderation check's, now pins
  `kubernetes.io/hostname In [kw3.pozza]` and tolerates
  `pozza/workload=plex:NoSchedule`. Requests and limits are unchanged.
- The Service went from `externalTrafficPolicy: Local` to `Cluster`. The kw
  nodes run no MetalLB speaker, so with Local nothing announced 10.20.250.17.
  A ks speaker now announces it and forwards to kw3.
- `apply.sh` builds amd64 and no longer relays the push through ks1. Without a
  `registry.pozza` login on the machine it stops and says so.
- After the restore, `/`, `/why`, `/news` and `/search?q=Drupal` all answered
  200, with 54 items and 2 users. Full-page screenshots are in
  `docs/screenshots/c10/`.
- `checks/tests/deploy_k3s.rs` loses
  `the_push_relay_never_touches_the_hosts_own_images`, which tested the relay
  that is now gone. Four tests replace it: the push is never relayed through
  a node, the build is linux/amd64, every manifest is pinned to kw3 and names
  no load-test or Minecraft node, and the Service is `Cluster`.

## Gate 14: Trovato 0.105.0, moderation on, no raw SQL, and a plainer Why page

**Attempt 1, 2026-11-26 (run C6)**

**Goal:** pin kernel 0.105.0; moderate the editorial types; move every read
and write in `trovato_site` off `raw_sql` onto the kernel's `query` and
`item-api` interfaces; make the Why page plain and true on 0.105.0.

| Check | Result |
|---|---|
| `v0.105.0` tag, `ghcr.io/jeremyandrews/trovato:0.105.0`, and the stage-move (`d0f3b85`), query-surface (`d1a5818`) and moderation (`73915f6`) commits in the tag | PASS |
| `host::query`, `list_translations`, `save_translation`, `delete_translation` at the tag | PASS, signatures as expected |
| Pin moved with `scripts/sync-kernel-release.sh --set-version 0.105.0` | PASS; `deploy/k3s/Dockerfile`'s default `KERNEL_IMAGE` is not written by the script and was moved by hand (`apply.sh` passes the real one) |
| Docs mirror refreshed with `docs-import` | PASS, `--check` clean |
| Moderation | `item_type.page.yml`, `item_type.blog.yml`, `item_type.news.yml` carry `moderation: true`; `docs` and `front_page` stay unmoderated; existing items stay published. The site has no non-administrator editor role, so no role was given transitions |
| Plugin manifest | `host_interfaces = ["logging", "variables", "query", "item-api"]`, `item_background = true`; no `db`, no `db_tables`, no `raw_sql`. The boot warning now names `trovato_scheduled_publishing, trovato_search` only |
| Before and after, fresh stack | Listing (EN, IT), `/llms.txt`, three raw docs and the translation rows identical. The sitemap holds the same 57 entries with the same `lastmod`; only the order of entries with equal `changed` differs, because the old SQL had no tie-break and the new definition sorts `changed desc, id asc` |
| `cargo fmt`, `clippy -D warnings`, `cargo test --all`, wasm build, crawl, a11y, shoot, comment moderation, config round-trip, production profile | PASS locally |

### Found

- **`host::query` does not work from cron on 0.105.0.** `CronService::background_services`
  (`crates/kernel/src/cron/mod.rs:1930`) builds the background `RequestServices`
  without `set_gather_service`, which only `state.rs:1098` calls for request
  services. Every `query` from `tap_cron` or `tap_queue_worker` answers -10
  (`ERR_NO_SERVICES`) whatever the manifest declares. The translation sync
  therefore lists item ids with `item-api`'s `query_items` instead.
- **`query_items` cannot return a mirrored `docs` item.** It returns whole
  items, and the largest `docs` item's fields are 637 KB against the SDK's
  256 KB output buffer. The sync reads stored translations for the declared
  items and every `front_page`, `page`, `blog` and `news` item, not `docs`.
  The old SQL saw every row of `item_translation`. So a translation of a
  `docs` item that the configuration never declared, or stops declaring, is
  not removed by the sync; the site declares none, and one would have to be
  deleted by hand until cron can run a query. (Gone in C17: on 0.106.0 cron
  runs `query`, the sync reads ids only and covers `docs`.)
- **Reads that fail now say so.** A sitemap or `/llms.txt` read that fails on
  any page answers 503 instead of a 200 holding the pages read before the
  failure, and a failed `/learn/raw/{slug}` read answers 503 instead of 404.
  The sync's id scan reads a failing window again one item at a time, so one
  item too large for the output buffer costs only its own id and the declared
  items still sync; it reads up to 10,000 items of a type and logs a warning
  when it stops short.
- **Config import has an `item_translation` entity on 0.105.0**, so the
  translations variable could become `item_translation.*.yml` files. Not done.
- **0.105.0 made four sentences on the main pages false:** the Why page's
  "five minimal system stubs" (six WASI functions now), "There's no rollback"
  on Why and "a failed upgrade is recovered from a backup" on `/get-started`
  (rollback is now the previous release on the newer schema), `/rust`'s sqlx 0.8
  and wasmtime 47 (0.9 and 49), and `/community`'s email reporting channel
  (`SECURITY.md` now names GitHub private vulnerability reporting).

### On the review site

- **Two 0.105.0 changes reached `deploy/k3s`.** The session cookie is always
  `Secure` unless `COOKIE_SECURE=never`, so no browser could sign in to the
  plain HTTP review site (on 0.102.0 it could not either; 0.105.0 adds the
  setting for exactly this case and refuses it with an https `SITE_URL`).
  `site.yaml` now sets it. And on SIGTERM the kernel keeps serving for
  `SHUTDOWN_DRAIN_SECS` (5 under Kubernetes), so `check-moderation.sh`'s
  restart polled `/health` on the old process and ran config import against a
  kernel that had not loaded the plugins (`item_type_fkey` on the front page).
  The restart now waits for the container's restart count to move.
- **The review site moved under this run.** Run C10 (PR #21) moved it to
  `kw3.pozza`, amd64, and recreated it from `main`; the first C6 apply, from
  `main`'s manifests, left every pod Pending. It was redeployed from this
  branch with C10's `deploy/k3s` in a scratch copy (plus `main`'s ks1 push
  relay, which C10's script drops), so it runs this branch on kw3. C10 has
  since merged, and this branch carries its manifests.
- Upgrade in place from 0.102.0: the first cron wrote the 3 changed Italian
  translations and left 7 unchanged; every published item stayed published.
- `deploy/k3s/gate.sh`: crawl, a11y, shoot, roundtrip and moderation PASS.
- A draft of `/comment-policy`: the anonymous page kept the published text,
  `/item/{id}/latest` showed the draft, `/admin/content/moderated` listed it,
  and after publishing the anonymous page showed it. The page was then
  restored by `config import`.
- The comment form posts (`POST /api/item/{id}/comments`, 303) and the comment shows.
- Screenshots: `docs/screenshots/c6-*.png`.

## C8: in-browser search on, every AI stage off

**2026-11-26.** Kernel pin unchanged at `v0.105.0`, which contains kernel PR 252
(`01495410be074d232b79b41cbcc6558757047ec8` is an ancestor of the tag), the
search settings model, and a `templates/search.html` with `scolta-config` and
`scolta.js`.

### What changed

- `templates/search.html` carries the kernel's search stylesheet (in the
  `head` block), the `scolta-config` data block and `scolta.js` (in the
  `scripts` block, before `search-init.js`), as the kernel's template writes
  them. `checks/tests/search_template.rs` reads the kernel's template at the
  pinned tag from `raw.githubusercontent.com`, as the documentation mirror
  does, and fails if any of the three is missing or differs.
- `config/variable.search.yml` ships the `search` settings: `expand`,
  `summarize`, `followup`, `analytics_enabled` and `sentiment_enabled` false,
  every other field at the kernel default, written out in full because the
  kernel falls back to all defaults (AI on) for a value it cannot load.
- The index is not kept on a volume. A cron tick that finds no
  `pagefind-entry.json` builds the index in full (`run_index` in the kernel's
  `crates/kernel/src/cron/search_update.rs`), and the pod's cron sidecar ticks
  every 60 seconds. `deploy/k3s/lib.sh` and `scripts/run.sh` now fail if the
  index is not served after the first tick.
- The search explainer describes the in-browser search and the server
  fallback. The accessibility page, English and Italian, no longer says
  search works the same with JavaScript on or off, and says the in-browser
  search box is named only by its placeholder (the kernel's `scolta.js`
  gives it no label).
- The in-browser results needed the site's styling. At 390px an excerpt
  quoting a long URL pushed the page to 614px (the kernel's narrow layout is a
  bare `1fr` column), and the kernel stylesheet's literal greys and the
  site's peach highlight failed contrast in both schemes. `site.css` now lets
  the column shrink, breaks long words, and puts every text colour the
  results use on a checked token; `tokens.css` adds `--highlight`, checked
  against `--text`, `--text-muted` and `--link` in both schemes.
- The cron sidecar in `deploy/k3s/site.yaml` waited a whole interval after a
  first tick that fired before the kernel was up, so a new pod served the
  search page without its index for about a minute, while taking traffic.
  It now polls `/health` and ticks as soon as the kernel answers. A test in
  `checks/tests/deploy_k3s.rs` runs the manifest's own command against a stub
  `curl`. Readiness does not wait for the index, deliberately: a fresh
  install has none until the deploy populates it after the rollout, and the
  server results are the page until then.
- Both browser gates now require what a page is listed for. The search page
  must show in-browser result cards with the server results hidden, or the
  gate fails, because the server results render for the same URL even when
  the index does not load. `scripts/test/search-ready.test.mjs` serves a
  search page with only server results and checks that both gates fail on it.
- The render and accessibility gates now load `/search?q=Drupal` rather than
  `/search`, so they cover the in-browser results. Without the CSS above,
  shoot fails it on overflow and on the highlight, and a11y fails it on
  contrast.

### Checked

| Check | Result |
|---|---|
| `cargo fmt`, `clippy -D warnings`, `cargo test --all`, docs mirror, crawl, a11y, shoot, moderation, config round-trip, production profile | PASS locally |
| Review site `/search?q=Drupal` in Chrome | `pagefind.js`, entry, meta, wasm and 19 fragments 200; 10 cards; fallback hidden; no `/api/v1/search/` request, nothing off host, no console error |
| JavaScript off | server results, as before |
| Excerpts | "Look & Feel" and `"<uuid>"` render once escaped |
| Pod deleted | index 404 on the new pod, built by the sidecar's first tick 61 s later ("the live directory /app/static/pagefind has no pagefind-entry.json"), check repeated clean |
| `/admin/config/search` | expansion, summary, follow ups, analytics and sentiment off |
| `deploy/k3s/gate.sh` on the review site | crawl, a11y, shoot, roundtrip, moderation PASS |
| Pod deleted, with the sidecar waiting for `/health` | index published at 10:47:24.28, before the pod was Ready at 10:47:24.89 |

Screenshots: `docs/screenshots/c8-*.png`.

## C11: the front page printed its own fields under the gallery

**2026-11-26.** Kernel pin unchanged at `v0.105.0`.

### Root cause

Kernel 0.105.0 serves `/` through the ordinary item route. Kernel commit
`9b964d2` ([B122], kernel PR 227) is an ancestor of the tag, and it removed
the separate front page handler in `crates/kernel/src/routes/front.rs`; `/` is
now rewritten to the configured path and answered by `crates/kernel/src/routes/item.rs`.
That route renders every plain string field into `children` as
`<div class="field field-NAME"><strong class="field__label">LABEL:</strong> TEXT</div>`,
with TEXT run through `plain_text`, so escaped (the field loop in
`render_item_fields`), and appends the plugins' output after the fields. The
front page template printed `children` for the recent posts listing, so on
0.105.0 it printed `body` and `proof` again below the gallery, as visible
markup under "Body:" and "proof:". Gate 14 moved the pin and reported the front
page unchanged without looking at it, and no check compared what the page
holds with how often it holds it.

The route change brought three more differences from the C7b front page
(`docs/screenshots/c7/`, taken on 0.102.0):

- A breadcrumb, "Home > Front Page > trovato", above the hero. The old handler
  rendered the page as `page--front`; the item route renders it as
  `page--item--<id>`, so `templates/page--front.html` was never used and
  page.html printed its breadcrumb.
- A "Comments" block with log in and create account links. The item route
  renders the comment thread under every item; the old handler never did.
  This one stays, see below.
- The `<div class="front">` wrapper from `page--front.html` was gone. No
  stylesheet rule reads it, so it changed nothing visible.

### What changed

- `templates/elements/item--front_page.html` prints `plugin_output`, which
  the item route passes on its own for a theme that places its own fields,
  instead of `children`. `body` and `proof` stay bare strings, placed from
  `item.fields` as before. Its comment says how the fields and the listing
  reach it on the pinned kernel.
- `templates/page--front.html` is now
  `templates/page--item--0193b000-0000-7000-8000-000000000001.html`, the name
  the item route asks for. It overrides `content`, so there is no breadcrumb.
- `scripts/front.mjs` (`npm run front`) fetches `/` and `/it/` and fails on
  `&lt;p`, `&lt;section`, `field__label`, `Body:`, `proof:`, a breadcrumb,
  the lede more than once in `<main>`, or anything other than one hero, eight
  cards, one gallery and one listing. It does not follow redirects, it
  requires `<html lang>` to name the language asked for, and it fails if `/it/`
  carries the English lede, so the English page served at `/it/` cannot pass
  as a second correct page. The rules are in
  `scripts/front-check.mjs` and have their own tests in
  `scripts/test/front.test.mjs`. It runs in CI after the crawl, in
  `scripts/check-all.sh` and in `deploy/k3s/gate.sh`.

### Left as it is: comments on the front page

The Comments block stays under the front page. The kernel has no way to turn
comments off for one item or one type: `render_thread` in
`crates/kernel/src/routes/comment.rs` (line 817 at the tag) asks only whether
the comments plugin is on, `crates/kernel/src/routes/item.rs` (line 844) calls
it for every item, and `create_comment_inner` (line 359) accepts a comment on
any item the commenter may view. Hiding the thread in the site's template would
leave the front page open to comments with no way to read them. This needs a
kernel change: a per type or per item comment switch that both the thread and
the create route honour. (Done in C17: kernel 0.106.0 has that switch, B239,
and the front page item now holds `comment_mode: hidden`.)

### Rejected

- Storing `body` and `proof` as `{value, format}` objects: the item route
  renders those into `children` too, filtered rather than escaped, so the page
  would print the copy twice instead of once as text.
- Cutting the fields out of `children` in the template, hiding them with CSS,
  or a regex in the plugin: each treats the output, not the cause.
- A kernel switch to keep a type's fields out of `children`: none exists at
  the tag, and `plugin_output` already does the job.

### Checked

| Check | Result |
|---|---|
| `scripts/front.mjs` against the review site on `main` (`36bcee7`) | FAIL on `/` and `/it/`: `&lt;p` 10 times, `&lt;section` twice, `field__label` twice, "Body:", "proof:", a breadcrumb, the lede twice |
| `scripts/front.mjs` against a fixture serving the English front page at `/` and `/it/` | FAIL on `/it/`: `<html lang>` is "en", and the English lede |
| `scripts/front.mjs` with the fix, local and on the review site | PASS on `/` and `/it/` |
| `./scripts/check-all.sh` on `./scripts/run.sh --fresh --proxy` | all 11 gates PASS, the new front page gate included |
| `npm test` | 11 PASS |
| `deploy/k3s/gate.sh` on the review site | crawl, front, a11y, shoot, roundtrip, moderation PASS |
| Escaped markup count on the review site, `/` and `/it/` | 0 and 0 |
| Chrome on the review site | `/` and `/it/`: one hero, eight cards, one gallery, "Recent posts" once, the Comments block once at the end, no breadcrumb, no console error |
| Front page saved unchanged in `/admin/content/<id>/edit` | "has been updated"; `<main>` of `/` and `/it/` identical before and after |
| `field__label` on all 57 sitemap pages | none |

Screenshots: `docs/screenshots/c11-*.png`.

## C15: the tutorial mirror follows kernel main

**2026-11-29.** Kernel pin unchanged at `v0.105.0`.

### What changed

The documentation under `/learn` is now mirrored from an exact commit on the
kernel's `main` branch, `25e12179f9dc9c13f39950ba36b520a6cfe488e3` (trovato
main after PR 376), instead of the release tag `v0.105.0`. Every document and
every image comes from that one commit, so the site shows one snapshot.

Why: kernel PRs 371, 372 and 376 rewrote the Ritrovo tutorial into ten parts
with 85 new screenshots, and no kernel release carries it yet. Jeremy wants to
review it on the site, as a web page.

This should go back to a release tag at the next kernel pin bump.
`scripts/sync-kernel-release.sh --set-version X.Y.Z` does that on its own: it
sets `docs_ref` to the new tag.

- `docs_ref` in `kernel-release.toml` is where the mirror's ref is authored,
  beside the pin and apart from it. `scripts/sync-kernel-release.sh` writes it
  into `REF` in `tools/src/docs_import.rs` (the constant was `TAG`).
  `checks/tests/kernel_release.rs` checks the copy matches, as it did for the
  tag, and a new test fails unless `docs_ref` is the pinned release's tag or a
  full forty character commit.
- The `/learn` description names the ref: a commit on the main branch, with a
  note that no release carries the text yet, or the release when it is a tag.
- The manifest lists ten parts, titled from each part's own first heading.
  Slugs are unchanged, and Part 10 is `tutorial-10-best-practices`, so no
  address moved and no redirect was needed.
- No part links a recipe, so `docs/tutorial/recipes/` is not mirrored.
  `OUTLINE.md` and `FEATURE-MAP.md` are not mirrored either.
- Every other mirrored document still exists at the commit.
- The Why page showed `part-03/gather-queries-admin.png`, which the new
  tutorial dropped. The file is kept, unchanged, at
  `static/shots/gather-queries-admin.png`, outside the importer's directory.
- The Get started page said the tutorial had nine parts and that Part 2 was out
  of date. Both are now wrong; the English and Italian text say ten parts.

### Renderer fix

The importer wrote HTML one markdown event at a time. The HTML writer keeps
track of whether it is in a table's head or its body, and a writer started part
way through a table believes it is in the head. Every body cell of every
mirrored table was a `<th>`, and column alignment was lost. Tables are now
written whole. A header row whose cells are all empty is left out: Parts 1 to 9
open with a key and value table that has one, and axe failed it.

### Checked

| Check | Result |
|---|---|
| `./scripts/check-all.sh` on `./scripts/run.sh --fresh --proxy` | all gates PASS |
| `docs-import --check` | 0 files written, 0 stale |
| `/learn` on the review site | ten parts, in order |
| Tutorial pages on the review site | 200; images 7, 5, 12, 15, 12, 12, 6, 7, 9 and 0, total 85, all 200; every `/learn/` link 200; Previous and Next unbroken from Part 1 to Part 10 |
| Chrome at 1440 and 390 | no console error, no broken image, no page wider than 390 |

Screenshots: `docs/screenshots/c15-*.png`.

### Follow up: alt text, heading anchors, GitHub paths, and the pin guard

Three more defects in the renderer and the importer, found by reading the
mirrored pages closely, and one gap in the pin check.

- **Alt text.** The renderer still flushed one event at a time outside a
  table. The HTML writer reads an image's alt text from the events after the
  image starts, so every screenshot had `alt=""` and its description printed as
  a paragraph beside it: 85 images on the tutorial alone. The whole document now
  goes through one writer, with code blocks passed in as finished HTML and each
  table still written on its own.
- **Heading anchors.** No heading had an id, so a link such as Part 9's
  `part-10-best-practices.md#ai` opened the page at the top. A status check
  cannot see this, because a browser never sends the fragment. Headings now get
  GitHub's ids. Every fragment link between mirrored pages lands on an id,
  except one the kernel's own text breaks (below).
- **GitHub paths.** A link to a file the site does not mirror was turned into a
  GitHub URL with its leading `../` stripped and its directory ignored, so
  `../plugin-capabilities.md` from `docs/tutorial/` became
  `blob/<ref>/plugin-capabilities.md`, which does not exist. Links now resolve
  against the directory of the document they are written in. All 21 distinct
  GitHub paths the mirror emits exist at the commit.
- **The pin guard.** The docs ref test accepted any full commit whatever the
  pin was, so moving the pin by hand and forgetting the commit would pass.
  `docs_ref_for` in `kernel-release.toml` records the version a commit was
  chosen under, and the test fails once the pin moves past it.

Kernel text: `docs/design/Design-Query-Engine.md` line 105 opens a `rust` code
fence that only closes at line 345, so the heading "Filter Groups and
Aggregates" (line 334) is inside the code block, here and on GitHub, and
`plugin-development.md`'s link to it has nothing to land on.

## C16: listings link pretty paths, the docs crumb links, one title per docs page

**Why the listings linked UUIDs.** The four listing templates (`/learn`,
`/news`, `/blog`, `/blog/archive`) printed `/item/{{ row.id }}`. The news
template said Gather cannot reach `url_alias`, and the others pointed at it.
That was untrue. Since kernel PR 85 (`09c2a587`, well before `v0.105.0`), the
kernel gives every Gather row a `url`: its alias when it has one, else
`/item/{id}`. At the pinned tag, `crates/kernel/src/gather/gather_service.rs`
line 1360 is
`object.insert("url".to_string(), serde_json::Value::String(url));`.
Every aliased page existed. The listings just linked past it, and the crawl
passed because `/item/{uuid}` answers 200.

- **Listings.** All four templates link `row.url`, and fall back to
  `/item/{{ row.id }}` only when a row has no `url`. The comments say so.
- **The Documentation crumb.** The item route sends the content type crumb with
  `path: null`. `templates/page.html` maps it by name, and had no entry for the
  docs type. "Documentation" now maps to `/learn`. (Gone in C17: kernel
  0.106.0 gives every crumb its own path, B336, the site links every crumb
  but the current page, and the path chain was deleted.)
- **One title.** The page template prints the item title as the `<h1>`, and the
  mirrored markdown opens with its own `# Title`, so the title showed twice.
  The renderer now drops the opening `<h1>` when it says the same words as the
  site's title, ignoring case and spacing. It drops it after heading ids are
  assigned, so later ids still match GitHub's. That changed 13 pages: the ten
  tutorial parts, Known issues, Roadmap and Versioning.
- **One title, every page.** The other 23 documents opened with a heading in
  other words (for example "Trovato Coding Standards" under the title "Coding
  standards"), so they still showed two titles. The renderer now drops a
  document's opening `<h1>` whatever it says, and keeps its id on an empty
  `<span>`. An `<h1>` further down a document stays. All 37 docs pages on a
  fresh local stack have one `<h1>`.
- **A gate for it.** `scripts/links.mjs` (`npm run links`) fetches the four
  listings, follows each `/item/{uuid}` link, and fails when that page's
  canonical path is an alias. It also fails when Part 1's "Documentation" crumb
  is not a link to `/learn`, or when the page has more than one `<h1>`. The
  rules are in `scripts/links-check.mjs`, with tests in
  `scripts/test/links.test.mjs`. The gate runs in CI, in
  `scripts/check-all.sh` and in `deploy/k3s/gate.sh`.

- **Escaped for the attribute.** An alias is free text, and the kernel allows
  an `&` in one. The listings print `row.url` through `escape_xml`, which
  escapes `&`, `"`, `<`, `>` and `'` and leaves slashes alone.
  `checks/tests/listing_templates.rs` renders all four templates with Tera and
  an alias holding a quote.
- **The title's anchor stays.** Where the repeated heading is dropped, an empty
  `<span>` keeps its id, so `#part-1-hello-trovato` still has a target.
- **The gate reads attributes as a browser does.** It decodes character
  references, so `&#x2F;item&#x2F;{uuid}` counts as an item link. It finds the
  canonical link whatever order its attributes are in, and an item page with
  no canonical URL fails, because then the gate cannot tell.

Search results still link `/item/{id}`. They need the kernel fix.

| Check | Result |
|---|---|
| `npm run links` on `main` (`9d7e5be`), `./scripts/run.sh --fresh --proxy` | FAIL: 44 aliased items linked by UUID across the four listings; the crumb is text; 2 `<h1>` |
| `npm run links` on this branch, same | PASS |
| `docs-import --check` | 0 files written, 0 stale |

Screenshots: `docs/screenshots/c16-*.png`.

## C18: /learn is easy to scan

Jeremy, on `/learn` after C15: "extremely dense with text. Is there a way to
make it easier to parse and to find the sections that you need?" The review
and the design are in `docs/design/learn-index.md`, written before the code.
It goes through each of his ideas: icons yes, colour yes but never alone, no
new font, one background (the tutorial), and nothing collapsed.

- **A jump bar** under the description: one link per section with its icon
  and page count, to an anchor on its heading. It wraps on a phone. It does
  not stay in view while scrolling: with the filter it is two rows, and
  keeping it on screen costs a seventh of each screen at 1440.
- **The site header does not stick.** Its `position: sticky` sits inside a
  `<header class="header">` exactly its own height, so it has no room to
  stick and scrolls away on every page. Found while checking where a jump
  link lands. Left as it is: the header is outside this change.
  **Fixed in C19**, below.
- **An icon and a tint per section.** Five icons drawn in `gen_art.py`, in the
  site's illustration style, written as one inline sprite. Five tints taken
  from the code highlighting hues, declared in `tokens.css` with contrast
  checks in both schemes. The heading and icon carry the meaning as well.
- **Cards say what a page is.** The importer now writes a `summary` (the
  document's first paragraph of prose, cut at a sentence) and
  `reading_minutes` (prose words at 220 a minute) onto every docs item, in
  `tools/src/summary.rs`. A summary is whole sentences whenever one fits in
  180 characters. Only a first sentence longer than that is cut, at a
  clause, and ends on "…". No summary is written by hand and the kernel's
  markdown is not touched.
- **The tutorial is a path**: an ordered list of ten numbered steps on the
  sunken surface, in two columns that read down on a wide screen.
- **A filter** narrows the cards by title and summary, hides empty sections
  and their jump links, and says when nothing matches. It is
  `static/js/learn-filter.js`; without it the box never shows and every card
  does.
- **Italian.** A gather template is not given the page language on the
  pinned kernel. So each interface string is printed in both languages with
  its own `lang`, and `site.css` shows the one that matches `<html lang>`. The
  Italian section names and blurbs come from `tools/src/docs.rs`, beside the
  English ones.
- **A gate for it.** `npm run learn` (`scripts/learn.mjs`, rules in
  `scripts/learn-check.mjs`, tests in `scripts/test/learn.test.mjs`) checks
  `/learn` and `/it/learn`. It checks the sections and card counts that
  `config/docs` says there are, `<html lang>` against the address, one
  anchored section per jump link, a summary on every card, ten steps in
  order, and every jump link landing near the top of the window, uncovered.
  It also checks the filter (including "Part 4" finding the fourth step),
  every card with JavaScript off, and axe at 1440 and 390 in light and dark.
  It runs in CI, `scripts/check-all.sh` and `deploy/k3s/gate.sh`.

Weak summaries, from the documents' own openings: Architecture has no prose,
so its card shows its "Core: users, sessions, ..." line. Infrastructure opens
on a sentence that introduces a list. Read me first opens on a short sentence
("I have worked with Drupal since 2002.") and keeps it whole rather than
stopping part way through the long one after it.

About a minute after the site pod starts, every gather page (`/news`,
`/learn`, `/it/learn`) answers 404 for about three seconds while item pages
do not. Reproduced on the review site with `kubectl rollout restart`. It is
the pinned kernel, not this change, and a gate run started straight after a
deploy can land in it.

Screenshots: `docs/screenshots/c18-*.png`, with the page before the change as
`c18-before-learn-1440.png` and `c18-before-learn-390.png`.

## C19: the header sticks, and /it/learn is Italian

- **Why the header never stuck.** `static/css/site.css` put
  `position: sticky` on `.site-header`, the bar. The bar is the only child of
  `<header class="header">` in `templates/base.html`, and a sticky box only
  moves inside its parent. The parent was exactly the bar's height, so there
  was no room to move, and the bar scrolled away with the page.
- **What changed.** The sticky rule is now on `<header class="header">`
  itself, a child of `<body>`, with `top: 0` and `z-index: 20`. The bar's
  background is solid. It was 88% opaque with a blur, and text scrolling
  under it showed through. The look is otherwise the same.
- **Where it sticks: 64rem and wider.** At 1440 the header is two rows,
  139px, about 15% of a 900px window. From 768 to 1023 it wraps to three rows
  (197px, 22%), and at 390 to four (239px, 28% of an 844px window). Both are
  over the 15% a phone may give up, so below 64rem the header scrolls away as
  before. C18's rule said 48rem, from a time when the bar was one row there.
- **Where a link lands.** `html` has `scroll-padding-top` of the header's
  height plus 1rem from 64rem (`--header-height`, 8.75rem), and 1rem below
  that. It replaces `scroll-margin-top` on `h2[id]`, `h3[id]` and `:target`,
  so every fragment target clears the header, whatever its element. A /learn
  jump link lands its heading at 155px under a header ending at 139px.
- **/it/learn.** The heading reads "Impara", printed in both languages with
  `lang` as C18 does for the rest of the page, because a gather template is
  not given the page language. The main and footer menus read "Impara" on
  Italian pages: the kernel translates a menu label only for a link to an
  item, so `templates/page.html` sets this one. The description under the
  heading is written by the importer in both languages. The Italian one goes
  in the gather query's `display.header`, which the kernel never renders
  itself (a gather query has one `description` and no slot per language), and
  the docs index template prints it with `lang="it"`. It reads: "La
  documentazione di Trovato, copiata dal repository di Trovato al commit
  25e12179 del suo ramo main. Nessuna release contiene ancora questo testo."
- **Gates.** `npm run header` (`scripts/header.mjs`, rules in
  `scripts/header-check.mjs`, tests in `scripts/test/header.test.mjs`) scrolls
  `/`, `/learn`, `/news` and a docs page by 1500px at 1440 and 390, light and
  dark. A page that stops short of 1500px fails, except `/news`, which is
  shorter and must reach its own end. A console message that only reports a
  rate limited request is not counted, since the gates retry those. At 1440 the header's top must be 0, nothing drawn over it, its
  background solid. At 390 it may scroll away, and if it stays it may take no
  more than 15% of the window. It also follows a heading anchor in the middle
  of a docs page and checks it lands below the header, uncovered. On `main`
  it fails 10 checks. `npm run learn` now measures `body > header`, the
  element that sticks, fails a jump link at 1440 that lands with no header in
  view, runs the jump links at 390 as well, and checks that the heading and
  description are in the page's language, marked with it, and read exactly
  what the docs index config gives for that language. Both run in CI,
  `scripts/check-all.sh` and `deploy/k3s/gate.sh`.

Left as they were: the rest of the Italian leftovers (the menu's "Why",
"Blog" and "News", the `<title>` of /it/learn), and the gather 404 after a
pod start.

Screenshots: `docs/screenshots/c19-*.png`, with the page before the change as
`c19-before-learn-scrolled-1440.png` and `c19-before-it-learn-1440.png`.

## C5: Italian pages fully Italian, copy leftovers fixed

Seven leftovers recorded by C2b, C6, C8, C18 and C19, each checked on `main`
(`2018cce`) first. None was already fixed.

1. **Italian chrome. Fixed.** Where a template is given `active_language`
   (`templates/page.html`, `templates/base.html`) it picks the language
   directly: the slogan, the menus ("Perché", "Impara", "Notizie" in the main
   and footer menus, "Cerca" and "Contatti" in the footer), the search box,
   "Accedi", the breadcrumb, the footer's colophon, headings and licence line,
   and the skip link. The `<title>` is set in `page.html`'s title block, so it
   is right in the HTML: "Impara" on /it/learn, "Notizie" on /it/news. Where a
   template is not given the language (the gather listings, `item--blog`,
   `item--news`, `comments.html`) and in the plugin's "Recent posts", each
   string is printed in both languages with `lang`, and site.css shows the
   one that matches `<html lang>`, as C18 does on /learn. A date in Italian
   is written as numbers, because the date filter only knows English month
   names. "Twenty fields, one row" is now translated ("Venti campi, una
   riga", with its Italian alias), so the site has an Italian post with an
   Italian `<title>`. "Recent posts" lists a translated post under its
   Italian title and Italian address: the listing query returns each item's
   own title, so the plugin reads the Italian one from the site's
   translations and prints both links with `lang`. A link whose destination
   differs by language (a post's "Tutti gli articoli" and "Archivio", a news
   item's "Tutte le notizie", the listing's link to the archive) is printed
   twice the same way, the Italian one under `/it`, and the breadcrumb on an
   Italian page links `/it/` and the Italian listings. The menu labels live
   in one macro, `templates/macros/menu.html`, used by both menus. The
   header's search form still submits to `/search`: the kernel serves its
   search page in English at `/it/search` too.
2. **0.105.0 sentences in two dated posts. Fixed**, against the kernel at
   `v0.105.0`. "What a plugin may reach": the manifest is shown on /rust, not
   the front page; the SDK has item-api bindings; the kernel knows sixteen
   host interfaces, not thirteen (`text-format`, `query`, `vocabulary` added
   to the list); the runtime has six WASI stubs; the site's plugin declares no
   database access and no `raw_sql`, reads through `query` and writes
   translations through `item-api`; the kernel now parses raw SQL
   (`host/sql_guard.rs`) and refuses protected tables, but still does not
   check the table allowlist. "This site runs on a released Trovato": about
   1,900 lines, a 32 line manifest with four host interfaces and no tables or
   raw SQL, the kernel's sitemap is absolute now but lists items only, and
   0.105.0 can write a translation three ways. Dates and arguments unchanged.
3. **/ai-search "posts". Fixed.** The form sends a GET: "the form sends the
   same query to the server in the page address".
4. **Lane polish. Fixed.** "that is deliberate" no longer appears in the
   plugin post: one became "on purpose", and the other went with the
   rewritten raw SQL paragraph; the news listing reads
   "Releases, milestones and other changes to Trovato."; `trovato_book` is
   called a plugin in the 0.101.0 post; "a front proxy, a small web server in
   front of the kernel that receives every request first" is introduced in
   the released Trovato post; on Italian /accessibility "sfondo incassato" is
   now "lo sfondo dei riquadri, come i blocchi di codice".
5. **Architecture and Infrastructure cards. Fixed.** `tools/src/summary.rs`
   has `written`, a summary in English and Italian for a document whose
   opening is not about it; the importer stores them as `summary` and
   `summary_it`, and the /learn card prints both with `lang`. The mirror ref
   did not move; two files under `config/docs/` changed.
6. **`docs/REPORT.md`. Fixed.** It says the mirror is at commit `25e12179`
   on the kernel's main branch, and that the pin has moved to 0.105.0.
7. **`check-production.sh`. Fixed.** The cleanup runs `docker compose down`
   first and deletes the env file after; a failed `down` fails the script
   with the output and the command to stop the stack. `--stop-only` runs only
   the cleanup.

**Gates.** `npm run italian` (`scripts/italian.mjs`, rules in
`scripts/italian-check.mjs`, tests in `scripts/test/italian.test.mjs`) loads
/it/, /it/learn, /it/blog, /it/news, /it/blog/twenty-fields-one-row and the
untranslated /it/blog/what-a-plugin-may-reach at 1440, and checks
`<html lang="it">`, the Italian `<title>`, and no English shown in the header,
footer, menus, breadcrumb, sidebar, recent posts, listing, byline, post
footer or comments, counting placeholders and accessible labels and leaving
out what readers wrote in comments. On /it/ a translated post in "Recent
posts" must show its Italian title. Any request off the site's origin is
refused and fails the page. Then /, /learn, /blog and /news keep their
English titles and show no Italian. It runs in CI, `scripts/check-all.sh` and
`deploy/k3s/gate.sh`. On `main` it fails every Italian page.
`scripts/test/check-production.test.mjs` runs the cleanup with a fake
`docker` and checks the env file still exists when `down` runs, is gone
after, and that a failed `down` fails the script. `checks/tests/content.rs`
checks the news post's manifest claims against the manifest, the plugin post
against the stale sentences, the /ai-search sentence for "post", and expects
eleven translations.

`scripts/crawl.mjs` finds the main menu by its label, and the label is
"Principale" on an Italian page, so the crawl accepts either. `scripts/pages.mjs`
takes `PLAYWRIGHT_PROXY`. In this run's session no browser could reach the
LAN directly, so the review site gates ran the bundled Chromium through a
local proxy, and the check in Chrome went through a local relay on loopback
that forwards to the review site with its own host name.

**Results.** Locally, on a fresh `./scripts/run.sh --fresh --proxy`: fmt,
clippy, `cargo test`, the docs mirror, crawl, front, links, learn, header,
italian, a11y, shoot, moderation, round trip and the production profile all
pass, and the production check leaves no container behind. On the review
site, `deploy/k3s/gate.sh` passes all ten gates. In Chrome, /it/, /it/learn,
/it/blog, /it/news and the Italian post show no English interface at 1440 and
390, light and dark, and /, /learn and /ai-search are unchanged. No console
errors.

**Left as it is.** /it/contact is served with `<html lang="en">` by
the kernel's plugin page route, and the search page sets its own English
title. Neither page is on this change's list. The blog listing's teaser
prints `&amp;#8217;` as text where a post's body has an apostrophe entity.

Screenshots: `docs/screenshots/c5-*.png`, with the pages before the change as
`c5-before-*.png`.

## C21: Drupal only on /why; the docs mirror follows the kernel at b3b2c0c2

**What changed.** `/why`, in English and Italian, is the one page that names
Drupal. Every other page describes Trovato in its own terms.

1. **The docs mirror.** `docs_ref` in `kernel-release.toml` is kernel `main`
   at `b3b2c0c2c20682c85ecc3810dc55013221681706` ("[B419b] One write policy
   and proposals", #456). It follows the merges of the two B355 parts,
   "[B355c] Design docs describe Trovato in its own terms" (#411, `1e0b766f`)
   and "[B355d] b355d-drupal-out-of-the-docs-part-2-of-2-readm" (#451,
   `b6ec9283`), and of "[B356] Design docs describe Trovato as built" (#458,
   `2750d549`). `scripts/sync-kernel-release.sh` wrote it into `REF`, and `docs-import` regenerated every item, summary and
   title under `config/docs/`. No mirrored document names Drupal now. The
   kernel pin and image stay at `0.105.0`.
2. **Overview.** B356 merged the kernel's `docs/design/Overview.md` into
   `docs/design/Design-Overview.md`. The mirror's `design-overview` entry now
   reads `Design-Overview.md`. Its slug, item id and alias are unchanged, so
   /learn/design-overview and every link to it still work, and "How it works"
   still lists 13 pages.
3. **Terminology.** The mirror title "Terminology: the Drupal words and the
   Trovato ones" is now "Terminology".
4. **Site pages.** "Twenty fields, one row" (English and Italian) describes
   the storage model without comparison: one row per item, the other fields
   in one JSONB column, one indexed query, no schema change to add a field.
   Its date is unchanged. The "Jeremy Andrews" page keeps Tag1 Consulting and
   Trovato and links to /why instead of retelling why Trovato exists. /why is
   not reworded.

**Gates.** `npm run drupal` (`scripts/drupal.mjs`, rules in
`scripts/drupal-check.mjs`, tests in `scripts/test/drupal.test.mjs`) reads
every path in `/sitemap.xml`, the listings (`/`, `/news`, `/blog`,
`/blog/archive`, `/learn`, the author page), the plugin pages (`/search`,
`/contact`, `/user/login`, `/user/register`, `/user/recover`) and every docs
page `config/docs` declares, each in English and at its `/it` address. It
fails if a page does not serve or if its text or `<title>` contains "drupal"
in any case, except on /why and /it/why. The browser fetches documents on the
site's own origin and nothing else: the check follows each redirect itself and
refuses, and reports, any hop, frame or navigation that would leave the
origin. It runs in CI, `scripts/check-all.sh` and
`deploy/k3s/gate.sh`. `checks/tests/drupal.rs` fails on "drupal" anywhere
under `config/` except the /why item and its Italian entry in the
translations variable, which it reads as YAML. A file it cannot read or that
is not UTF-8 fails it by name. It also fails if /why stops naming it, so the exception
cannot outlive its reason. On the old `main` content the page gate found 141
mentions on 40 of 122 pages and the static check found 122; on this branch
both find none.

**Left as it is.** `tools/src/summary.rs` keeps its two written card
summaries for Architecture and Infrastructure. B356 gave both documents prose
openings, so the summaries could now be read from the documents; that is on
the open polish list. The browser gates still load `/search?q=Drupal`, which
echoes the query a reader typed back onto the page; that is not the site's
copy, so the gate reads `/search` without a query. The summary tests' sample
sentences still use the word; they are test input, not a page.

**Section links to GitHub.** A mirrored document's link to an unmirrored one
dropped its `#section`: the API reference's link to
`admin-permissions.md#search` landed at the top of that file. The importer now
keeps the fragment on the GitHub address too, and ten mirrored items were
regenerated with it.

## C30: the front page gallery shows real screenshots again

**The regression.** An earlier rework replaced sketches with real screenshots
wherever the sketches pretended to be screenshots. The C7 front page then put
four line drawings back into the gallery on `/` and `/it/`
(`static/art/shot-installer.svg`, `shot-terminal.svg`,
`shot-admin-content.svg`, `shot-gather-builder.svg`). Nothing stopped it,
because every front page check asked whether the gallery was there and none
asked what it showed. On 2026-12-05 Jeremy ruled that the gallery shows real
screenshots, never drawings.

**The four images.** All are in `static/screenshots/`.
1. `front-it.webp` on `/` and `front-en.webp` on `/it/`: the front page in
   the other language. It shows the public theme and the translation in one
   picture, and it is the one image that differs between the two pages.
2. `terminal.webp`: the four Docker commands from Get started, run for real.
   It shows how little it takes to start.
3. `admin-content.webp`: the admin content list. It shows a page, news and
   blog posts, Published and Unpublished, with real titles. The list on
   0.105.0 has a Status column and no stage column, and this site has one
   stage (Live), so the kept caption's "stage" is read here as the item's
   status; the alt text names the status exactly.
4. `gather-builder.webp`: the Gather query builder with three filters (type,
   status, language) and two sorts. It shows a listing built without SQL.
   The kernel's preview was left out. On 0.105.0 it prints every database
   column, search vector included, about 4600 px wide.

**How they were captured.**
- **Browser shots.** These come from a fresh local stack
  (`./scripts/run.sh --fresh --proxy`). Playwright Chromium used one viewport,
  1280 by 880, at device scale 2, light scheme. The front pages are the whole
  viewport. The two admin views are clips of the main column, kept at their
  native width.
- **Admin content list.** It needed more than one status. Three drafts in the
  site's voice were added through the admin on the local stack only, and two
  shipped items were saved again unchanged so the newest rows mix statuses.
  None of that is committed.
- **Terminal.** The commands were run in a fresh Docker in Docker container
  and recorded byte for byte with `expect` at 104 by 34. The recording was
  replayed into xterm.js in headless Chrome, using the site's JetBrains Mono
  and dark palette. The image is the real screen at the moment the first
  screenful filled, cropped at the bottom. Later in the run come warnings and
  an error about an unset `JWT_SECRET`, which may not be shown. So the image
  shows the four commands and the containers being created, not the final
  `Server listening` line.
- **Size.** Every file is WebP, at most 1600 px wide and under 300 KB.

**The gate.** `scripts/front-check.mjs` now checks the gallery on `/` and on
`/it/`:
- It has exactly four images.
- Each is a raster file under `/static/screenshots/`, never `.svg` and never
  `/static/art/`.
- The four are distinct.
- Image 1 on `/` differs from image 1 on `/it/`.
- No image has a `srcset`, and the gallery has no `<source>`, since either
  could make the browser show a file the `src` rule never saw. Attributes
  count however they are quoted.
- Each image has `loading="lazy"`. The gallery sits below the eight claim
  cards, so a visitor who stays at the top does not download about 300 KB of
  screenshots.

`scripts/test/front.test.mjs` tests each rule. It also checks `main`'s own
gallery, copied verbatim into `scripts/test/fixtures/`, which fails. Finally it
reads the shipped English and Italian galleries from `config/` (the Italian one
parsed as the JSON it is) and checks they pass. Each file must be within
300 KB and at most 1600 px wide, and must be a real WebP or PNG. The size its
own header declares must match the `width` and `height` in the markup, so an
empty file or a drawing renamed to `.webp` fails. The check runs
wherever `npm run front` already ran: CI, `scripts/check-all.sh` and
`deploy/k3s/gate.sh`.

**The drawings.** Three are deleted. `shot-terminal.svg` stays, because Get
started still shows it as its banner, and Get started was out of scope.
`static/art/gen_art.py` never drew the shot files, so there was no code to
remove.

**Captions.** The new English caption for image 1 is "The same site, in
Italian." The Italian one is "Lo stesso sito, in inglese." The other three
captions are unchanged; the terminal is still four commands.

**The critic loop.** Each round ran three fresh critics: real and true, range
and appeal, legibility and composition. The loop ran three rounds and a
closing round, and stopped after two clean rounds in a row.
- **Round 1** found two must fix items. The admin crop let the Operations
  links drown the status pills, and the gather crop was 40 percent blank.
  Both were reclipped.
- **The closing round** ended the gather image cleanly below its sort block.

The record is in `docs/screenshots/c30-loop.md`.


## C27: the Jeremy Andrews page has a new bio and a photo served through media

**The pin.** Kernel `v0.106.0` (commit `c151a776`), image
`ghcr.io/jeremyandrews/trovato:0.106.0`, plugin API `0.106`. Moved with
`scripts/sync-kernel-release.sh --set-version 0.106.0`. The stack was brought
up from destroyed volumes. `docs_ref` went back to the tag, and `docs-import`
regenerated the mirror under `config/docs/` from `v0.106.0`. The earlier run
(C27, 2026-12-04) stopped at `0.105.0`, blocked on media. Kernel PR 465 fixed
that, and `0.106.0` carries it.

**What the bump broke, and the fix for each.**
- **The site plugin's tests did not compile.** The SDK added `status` and
  `fields` to `ItemAccessInput` and `comment_mode` to `Item`. The two test
  fixtures set them; the plugin's behaviour is unchanged.
- **The installer.** Each installer form now carries a CSRF `_token` and a
  `_form_build_id` (B83b). The bare POSTs failed and the site was never
  installed. `scripts/install-site.sh` reads each form and posts it back with
  its token, and fails loudly when a step is refused. `scripts/run.sh`,
  `scripts/check-production.sh` and `deploy/k3s/lib.sh` (piped into the pod)
  all use it. `trovato install` needs no token but cannot set the slogan, which
  is on every page, so the forms stay.
- **The login page.** The site's `templates/user/login.html` wrote its own
  form with `csrf_token`. The kernel no longer passes that, and the login form
  now goes through the forms pipeline, so the page answered 500. The override
  now prints the kernel's `login_form`. The kernel also fixed the reset link
  the override was written for.
- **The login button.** The kernel's `forms.css` paints `.form-submit` with a
  `--primary` this theme does not define: white text on nothing.
  `button.form-submit` now gets the site's accent.
- **The Italian front page listing.** Gather row URLs now carry the request's
  language prefix (B336). The site plugin adds `/it` itself, so links became
  `/it/it/blog/...`. `post_from_row` takes the prefix off, with a test.
- **The Italian Home crumb.** The kernel now links it as `/it`. The switcher
  on `/it` points to `/`, and `/` points back to `/it/`, so the crawl's round
  trip failed. The site's breadcrumb maps `/it` to `/it/`.

**The page.** `config/item.0193b000-0003-7000-8000-000000000009.yml` has the
new four paragraph bio, word for word, with links to Drupal (first mention),
Tag1 Consulting, Goose and /why. KernelTrap is not linked. The page has no
Italian translation, so none was added; its `/it/` addresses show the English
text.

**The photo, shipped.** Four config files, all imported by the normal
`config import /site/config`:
- `config/files/jeremy-andrews.jpg`: the bytes, 768 by 1024, unchanged.
- `config/file.0193b000-0007-7000-8000-000000000001.yml`: the managed file
  entity. Import puts the bytes through the upload checks and stores the file
  as Permanent under that id.
- `config/item.0193b000-0006-7000-8000-000000000001.yml`: a published media
  item (the `trovato_media` type) holding the file, with the alt text.
- `config/url_alias.0193b000-0004-7000-8000-000000000022.yml`: `/about/photo`
  for the media item's own page. It is published, so it has a page and a
  sitemap entry, and `no_item_is_orphaned` holds it to an address.

The page type gains `field_photo`, a reference to a media item, with
`settings.image_style: w640` (`config/item_type.page.yml`). The page sets it to
the media item. `trovato_media` and `trovato_image_styles` are enabled in all
three plugin lists. The news post that counts `config/` now says 32 URL
aliases and 19 content items, which `the_config_inventory_in_the_news_post_matches_config`
requires.

**The photo, served.** The kernel resolves the reference for the visitor and
renders it through `templates/elements/field--record-reference--field_photo.html`,
which uses `image_style_url`. The address is
`/files/styles/w640/<year>/<month>/<stored name>`. The kernel's style route
checks access against the original and makes the 640 by 853 derivative on
the first request. `w640` needs no configuration. The photo is shown at
20rem (320 pixels), so the derivative is twice the display width. On a wide
screen it sits in its own column beside the text; on a narrow one it is above
the text. No static file, no data URL, nothing off the origin.

**The Drupal gate.** The Jeremy Andrews page may name Drupal. The exception
is exact:
- **Crawl** (`scripts/drupal-check.mjs`): the paths `/about`, `/it/about`,
  `/authors/jeremy-andrews` and `/it/authors/jeremy-andrews`, beside `/why`
  and `/it/why`.
- **Config** (`checks/tests/drupal.rs`): the file `item.<id>.yml` for that id,
  and its entry in the translations variable if it ever has one.
- **Bytes.** The check reads a file entity's bytes as bytes and still searches
  them. Any other file that is not UTF-8 still fails by name.

New tests cover each case. Near misses still fail: `/about-us`,
`/authors/jeremy`, a neighbouring item id, the same name under `docs/`. Every
other page still fails on the word. Read from the rendered page on a fresh
stack, the old rule fails `/about`, `/it/about` and `/authors/jeremy-andrews`
with 5 mentions each (three in the second paragraph, two in the third). The new
rule passes all three, and `/why` and every other page read the same under
both rules.

A file entity counts only when it is named `file.<uuid>.yml` with that uuid as
its `id`, as config import requires. So no other YAML file can excuse a file
from the UTF-8 rule.

**The photo is gated.** `scripts/photo-check.mjs` holds the rules, with tests
in `scripts/test/photo.test.mjs`, and `npm run crawl` applies them, so CI,
`scripts/check-all.sh` and `deploy/k3s/gate.sh` all run them. They require:
- one `.page-photo img` on `/about` and on `/it/about`, with the exact alt text;
- a `src` on the site's own `/files/styles/w640/` route;
- that address answering 200 with an `image/jpeg` whose frame header says 640
  pixels wide.

Removing the field template fails the crawl on both addresses.

**The installer helper fails closed.** `scripts/install-site.sh` takes a form
only from a 200. A redirect out of `/install` counts as done. A redirect to
another installer page passes to the next step. Anything else, a 429 or a 500
included, fails. At the end both forms must send the visitor out of
`/install`, so a site left at the site step is not reported installed. Every
request has a 60 second limit. `scripts/test/install-site.test.mjs` runs the
script against a stand-in installer in each state.

**The pin, in two more places.** `deploy/k3s/Dockerfile`'s default
`KERNEL_IMAGE` is now rewritten by `scripts/sync-kernel-release.sh` and checked
by `checks/tests/kernel_release.rs`; it had stayed at 0.105.0. The enable loop
in `docs/DEPLOY.md` names the two media plugins, and
`checks/tests/deploy_k3s.rs` now fails when any place that enables plugins
leaves out one that `scripts/run.sh` enables.

**Screenshots.** Taken against the review site after the deploy:
`docs/screenshots/c27-about-1440.png` and `docs/screenshots/c27-about-390.png`,
full height. The page has no Italian version, so there is no Italian shot.

## C26: who sees what, proven

**The card.** The front page's "Search that understands" card is replaced by
"Who sees what, proven", in the same sixth position, linking to the new
`/proven` page (`/it/proven` in Italian). The search card was the one card that
mapped to no named pillar or claim: the other seven each stand for one. The
grid keeps eight cards, so `scripts/front-check.mjs` is unchanged. The card's
icon, `static/art/icon-proven.svg`, is a key above a check mark that ends in the
clay dot, drawn by `static/art/gen_art.py` like the others.

**The page.** `/proven` (item `0193b000-0003-7000-8000-000000000016`, aliases
`/proven` in `en` and `it`) states every proof, model check and verification
practice Trovato 1.0 ships with, and the permanent limits of what they cover.
By the owner's ruling of 2026-12-08 it states them in the present tense: part
of that work is merged in the kernel and the rest is scheduled before 1.0, and
the page never says which. `docs/proven-claims.md` is the only place that does.

**The claim map.** One row per claim sentence of the English page, read
against kernel `main` at `51629ba3`: 69 rows, 36 merged, 30 scheduled, 3
unmatched. Eight sentences were narrowed because merged kernel work showed the
given text wider than true: the private group sentence (a private group whose
type does not govern viewing hides nothing); its list of exceptions (an active
member of an item that is itself a group is exempt); "blocks the change", now
"marks the change as failing", because the kernel's `main` has no branch
protection and no rulesets; three sentences that said every change or every
pull request, now every change or pull request to the code, because CI skips
Markdown only changes; the nightly checkers (replay rechecks every declaration,
nanoda every theorem and its dependencies); and the README, which states the
main theorems and calls the rest lemmas. "API key" became "API token", the
kernel's own name. Five rows are partly unmatched: no scheduled item gives
permissions or workflow a differential test, or the other areas a round trip
proof. The three unmatched sentences (the deliberate bug, the Cedar comparison,
and "Most systems rely on tests") stay on the page for the owner to decide.
`checks/tests/proven.rs` holds the map's totals to its rows and the page to its
narrowed wording.

**The /ai link.** `/ai-search` lost its only front page link, so `/ai` now
ends with one sentence linking to it, in English and Italian.

**Checks.** `/proven` and `/it/proven` are in the crawl's switcher list, and
`checks/tests/content.rs` expects twelve translated pages. The news post that
counts the files in `config/` now says 34 URL aliases and 20 content items, as
`the_config_inventory_in_the_news_post_matches_config` requires.

**Screenshots.** Taken against the review site after the deploy of `3e0a3db`:
`docs/screenshots/c26-front-cards-1440.png`, `c26-front-cards-390.png` (the card
grid), `c26-proven-1440.png`, `c26-proven-390.png`, `c26-it-proven-1440.png` and
`c26-front-1440.png`, the pages at full height.

## C17: what kernel 0.106.0 fixed, adopted

The pin stays at `0.106.0` (commit `c151a776`). Four workarounds for 0.105.0
are gone, each replaced by a kernel change in that release.

**Search links (B336).** `templates/search.html` linked `/item/{id}` for every
result. Each result now carries `url`: the item's alias when it has one,
`/item/{id}` otherwise, with the request's language prefix already on it. The
template links `result.url`, escaped like any other text: an alias is stored
as written, and nothing keeps a quote out of one. On `/it/search` the links
start with `/it/`, so the template adds nothing. `scripts/links.mjs` now
searches for "downtime" on `/search` and `/it/search` and fails a result that
links `/item/{uuid}`, an Italian result outside `/it/`, or an empty result
list (`searchResultProblems` in `scripts/links-check.mjs`, with tests in
`scripts/test/links.test.mjs`). With the old `/item/{{ result.id }}` template
put back, it failed: `a result links /item/0193b000-0002-7000-8000-000000000003,
not its alias`.

**Breadcrumbs (B336).** The trail now follows the address the page was asked
at, and every crumb carries its own `path`. The type label crumb ("Blog Post",
"Basic Page", "Documentation") is gone. `templates/page.html` lost the if-chain
that mapped crumb titles to literal paths, the "Basic Page" skip and the
`/it` prefixing of those literals. It renders `crumb.path`. What stays:
- The Italian labels. The kernel names a listing crumb by its English label
  ("Learn", "News", "Archive") on Italian pages too, so by pre-approved
  decision 2 the labels stay and only the path chain went. The labels for
  "Blog Post" and "Documentation" went with the crumbs they named.
- One path: the kernel links Italian Home as `/it`. The crawl's language round
  trip from `/it` fails (`/it` switches to `/`, which switches back to
  `/it/`), as C27 found, so Home on an Italian page stays `/it/`. Proven again
  in this run: without it the crawl reported
  `switcher does not come back /it -> / -> (nothing to /it)`.

**Translation sync (B249).** On 0.105.0 cron had no Gather service, so the sync
listed ids with `host::query_items`, which returns whole items, and left `docs`
out because one mirrored `docs` item overflowed the SDK's 256 KB output buffer.
On 0.106.0 cron runs `host::query`. The sync now reads ids only, through a
gather over `item` with one field, `id`, sorted by id and paged 100 at a time,
the kernel's limit. `TRANSLATED_TYPES` includes `docs`. The per item retry that
existed only for oversized items is gone. `MAX_ID_ITEMS` and the "not all of
them" warning stay: a failed page or the cap still says so. On a fresh stack
one tick logs `translations: read the ids of 37 docs item(s)`, the number of
`docs` rows in the database.

One gap, in the kernel. The gather reads published items only for cron: its
background principal is not authenticated and holds no permission, so
`add_access_predicate` in `crates/kernel/src/gather/query_builder.rs` adds
`status = 1` as it does for an anonymous visitor, although `check_access` lets
that principal read a draft. `query_items` saw drafts. Proven on a fresh stack:
with one `page` item unpublished, the next tick read 12 `page` ids instead of
13. So a stored translation of an unpublished item that configuration does not
declare is not removed. The site's configuration has no unpublished item, so
nothing is affected today. The fix belongs in the kernel: let the background
principal skip that predicate, as it passes `check_access`.

**Front page comments (B239).** An item now has a nullable `comment_mode` that
wins over its type's setting, for the thread, every comment write route and the
search index. The routes, tried in order:
- (a) `comment_mode: hidden` in the front page's config YAML. Refused by the
  kernel: the config import's item upsert
  (`crates/kernel/src/config_storage/direct.rs`, `INSERT INTO item ... ON
  CONFLICT (id) DO UPDATE`) does not write the column. Proven: after
  `./scripts/run.sh --fresh` with the key in the YAML, `item.comment_mode` was
  NULL.
- (b) The site plugin sets it. Used. On each cron tick `hide_front_page_comments`
  loads the front page item with `get-item`, and only when its `comment_mode`
  is not `hidden` saves `{"id", "comment_mode": "hidden"}` with `save-item`,
  which goes through `ItemService::set_comment_mode`. One item read a tick, and
  a save only when something changes. It logs once, on that tick:
  `front page 0193b000-0000-7000-8000-000000000001: comment_mode inherit -> hidden`.
  Only that item: another `front_page` item, and the type itself, keep their
  own setting. The id is a constant in the plugin, because `site_front_page`
  is a kernel variable and a plugin reads only its own; a plugin test holds the
  constant to `config/variable.site_front_page.yml`.

The thread is not hidden in a template. The kernel renders no thread and no
form, and refuses a comment: a logged in JSON POST to the front page item
answers 403 `Comments are closed for this item`.

**Checks.** `scripts/front-check.mjs` fails a front page that carries a comment
thread, a comment form, or a form whose action is `/item/{id}/comments` under
any quoting, with tests in `scripts/test/front.test.mjs`; a plain link to
`/comments` or `/comment-policy` passes. Against the stack before the plugin change it
reported `a comment thread` on `/` and `/it/`. `scripts/check-moderation.sh`,
logged in, POSTs a comment to the front page and requires a 403 with that
message and no stored comment. The plugin has tests for the id paging, the id
only definition, and `docs` among the covered types.

**Cron (B247).** No site change. 0.106.0 bounds Redis connections and cron
tasks, so a silent Redis no longer hangs cron. Checked on the review site after
the redeploy.

**Review site.** Deployed from `9a578c2` with `deploy/k3s/apply.sh`, pinned to
`kw3.pozza`. `deploy/k3s/gate.sh` passed all eleven gates. In this session
neither browser could reach the LAN, so the gates ran with `PLAYWRIGHT_PROXY`
pointed at a small HTTP proxy on loopback, and `kubectl` went through a
loopback relay to the API server. The front page item holds `hidden` there
too, and cron runs complete with the pod idle at a few millicores.

**Screenshots.** Against the review site with its real content:
`docs/screenshots/c17-search-1440.png` and `c17-it-search-1440.png` (the
server rendered results for "downtime", taken with JavaScript off, because
with it on the in-browser widget replaces them), `c17-blog-post-breadcrumb-1440.png`,
`c17-docs-breadcrumb-1440.png`, and `c17-front-full-1440.png` and
`c17-it-front-full-1440.png` at full height, each ending with the footer and
no Comments block.

## C35: news post Trovato 0.106.0

**The post.** `config/item.0193b000-0001-7000-8000-000000000004.yml`, a `news`
item titled "Trovato 0.106.0", English, published, `created` and `changed`
`1796515200` (2026-12-06 00:00 UTC, the release day), as the 0.101.0 post does.
Body `filtered_html`, summary `plain_text`, both as given. Every sentence was
checked against `CHANGELOG.md` and `UPGRADING.md` at kernel tag `v0.106.0`
before it went in; none is contradicted there.

**The alias.** `config/url_alias.0193b000-0004-7000-8000-000000000025.yml`
maps `/news/trovato-0-106-0` to the item. 25 is the next id after the highest
in the `0004-7000` series; the gaps at 3 and 5 were left alone.

**The count.** "This site runs on a released Trovato" now says 36 URL aliases
(was 35) and 22 content items (was 21), the numbers
`the_config_inventory_in_the_news_post_matches_config` derives from `config/`.
Nothing else in that post changed.

**Checks.** `scripts/check-all.sh` against `./scripts/run.sh --fresh --proxy`:
all 16 gates pass. No tests changed.

**Review site.** Deployed with `deploy/k3s/apply.sh` from the branch head
before the merge, and again from `main` after it, pinned to `kw3.pozza`; each
diff was the image tag only. After each rollout, and at least 90 seconds
later, `deploy/k3s/gate.sh` passed all eleven gates. In this session `kubectl`, Python and Chromium could not reach
the LAN directly, so `kubectl` went through a loopback relay container to the
API server and the browser gates through a tinyproxy container on loopback
(`PLAYWRIGHT_PROXY`). A plain TCP forwarder is not enough for the browser
gates: Playwright's request API tunnels with CONNECT, and the ingress answers
that with 404. The rendered text of the post's seven paragraphs matches the
body exactly; `/news` and the front page's recent posts list it first; the
sitemap lists it.

**Screenshots.** Against the review site: `docs/screenshots/c35/news-1440.png`,
`docs/screenshots/c35/post-1440-full.png` and
`docs/screenshots/c35/post-390-full.png` at full height.

## C36: the front page gallery is a carousel of real Trovato sites, and /why opens plainer

**The change.** The gallery on `/` and `/it/` ("What it looks like", "Che
aspetto ha") was a grid of four screenshots of this site and its admin. It is
now a carousel of six screenshots of sites built on Trovato, chosen by a
critic loop for visual impact. The `/why` and `/it/why` openers are the
paragraphs Jeremy wrote on 2026-12-09: what Trovato is, why Rust, and what it
keeps from Drupal, before any word about storage.

**The slides**, in order, all in `static/screenshots/`, all 1600 by 1000 WebP
from one 1440 by 900 viewport at device scale 2, light scheme, largest 205 KB:
1. `front-it.webp` on `/`, `front-en.webp` on `/it/`: this site's front page
   in the other language. Kept by Jeremy's ruling ("a nice touch"); the gate
   requires it to differ between the two pages.
2. `puro-home.webp`: AgriturismoPuro's home page hero, a stone farmhouse in
   the sun under a serif headline. Every round's Lane B named it the opener.
3. `ritrovo-conferences.webp`: Ritrovo's upcoming conferences, run locally
   from its own repository with its own demo data (confs.tech). The only other
   look strong enough to show, so it carries the range, placed right after the
   hero.
4. `puro-first-look.webp`: the "A first look" photos on PURO's home page.
5. `puro-photos.webp`: PURO's photos page, room by room.
6. `puro-chinese.webp`: PURO's home page in Chinese, after one press of the
   hero's own Next photo button, so it shows a photo no other slide uses.

**Cut, and why.**
- `travel-trips` (Travel's trips listing): it shows a family's upcoming
  absence from home with dates and place, and plain text cards with no
  imagery. Travel has no public page with photos; its trip plans are kept for
  family.
- `puro-location`: the map file is served by the site, but it is an
  OpenStreetMap and OpenTopoMap rendering, not the site's own pixels.
- `puro-house`: a wall of text beside one small photo.
- `ritrovo-cfps`, `ritrovo-topics`: half empty frames, weaker than the
  conferences listing.
- Looked at and never candidates: Ritrovo's home and conference pages ("No
  comments yet"), its dark scheme (white boxes), its speakers page (people's
  names), its similar page ("Page not found"); PURO's Around Barga page
  (OpenStreetMap tiles from another origin), its favourites page (a phone
  number), its reviews page (an empty state); Travel's home (a blank band). No
  other site on the cluster is built on Trovato with its own first party
  theme: KernelTrap, Jibnotes, Rudere, the Drupal Groups twin and Umami are
  excluded, `trovato-bench-b5` is a benchmark pod and `editorial-demo` is
  empty.
- Deleted, after checking nothing else loads them: `terminal.webp`,
  `admin-content.webp`, `gather-builder.webp` (they remain only as names in
  this ledger, the C30 loop log and test fixtures). `front-en.webp` and
  `front-it.webp` were reshot at the shared viewport.

**How to add a slide.** Put a 1600 by 1000 WebP (1440 by 900 at device scale
2, resized) of at most 300 KB in `static/screenshots/`, then copy one
`<figure>` in the gallery of `config/item.0193b000-0000-7000-8000-000000000001.yml`
and in the front page's `proof` in
`config/variable.plugin.trovato_site.site_translations.yml`, with the new file
in its `href` and `src`, alt text in that page's language and a caption of at
most 8 words. No code changes: `static/js/front-carousel.js` reads whatever
`<figure>` elements the strip holds.

**The carousel.** Plain CSS scroll snap and a small script served from this
site (`static/js/front-carousel.js`, loaded `defer` from
`templates/elements/item--front_page.html`). Previous and next buttons, one
dot per slide named by its caption, a counter read aloud, swipe through the
strip's own scroll snap, the arrow keys, Home and End on the strip or a
slide's link. No autoplay. With scripting off it is a row that scrolls
sideways with the next slide peeking in. Reduced motion jumps instead of
gliding. The ends use `aria-disabled` so the focus that pressed a button
stays on it. The images stay `loading="lazy"` in the HTML. The script
fetches ahead only the slides beside the one showing, and a jump starts
fetching its target before the strip moves, so on a slow network the target
may still be arriving when the strip gets there. If the strip is swiped away
from a slide's link that has focus, focus follows to the slide now showing.

**The gate.** `scripts/front-check.mjs`, run by `npm run front` wherever it
already ran (CI, `scripts/check-all.sh`, `deploy/k3s/gate.sh`):
- 4 to 12 slides on each of `/` and `/it/`, the same number on both;
- each slide one `<figure>` with one raster image under
  `/static/screenshots/` (never `.svg`, never `/static/art/`), all distinct,
  no `srcset` or `<source>`, loading lazily, linked to its own file;
- non empty alt text, and a caption of at most 8 words;
- slide 1 differs between `/` and `/it/`;
- a `data-carousel` element and a `data-carousel-track` strip for the script,
  every slide a direct `<figure>` of that strip and nothing else in it;
- each slide's first link wraps its image and points at it;
- the page loads `/static/js/front-carousel.js` exactly once;
- `/why` and `/it/why` open with Jeremy's paragraphs, compared character for
  character once tags and entities are read as text.

Tests: `scripts/test/front.test.mjs` (the rules, and the shipped config
against them), `scripts/test/carousel.test.mjs` (the script in Chromium: a
ninth slide added to config alone becomes a ninth slide, buttons, dots, keys,
swipe, focus, reduced motion, scripting off), and `scripts/test/shipped-config.mjs`
(reads the shipped config for both).

**The Italian opener.** Verbatim as given, with one term changed to the word
the rest of `/it/why` uses for the same thing: "come vengono memorizzati i
contenuti" became "come vengono conservati i contenuti", since the page says
an item "è conservato in una sola riga" and its fields "sono conservati in una
colonna JSONB". The apostrophes are the plain ones, as given.

**The critic loop.** Six rounds of three fresh critics (real and safe, wow,
legibility and craft), then a closing round. Rounds 1 to 4 each had must fix
items (the Travel slide, a repeated hero photo, a counter that counted through
every slide it passed, a focus ring clipped by the strip, focus dropped at the
ends, and the arrow keys moving the strip away from a focused link); rounds 5
and 6 were clean, so the loop stopped at round 6 of at most 8. The closing
round applied the agreed polish and a fresh Lane A pass on the changed slides
was clean. The whole record is in `docs/screenshots/c36-loop.md`.

**Checks.** `npm test` (all pass), and `scripts/check-all.sh` against
`./scripts/run.sh --fresh --proxy`: all 16 gates pass. The changed gate fails
on `main` as it was (`84ce27f`): `npm run front` against the review site,
then still on `main`, reported both galleries without a `data-carousel`
element or strip and both `/why` openers as the old paragraph; the new
`front.test.mjs` on `main`'s config failed the same three ways.

**Review site.** Deployed with `deploy/k3s/apply.sh` from the branch head
before the merge (first image `07576ae`, then again from the final head), every pod still pinned to `kw3.pozza`. More than 90
seconds after the rollout, `deploy/k3s/gate.sh` passed all eleven gates. On it,
`/` and `/it/` each show six slides; every slide image answers 200 with
`Content-Type: image/webp`; `/why` and `/it/why` open with the new paragraphs.
`kubectl`, `curl` and Chromium reached the LAN directly in this session, so no
relay was needed.

**Screenshots**, against the review site, in `docs/screenshots/`:
`c36-front-carousel-1440.png`, `c36-it-front-carousel-1440.png`,
`c36-front-carousel-390.png`, `c36-it-front-carousel-390.png`,
`c36-front-carousel-next-1440.png` and `c36-it-front-carousel-next-1440.png`
(slide 2 after one press of next), `c36-why-1440.png` and
`c36-it-why-1440.png`.

## C39: trovato.rs on stock Trovato, the site plugin removed

The site now runs on the stock kernel image with no plugin of its own. Kernel
0.107.0 is the first release with B597 (a content type declared in config gets
its permissions from its name) and B598 (`/llms.txt` served from a config
variable), and with those the plugin had nothing left to do that config could
not do.

**The pin bump.** `scripts/sync-kernel-release.sh --set-version 0.107.0`
(tag `v0.107.0`, commit `51bb44c2`), then the stack from destroyed volumes.
What the bump broke, and the one line reason for each fix:

- The plugin no longer built against the 0.107.0 SDK (`MenuRoute::api` is
  gone) and the kernel now reserves `/llms.txt`. No fix: the plugin is removed.
- The documentation mirror at `v0.107.0` names Drupal
  (`docs/design/Design-Overview.md`, line 24), which the site allows only on
  `/why` and the Jeremy Andrews page. Fix: `docs_ref` stays at the `v0.106.0`
  commit (`c151a776`), noted in `kernel-release.toml`. The pin rules allow only
  the pin's own tag or a commit, and the importer took any commit to be newer
  than every release, so `/learn` said "No release carries this text yet" and
  the GitHub links named the hash. A new `docs_ref_release = "v0.106.0"` names
  the release that carries the commit; the sync script checks the tag against
  GitHub, a test checks its form, and the site says "release v0.106.0" with
  links on the tag, as before.
- Search (B284) renders one engine per request, and in pagefind mode the
  context has no `total`, so `/search?q=...` answered 500. Fix:
  `templates/search.html` branches on `engine`, as the kernel's template does.
  The links gate asks for `&engine=server`, where the server results are, and
  the shoot gate waits for the Scolta results with no server fallback drawn.
- `style-src` lost `'unsafe-inline'` (B134b), so the browser dropped the
  `style="text-align: ..."` the docs importer wrote on table cells and logged a
  console error for each. Fix: the importer writes `class="align-left"` and so
  on, styled in `site.css`.
- The comment route moved to `/api/v1/item/{id}/comments`, and the site's own
  form posted the legacy `_csrf` to `/api/item/...`, which now answers 404. Fix:
  `elements/comments.html` prints the kernel's `{{ comment_form | safe }}`, and
  `scripts/check-moderation.sh` posts that form's `_token` and
  `_form_build_id`.
- The crawl gate's raw document rule named `/learn/raw/`. Fix: it names
  `/static/docs/raw/<slug>.md`, where the raw markdown now lives.
- The Drupal gate read `/sitemap.xml` as a list of pages, and the kernel's is
  an index of two sitemaps, so it read 2 addresses from it instead of the
  pages. Fix: it follows the index (`isSitemapIndex`, tested in
  `scripts/test/drupal.test.mjs`) and now reads 138 addresses.

**The plugin's six jobs, and where each went.**

1. Content types. `news`, `docs` and `front_page` are
   `config/item_type.<name>.yml` with `plugin: core`, so B597 derives their
   permissions. The `docs` field `html` is a long text field holding
   `{value, format: full_html}`; `item--docs.html` prints `html.value`.
2. The front page listing. `config/gather_query.site.front_listing.yml` holds
   the plugin's `listing_definition` as it was. A `gather_query` tile
   (`config/tile.0193b000-0008-7000-8000-000000000001.yml`, region `sidebar`,
   shown only on `front_page` items) runs it in the page's language, so `/it/`
   gets the Italian titles. The front page template prints `sidebar_tiles`
   where `plugin_output` was, and `elements/tile--gather_query--front_listing.html`
   draws the same list the plugin drew. The kernel's tile heading is hidden in
   `site.css`, since the list has its own bilingual heading.
3. Sitemap. The kernel's chunked `/sitemap.xml`. The proxy rewrite is gone.
4. `/llms.txt` and raw markdown. `config/variable.llms_txt.yml` (B598), written
   by the docs importer with the plugin's text. The raw markdown is static files
   under `static/docs/raw/`, also written by the importer.
5. Front page comments. `comment_mode: hidden` on the front page item's YAML.
6. Translations. Twelve `config/item_translation.<id>.it.yml` files. The
   `site_translations` variable is deleted, and so is `site_base_url`.

The gathers the plugin owned were renamed from `trovato_site.*` to `site.*`
and every config file the plugin owned now says `plugin: core`.

**Redirects.** The kernel's redirect table is config, so the importer writes
one `config/docs/redirect.<id>.yml` per document: 37 permanent redirects from
`/learn/raw/<slug>` to `/static/docs/raw/<slug>.md`. The markdown is served as
`text/markdown; charset=utf-8` by the kernel, and the proxy sets the same.

**Removed.** `plugins/`, the workspace member, the wasm target, the overlay
build (`scripts/build-overlay.sh`, the Dockerfile copy, the compose mount), the
manifest checks, and the `api_version` derivation in the sync script.

**One copy change.** The news post "This site runs on a released Trovato" says
"5 Gather queries" where it said 4, because the existing test
`the_config_inventory_in_the_news_post_matches_config` counts them. Its
paragraph about `trovato_site` is left as written.

**Tests that went with the plugin.** The plugin's own 61 unit tests in
`plugins/trovato_site/src/lib.rs`; `the_manifest_in_the_news_post_matches_the_manifest`
in `checks/tests/content.rs`; the manifest reads in
`the_plugin_post_describes_the_manifest_the_plugin_has`; `api_version()` and the
plugin manifest expectations in `checks/tests/kernel_release.rs`;
`the_translations_are_read_as_yaml_whatever_their_layout` in
`checks/tests/drupal.rs`, replaced by `only_the_allowed_pages_translation_files_are_allowed`.
Every other changed test reads the new file layout and checks what it checked
before.

**Checks.** `cargo test --all`, `npm test`, `docs-import --check`, and
`scripts/check-all.sh` against `./scripts/run.sh --fresh --proxy`: all 16
gates pass.

**The review site.** It is an install that ran the plugin, so two things were
left from it, and `docs/DEPLOY.md` now has both as a one time step. The old
gathers `trovato_site.news_listing`, `trovato_site.blog_archive` and
`trovato_site.docs_index` still held the news feed path, and the first import
refused `site.news_listing`; they were deleted at `/admin/gather` with the
kernel's own Delete form. Config import also keeps the owner an existing
content type has, so `news`, `docs` and `front_page` still said
`trovato_site` and the round trip gate failed; one `UPDATE item_type` set them
to `core`. A fresh install needs neither. Deployed with `deploy/k3s/apply.sh`,
pods still pinned to `kw3.pozza`, and `deploy/k3s/gate.sh` passed all eleven
gates. `kubectl` reached the API server through a loopback relay container,
and the browser gates reached the LAN through a local forward proxy
(`PLAYWRIGHT_PROXY`), since Chromium could not reach it directly from this
session.

**Later fixes on the branch.**
- The search pager wrote its links from `q` alone, so with JavaScript off page
  2 went to the in-browser search and back to page 1 (B284). It now uses the
  kernel's `pager_query`, which keeps `engine=server`; tested in
  `checks/tests/search_template.rs`.
- The front page tile printed the row's `href` with `| safe`, so an alias
  holding a quote could end the attribute. It now escapes the attribute's
  characters itself, and the tile is one of the templates
  `checks/tests/listing_templates.rs` renders with a hostile alias.
- The docs importer printed a file it could not write, or a stale file it could
  not remove, and still exited 0. Now any such failure fails the run
  (`a_file_that_cannot_be_written_is_a_failure`).
- The Drupal gate reads each sitemap once, however the index names them, and
  holds the sitemap to the config: every page with an English alias listed,
  every loc absolute, no page twice, and `/` listed (tested in
  `scripts/test/drupal.test.mjs`).
- The crawl asks every old `/learn/raw/<slug>` without following it and wants a
  301 to `/static/docs/raw/<slug>.md`, the slugs taken from the docs aliases
  (`scripts/raw-redirect-check.mjs`, tested in
  `scripts/test/raw-redirect.test.mjs`).
- `why_still_names_it_in_both_languages` reads the Italian translation's title
  and fields again, not its whole file, so a comment cannot satisfy it.
- A translation file is comment lines and one JSON object, the shape the
  browser gates read. `checks::item_translations` now refuses any other shape,
  so the test suite says so before a gate fails on it.
- `docs/DEPLOY.md`: refreshing the mirror imports `/site/config` as well as
  `/site/config/docs`, since the importer writes `/llms.txt` and the `/learn`
  gather into `config/`.
Left as found: the news post's count of the `docs/` files (72) was already
stale on `main` and is copy; `checks/tests/drupal.rs` passes the allowed pages'
translation files whole, as it passes their item files; the Italian search
pager links to `/search` without `/it`, as it did on `main`.

**Parity.** The main content of every page in the old sitemap, plus `/learn`,
`/search`, `/contact`, the account pages, `/about` and
`/authors/jeremy-andrews`, in English and under `/it/` (138 addresses), was
fetched from `main` and from this branch, each on a fresh stack, and the text
compared. 130 are the same. The rest:
- `/` and `/it/`: the kernel's tile heading "Recent posts", hidden by
  `site.css`; the list's own bilingual heading shows as before. On `/it/` the
  five links now carry the `/it/` prefix the kernel puts on a row's URL.
- `/about/photo` and `/it/about/photo`: the kernel's own media page lists the
  file before the alt text on 0.107.0. The site has no template for it.
- `/news/this-site-runs-on-a-released-trovato`, both languages: the one copy
  change, 4 to 5 Gather queries.
- `/search`, both languages: the hidden no JavaScript form is not in the
  in-browser search page any more. With JavaScript on, neither page shows it;
  with JavaScript off, the page now goes on to `&engine=server`, which shows
  the same form. Both looked the same as before in a browser.

**Screenshots**, against the review site, in `docs/screenshots/`:
`c39-front-1440.png`, `c39-front-390.png`, `c39-it-front-1440.png`,
`c39-it-front-390.png`, `c39-learn-design-query-engine-1440.png` and
`c39-news-1440.png`, each beside its baseline in `c39-contact-sheet.png`. Each
is the same size as its baseline, and fewer than one pixel differs on any of
them.

## C28: /why and /get-started say what comes at 1.0

**The change.** The section "What isn't done yet" on `/why` ("Cosa non è
ancora fatto" on `/it/why`) listed four points as missing pieces. Two sections
replace it. "Coming at 1.0" ("In arrivo con la 1.0") names the plan for a
plugin registry and package format, and the admin screens for more settings.
"Two choices to know about" ("Due scelte da conoscere") says that migrations
only move forward by design, and that semantic search compares every vector so
its results are exact. On `/get-started` and `/it/get-started`, one sentence in
"Before you rely on it" became two that say the same about the registry and
migrations. The rest of both pages is unchanged, including the first paragraph
of `/why`, and `changed` on both items is the time of the edit.

**Other pages.** No other file in `config/` outside `config/docs/` lists the
four points as missing. The news post on the frozen plugin contract
(`item.0193b000-0001-7000-8000-000000000002`) still says the CMS around the
contract is not finished, without naming any of the four. It was left as is.

**Tests.** None quoted the old text, so none changed.

**Checks.** `cargo test --all`, `npm test`, and `scripts/check-all.sh` against
one site brought up with `./scripts/run.sh --fresh --proxy`: all 16 gates pass.

## C46: the seven posts and the Italian translation, rewritten

**The change.** All four news posts, all three blog posts and the Italian
translation of "Twenty fields, one row" have new text, supplied in full in the
run's prompt and fact checked before it. The whole of `body` or
`field_body` was replaced in each, and the `summary` of each news post. Titles,
addresses and publication dates are the same, and `changed` on the seven items
is the time of the edit. No other page's text changed.

**Dated posts stay as published.** A post describes the site as it was on its
date. "This site runs on a released Trovato" is dated September 18, 2026 and
describes a plugin, `trovato_site`, that C39 removed. That is intended, and the
comment at the top of its file says so for the counts and the findings.

**Tests.** `the_config_inventory_in_the_news_post_matches_config` counted the
files in `config/` and failed unless the post gave the same numbers, so adding
a page meant editing a dated post. It is now
`the_news_post_keeps_the_config_counts_it_was_published_with`, which checks
that the post still says 36 URL aliases, 17 menu links, 22 content items and 5
Gather queries. It reads each count as a whole number, so 15 Gather queries does
not pass for 5, and `states_count_reads_the_whole_number` holds that.
`the_plugin_post_describes_the_manifest_the_plugin_has` expects the new wording of the sentence about database access, and keeps every check
for stale strings.

**Comparison.** All eight pages, as served by a fresh local site, were compared
with the supplied text paragraph by paragraph: zero differences. The dates and
the order on `/news` and `/blog` are the same as before.

**Screenshots** at 1440 wide of the eight pages, `/news` and `/blog` are in
`docs/screenshots/c46/`.

## C47: the live edits to four pages, kept in the repository

**The change.** Jeremy edited four English pages on https://trovato.rs, and the
repository did not have those edits, so the next load from it would have erased
them. They are here now. The source is a config export of the live site from
2027-01-01, read and not changed. The four live pages, read signed out on
2027-01-02, had no edit newer than that export.

- `/why` and `/get-started`, English: his edited sentences, together with the
  text about 1.0 that C28 wrote and the live site does not have yet. "The rest
  is still moving." is gone from `/get-started`.
- `/it/why` and `/it/get-started`: the matching sentences in Italian.
- `/community` and `/performance`, English only: his wording as it is on the
  live site. The Italian versions still translate the text before his edits.

`changed` on the four items is the time of the edit. No other page's text
changed.

**The live site is loaded separately.** Nothing here changes
https://trovato.rs. It keeps its own text until somebody loads this config.

**Left out.** The live site strips `figure` tags and turns bare addresses into
links. That is its text filter, not an edit, so the figures stay as they were.

**A claim to check.** `/performance` now says that automatic performance tests
confirm pages load quickly at ten pages and at ten million. The sentence is
Jeremy's and is copied as he wrote it. The kernel's
`docs/performance/BASELINE.md`, measured 2026-12-09 to 2026-12-11, supports it
in part. At 10 million items, for a visitor with warm caches, the median was 21
ms for an item page, 40 ms for the front page and 427 ms for a tag listing. The
signed in content list took 17.5 seconds and had failed requests, search failed
149 times in 150, and every response time target at that size was missed. The
smallest site had 10 thousand items, not ten. `docs/LAUNCH.md` still says that
nothing has been measured.

**Tests.** `WHY_OPENERS` in `scripts/front-check.mjs` quotes the first
paragraph of `/why` and `/it/why`, and now quotes the new ones. The comparison
is the same: plain text, character for character.

**Checks.** `npm test` and all 16 gates of `scripts/check-all.sh` pass, with
the gates run side by side against four fresh local sites. All six pages, as
served locally, were compared with the agreed text paragraph by paragraph: zero
differences.
