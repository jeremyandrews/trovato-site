//! The site describes Trovato in its own terms: no file in `config/` names
//! Drupal, except two pages and one mirrored document.
//!
//! The first is `/why`, item `0193b000-0003-7000-8000-000000000001`, which says
//! where the content model came from: in English in its own item file and in
//! Italian as its entry in the translations variable. The second is the
//! Jeremy Andrews page, item `0193b000-0003-7000-8000-000000000009`, because
//! Drupal is part of his story: its own item file, and its translations entry
//! if it ever has one. Both are named by exact item id. The document is the
//! kernel's Design Overview (`/learn/design-overview`), mirrored as the kernel
//! wrote it: since 0.107.0 it lists Drupal among the systems each design
//! decision is surveyed against. It is named by exact id too, under `docs/`.
//! Everything else, the rest of the mirrored docs in `config/docs/` included,
//! is read whole. `scripts/drupal.mjs`
//! makes the same claim about the pages a running site serves; this is the half
//! that needs no site.
//!
//! A file that cannot be read, or is not UTF-8, is a failure naming the file,
//! not a file quietly left out of the check. The one kind of file that is not
//! text is the bytes a `file.<uuid>.yml` entity declares (its `path`, else
//! `files/<filename>`). Those are read as bytes and searched all the same.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::{Path, PathBuf};

/// The `/why` item.
const WHY: &str = "0193b000-0003-7000-8000-000000000001";

/// The Jeremy Andrews page (`/about`, `/authors/jeremy-andrews`).
const ABOUT: &str = "0193b000-0003-7000-8000-000000000009";

/// The items allowed to name Drupal, by exact id.
const ALLOWED: [&str; 2] = [WHY, ABOUT];

/// The kernel's Design Overview in the docs mirror (`/learn/design-overview`).
const DESIGN_OVERVIEW: &str = "1a933f0c-15ec-5522-902f-8790e46d16a1";

/// The variable that carries every translation, `/it/why` among them.
const TRANSLATIONS: &str = "variable.plugin.trovato_site.site_translations.yml";

fn config_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("config")
}

/// Every file under `dir`, at any depth, as its path from `base` and its text.
/// What cannot be listed, read or decoded goes into `errors`, by path. A path in
/// `binary` (a file entity's bytes) is not decoded: its ASCII bytes are kept as
/// they are and everything else becomes U+FFFD, so the word is still found.
fn files(
    dir: &Path,
    base: &Path,
    binary: &[String],
    out: &mut Vec<(String, String)>,
    errors: &mut Vec<String>,
) {
    let name = |p: &Path| {
        p.strip_prefix(base)
            .unwrap_or(p)
            .to_string_lossy()
            .into_owned()
    };
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) => {
            errors.push(format!("{}: cannot list: {e}", dir.display()));
            return;
        }
    };
    let mut paths = Vec::new();
    for entry in entries {
        match entry {
            Ok(entry) => paths.push(entry.path()),
            Err(e) => errors.push(format!("{}: cannot list an entry: {e}", dir.display())),
        }
    }
    paths.sort();
    for path in paths {
        if path.is_dir() {
            files(&path, base, binary, out, errors);
            continue;
        }
        match std::fs::read(&path) {
            Ok(bytes) if binary.contains(&name(&path)) => {
                out.push((name(&path), String::from_utf8_lossy(&bytes).into_owned()));
            }
            Ok(bytes) => match String::from_utf8(bytes) {
                Ok(text) => out.push((name(&path), text)),
                Err(e) => errors.push(format!("{}: not UTF-8: {e}", name(&path))),
            },
            Err(e) => errors.push(format!("{}: cannot read: {e}", name(&path))),
        }
    }
}

