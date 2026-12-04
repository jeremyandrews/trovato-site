//! The site describes Trovato in its own terms: no file in `config/` names
//! Drupal, except the one page that says where the content model came from.
//!
//! That page is `/why`, item `0193b000-0003-7000-8000-000000000001`, in English
//! in its own item file and in Italian as its entry in the translations
//! variable. Everything else, the mirrored docs in `config/docs/` included, is
//! read whole. `scripts/drupal.mjs` makes the same claim about the pages a
//! running site serves; this is the half that needs no site.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::{Path, PathBuf};

/// The `/why` item.
const WHY: &str = "0193b000-0003-7000-8000-000000000001";

fn config_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("config")
}

/// Every file under `config/`, at any depth, as its path from `config/` and its
/// text.
fn files(dir: &Path, base: &Path, out: &mut Vec<(String, String)>) {
    let mut entries: Vec<_> = std::fs::read_dir(dir)
        .expect("config is readable")
        .filter_map(Result::ok)
        .map(|e| e.path())
        .collect();
    entries.sort();
    for path in entries {
        if path.is_dir() {
            files(&path, base, out);
        } else if let Ok(text) = std::fs::read_to_string(&path) {
            let name = path
                .strip_prefix(base)
                .unwrap_or(&path)
                .to_string_lossy()
                .into_owned();
            out.push((name, text));
        }
    }
}

/// The text of a file with the `/why` page taken out: nothing for the item
/// itself, and the translations variable without the `/why` entry.
fn without_why(name: &str, text: &str) -> String {
    if name == format!("item.{WHY}.yml") {
        return String::new();
    }
    if name == "variable.plugin.trovato_site.site_translations.yml" {
        let (head, json) = text
            .split_once("value: ")
            .expect("the translations file has a value");
        let mut value: serde_json::Value =
            serde_json::from_str(json).expect("the translations value is valid JSON");
        let removed = value
            .as_object_mut()
            .expect("the translations value is a map")
            .remove(WHY);
        assert!(
            removed.is_some(),
            "the translations no longer carry /why ({WHY}); this check's exception is stale"
        );
        return format!("{head}value: {value}");
    }
    text.to_string()
}

/// Each place the word appears: the file, the line, and the words around it.
fn mentions(name: &str, text: &str) -> Vec<String> {
    let lower = text.to_lowercase();
    let mut out = Vec::new();
    for (at, _) in lower.match_indices("drupal") {
        let line = text[..at].lines().count().max(1);
        let from = text[..at]
            .char_indices()
            .rev()
            .nth(40)
            .map_or(0, |(i, _)| i);
        let to = text[at..]
            .char_indices()
            .nth(46)
            .map_or(text.len(), |(i, _)| at + i);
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
    files(&root, &root, &mut all);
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

    let text =
        std::fs::read_to_string(root.join("variable.plugin.trovato_site.site_translations.yml"))
            .unwrap();
    let (_, json) = text.split_once("value: ").unwrap();
    let value: serde_json::Value = serde_json::from_str(json).unwrap();
    let it = value[WHY].to_string().to_lowercase();
    assert!(it.contains("drupal"), "/it/why no longer names Drupal");
}

#[test]
fn the_check_finds_the_word_in_any_case_and_names_the_line() {
    let found = mentions("x.yml", "a: 1\nb: In DRUPAL 6 and drupal\n");
    assert_eq!(found.len(), 2);
    assert!(found[0].starts_with("config/x.yml:2: "), "{}", found[0]);
    assert!(mentions("x.yml", "nothing here").is_empty());
    assert!(
        without_why(&format!("item.{WHY}.yml"), "Drupal").is_empty(),
        "the /why item is the exception"
    );
    assert_eq!(without_why("item.other.yml", "Drupal"), "Drupal");
}
