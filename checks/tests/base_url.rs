//! The site's base URL is declared twice. This is the test that keeps the two
//! copies the same.
//!
//! The kernel reads `SITE_URL` from the environment, for canonicals, Open
//! Graph, feed self links and the sitemap. The text served at `/llms.txt` is
//! configuration, written by the docs importer with its own `BASE_URL`, so a
//! site whose two copies disagree emits two different answers to the same
//! question and nothing anywhere complains.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::Path;

fn read(relative: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join(relative);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{} is readable: {e}", path.display()))
}

/// The default in `${SITE_URL:-…}` in the compose file.
fn compose_default() -> String {
    let compose = read("docker-compose.yml");
    let line = compose
        .lines()
        .map(str::trim)
        .find(|l| l.starts_with("SITE_URL:"))
        .expect("docker-compose.yml sets SITE_URL");
    let start = line
        .find("${SITE_URL:-")
        .expect("SITE_URL carries a default")
        + "${SITE_URL:-".len();
    let rest = &line[start..];
    rest[..rest.find('}').expect("the default is closed")].to_string()
}

/// `BASE_URL` in the docs importer, which the llms.txt text is written with.
fn config_value() -> String {
    let source = read("tools/src/docs_import.rs");
    let line = source
        .lines()
        .find(|l| l.starts_with("const BASE_URL: &str = \""))
        .expect("the docs importer declares BASE_URL");
    line.trim_start_matches("const BASE_URL: &str = \"")
        .trim_end_matches("\";")
        .to_string()
}

#[test]
fn the_two_copies_of_the_base_url_agree() {
    assert_eq!(
        compose_default(),
        config_value(),
        "SITE_URL in docker-compose.yml and BASE_URL in the docs importer have drifted apart"
    );
}

#[test]
fn every_link_to_the_site_in_llms_txt_starts_with_the_base_url() {
    let llms = read("config/variable.llms_txt.yml");
    let base = format!("{}/", config_value());
    let links: Vec<&str> = llms
        .split(['(', ' '])
        .filter(|w| w.starts_with("https://trovato") || w.starts_with("http://"))
        .collect();
    assert!(!links.is_empty(), "llms.txt links to no page of the site");
    for link in links {
        assert!(link.starts_with(&base), "{link} does not start with {base}");
    }
}

#[test]
fn the_base_url_is_the_domain_this_site_is_for() {
    assert_eq!(config_value(), "https://trovato.rs");
}

#[test]
fn the_base_url_has_no_trailing_slash() {
    // The kernel's resolve_url handles one, and the importer does not, so a
    // trailing slash here produces `https://trovato.rs//learn/...`.
    assert!(!config_value().ends_with('/'));
}

#[test]
fn the_env_example_documents_the_same_value() {
    let example = read(".env.example");
    assert!(
        example.contains(&format!("SITE_URL={}", config_value())),
        ".env.example does not document the base URL the site actually uses"
    );
}
