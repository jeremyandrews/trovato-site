//! Markdown to HTML, with the code highlighted and the links rewritten.

use pulldown_cmark::{CodeBlockKind, Event, Options, Parser, Tag, TagEnd};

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
pub fn render(markdown: &str, resolve: &dyn Fn(&str) -> Option<String>) -> Rendered {
    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    options.insert(Options::ENABLE_FOOTNOTES);
    options.insert(Options::ENABLE_TASKLISTS);

    let mut links = Vec::new();
    let mut out = String::with_capacity(markdown.len() * 2);

    // Code fences are collected whole and handed to the highlighter, so the
    // events inside them never reach the HTML writer.
    let mut fence: Option<(String, String)> = None;

    let parser = Parser::new_ext(markdown, options);
    let mut events: Vec<Event> = Vec::new();

    // A table is written out whole, at its end. The HTML writer tracks whether
    // it is in a table's head or its body, and a writer started part way
    // through a table believes it is in the head: every body cell came out as
    // a `<th>` and every column lost its alignment.
    let mut in_table = false;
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
                    out.push_str(&highlight::block(&lang, &body));
                }
            }
            Event::Start(Tag::Table(_)) => {
                flush(&mut events, &mut out);
                in_table = true;
                head_has_content = false;
                events.push(event);
            }
            Event::End(TagEnd::Table) => {
                events.push(event);
                in_table = false;
                out.push_str(&table(&mut events, head_has_content));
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
                if !in_table {
                    flush(&mut events, &mut out);
                }
            }
            other => {
                events.push(other);
                if !in_table {
                    flush(&mut events, &mut out);
                }
            }
        }
    }

    flush(&mut events, &mut out);

    Rendered { html: out, links }
}

/// One whole table, as HTML.
///
/// A header row whose cells are all empty is left out. Markdown has no table
/// without a header, so a key and value table is written with an empty one,
/// and empty `<th>` cells name nothing for a screen reader.
fn table(events: &mut Vec<Event>, head_has_content: bool) -> String {
    let mut html = String::new();
    flush(events, &mut html);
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
        assert!(
            out.contains("<th style=\"text-align: left\">Field</th>"),
            "{out}"
        );
        assert!(
            out.contains("<td style=\"text-align: left\">a</td>"),
            "{out}"
        );
        assert!(
            out.contains("<td style=\"text-align: right\">b</td>"),
            "{out}"
        );
        assert!(!out.contains("<th style=\"text-align: left\">a"), "{out}");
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
    fn text_after_a_table_still_renders() {
        let out = html("| a |\n| - |\n| b |\n\nAfter.\n");
        assert!(out.ends_with("<p>After.</p>\n"), "{out}");
    }
}
