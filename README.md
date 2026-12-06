# trovato-site

The official website for [Trovato](https://github.com/jeremyandrews/trovato), built
on a released Trovato kernel with no modification to the kernel itself.

The site is an external application. It adds nothing to the Trovato tree and patches
nothing there. Everything it contributes — a site plugin, templates, config, static
assets, seed content — is layered on through `PLUGINS_DIR`, `TEMPLATES_DIR` and
`STATIC_DIR`, which the kernel reads as colon-separated search paths where a later
entry wins a name collision.

Target domain: **https://trovato.rs**

## Repository home

This repository lives at `jeremyandrews/trovato-site`, matching the kernel's home at
`jeremyandrews/trovato`. Moving it under an organization is a decision for later; the
only thing that would change is the remote.

## Pinned kernel release

<!-- kernel-release:begin -->
The site is built against Trovato `0.106.0` (tag `v0.106.0`, commit
`c151a776`): the SDK is pinned to that commit, the plugin declares
`api_version = "0.106"`, and the stack runs
`ghcr.io/jeremyandrews/trovato:0.106.0`.
<!-- kernel-release:end -->

That block is generated, and so is every other place in this repository that names
the release. `kernel-release.toml` is where it is authored; running
`scripts/sync-kernel-release.sh` writes it everywhere else, and `cargo test` fails
by name if any copy disagrees. To move the pin, run the script with
`--set-version X.Y.Z` and commit what it changed.

## Layout

```
plugins/trovato_site/   the site plugin: the `news` content type and site taps
templates/              template overrides layered over the kernel's
config/                 the importable site definition (content types, menus, queries, aliases)
content/                seed content, importable so a fresh database is not empty
static/                 brand assets, fonts, the design-token stylesheet,
                        and the illustrations (static/art/, generated)
scripts/                overlay assembler, demo runner, crawler
docs/                   LEDGER.md (build log), DEPLOY.md (production)
```

## Running it

```
./scripts/run.sh            # http://127.0.0.1:3080
./scripts/run.sh --proxy    # and through the front proxy on :8081
```

From nothing: it builds the site plugin, brings up PostgreSQL, Redis, the pinned
kernel and the cron poker, runs the installer, imports the config and the
mirrored documentation, and restarts so both are live. `--fresh` destroys this
project's volumes first and starts over.

## Checking it

Each of these is a gate, and all of them run in CI on every push, in this order.

```
cargo fmt --all --check           # formatting
cargo clippy --all-targets -- -D warnings         # lints, warnings denied
cargo test --all                  # the plugin, the contrast of every token pairing, the content set, no Drupal in config outside /why and the Jeremy Andrews page
cargo run -p tools --bin docs-import -- --check   # the documentation mirror matches docs_ref in kernel-release.toml
npm run crawl                     # every page reachable from the front page, and the language switcher round trip
npm run drupal                    # no page names Drupal in its text or <title>, except /why, /it/why and the Jeremy Andrews page
npm run links                     # every listing links pretty paths; a docs page links its crumb and has one <h1>
npm run learn                     # /learn and /it/learn: jump bar, summaries, tutorial steps, filter, no JS, axe at both widths
npm run header                    # the header sticks from 64rem on /, /learn, /news and a docs page; anchors land below it
npm run italian                   # Italian pages: Italian header, footer, menus, recent posts and <title>; English pages unchanged
npm run a11y                      # axe-core, both colour schemes, nothing allowlisted
npm run shoot                     # both widths, both schemes, no overflow, no off-origin requests
./scripts/check-moderation.sh     # comment moderation fails closed
./scripts/check-roundtrip.sh      # every declared config entity survives an export
./scripts/check-production.sh     # the production profile, over TLS, on this machine
```

```
./scripts/check-all.sh            # all of the above, in CI's order, stopping at the first failure
```

The order is CI's order, and the first two are the reason it is written down. `cargo
fmt --all --check` and `cargo clippy --all-targets -- -D warnings` have always run in
CI and were missing from this list, so on 2026-09-19 a merge that passed everything
here failed on push as soon as the toolchain moved under it. A local list that does
not predict CI is worse than no list.

## Production

```
./scripts/check-production.sh     # the production profile, locally, end to end
```

[docs/DEPLOY.md](docs/DEPLOY.md) is the procedure for a real host: DNS, first
boot, backups and the restore drill, and the upgrade. `docs/LEDGER.md` is the
build log, gate by gate, including everything that did not work and why.

## Illustrations

Everything under `static/art/` is generated by `static/art/gen_art.py`, the same
arrangement the brand sheet uses in the kernel repository: the script is the
source of truth, the SVGs are its output, and a change is an edit there and a
re-run, never a hand-edit of a path. Each file carries its own
`prefers-color-scheme` block, so one file serves both schemes even through
`<img>`.

## Brand assets

The SVGs under `static/brand/` are copies of `assets/brand/` in the Trovato kernel
repository, taken at tag v0.101.0 and unchanged since: every file under
`assets/brand/` is byte for byte identical at v0.101.0 and v0.102.0, so the tag
moved and the copies did not. `assets/brand/BRAND.md` there is the source of truth
for the palette, the lockups and the rules; this repository holds copies, not
originals.

## License

Dual licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option,
matching the kernel.
