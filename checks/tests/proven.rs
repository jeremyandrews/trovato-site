//! Checks over the /proven page and its claim map, `docs/proven-claims.md`.
//!
//! The page states Trovato 1.0's verification in the present tense, and the
//! claim map is the only record of which sentence rests on what. Two ways that
//! record goes wrong without anyone noticing: its totals stop matching its rows,
//! so a release review reads the wrong numbers, and a sentence that was narrowed
//! to what the kernel establishes drifts back to the wider wording.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::{Path, PathBuf};

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("..")
}

fn read(relative: &str) -> String {
    std::fs::read_to_string(root().join(relative)).expect("the file is readable")
}

const PROVEN_ITEM: &str = "0193b000-0003-7000-8000-000000000016";

/// The status cell of every numbered row in the claim table, in file order.
fn rows(map: &str) -> Vec<(u32, String)> {
    map.lines()
        .filter_map(|line| {
            let cells: Vec<&str> = line.split('|').map(str::trim).collect();
            // "| n | sentence | status | evidence |" splits into six cells.
            let n = cells.get(1)?.parse::<u32>().ok()?;
            Some((n, cells.get(3)?.to_string()))
        })
        .collect()
}

/// The number at the start of the Counts table cell for `label`.
fn count(map: &str, label: &str) -> usize {
    let counts = map
        .split_once("## Counts")
        .expect("the map has a Counts section")
        .1;
    let line = counts
        .lines()
        .find(|l| l.starts_with(&format!("| {label} |")))
        .unwrap_or_else(|| panic!("the Counts table has a `{label}` line"));
    line.split('|')
        .nth(2)
        .unwrap()
        .split_whitespace()
        .next()
        .unwrap()
        .parse()
        .unwrap()
}

#[test]
fn the_claim_map_totals_match_its_rows() {
    let map = read("docs/proven-claims.md");
    let rows = rows(&map);

    let numbers: Vec<u32> = rows.iter().map(|(n, _)| *n).collect();
    let expected: Vec<u32> = (1..=u32::try_from(rows.len()).unwrap()).collect();
    assert_eq!(numbers, expected, "the rows are numbered 1 to N, once each");

    let base = |status: &str| status.split(',').next().unwrap().trim().to_string();
    for (n, status) in &rows {
        assert!(
            ["merged", "scheduled", "unmatched"].contains(&base(status).as_str()),
            "row {n}: status `{status}` starts with neither merged, scheduled nor unmatched"
        );
    }
    let with = |part: &str| rows.iter().filter(|(_, s)| s.contains(part)).count();
    let of = |b: &str| rows.iter().filter(|(_, s)| base(s) == b).count();

    assert_eq!(count(&map, "merged"), of("merged"), "merged rows");
    assert_eq!(count(&map, "scheduled"), of("scheduled"), "scheduled rows");
    assert_eq!(count(&map, "unmatched"), of("unmatched"), "unmatched rows");
    assert_eq!(count(&map, "Total"), rows.len(), "all rows");
    assert_eq!(
        count(&map, "of which narrowed"),
        with("narrowed"),
        "narrowed rows"
    );
    assert_eq!(
        count(&map, "of which partly unmatched"),
        with("partly unmatched"),
        "partly unmatched rows"
    );
}

#[test]
fn a_status_parser_reads_a_row_and_skips_everything_else() {
    let map = "| # | Sentence | Status | Evidence |\n|---|---|---|---|\n\
               | 1 | A. | merged | x |\n| 2 | B. | scheduled, partly unmatched | y |\ntext\n";
    assert_eq!(
        rows(map),
        vec![
            (1, "merged".to_string()),
            (2, "scheduled, partly unmatched".to_string())
        ]
    );
}

/// The English body of /proven and its Italian translation.
fn proven_text() -> (String, String) {
    let english = read(&format!("config/item.{PROVEN_ITEM}.yml"));
    let translations = read("config/variable.plugin.trovato_site.site_translations.yml");
    let json = translations.split_once("value: ").unwrap().1;
    let value: serde_json::Value = serde_json::from_str(json).unwrap();
    let italian = value[PROVEN_ITEM]["it"]["fields"]["body"]["value"]
        .as_str()
        .expect("/proven has an Italian body")
        .to_string();
    (english, italian)
}

#[test]
fn the_proven_page_keeps_the_narrowed_wording() {
    // Each pair: wording the kernel shows to be wider than true, and the
    // narrowed wording that replaced it. Why each was narrowed is in the
    // claim map's row for it.
    let (english, italian) = proven_text();
    let cases: [(&str, &str, &str); 8] = [
        (
            &english,
            "on every proposed change.",
            "on every proposed change to the code.",
        ),
        (
            &english,
            "tested on every change but",
            "tested on every code change but",
        ),
        (
            &english,
            "on every pull request and a million",
            "on every pull request that changes code",
        ),
        (
            &english,
            "recheck every declaration",
            "rechecks every theorem and everything it depends on",
        ),
        (&english, "lists every theorem", "states the main theorems"),
        (&english, "blocks the change", "marks the change as failing"),
        (&english, "An API key", "An API token"),
        (
            &italian,
            "ricontrollano ogni dichiarazione",
            "ricontrolla ogni teorema",
        ),
    ];
    for (text, wide, narrow) in cases {
        assert!(!text.contains(wide), "/proven says `{wide}` again");
        assert!(text.contains(narrow), "/proven no longer says `{narrow}`");
    }
    for (wide, narrow) in [
        (
            "a ogni modifica proposta.",
            "a ogni modifica proposta al codice.",
        ),
        ("elenca ogni teorema", "espone i teoremi principali"),
        (
            "a ogni pull request e un milione",
            "a ogni pull request che modifica il codice",
        ),
    ] {
        assert!(!italian.contains(wide), "/it/proven says `{wide}` again");
        assert!(
            italian.contains(narrow),
            "/it/proven no longer says `{narrow}`"
        );
    }
}