/// The bytes each `file.<uuid>.yml` directly in `config/` declares, as paths
/// from `config/`: its `path`, or `files/<filename>` when that is empty, the
/// rule config import reads them by.
///
/// Only a real file entity counts: named `file.<uuid>.yml`, with that uuid as
/// its `id`, as config import requires. Anything else declares nothing, so it
/// cannot excuse another file from being UTF-8.
fn declared_bytes(all: &[(String, String)]) -> Vec<String> {
    let mut out = Vec::new();
    for (name, text) in all {
        let Some(id) = name
            .strip_prefix("file.")
            .and_then(|rest| rest.strip_suffix(".yml"))
            .filter(|id| is_uuid(id))
        else {
            continue;
        };
        let doc: serde_json::Value = serde_yml::from_str(text).expect("a file entity is YAML");
        if doc["id"].as_str() != Some(id) {
            continue;
        }
        let path = doc["path"].as_str().unwrap_or("").trim();
        out.push(if path.is_empty() {
            format!(
                "files/{}",
                doc["filename"]
                    .as_str()
                    .expect("a file entity has a filename")
            )
        } else {
            path.to_string()
        });
    }
    out
}

/// Whether `s` is a uuid in its hyphenated form: 8-4-4-4-12 hex digits.
fn is_uuid(s: &str) -> bool {
    s.len() == 36
        && s.char_indices().all(|(i, c)| match i {
            8 | 13 | 18 | 23 => c == '-',
            _ => c.is_ascii_hexdigit(),
        })
}

/// Every file under `config/`, the declared bytes of file entities included,
/// and what could not be read.
fn config_files() -> (Vec<(String, String)>, Vec<String>) {
    let root = config_dir();
    // The file entities are text, and are read first to learn which other
    // files are their bytes.
    let mut entities = Vec::new();
    let mut ignored = Vec::new();
    for entry in std::fs::read_dir(&root).expect("config/ can be listed") {
        let path = entry.expect("a config/ entry").path();
        let name = path.file_name().unwrap().to_string_lossy().into_owned();
        if name.starts_with("file.") && name.ends_with(".yml") {
            match std::fs::read_to_string(&path) {
                Ok(text) => entities.push((name, text)),
                Err(e) => ignored.push(format!("{name}: {e}")),
            }
        }
    }
    let binary = declared_bytes(&entities);
    let mut all = Vec::new();
    let mut errors = ignored;
    files(&root, &root, &binary, &mut all, &mut errors);
    (all, errors)
}

/// The translations file with the allowed items' entries taken out: its comment
/// lines, each on the line it was on, then the rest of the value as JSON on the
/// last line. Read as YAML, so the check does not depend on how the map is
/// written. `/why` must be there; the Jeremy Andrews page may be.
fn translations_without_allowed(text: &str) -> String {
    let doc: serde_json::Value = serde_yml::from_str(text).expect("the translations file is YAML");
    let mut value = doc
        .get("value")
        .cloned()
        .expect("the translations file has a value");
    let map = value
        .as_object_mut()
        .expect("the translations value is a map");
    let removed = map.remove(WHY);
    assert!(
        removed.is_some(),
        "the translations no longer carry /why ({WHY}); this check's exception is stale"
    );
    map.remove(ABOUT);
    let mut out: Vec<String> = text
        .lines()
        .map(|l| {
            if l.trim_start().starts_with('#') {
                l.to_string()
            } else {
                String::new()
            }
        })
        .collect();
    out.push(format!("key: {} value: {value}", doc["key"]));
    out.join("\n")
}

/// The text of a file with the allowed pages taken out: nothing for their item
/// files, by exact name, and the translations variable without their entries.
fn without_allowed(name: &str, text: &str) -> String {
    if ALLOWED.iter().any(|id| name == format!("item.{id}.yml"))
        || name == format!("docs/item.{DESIGN_OVERVIEW}.yml")
    {
        return String::new();
    }
    if name == TRANSLATIONS {
        return translations_without_allowed(text);
    }
    text.to_string()
}

