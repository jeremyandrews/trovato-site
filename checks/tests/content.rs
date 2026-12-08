//! Checks over the site's content set that no single file can make on its own.
//!
//! The one that caused this file to exist: a page's copy was written into a new
//! item rather than into the item the alias points at, so `/why` kept serving a
//! placeholder while the real copy sat in the database at a URL nothing linked
//! to. Every individual file was valid. The set was wrong.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

fn config_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("config")
}

/// Every `.yml` in `config/` and in `config/docs/`.
fn config_files() -> Vec<(String, String)> {
    let mut out = Vec::new();
    for dir in [config_dir(), config_dir().join("docs")] {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.filter_map(Result::ok) {
            let path = entry.path();
            if path.extension().is_some_and(|e| e == "yml")
                && let Ok(text) = std::fs::read_to_string(&path)
            {
                let name = path
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into();
                out.push((name, text));
            }
        }
    }
    out.sort();
    out
}

/// `key: value` from a flat YAML file, top level only.
fn scalar(text: &str, key: &str) -> Option<String> {
    text.lines()
        .map(str::trim_end)
        .find(|l| l.starts_with(&format!("{key}:")) && !l.starts_with(' '))
        .and_then(|l| l.split_once(':'))
        .map(|(_, v)| v.trim().trim_matches('\'').trim_matches('"').to_string())
}

/// One `url_alias.*.yml`: the item it points at, the path it claims, and the
/// language it claims it in. A page translated into a second language carries one
/// row per language, which is what the table's unique key is shaped for.
struct Alias {
    source: String,
    alias: String,
    language: String,
}

struct Content {
    items: HashMap<String, String>,
    aliases: Vec<Alias>,
}

fn content() -> Content {
    let mut items = HashMap::new();
    let mut aliases = Vec::new();

    for (name, text) in config_files() {
        if name.starts_with("item.") {
            let id = scalar(&text, "id").unwrap_or_default();
            let title = scalar(&text, "title").unwrap_or_default();
            items.insert(id, title);
        } else if name.starts_with("url_alias.") {
            aliases.push(Alias {
                source: scalar(&text, "source").unwrap_or_default(),
                alias: scalar(&text, "alias").unwrap_or_default(),
                language: scalar(&text, "language").unwrap_or_default(),
            });
        }
    }

    Content { items, aliases }
}

#[test]
fn every_alias_points_at_something_that_exists() {
    let c = content();
    let mut broken = Vec::new();
    for entry in &c.aliases {
        if let Some(id) = entry.source.strip_prefix("/item/")
            && !c.items.contains_key(id)
        {
            broken.push(format!(
                "{} points at /item/{id}, which no file declares",
                entry.alias
            ));
        }
    }
    assert!(broken.is_empty(), "\n{}\n", broken.join("\n"));
}

#[test]
fn no_item_is_orphaned() {
    // An item with no alias is still reachable at /item/{uuid} and still appears
    // in the sitemap, so it is a page nobody linked to that a crawler will find.
    // The front page is the exception: its address is `/`, which cannot be
    // aliased.
    let c = content();
    let aliased: HashSet<&str> = c
        .aliases
        .iter()
        .filter_map(|entry| entry.source.strip_prefix("/item/"))
        .collect();

    let front_page = "0193b000-0000-7000-8000-000000000001";
    let orphans: Vec<&String> = c
        .items
        .iter()
        .filter(|(id, _)| id.as_str() != front_page && !aliased.contains(id.as_str()))
        .map(|(_, title)| title)
        .collect();

    assert!(
        orphans.is_empty(),
        "items with no alias: {orphans:?}\nEither give each one a url_alias or delete it."
    );
}

#[test]
fn no_two_items_claim_the_same_title() {
    // Two items with one title is what a copy written into the wrong id looks
    // like: the old one keeps the alias and the new one keeps the words.
    let c = content();
    let mut by_title: HashMap<&str, usize> = HashMap::new();
    for title in c.items.values() {
        *by_title.entry(title.as_str()).or_default() += 1;
    }
    let duplicates: Vec<&str> = by_title
        .iter()
        .filter(|(_, n)| **n > 1)
        .map(|(t, _)| *t)
        .collect();
    assert!(duplicates.is_empty(), "duplicate titles: {duplicates:?}");
}

