//! Markdown to HTML, with the code highlighted and the links rewritten.

use pulldown_cmark::{CodeBlockKind, Event, HeadingLevel, Options, Parser, Tag, TagEnd};

use crate::highlight;

/// A rendered document.
pub struct Rendered {
    pub html: String,
    /// Every link the document points at, for the link check.
    pub links: Vec<String>,
}

/// Render one document.
///
/// `resolve` maps a link as written in the kernel repository to where it lives on
/// this site, or returns `None` to leave it pointing at GitHub.
///
/// The page template prints the site's title for the document as the page's
/// `<h1>`, so a document's own opening `# Title` is dropped here: see
/// `drop_leading_title`.
///
/// The whole document goes through one HTML writer. The writer keeps state
/// across events: whether it is in a table's head or its body, and the text
/// that becomes an image's `alt`. A writer started part way through either
/// gets it wrong, which is how every table body cell came out as a `<th>` and
/// every screenshot lost its alt text to a stray paragraph beside it.
pub fn render(markdown: &str, resolve: &dyn Fn(&str) -> Option<String>) -> Rendered {
    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    options.insert(Options::ENABLE_FOOTNOTES);
    options.insert(Options::ENABLE_TASKLISTS);

    let mut links = Vec::new();

    // Code fences are collected whole and handed to the highlighter, so the
    // events inside them never reach the HTML writer.
    let mut fence: Option<(String, String)> = None;

    let parser = Parser::new_ext(markdown, options);
    let mut events: Vec<Event> = Vec::new();

    // Where the current table's events start, so the table can be written on
    // its own once it ends: see `table`.
    let mut table_start: Option<usize> = None;
    // Whether the table's header row holds any content, for `table`.
    let mut in_head = false;
    let mut head_has_content = false;

    for event in parser {
        if in_head
            && !matches!(
                event,
                Event::Start(Tag::TableCell)
                    | Event::End(TagEnd::TableCell)
                    | Event::End(TagEnd::TableHead)
            )
        {
            head_has_content = true;
        }
        match event {
            Event::Start(Tag::CodeBlock(CodeBlockKind::Fenced(lang))) => {
                fence = Some((lang.to_string(), String::new()));
            }
            Event::Start(Tag::CodeBlock(CodeBlockKind::Indented)) => {
                fence = Some((String::new(), String::new()));
            }
            Event::Text(text) if fence.is_some() => {
                if let Some((_, body)) = fence.as_mut() {
                    body.push_str(&text);
                }
            }
            Event::End(TagEnd::CodeBlock) => {
                if let Some((lang, body)) = fence.take() {
                    events.push(Event::Html(highlight::block(&lang, &body).into()));
                }
            }
            Event::Start(Tag::Table(_)) => {
                table_start = Some(events.len());
                head_has_content = false;
                events.push(event);
            }
            Event::End(TagEnd::Table) => {
                events.push(event);
                if let Some(at) = table_start.take() {
                    let mut rows: Vec<Event> = events.drain(at..).collect();
                    let html = table(&mut rows, head_has_content);
                    events.push(Event::Html(html.into()));
                }
            }
            Event::Start(Tag::TableHead) => {
                in_head = true;
                events.push(event);
            }
            Event::End(TagEnd::TableHead) => {
                in_head = false;
                events.push(event);
            }
            Event::Start(Tag::Link { ref dest_url, .. }) => {
                links.push(dest_url.to_string());
                let target = resolve(dest_url).unwrap_or_else(|| dest_url.to_string());
                let mut rewritten = event.clone();
                if let Event::Start(Tag::Link {
                    ref mut dest_url, ..
                }) = rewritten
                {
                    *dest_url = target.into();
                }
                events.push(rewritten);
            }
            other => events.push(other),
        }
    }

    add_heading_ids(&mut events);
    drop_leading_title(&mut events);

    let mut out = String::with_capacity(markdown.len() * 2);
    flush(&mut events, &mut out);

    Rendered { html: out, links }
}

/// Give every heading the id GitHub gives it, so a link written as
/// `part-10-best-practices.md#ai` lands on the section on this site too.
///
/// GitHub's rule: the heading's text, lower cased, with everything but
/// letters, digits, spaces, hyphens and underscores removed, and each space
/// turned into a hyphen. A repeated id gets `-1`, `-2` and so on.
fn add_heading_ids(events: &mut [Event]) {
    let mut used: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    let mut i = 0;
    while i < events.len() {
        if !matches!(events[i], Event::Start(Tag::Heading { .. })) {
            i += 1;
            continue;
        }
        let mut text = String::new();
        let mut j = i + 1;
        while j < events.len() && !matches!(events[j], Event::End(TagEnd::Heading(_))) {
            if let Event::Text(t) | Event::Code(t) = &events[j] {
                text.push_str(t);
            }
            j += 1;
        }
        let base = slug(&text);
        let count = used.entry(base.clone()).or_insert(0);
        let id = if *count == 0 {
            base
        } else {
            format!("{base}-{count}")
        };
        *count += 1;
        if let Event::Start(Tag::Heading { id: slot, .. }) = &mut events[i]
            && slot.is_none()
        {
            *slot = Some(id.into());
        }
        i = j;
    }
}