/// Each place the word appears: the file, the line, and the words around it.
///
/// The word is ASCII, so the search folds ASCII case only. That keeps every
/// byte offset valid in the original text, which a Unicode lowercase does not
/// (it changes the length of some characters), and no non-ASCII character
/// folds to a letter of the word.
fn mentions(name: &str, text: &str) -> Vec<String> {
    let lower = text.to_ascii_lowercase();
    let mut out = Vec::new();
    let mut line = 1;
    let mut counted = 0;
    for (at, word) in lower.match_indices("drupal") {
        line += text.as_bytes()[counted..at]
            .iter()
            .filter(|&&b| b == b'\n')
            .count();
        counted = at;
        let mut from = at.saturating_sub(40);
        while !text.is_char_boundary(from) {
            from -= 1;
        }
        let mut to = (at + word.len() + 40).min(text.len());
        while !text.is_char_boundary(to) {
            to += 1;
        }
        let around = text[from..to]
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        out.push(format!("config/{name}:{line}: …{around}…"));
    }
    out
}

#[test]
fn no_config_names_drupal_outside_why() {
    let (all, errors) = config_files();
    assert!(
        errors.is_empty(),
        "\nconfig files the check could not read:\n{}\n",
        errors.join("\n")
    );
    assert!(
        all.iter().any(|(n, _)| n.starts_with("docs/")),
        "config/docs was not read"
    );

    let mut found = Vec::new();
    for (name, text) in &all {
        found.extend(mentions(name, &without_allowed(name, text)));
    }
    assert!(
        found.is_empty(),
        "\n{} mention(s) of Drupal outside /why, the Jeremy Andrews page and the Design Overview:\n{}\n",
        found.len(),
        found.join("\n")
    );
}

#[test]
fn why_still_names_it_in_both_languages() {
    // The exception is for a page that says where the model came from. If /why
    // stops naming Drupal, the exception is hiding nothing and should go.
    let root = config_dir();
    let en = std::fs::read_to_string(root.join(format!("item.{WHY}.yml"))).unwrap();
    assert!(
        en.to_lowercase().contains("drupal"),
        "/why no longer names Drupal"
    );

    let text = std::fs::read_to_string(root.join(TRANSLATIONS)).unwrap();
    let doc: serde_json::Value = serde_yml::from_str(&text).unwrap();
    let it = doc["value"][WHY].to_string().to_lowercase();
    assert!(it.contains("drupal"), "/it/why no longer names Drupal");
}

#[test]
fn the_design_overview_still_names_it() {
    // Its exception is for the kernel's own list of surveyed systems. If a later
    // mirror drops the word, the exception is hiding nothing and should go.
    let text =
        std::fs::read_to_string(config_dir().join(format!("docs/item.{DESIGN_OVERVIEW}.yml")))
            .unwrap();
    assert!(
        text.to_lowercase().contains("drupal"),
        "the Design Overview no longer names Drupal"
    );
    assert!(
        without_allowed(&format!("docs/item.{DESIGN_OVERVIEW}.yml"), "Drupal").is_empty(),
        "the Design Overview is the exception"
    );
    assert_eq!(
        without_allowed(&format!("item.{DESIGN_OVERVIEW}.yml"), "Drupal"),
        "Drupal",
        "only at its place in the mirror"
    );
}

#[test]
fn the_check_finds_the_word_in_any_case_and_names_the_line() {
    let found = mentions("x.yml", "a: 1\nb: In DRUPAL 6 and drupal\n");
    assert_eq!(found.len(), 2);
    assert!(found[0].starts_with("config/x.yml:2: "), "{}", found[0]);
    assert!(found[1].starts_with("config/x.yml:2: "), "{}", found[1]);
    assert!(mentions("x.yml", "nothing here").is_empty());
    assert!(
        without_allowed(&format!("item.{WHY}.yml"), "Drupal").is_empty(),
        "the /why item is the exception"
    );
    assert_eq!(without_allowed("item.other.yml", "Drupal"), "Drupal");
}

#[test]
fn a_match_at_the_start_of_a_line_is_on_that_line() {
    let found = mentions("x.yml", "first\nDrupal\nthird\n\ndrupal");
    assert_eq!(found.len(), 2);
    assert!(found[0].starts_with("config/x.yml:2: "), "{}", found[0]);
    assert!(found[1].starts_with("config/x.yml:5: "), "{}", found[1]);
}