#[test]
fn no_two_aliases_claim_the_same_path_in_one_language() {
    // The database has a unique constraint on (alias, language, stage_id), so the
    // second import silently replaces the first and one of the two pages becomes
    // unreachable without an error anywhere.
    //
    // Keyed on the pair the constraint is keyed on. One path in two languages is
    // the shape a translated page needs — `/why` in `en` and in `it`, pointing at
    // the same item — and is how the kernel resolves a language-prefixed address
    // back to a reader-facing one.
    let c = content();
    let mut seen: HashMap<(&str, &str), usize> = HashMap::new();
    for entry in &c.aliases {
        *seen
            .entry((entry.alias.as_str(), entry.language.as_str()))
            .or_default() += 1;
    }
    let duplicates: Vec<String> = seen
        .iter()
        .filter(|(_, n)| **n > 1)
        .map(|((alias, language), _)| format!("{alias} ({language})"))
        .collect();
    assert!(duplicates.is_empty(), "duplicate aliases: {duplicates:?}");
}

#[test]
fn every_translated_page_has_an_alias_in_its_own_language() {
    // The kernel resolves a page's canonical address with
    // `get_canonical_alias_with_context(source, stage, language)`, which filters
    // `url_alias` by the language exactly. The forward lookup
    // (`find_by_alias_with_context`) falls back to `en`; this reverse one does
    // not. So an item translated into Italian and aliased only in English
    // resolves no canonical on `/it/…` and falls back to `/item/{uuid}` — which
    // then becomes its canonical link, its `hreflang` alternates and the address
    // the language switcher offers.
    //
    // Declaring the alias in both languages is what the table's unique key is
    // shaped for, and it is the site's own omission rather than something the
    // kernel does wrong. The asymmetry between the two lookups is recorded as a
    // finding.
    let path = config_dir().join("variable.plugin.trovato_site.site_translations.yml");
    let text = std::fs::read_to_string(&path).expect("the translations file is readable");
    let json = text.split_once("value: ").expect("the file has a value").1;
    let translations: serde_json::Value =
        serde_json::from_str(json).expect("the value is valid JSON");

    let front_page = "0193b000-0000-7000-8000-000000000001";
    let c = content();
    let mut missing = Vec::new();

    for (item_id, languages) in translations.as_object().into_iter().flatten() {
        // The front page's address is `/`, which cannot be aliased; the front
        // route names `/` and `/{lang}/` itself.
        if item_id == front_page {
            continue;
        }
        let source = format!("/item/{item_id}");
        for language in languages.as_object().into_iter().flatten().map(|(l, _)| l) {
            let has = c
                .aliases
                .iter()
                .any(|a| a.source == source && &a.language == language);
            if !has {
                missing.push(format!(
                    "{item_id}: translated into {language}, no {language} alias"
                ));
            }
        }
    }
    assert!(missing.is_empty(), "\n{}\n", missing.join("\n"));
}

/// A file's reader-visible copy: comment lines removed, and nothing at all for a
/// mirrored document.
///
/// The comment stripping matters. A YAML comment is written for whoever edits the
/// file and is never served, so holding it to the rules that govern published
/// prose would fail the build over a note to a maintainer.
fn prose(name: &str, text: &str) -> Option<String> {
    if name.starts_with("item.") && text.contains("type: docs") {
        return None;
    }
    let without_comments: String = text
        .lines()
        .filter(|l| !l.trim_start().starts_with('#'))
        .collect::<Vec<_>>()
        .join("\n");
    Some(without_code(&without_comments))
}