/// Drop the document's opening `<h1>`, whatever it says.
///
/// Every mirrored document starts with its own `# Title`, and the page template
/// already prints the site's title as the page's `<h1>`. Kept, the page shows a
/// second title below the "Mirrored from" line: the same words again, or other
/// words for the same thing ("Trovato Coding Standards" under "Coding
/// standards"). Either way a page has one title, and it is the site's. Only the
/// opening block goes. An `<h1>` further down the document stays.
///
/// Runs after `add_heading_ids`, so every later heading keeps the id GitHub
/// gives it. GitHub counts the opening heading when it numbers repeats.
///
/// The heading's own id stays, on an empty element where the heading was, so
/// a link to the title's anchor still has a target.
fn drop_leading_title(events: &mut Vec<Event>) {
    if !matches!(
        events.first(),
        Some(Event::Start(Tag::Heading {
            level: HeadingLevel::H1,
            ..
        }))
    ) {
        return;
    }
    let Some(end) = events
        .iter()
        .position(|e| matches!(e, Event::End(TagEnd::Heading(_))))
    else {
        return;
    };
    let anchor = match events.first() {
        Some(Event::Start(Tag::Heading { id: Some(id), .. })) => {
            Some(format!("<span id=\"{}\"></span>\n", escape_attribute(id)))
        }
        _ => None,
    };
    events.drain(..=end);
    if let Some(anchor) = anchor {
        events.insert(0, Event::Html(anchor.into()));
    }
}

/// A value escaped for a double quoted HTML attribute.
fn escape_attribute(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for c in value.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '"' => out.push_str("&quot;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            _ => out.push(c),
        }
    }
    out
}

/// A heading's text as GitHub's anchor for it.
fn slug(text: &str) -> String {
    text.trim()
        .to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == ' ' || *c == '-' || *c == '_')
        .map(|c| if c == ' ' { '-' } else { c })
        .collect()
}

/// One whole table, as HTML.
///
/// A header row whose cells are all empty is left out. Markdown has no table
/// without a header, so a key and value table is written with an empty one,
/// and empty `<th>` cells name nothing for a screen reader.
///
/// A column's alignment is a class, not the `style` attribute pulldown_cmark
/// writes. The kernel's policy allows no inline style, so a browser would drop
/// the attribute. The classes are styled in `static/css/site.css`.
fn table(events: &mut Vec<Event>, head_has_content: bool) -> String {
    let mut html = String::new();
    flush(events, &mut html);
    let html = align_classes(&html);
    if head_has_content {
        return html;
    }
    let end = "</tr></thead><tbody>";
    match (html.find("<thead>"), html.find(end)) {
        (Some(start), Some(stop)) if start < stop => {
            format!("{}<tbody>{}", &html[..start], &html[stop + end.len()..])
        }
        _ => html,
    }
}

/// Each cell's `style="text-align: ..."` as `class="align-..."`.
///
/// Only the writer's own attribute matches. A quote inside a cell's text is
/// written as `&quot;`, so text never looks like an attribute.
fn align_classes(html: &str) -> String {
    html.replace(" style=\"text-align: left\"", " class=\"align-left\"")
        .replace(" style=\"text-align: right\"", " class=\"align-right\"")
        .replace(" style=\"text-align: center\"", " class=\"align-center\"")
}

/// Write the buffered events out as HTML.
fn flush(events: &mut Vec<Event>, out: &mut String) {
    if events.is_empty() {
        return;
    }
    pulldown_cmark::html::push_html(out, events.drain(..));
}

#[cfg(test)]
mod tests {
    use super::render;

    fn html(markdown: &str) -> String {
        render(markdown, &|_| None).html
    }

    #[test]
    fn body_cells_are_data_cells() {
        let out = html("| Field | Value |\n| :- | -: |\n| a | b |\n");
        assert!(out.contains("<th class=\"align-left\">Field</th>"), "{out}");
        assert!(out.contains("<td class=\"align-left\">a</td>"), "{out}");
        assert!(out.contains("<td class=\"align-right\">b</td>"), "{out}");
        assert!(!out.contains("<th class=\"align-left\">a"), "{out}");
    }

    #[test]
    fn no_cell_carries_an_inline_style() {
        let out = html("| A | B | C |\n| :- | :-: | -: |\n| a | b | c |\n");
        assert!(!out.contains("style="), "{out}");
        assert!(out.contains("<td class=\"align-center\">b</td>"), "{out}");
    }

    #[test]
    fn an_empty_header_row_is_left_out() {
        let out = html("| | |\n| :- | :- |\n| You need | Docker |\n");
        assert!(!out.contains("<thead>"), "{out}");
        assert!(!out.contains("<th"), "{out}");
        assert!(out.contains("<table><tbody>"), "{out}");
        assert!(out.contains(">You need</td>"), "{out}");
    }