#[test]
fn characters_that_change_length_when_lowercased_do_not_break_it() {
    // U+212A KELVIN SIGN lowercases to a one byte "k"; U+0130 to two chars.
    let found = mentions("x.yml", "\u{212A}Drupal \u{0130}\u{0130}drupal\u{212A}");
    assert_eq!(found.len(), 2);
    assert!(found[0].contains("\u{212A}Drupal"), "{}", found[0]);
}

#[test]
fn the_translations_are_read_as_yaml_whatever_their_layout() {
    let flow = format!(
        "# header\nkey: k\nvalue: {{\"{WHY}\": {{\"it\": \"Drupal\"}}, \"other\": {{\"it\": \"ok\"}}}}\n# trailing\n"
    );
    let block = format!(
        "# header\nkey: k\nvalue:\n  \"{WHY}\":\n    it: Drupal\n  other:\n    it: ok\n# trailing\n"
    );
    for text in [&flow, &block] {
        assert!(
            mentions(TRANSLATIONS, &without_allowed(TRANSLATIONS, text)).is_empty(),
            "{text}"
        );
        let named = text.replace("ok", "drupal");
        assert_eq!(
            mentions(TRANSLATIONS, &without_allowed(TRANSLATIONS, &named)).len(),
            1,
            "{named}"
        );
        let in_comment = text.replace("# trailing", "# Drupal");
        let found = mentions(TRANSLATIONS, &without_allowed(TRANSLATIONS, &in_comment));
        assert_eq!(found.len(), 1, "{in_comment}");
        let line = in_comment.lines().position(|l| l == "# Drupal").unwrap() + 1;
        assert!(found[0].contains(&format!(":{line}: ")), "{}", found[0]);
    }
}

