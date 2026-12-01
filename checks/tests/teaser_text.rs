//! No template prints stored HTML as text through `striptags`.
//!
//! A stored body is HTML and writes an apostrophe as `&#8217;` as often as it
//! writes `’`. Tera's `striptags` removes tags and leaves references alone, and
//! autoescape then turns the reference's `&` into `&amp;`, so the reader sees
//! `&#8217;` in the teaser. That is what /blog and /news showed until C23. The
//! kernel's `plain_text` filter strips the tags, decodes the references and
//! collapses the whitespace, and autoescape then escapes the result once.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::{Path, PathBuf};

fn templates(dir: &Path, out: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap_or_else(|e| panic!("{}: {e}", dir.display())) {
        let path = entry.unwrap().path();
        if path.is_dir() {
            templates(&path, out);
        } else if path.extension().is_some_and(|e| e == "html") {
            out.push(path);
        }
    }
}

#[test]
fn no_template_uses_striptags() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../templates");
    let mut files = Vec::new();
    templates(&root, &mut files);
    assert!(files.len() > 10, "found the templates: {}", files.len());

    let mut offenders = Vec::new();
    for file in &files {
        let text = std::fs::read_to_string(file).unwrap();
        for (n, line) in text.lines().enumerate() {
            if line.contains("striptags") {
                let name = file.strip_prefix(&root).unwrap().display().to_string();
                offenders.push(format!("templates/{name}:{}: {}", n + 1, line.trim()));
            }
        }
    }
    assert!(
        offenders.is_empty(),
        "striptags leaves character references such as &#8217; in the text, and \
         autoescape then shows them to the reader. Use `| plain_text` instead, \
         which strips the tags and decodes the references:\n  {}",
        offenders.join("\n  ")
    );
}
