//! The site describes Trovato in its own terms: no file in `config/` names
//! Drupal, except the one page that says where the content model came from.
//!
//! That page is `/why`, item `0193b000-0003-7000-8000-000000000001`, in English
//! in its own item file and in Italian as its entry in the translations
//! variable. Everything else, the mirrored docs in `config/docs/` included, is
//! read whole. `scripts/drupal.mjs` makes the same claim about the pages a
//! running site serves; this is the half that needs no site.
//!
//! A file that cannot be read, or is not UTF-8, is a failure naming the file,
//! not a file quietly left out of the check.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::{Path, PathBuf};

/// The `/why` item.
const WHY: &str = "0193b000-0003-7000-8000-000000000001";

/// The variable that carries every translation, `/it/why` among them.
const TRANSLATIONS: &str = "variable.plugin.trovato_site.site_translations.yml";

fn config_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("config")
}

/// Every file under `dir`, at any depth, as its path from `base` and its text.
/// What cannot be listed, read or decoded goes into `errors`, by path.
fn files(dir: &Path, base: &Path, out: &mut Vec<(String, String)>, errors: &mut Vec<String>) {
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
            files(&path, base, out, errors);
            continue;
        }
        match std::fs::read(&path) {
            Ok(bytes) => match String::from_utf8(bytes) {
                Ok(text) => out.push((name(&path), text)),
                Err(e) => errors.push(format!("{}: not UTF-8: {e}", name(&path))),
            },
            Err(e) => errors.push(format!("{}: cannot read: {e}", name(&path))),
        }
    }
}

/// The translations file with the `/why` entry taken out: its comment lines,
/// each on the line it was on, then the rest of the value as JSON on the last
/// line. Read as YAML, so the check does not depend on how the map is written.
fn translations_without_why(text: &str) -> String {
    let doc: serde_json::Value = serde_yml::from_str(text).expect("the translations file is YAML");
    let mut value = doc
        .get("value")
        .cloned()
        .expect("the translations file has a value");
    let removed = value
        .as_object_mut()
        .expect("the translations value is a map")
        .remove(WHY);
    assert!(
        removed.is_some(),
        "the translations no longer carry /why ({WHY}); this check's exception is stale"
    );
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

/// The text of a file with the `/why` page taken out: nothing for the item
/// itself, and the translations variable without the `/why` entry.
fn without_why(name: &str, text: &str) -> String {
    if name == format!("item.{WHY}.yml") {
        return String::new();
    }
    if name == TRANSLATIONS {
        return translations_without_why(text);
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
    let root = config_dir();
    let mut all = Vec::new();
    let mut errors = Vec::new();
    files(&root, &root, &mut all, &mut errors);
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
        found.extend(mentions(name, &without_why(name, text)));
    }
    assert!(
        found.is_empty(),
        "\n{} mention(s) of Drupal outside /why:\n{}\n",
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
fn the_check_finds_the_word_in_any_case_and_names_the_line() {
    let found = mentions("x.yml", "a: 1\nb: In DRUPAL 6 and drupal\n");
    assert_eq!(found.len(), 2);
    assert!(found[0].starts_with("config/x.yml:2: "), "{}", found[0]);
    assert!(found[1].starts_with("config/x.yml:2: "), "{}", found[1]);
    assert!(mentions("x.yml", "nothing here").is_empty());
    assert!(
        without_why(&format!("item.{WHY}.yml"), "Drupal").is_empty(),
        "the /why item is the exception"
    );
    assert_eq!(without_why("item.other.yml", "Drupal"), "Drupal");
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
            mentions(TRANSLATIONS, &without_why(TRANSLATIONS, text)).is_empty(),
            "{text}"
        );
        let named = text.replace("ok", "drupal");
        assert_eq!(
            mentions(TRANSLATIONS, &without_why(TRANSLATIONS, &named)).len(),
            1,
            "{named}"
        );
        let in_comment = text.replace("# trailing", "# Drupal");
        let found = mentions(TRANSLATIONS, &without_why(TRANSLATIONS, &in_comment));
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
    files(&dir, &dir, &mut all, &mut errors);
    std::fs::remove_dir_all(&dir).unwrap();
    assert_eq!(all.len(), 1, "{all:?}");
    assert_eq!(errors.len(), 1, "{errors:?}");
    assert!(
        errors[0].starts_with("docs/bad.yml: not UTF-8"),
        "{}",
        errors[0]
    );
}