#[test]
fn a_file_that_cannot_be_decoded_is_an_error_naming_it() {
    let dir = std::env::temp_dir().join(format!("drupal-check-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("docs")).unwrap();
    std::fs::write(dir.join("docs/bad.yml"), b"title: Drupal \xff\n").unwrap();
    std::fs::write(dir.join("good.yml"), "title: fine\n").unwrap();
    let mut all = Vec::new();
    let mut errors = Vec::new();
    files(&dir, &dir, &[], &mut all, &mut errors);
    std::fs::remove_dir_all(&dir).unwrap();
    assert_eq!(all.len(), 1, "{all:?}");
    assert_eq!(errors.len(), 1, "{errors:?}");
    assert!(
        errors[0].starts_with("docs/bad.yml: not UTF-8"),
        "{}",
        errors[0]
    );
}

#[test]
fn the_jeremy_andrews_page_may_name_it_and_no_other_item_may() {
    let page = format!("item.{ABOUT}.yml");
    assert!(
        mentions(
            &page,
            &without_allowed(&page, "body: I moved it to Drupal.")
        )
        .is_empty(),
        "the Jeremy Andrews page is allowed"
    );
    // The exception is that one file, by exact name: a neighbouring id, another
    // extension or the same name in another directory is read in full.
    for name in [
        "item.0193b000-0003-7000-8000-000000000019.yml".to_string(),
        "item.0193b000-0003-7000-8000-000000000010.yml".to_string(),
        format!("item.{ABOUT}.yml.orig"),
        format!("docs/item.{ABOUT}.yml"),
        format!("url_alias.{ABOUT}.yml"),
    ] {
        assert_eq!(
            mentions(
                &name,
                &without_allowed(&name, "body: I moved it to Drupal.")
            )
            .len(),
            1,
            "{name} must not be allowed"
        );
    }
}

#[test]
fn the_jeremy_andrews_page_still_names_it() {
    // As for /why: an exception that hides nothing should go.
    let text = std::fs::read_to_string(config_dir().join(format!("item.{ABOUT}.yml"))).unwrap();
    assert!(
        text.to_lowercase().contains("drupal"),
        "the Jeremy Andrews page no longer names Drupal"
    );
}

#[test]
fn a_translation_of_the_jeremy_andrews_page_may_name_it() {
    let text = format!(
        "key: k\nvalue:\n  \"{WHY}\":\n    it: Drupal\n  \"{ABOUT}\":\n    it: Drupal\n  other:\n    it: ok\n"
    );
    assert!(mentions(TRANSLATIONS, &without_allowed(TRANSLATIONS, &text)).is_empty());
    let named = text.replace("ok", "Drupal");
    assert_eq!(
        mentions(TRANSLATIONS, &without_allowed(TRANSLATIONS, &named)).len(),
        1
    );
}

#[test]
fn a_file_entity_s_bytes_are_searched_and_other_binary_files_are_errors() {
    let dir = std::env::temp_dir().join(format!("drupal-bytes-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("files")).unwrap();
    std::fs::write(
        dir.join("files/photo.jpg"),
        b"\xff\xd8\xff\xe0 drupal \xff\xd9",
    )
    .unwrap();
    std::fs::write(dir.join("files/stray.bin"), b"\xff\xfe nothing").unwrap();
    let mut all = Vec::new();
    let mut errors = Vec::new();
    files(
        &dir,
        &dir,
        &["files/photo.jpg".to_string()],
        &mut all,
        &mut errors,
    );
    std::fs::remove_dir_all(&dir).unwrap();
    assert_eq!(errors.len(), 1, "{errors:?}");
    assert!(
        errors[0].starts_with("files/stray.bin: not UTF-8"),
        "{}",
        errors[0]
    );
    let photo = all.iter().find(|(n, _)| n == "files/photo.jpg").unwrap();
    assert_eq!(
        mentions(&photo.0, &without_allowed(&photo.0, &photo.1)).len(),
        1
    );
}

#[test]
fn a_file_entity_declares_its_bytes_by_path_or_by_filename() {
    let a = "0193b000-0007-7000-8000-00000000000a";
    let b = "0193b000-0007-7000-8000-00000000000b";
    let all = vec![
        (
            format!("file.{a}.yml"),
            format!(
                "id: '{a}'\nfilename: a.jpg\nfilemime: image/jpeg\npath: files/elsewhere/a.jpg\n"
            ),
        ),
        (
            format!("file.{b}.yml"),
            format!("id: '{b}'\nfilename: b.png\nfilemime: image/png\n"),
        ),
        ("item.c.yml".to_string(), "path: files/c.jpg\n".to_string()),
    ];
    assert_eq!(
        declared_bytes(&all),
        ["files/elsewhere/a.jpg", "files/b.png"]
    );
}

#[test]
fn only_a_real_file_entity_declares_bytes() {
    // None of these is a file entity config import would accept, so none may
    // excuse another file from the UTF-8 rule.
    let id = "0193b000-0007-7000-8000-00000000000c";
    let body = |id: &str| {
        format!("id: '{id}'\nfilename: a.jpg\nfilemime: image/jpeg\npath: files/stray.bin\n")
    };
    let all = vec![
        ("file.a.yml".to_string(), body("a")),
        (format!("file.{id}.yml.orig"), body(id)),
        (format!("docs/file.{id}.yml"), body(id)),
        (
            format!("file.{id}.yml"),
            body("0193b000-0007-7000-8000-00000000000d"),
        ),
    ];
    assert!(
        declared_bytes(&all).is_empty(),
        "{:?}",
        declared_bytes(&all)
    );

    // And end to end: a stray binary named only by such a file is an error.
    let dir = std::env::temp_dir().join(format!("drupal-stray-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("files")).unwrap();
    std::fs::write(dir.join("files/stray.bin"), b"\xff\xfe nothing").unwrap();
    let mut out = Vec::new();
    let mut errors = Vec::new();
    files(&dir, &dir, &declared_bytes(&all), &mut out, &mut errors);
    std::fs::remove_dir_all(&dir).unwrap();
    assert_eq!(errors.len(), 1, "{errors:?}");
    assert!(
        errors[0].starts_with("files/stray.bin: not UTF-8"),
        "{}",
        errors[0]
    );
}