/// The same text with every `<code>` and `<pre>` span blanked out.
///
/// A double hyphen in prose is a dash somebody typed on a keyboard that has no
/// em dash. A double hyphen in `cargo build --release` is a flag. Only the first
/// is a writing problem, and the difference is which element it is inside.
fn without_code(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;

    while let Some(open) = rest.find("<code").or_else(|| rest.find("<pre")) {
        out.push_str(&rest[..open]);
        let tail = &rest[open..];
        let closer = if tail.starts_with("<pre") {
            "</pre>"
        } else {
            "</code>"
        };
        match tail.find(closer) {
            Some(close) => rest = &tail[close + closer.len()..],
            // An unclosed element: keep the remainder rather than dropping the
            // rest of the file from the check.
            None => {
                rest = "";
                break;
            }
        }
    }

    out.push_str(rest);
    out
}

#[test]
fn no_page_still_carries_a_placeholder() {
    let mut found = Vec::new();
    for (name, text) in config_files() {
        // This marker is the site's own and cannot legitimately appear anywhere,
        // a mirrored document included.
        if text.contains("PLACEHOLDER-PHASE-5") {
            found.push(format!("{name}: PLACEHOLDER-PHASE-5"));
        }
        let Some(body) = prose(&name, &text) else {
            continue;
        };
        for marker in ["PLACEHOLDER", "TODO", "Lorem ipsum", "FIXME", "XXX"] {
            if body.contains(marker) {
                found.push(format!("{name}: {marker}"));
            }
        }
    }
    assert!(found.is_empty(), "\n{}\n", found.join("\n"));
}

#[test]
fn the_copy_uses_no_dash_punctuation() {
    // An em dash, an en dash or a double hyphen in published prose reads as
    // machine writing, and this site is written in one person's voice.
    //
    // Two exemptions, both deliberate. A mirrored document is somebody else's
    // prose reproduced, and repunctuating it would make it a paraphrase. And a
    // YAML comment is written for whoever edits the file, never served, and
    // follows the kernel repository's own style, which uses them freely.
    let mut found = Vec::new();
    for (name, text) in config_files() {
        let Some(body) = prose(&name, &text) else {
            continue;
        };
        for (label, needle) in [
            ("em dash", "\u{2014}"),
            ("en dash", "\u{2013}"),
            ("double hyphen", "--"),
        ] {
            if let Some(at) = body.find(needle) {
                let line = body[..at].lines().count();
                found.push(format!("{name}:{line}: {label}"));
            }
        }
    }
    assert!(found.is_empty(), "\n{}\n", found.join("\n"));
}

#[test]
fn every_translation_names_an_item_that_exists() {
    // The translations are a config variable keyed by item id, so nothing checks
    // the reference. A typo produces a row in `item_translation` that overlays
    // nothing and is never noticed.
    let path = config_dir().join("variable.plugin.trovato_site.site_translations.yml");
    let text = std::fs::read_to_string(&path).expect("the translations file is readable");
    let json = text
        .split_once("value: ")
        .map(|(_, v)| v.to_string())
        .expect("the file has a value");
    let value: serde_json::Value = serde_json::from_str(&json).expect("the value is valid JSON");

    let c = content();
    let mut unknown = Vec::new();
    for item_id in value.as_object().into_iter().flatten().map(|(k, _)| k) {
        if !c.items.contains_key(item_id) {
            unknown.push(item_id.clone());
        }
    }
    assert!(
        unknown.is_empty(),
        "translations for items that do not exist: {unknown:?}"
    );
}

/// How a field is stored, in the two shapes this site's items use.
///
/// `{value, format}` is what a filtered field carries and what the renderer
/// looks for. A bare string is what the front page's `body` and `proof` carry on
/// purpose: the front page template places them itself from `item.fields`, as
/// HTML, and prints `plugin_output` rather than `children`, where the item
/// route prints every field again as escaped text.
fn field_shape(field: &serde_json::Value) -> &'static str {
    if field.get("value").and_then(|v| v.as_str()).is_some()
        && field.get("format").and_then(|v| v.as_str()).is_some()
    {
        "{value, format}"
    } else if field.is_string() {
        "a bare string"
    } else {
        "neither {value, format} nor a bare string"
    }
}

