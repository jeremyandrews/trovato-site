//! The four listing templates link each row at the `url` the kernel gives it,
//! escaped for the attribute it sits in.
//!
//! The kernel gives every Gather row a `url`: the item's alias, else
//! `/item/{id}`. An alias is free text, and the kernel allows an `&` in one, so
//! a template that printed it raw would let a `"` end the `href` early. These
//! tests render each template with Tera, the kernel's engine, and check the
//! link a row comes out with.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::HashMap;
use std::path::{Path, PathBuf};

const TEMPLATES: [&str; 4] = [
    "gather/query--trovato_site.docs_index.html",
    "gather/query--trovato_site.news_listing.html",
    "gather/query--blog_listing.html",
    "gather/query--trovato_site.blog_archive.html",
];

const ID: &str = "0193b000-0001-7000-8000-000000000003";

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("..")
}

/// The kernel's `format_date`, reduced to what these tests need: a string.
fn format_date(_: &tera::Value, _: &HashMap<String, tera::Value>) -> tera::Result<tera::Value> {
    Ok(tera::Value::String("2026-11-29".into()))
}

fn render(template: &str, row: serde_json::Value) -> String {
    let mut tera = tera::Tera::default();
    let path = root().join("templates").join(template);
    tera.add_template_file(&path, Some(template))
        .unwrap_or_else(|e| panic!("{template} parses: {e:?}"));
    tera.register_filter("format_date", format_date);
    let mut context = tera::Context::new();
    context.insert(
        "query",
        &serde_json::json!({ "label": "Listing", "display": {} }),
    );
    context.insert("rows", &serde_json::json!([row]));
    context.insert("pager", &false);
    tera.render(template, &context)
        .unwrap_or_else(|e| panic!("{template} renders: {e:?}"))
}

fn row(url: Option<&str>) -> serde_json::Value {
    let mut row = serde_json::json!({
        "id": ID,
        "title": "A post",
        "created": 1_785_542_400,
        "fields": { "section": "Start here" },
    });
    if let Some(url) = url {
        row["url"] = url.into();
    }
    row
}

#[test]
fn a_row_links_its_pretty_path_with_its_slashes() {
    for template in TEMPLATES {
        let html = render(template, row(Some("/news/a-post")));
        assert!(
            html.contains(r#"href="/news/a-post""#),
            "{template}:\n{html}"
        );
    }
}

#[test]
fn a_row_with_no_url_links_its_item_path() {
    for template in TEMPLATES {
        let html = render(template, row(None));
        assert!(
            html.contains(&format!(r#"href="/item/{ID}""#)),
            "{template}:\n{html}"
        );
    }
}

#[test]
fn a_quote_or_an_ampersand_in_an_alias_stays_inside_the_href() {
    for template in TEMPLATES {
        let html = render(template, row(Some(r#"/a&b" onmouseover="x"#)));
        assert!(
            html.contains(r#"href="/a&amp;b&quot; onmouseover=&quot;x""#),
            "{template}:\n{html}"
        );
        assert!(
            !html.contains(r#"" onmouseover="x""#),
            "{template}:\n{html}"
        );
    }
}
