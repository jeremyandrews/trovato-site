//! The four listing templates, and the front page's recent posts tile, link
//! each row at the `url` the kernel gives it, escaped for the attribute it sits
//! in.
//!
//! The kernel gives every Gather row a `url`: the item's alias, else
//! `/item/{id}`. An alias is free text, and the kernel allows an `&` in one, so
//! a template that printed it raw would let a `"` end the `href` early. These
//! tests render each template with Tera, the kernel's engine, and check the
//! link a row comes out with.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::HashMap;
use std::path::{Path, PathBuf};

const TEMPLATES: [&str; 5] = [
    "gather/query--site.docs_index.html",
    "gather/query--site.news_listing.html",
    "gather/query--blog_listing.html",
    "gather/query--site.blog_archive.html",
    "elements/tile--gather_query--front_listing.html",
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
    // Tera's built in `date`, which this crate's Tera is built without; the
    // front page tile uses it.
    tera.register_filter("date", format_date);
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
        "type": "news",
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

// ── The documentation index ──────────────────────────────────────────────────

const DOCS_INDEX: &str = "gather/query--site.docs_index.html";

fn render_rows(template: &str, rows: serde_json::Value) -> String {
    let mut tera = tera::Tera::default();
    let path = root().join("templates").join(template);
    tera.add_template_file(&path, Some(template))
        .unwrap_or_else(|e| panic!("{template} parses: {e:?}"));
    let mut context = tera::Context::new();
    context.insert(
        "query",
        &serde_json::json!({ "label": "Learn", "description": "The docs.", "display": {} }),
    );
    context.insert("rows", &rows);
    tera.render(template, &context)
        .unwrap_or_else(|e| panic!("{template} renders: {e:?}"))
}

fn doc_row(key: &str, section: &str, title: &str, step: Option<i64>) -> serde_json::Value {
    let mut fields = serde_json::json!({
        "section": section,
        "section_key": key,
        "section_title_it": format!("{section} (it)"),
        "section_blurb": "A blurb.",
        "section_blurb_it": "Un riassunto.",
        "summary": format!("What {title} covers."),
        "reading_minutes": 7,
    });
    if let Some(n) = step {
        fields["step"] = n.into();
        fields["step_title"] = title.into();
    }
    serde_json::json!({
        "id": ID,
        "title": match step { Some(n) => format!("Part {n}: {title}"), None => title.to_string() },
        "url": format!("/learn/{}", title.to_lowercase().replace(' ', "-")),
        "fields": fields,
    })
}

#[test]
fn the_icon_sprite_is_the_one_gen_art_writes() {
    let template = std::fs::read_to_string(root().join("templates").join(DOCS_INDEX)).unwrap();
    let sprite =
        std::fs::read_to_string(root().join("static/art/inline/learn-icons.svg.html")).unwrap();
    assert!(
        template.contains(&sprite),
        "the sprite in {DOCS_INDEX} differs from static/art/inline/learn-icons.svg.html: \
         re-run static/art/gen_art.py and paste it between the learn-icons markers"
    );
    for key in ["start", "tutorial", "plugins", "design", "project"] {
        assert!(
            sprite.contains(&format!(r#"id="docs-icon-{key}""#)),
            "{key}"
        );
    }
}

#[test]
fn each_section_has_an_anchor_a_jump_link_and_its_icon() {
    let html = render_rows(
        DOCS_INDEX,
        serde_json::json!([
            doc_row("start", "Start here", "Read me", None),
            doc_row("start", "Start here", "Install", None),
            doc_row("tutorial", "The tutorial", "Hello", Some(1)),
            doc_row("tutorial", "The tutorial", "Arrives", Some(2)),
            doc_row("plugins", "Writing plugins", "Guide", None),
        ]),
    );
    for key in ["start", "tutorial", "plugins"] {
        assert_eq!(
            html.matches(&format!(r#"<h2 id="{key}""#)).count(),
            1,
            "{key}\n{html}"
        );
        assert_eq!(
            html.matches(&format!(r##"href="#{key}""##)).count(),
            1,
            "{key}\n{html}"
        );
        assert_eq!(
            html.matches(&format!(r##"href="#docs-icon-{key}""##))
                .count(),
            2,
            "{key}"
        );
    }
    // The counts in the jump bar.
    assert!(html.contains(r#"docs-index__count">2<"#), "{html}");
    assert!(html.contains(r#"docs-index__count">1<"#), "{html}");
    // Both languages, each marked.
    assert!(html.contains(r#"<span class="l10n" lang="it">Start here (it)</span>"#));
    assert!(html.contains(r#"<span class="l10n" lang="en">7 min read</span>"#));
    assert!(html.contains(r#"<span class="l10n" lang="it">7 min di lettura</span>"#));
}

#[test]
fn the_tutorial_is_an_ordered_list_of_numbered_steps_and_the_rest_are_cards() {
    let html = render_rows(
        DOCS_INDEX,
        serde_json::json!([
            doc_row("start", "Start here", "Read me", None),
            doc_row("tutorial", "The tutorial", "Hello", Some(1)),
            doc_row("tutorial", "The tutorial", "Arrives", Some(2)),
            doc_row("project", "The project", "Roadmap", None),
        ]),
    );
    let ol = html
        .find(r#"<ol class="docs-index__path">"#)
        .expect("the tutorial is an <ol>");
    let end = html[ol..].find("</ol>").expect("and it closes") + ol;
    let path = &html[ol..end];
    let one = path.find(r#"data-step="1""#).expect("step 1");
    let two = path.find(r#"data-step="2""#).expect("step 2");
    assert!(one < two, "steps in order");
    assert!(path.contains(r#"<span class="docs-index__number" aria-hidden="true">2</span>"#));
    // The words "Part 2" are part of what the filter reads as the title.
    assert!(
        path.contains(
            "<span data-docs-title><span class=\"visually-hidden\">Part 2: </span>Arrives</span>"
        ),
        "{path}"
    );
    assert_eq!(html.matches(r#"<ul class="docs-index__items">"#).count(), 2);
    assert_eq!(
        html.matches("</ul>").count(),
        3,
        "two card lists and the jump bar\n{html}"
    );
    assert_eq!(html.matches("data-docs-summary").count(), 4);
}

#[test]
fn the_filter_ships_hidden_and_its_script_is_a_file() {
    let html = render_rows(
        DOCS_INDEX,
        serde_json::json!([doc_row("start", "Start here", "Read me", None)]),
    );
    assert!(
        html.contains("data-docs-filter hidden"),
        "the box waits for the script"
    );
    assert!(html.contains(r#"<script src="/static/js/learn-filter.js" defer></script>"#));
    assert!(
        !html.contains("<script>"),
        "no inline script under script-src 'self'"
    );
    assert!(!html.contains(" onclick=") && !html.contains(" oninput="));
}

#[test]
fn the_heading_and_description_are_in_both_languages() {
    let mut tera = tera::Tera::default();
    tera.add_template_file(root().join("templates").join(DOCS_INDEX), Some(DOCS_INDEX))
        .unwrap();
    let mut context = tera::Context::new();
    context.insert(
        "query",
        &serde_json::json!({
            "label": "Learn",
            "description": "The docs.",
            "display": { "header": "La documentazione." },
        }),
    );
    context.insert(
        "rows",
        &serde_json::json!([doc_row("start", "Start here", "Read me", None)]),
    );
    let html = tera.render(DOCS_INDEX, &context).unwrap();
    assert!(
        html.contains(r#"<h1><span class="l10n" lang="en">Learn</span><span class="l10n" lang="it">Impara</span></h1>"#),
        "{html}"
    );
    assert!(
        html.contains(r#"<span class="l10n" lang="en">The docs.</span><span class="l10n" lang="it">La documentazione.</span>"#),
        "{html}"
    );

    // With no Italian description, the English one is printed once, marked as
    // English, and never mislabelled as Italian.
    let html = render_rows(
        DOCS_INDEX,
        serde_json::json!([doc_row("start", "Start here", "Read me", None)]),
    );
    assert!(
        html.contains(r#"<p class="listing__description" lang="en">The docs.</p>"#),
        "{html}"
    );
}