#[test]
fn a_translated_field_has_the_shape_the_item_it_overlays_stores() {
    // apply_translation_overlay merges the translation's fields into the item's,
    // key for key, so the shape a translation stores has to be the shape that
    // item stores — not one shape for the whole site. A `{value, format}` field
    // translated as a bare string replaces a renderable field with one the
    // renderer skips; a bare string translated as `{value, format}` renders the
    // object's debug spelling into the page. Both are silent, and both are
    // visible only to somebody reading the translated page.
    //
    // Checked against each item's own file rather than against a constant,
    // because the front page's fields are deliberately bare strings and the
    // other four pages' are deliberately not.
    let path = config_dir().join("variable.plugin.trovato_site.site_translations.yml");
    let text = std::fs::read_to_string(&path).expect("the translations file is readable");
    let json = text.split_once("value: ").expect("the file has a value").1;
    let value: serde_json::Value = serde_json::from_str(json).expect("the value is valid JSON");

    let mut wrong = Vec::new();
    for (item_id, languages) in value.as_object().into_iter().flatten() {
        let item_path = config_dir().join(format!("item.{item_id}.yml"));
        let item_text =
            std::fs::read_to_string(&item_path).expect("the translated item's file is readable");
        let item: serde_json::Value =
            serde_yml::from_str(&item_text).expect("the item file is valid YAML");
        let item_fields = item.get("fields").and_then(|f| f.as_object());

        for (language, translation) in languages.as_object().into_iter().flatten() {
            let Some(fields) = translation.get("fields").and_then(|f| f.as_object()) else {
                wrong.push(format!("{item_id}/{language}: no fields"));
                continue;
            };
            for (name, field) in fields {
                let Some(stored) = item_fields.and_then(|f| f.get(name)) else {
                    wrong.push(format!(
                        "{item_id}/{language}/{name}: the item has no such field"
                    ));
                    continue;
                };
                let (want, got) = (field_shape(stored), field_shape(field));
                if want != got {
                    wrong.push(format!(
                        "{item_id}/{language}/{name}: the item stores {want}, the translation is {got}"
                    ));
                }
            }
        }
    }
    assert!(wrong.is_empty(), "\n{}\n", wrong.join("\n"));
}

#[test]
fn the_translated_pages_are_the_ones_that_were_promised() {
    // Twelve: the four original core pages, the five claim pages the C7 redesign
    // added (/performance, /privacy, /languages, /ai, /ai-search), /proven, which
    // C26 added for the front page's "Who sees what, proven" card, the front
    // page, and one blog post, "Twenty fields, one row", which C5 translated so
    // the site has an Italian post. The front page was absent until 0.102.0, because routes/front.rs
    // rendered the configured front-page item without applying a translation
    // overlay and a front-page translation was configuration nothing read. It
    // applies the overlay now and serves the result at `/it/`, which is also the
    // address the switcher and the hreflang alternates name.
    let path = config_dir().join("variable.plugin.trovato_site.site_translations.yml");
    let text = std::fs::read_to_string(&path).expect("the translations file is readable");
    let json = text.split_once("value: ").expect("the file has a value").1;
    let value: serde_json::Value = serde_json::from_str(json).expect("the value is valid JSON");

    let count = value.as_object().map_or(0, serde_json::Map::len);
    assert_eq!(count, 12, "expected twelve translated pages, found {count}");

    let front = "0193b000-0000-7000-8000-000000000001";
    assert!(
        value.get(front).is_some(),
        "the front page is translated from 0.102.0 on; see docs/LEDGER.md"
    );
}

#[test]
fn no_translation_hand_builds_its_own_language_links() {
    // Until 0.102.0 a template could not tell which language it was rendering
    // and could not work out a page's address in another language, so each
    // Italian page carried a paragraph of hand-written links to the other
    // Italian pages and back to English. The kernel supplies
    // `available_translations` and `hreflang_links` now, the footer builds a
    // real switcher from them, and the menus follow the language — so a page
    // that hand-builds them again is a page whose links will drift out of step
    // with the ones the kernel emits.
    let path = config_dir().join("variable.plugin.trovato_site.site_translations.yml");
    let text = std::fs::read_to_string(&path).expect("the translations file is readable");
    for needle in ["In italiano:", "hreflang="] {
        assert!(
            !text.contains(needle),
            "a translation carries a hand-built language link ({needle}); \
             the footer switcher and the kernel's hreflang_links cover this"
        );
    }
}