    #[test]
    fn links_in_a_table_are_rewritten() {
        let out = render("| [a](x.md) |\n| - |\n| [b](y.md) |\n", &|l| {
            Some(format!("/learn/{l}"))
        })
        .html;
        assert!(out.contains("href=\"/learn/x.md\""), "{out}");
        assert!(out.contains("href=\"/learn/y.md\""), "{out}");
    }

    #[test]
    fn an_image_keeps_its_alt_text() {
        let out = html("Before.\n\n![The languages screen, under /it/](images/a.png)\n");
        assert!(
            out.contains("<img src=\"images/a.png\" alt=\"The languages screen, under /it/\" />"),
            "{out}"
        );
        assert_eq!(out.matches("The languages screen").count(), 1, "{out}");
    }

    #[test]
    fn an_image_in_a_link_keeps_its_alt_text() {
        let out = html("[![Shot](images/a.png)](images/a.png)\n");
        assert!(out.contains("alt=\"Shot\""), "{out}");
        assert!(!out.contains("/>Shot"), "{out}");
    }

    #[test]
    fn headings_get_github_ids() {
        let out = html(
            "## AI\n\n## Step 1: Run the kernel\n\n## Dead Letter Queue (DLQ) Observability\n\n\
             ## Tiles, gathers and templates\n\n## The `docs` field\n\n## AI\n",
        );
        for id in [
            "ai",
            "step-1-run-the-kernel",
            "dead-letter-queue-dlq-observability",
            "tiles-gathers-and-templates",
            "the-docs-field",
            "ai-1",
        ] {
            assert!(out.contains(&format!("id=\"{id}\"")), "{id} in {out}");
        }
    }

    #[test]
    fn an_opening_h1_is_dropped_and_later_ids_keep_their_numbering() {
        let out = html("# A Title\n\nText.\n\n## A title\n");
        assert!(!out.contains("<h1"), "{out}");
        assert!(out.contains("<p>Text.</p>"), "{out}");
        // GitHub counted the dropped heading, so the next one keeps its `-1`.
        assert!(out.contains(r#"<h2 id="a-title-1">A title</h2>"#), "{out}");
    }

    #[test]
    fn the_dropped_title_keeps_its_anchor() {
        let out = html("# A Title\n\nText.\n");
        assert!(out.starts_with(r#"<span id="a-title"></span>"#), "{out}");
        assert!(!out.contains("<h1"), "{out}");
    }

    #[test]
    fn a_differently_worded_opening_h1_is_dropped_and_its_anchor_kept() {
        // The site calls this page "Coding standards"; the document does not.
        let out = html("# Trovato Coding Standards\n\nText.\n");
        assert!(!out.contains("<h1"), "{out}");
        assert!(
            out.starts_with(r#"<span id="trovato-coding-standards"></span>"#),
            "{out}"
        );
        assert!(out.contains("<p>Text.</p>"), "{out}");
    }

    #[test]
    fn a_document_with_no_opening_h1_is_unchanged() {
        for markdown in ["Text.\n\n## Section\n", "## Section\n\nText.\n"] {
            let out = html(markdown);
            assert!(!out.contains("<span id="), "{out}");
            let mut expected = String::new();
            pulldown_cmark::html::push_html(
                &mut expected,
                pulldown_cmark::Parser::new(markdown).map(|e| match e {
                    pulldown_cmark::Event::Start(pulldown_cmark::Tag::Heading {
                        level,
                        attrs,
                        classes,
                        ..
                    }) => pulldown_cmark::Event::Start(pulldown_cmark::Tag::Heading {
                        level,
                        id: Some("section".into()),
                        classes,
                        attrs,
                    }),
                    other => other,
                }),
            );
            assert_eq!(out, expected);
        }
    }

    #[test]
    fn a_later_h1_is_kept_with_its_id() {
        let out = html("# Opening\n\nText.\n\n# Later\n\nMore.\n");
        assert!(out.starts_with(r#"<span id="opening"></span>"#), "{out}");
        assert!(out.contains(r#"<h1 id="later">Later</h1>"#), "{out}");
        assert_eq!(out.matches("<h1").count(), 1, "{out}");
        let out = html("Text.\n\n# A title\n");
        assert!(out.contains(r#"<h1 id="a-title">A title</h1>"#), "{out}");
    }

    #[test]
    fn a_code_block_and_footnotes_still_render() {
        let out = html("Text[^1].\n\n```rust\nfn main() {}\n```\n\n[^1]: A note.\n");
        assert!(out.contains("language-rust"), "{out}");
        assert!(out.contains("href=\"#1\""), "{out}");
        assert!(out.contains("A note."), "{out}");
    }

    #[test]
    fn text_after_a_table_still_renders() {
        let out = html("| a |\n| - |\n| b |\n\nAfter.\n");
        assert!(out.ends_with("<p>After.</p>\n"), "{out}");
    }
}
