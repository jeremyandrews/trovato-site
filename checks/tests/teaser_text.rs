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

/// Every file under `dir`, whatever its extension: a macro or include is a
/// template too.
fn files(dir: &Path, out: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap_or_else(|e| panic!("{}: {e}", dir.display())) {
        let path = entry.unwrap().path();
        if path.is_dir() {
            files(&path, out);
        } else {
            out.push(path);
        }
    }
}

/// `text` with every `{# ... #}` comment blanked, newlines kept so line
/// numbers still match the file.
fn without_comments(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find("{#") {
        out.push_str(&rest[..start]);
        let end = rest[start..]
            .find("#}")
            .map_or(rest.len(), |e| start + e + 2);
        out.extend(rest[start..end].chars().filter(|&c| c == '\n'));
        rest = &rest[end..];
    }
    out.push_str(rest);
    out
}

/// The 1-based lines of `text` that apply the `striptags` filter.
fn striptags_lines(text: &str) -> Vec<usize> {
    without_comments(text)
        .lines()
        .enumerate()
        .filter(|(_, line)| {
            line.match_indices("striptags").any(|(i, _)| {
                let applied = line[..i].trim_end().ends_with('|');
                let whole = !line[i + "striptags".len()..]
                    .starts_with(|c: char| c.is_alphanumeric() || c == '_');
                applied && whole
            })
        })
        .map(|(n, _)| n + 1)
        .collect()
}

/// Every applied `striptags` under `root`, as `path:line: text`.
fn offenders(root: &Path) -> Vec<String> {
    let mut all = Vec::new();
    files(root, &mut all);
    let mut found = Vec::new();
    for file in &all {
        let Ok(text) = std::fs::read_to_string(file) else {
            continue;
        };
        let lines: Vec<&str> = text.lines().collect();
        for n in striptags_lines(&text) {
            let name = file.strip_prefix(root).unwrap().display();
            found.push(format!("{name}:{n}: {}", lines[n - 1].trim()));
        }
    }
    found
}

fn message(offenders: &[String]) -> String {
    format!(
        "striptags leaves character references such as &#8217; in the text, and \
         autoescape then shows them to the reader. Use `| plain_text` instead, \
         which strips the tags and decodes the references:\n  {}",
        offenders.join("\n  ")
    )
}

#[test]
fn no_template_uses_striptags() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../templates");
    // The two teaser templates are where the filter belongs; a walk that
    // missed them would prove nothing.
    for listing in [
        "gather/query--blog_listing.html",
        "gather/query--trovato_site.news_listing.html",
    ] {
        let text = std::fs::read_to_string(root.join(listing)).unwrap();
        assert!(text.contains("| plain_text"), "{listing} uses plain_text");
    }
    let found = offenders(&root);
    assert!(found.is_empty(), "{}", message(&found));
}

#[test]
fn a_comment_is_not_a_filter_and_any_file_is_a_template() {
    let dir = std::env::temp_dir().join(format!("c23-teaser-text-{}", std::process::id()));
    std::fs::create_dir_all(dir.join("macros")).unwrap();
    std::fs::write(
        dir.join("note.html"),
        "{# Use plain_text instead of striptags. #}\n<p>{{ a | upper }}</p>\n{# multi\n striptags\n #}\n",
    )
    .unwrap();
    std::fs::write(
        dir.join("macros/partial.tera"),
        "{# a teaser #}\n<p>{{ body.value | striptags | truncate(length=200) }}</p>\n",
    )
    .unwrap();
    std::fs::write(
        dir.join("other.html"),
        "{{ body.value |striptags }}\n{{ x | striptags_ok }}\n",
    )
    .unwrap();

    let found = offenders(&dir);
    std::fs::remove_dir_all(&dir).unwrap();

    let mut found = found;
    found.sort();
    assert_eq!(
        found,
        vec![
            "macros/partial.tera:2: <p>{{ body.value | striptags | truncate(length=200) }}</p>"
                .to_string(),
            "other.html:1: {{ body.value |striptags }}".to_string(),
        ]
    );
    assert!(message(&found).contains("plain_text"));
}