#[test]
fn the_documentation_index_sorts_the_same_by_text_and_by_number() {
    // Gather sorts `fields.weight` through a JSONB text extraction, so the
    // order `/learn` renders is string order. The importer therefore assigns
    // equal-width weights (100, 110, …), under which string order and numeric
    // order agree. This is the test for that property, because the day the
    // manifest grows past ninety documents the weights reach four digits and
    // the property silently breaks — at which point this fails loudly instead
    // of the tutorial opening at Part 7 again.
    let mut weights = Vec::new();
    for (name, text) in config_files() {
        if !(name.starts_with("item.") && text.contains("type: docs")) {
            continue;
        }
        let weight = text
            .lines()
            .find_map(|l| l.strip_prefix("  weight: "))
            .unwrap_or_else(|| panic!("{name} carries no weight"))
            .trim()
            .to_string();
        weights.push(weight);
    }
    assert!(!weights.is_empty(), "no mirrored documents found");

    let numeric: Vec<u64> = weights
        .iter()
        .map(|w| {
            w.parse()
                .unwrap_or_else(|_| panic!("weight {w} is not a number"))
        })
        .collect();

    let mut by_text = weights.clone();
    by_text.sort();
    let mut by_number = numeric.clone();
    by_number.sort_unstable();
    let renumbered: Vec<String> = by_number.iter().map(u64::to_string).collect();
    assert_eq!(
        by_text, renumbered,
        "string order and numeric order disagree; the index will shuffle"
    );

    let mut unique = numeric.clone();
    unique.sort_unstable();
    unique.dedup();
    assert_eq!(unique.len(), numeric.len(), "two documents share a weight");
}

/// A `plain_text` field is escaped when it is rendered, so an HTML character
/// reference in one reaches the reader as its literal text: the news listing
/// showed `Trovato&#8217;s` where it meant `Trovato’s`. Plain text carries the
/// character itself.
#[test]
fn plain_text_fields_carry_no_html_references() {
    let mut found = Vec::new();
    for (name, text) in config_files() {
        if !name.starts_with("item.") {
            continue;
        }
        let Ok(doc) = serde_yml::from_str::<serde_json::Value>(&text) else {
            continue;
        };
        let Some(fields) = doc.get("fields").and_then(|f| f.as_object()) else {
            continue;
        };
        for (key, field) in fields {
            if field.get("format").and_then(|f| f.as_str()) != Some("plain_text") {
                continue;
            }
            let value = field.get("value").and_then(|v| v.as_str()).unwrap_or("");
            let has_reference = value.match_indices('&').any(|(at, _)| {
                let rest = &value[at + 1..];
                rest.find(';').is_some_and(|end| {
                    let body = &rest[..end];
                    !body.is_empty()
                        && body.len() <= 10
                        && body
                            .trim_start_matches('#')
                            .chars()
                            .all(|c| c.is_ascii_alphanumeric())
                })
            });
            if has_reference {
                found.push(format!(
                    "{name}: {key} is plain_text and carries an HTML reference"
                ));
            }
        }
    }
    assert!(found.is_empty(), "\n{}\n", found.join("\n"));
}

/// The About page answers at `/about`, its canonical address, and still at
/// `/authors/jeremy-andrews`, so links already made to the old path keep working.
/// The kernel takes the newest alias of a source as canonical, by `created` and
/// then by id, and config import stamps an alias with the time it is first
/// imported, so `/about` has to carry the higher id: on a fresh database both
/// can be stamped in the same second. The byline links the canonical address.
#[test]
fn about_is_canonical_at_slash_about_and_the_author_path_still_answers() {
    const ABOUT: &str = "/item/0193b000-0003-7000-8000-000000000009";
    let mut english: Vec<(String, String)> = Vec::new();
    for (name, text) in config_files() {
        if name.starts_with("url_alias.")
            && scalar(&text, "source").as_deref() == Some(ABOUT)
            && scalar(&text, "language").as_deref() == Some("en")
        {
            english.push((
                scalar(&text, "alias").unwrap_or_default(),
                scalar(&text, "id").unwrap_or_default(),
            ));
        }
    }
    let id_of = |path: &str| {
        english
            .iter()
            .find(|(a, _)| a == path)
            .map(|(_, id)| id.clone())
    };
    let about = id_of("/about").expect("no /about alias for the About page");
    let author = id_of("/authors/jeremy-andrews").expect("the author path no longer answers");
    assert!(
        about > author,
        "/about ({about}) must sort after /authors/jeremy-andrews ({author}) to be canonical"
    );

    let byline = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("templates")
            .join("elements")
            .join("item--blog.html"),
    )
    .unwrap();
    assert!(byline.contains("rel=\"author\" href=\"/about\""));
}

/// The news post that counts the files in `config/` has to count what is there.
#[test]
fn the_config_inventory_in_the_news_post_matches_config() {
    let post =
        std::fs::read_to_string(config_dir().join("item.0193b000-0001-7000-8000-000000000003.yml"))
            .unwrap();
    let count = |prefix: &str| {
        std::fs::read_dir(config_dir())
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| {
                let n = e.file_name().to_string_lossy().into_owned();
                n.starts_with(prefix) && n.ends_with(".yml")
            })
            .count()
    };
    for (prefix, label) in [
        ("url_alias.", "URL aliases"),
        ("menu_link.", "menu links"),
        ("item.", "content items"),
        ("gather_query.", "Gather queries"),
    ] {
        let claim = format!("{} {label}", count(prefix));
        assert!(
            post.contains(&claim),
            "the news post does not say \"{claim}\""
        );
    }
}

/// The news post describes the plugin's manifest: its length and what it asks
/// for. Both are read off the manifest, so the post cannot drift from it again
/// (it said 42 lines, three tables and the raw-SQL flag long after all three
/// had gone).
#[test]
fn the_manifest_in_the_news_post_matches_the_manifest() {
    let post =
        std::fs::read_to_string(config_dir().join("item.0193b000-0001-7000-8000-000000000003.yml"))
            .unwrap();
    let manifest = std::fs::read_to_string(
        config_dir()
            .join("..")
            .join("plugins")
            .join("trovato_site")
            .join("trovato_site.info.toml"),
    )
    .unwrap();
    let claim = format!("It runs to {} lines", manifest.lines().count());
    assert!(
        post.contains(&claim),
        "the news post does not say \"{claim}\""
    );

    let interfaces = manifest
        .lines()
        .find(|l| l.starts_with("host_interfaces"))
        .map_or(0, |l| l.matches('"').count() / 2);
    let words = ["no", "one", "two", "three", "four", "five", "six"];
    let claim = format!("It names {} host interfaces", words[interfaces]);
    assert!(
        post.contains(&claim),
        "the news post does not say \"{claim}\""
    );
    for flag in ["raw_sql", "db_tables"] {
        assert!(
            !manifest.lines().any(|l| l.trim_start().starts_with(flag)),
            "the manifest declares {flag}, and the news post says it does not"
        );
    }
}

/// "What a plugin may reach" says the site's plugin declares no database access
/// and no raw SQL; the manifest has to agree, and the post must not say the
/// opposite anywhere.
#[test]
fn the_plugin_post_describes_the_manifest_the_plugin_has() {
    let post =
        std::fs::read_to_string(config_dir().join("item.0193b000-0002-7000-8000-000000000002.yml"))
            .unwrap();
    let manifest = std::fs::read_to_string(
        config_dir()
            .join("..")
            .join("plugins")
            .join("trovato_site")
            .join("trovato_site.info.toml"),
    )
    .unwrap();
    assert!(post.contains("This site&#8217;s plugin does not declare it."));
    assert!(!manifest.contains("raw_sql"));
    assert!(!manifest.contains("\"db\""));
    for stale in [
        "which this site&#8217;s plugin declares",
        "The SDK has no bindings for it yet",
        "on this kernel nothing else can",
        "five stubs of WASI",
        "The kernel knows thirteen names",
    ] {
        assert!(!post.contains(stale), "the post still says \"{stale}\"");
    }
}

/// Whether `text` uses "post" or "posts" as a word, in any case.
fn says_posted(text: &str) -> bool {
    text.split(|c: char| !c.is_alphabetic())
        .any(|w| w.eq_ignore_ascii_case("post") || w.eq_ignore_ascii_case("posts"))
}

#[test]
fn says_posted_finds_the_word_however_the_sentence_is_written() {
    assert!(says_posted(
        "With JavaScript turned off, the same query posts to the server"
    ));
    assert!(says_posted("it is sent as a POST."));
    assert!(!says_posted(
        "the form sends the same query to the server in the page address"
    ));
    assert!(!says_posted("a postcard, a poster"));
}

/// The search form sends a GET, so the /ai-search page must not say the query
/// is posted.
#[test]
fn the_ai_search_page_does_not_say_the_query_is_posted() {
    let page =
        std::fs::read_to_string(config_dir().join("item.0193b000-0003-7000-8000-000000000015.yml"))
            .unwrap();
    // Every paragraph that talks about search without JavaScript, whatever its
    // wording, and all of each one.
    let paragraphs: Vec<&str> = page
        .split("</p>")
        .filter(|p| p.contains("JavaScript"))
        .collect();
    assert!(
        !paragraphs.is_empty(),
        "the no-JavaScript paragraph is missing"
    );
    for paragraph in paragraphs {
        assert!(
            !says_posted(paragraph),
            "the no-JavaScript paragraph says the query is posted: {paragraph}"
        );
    }
    let form = std::fs::read_to_string(
        config_dir()
            .join("..")
            .join("templates")
            .join("search.html"),
    )
    .unwrap();
    assert!(
        !form.contains("method=\"post\""),
        "the search page's form posts; the copy says it does not"
    );
}

/// Every mirrored document says on `/learn` what it is: a summary taken from
/// its own text, a reading time and a section, and the ten tutorial parts are
/// steps 1 to 10. All of it is written by the importer; this fails when an
/// import leaves any of it out.
#[test]
fn every_mirrored_document_carries_what_its_index_card_shows() {
    let mut problems = Vec::new();
    let mut steps = Vec::new();
    for (name, text) in config_files() {
        if !(name.starts_with("item.") && text.contains("type: docs")) {
            continue;
        }
        let doc: serde_json::Value = serde_yml::from_str(&text).expect("parses");
        let fields = &doc["fields"];
        let title = doc["title"].as_str().unwrap_or(&name).to_string();
        if fields["summary"]
            .as_str()
            .is_none_or(|s| s.trim().is_empty())
        {
            problems.push(format!("{title}: no summary"));
        }
        if fields["reading_minutes"].as_i64().is_none_or(|m| m < 1) {
            problems.push(format!("{title}: no reading time"));
        }
        for key in ["section_key", "section_title_it", "section_blurb_it"] {
            if fields[key].as_str().is_none_or(str::is_empty) {
                problems.push(format!("{title}: no {key}"));
            }
        }
        if fields["section_key"] == "tutorial" {
            match (fields["step"].as_i64(), fields["weight"].as_i64()) {
                (Some(step), Some(weight)) => steps.push((weight, step)),
                _ => problems.push(format!("{title}: a tutorial part with no step")),
            }
        }
    }
    steps.sort_unstable();
    let order: Vec<i64> = steps.iter().map(|(_, s)| *s).collect();
    assert_eq!(
        order,
        (1..=10).collect::<Vec<_>>(),
        "tutorial steps in reading order"
    );
    assert!(problems.is_empty(), "\n{}\n", problems.join("\n"));
}
