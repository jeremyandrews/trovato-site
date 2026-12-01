//! What a document is about, in one line, and how long it takes to read.
//!
//! Both are read off the document's own markdown when it is mirrored, so the
//! index never carries a summary somebody wrote by hand and forgot to update.

use pulldown_cmark::{Event, Options, Parser, Tag, TagEnd};

/// The longest summary, in characters. Long enough for one full sentence of
/// the tutorial's openings, short enough to sit under a title on a card.
const MAX: usize = 180;

/// A first sentence shorter than this is joined by the next one, if both fit.
const MIN: usize = 60;

/// Reading speed for technical prose, words a minute.
const WORDS_PER_MINUTE: usize = 220;

/// A written summary, English then Italian, for a document whose opening
/// cannot be one.
///
/// Architecture has no prose at all: it is tables, lists and a "Core: ..."
/// line of table names, which is what its card used to show. Infrastructure
/// opens on a rule about storage backends, one detail of the first of its five
/// parts. Every other card reads its document's own opening, and so should any
/// new document; add one here only when its opening says nothing about it.
pub fn written(slug: &str) -> Option<(&'static str, &'static str)> {
    match slug {
        "design-architecture" => Some((
            "The stack Trovato is built on, its fifteen core subsystems, and the rules every part follows.",
            "Lo stack su cui è costruito Trovato, i suoi quindici sottosistemi principali e le regole che ogni parte rispetta.",
        )),
        "design-infrastructure" => Some((
            "How Trovato handles files, scheduled jobs and queues, search, caching, errors and monitoring.",
            "Come Trovato gestisce file, attività pianificate e code, ricerca, cache, errori e monitoraggio.",
        )),
        _ => None,
    }
}

/// The document's first paragraph of prose, cut at a sentence.
///
/// Skipped on the way: headings, raw HTML (a centred logo, a badge), lists,
/// tables, block quotes, code, a paragraph that is entirely emphasis, which
/// in these documents is a byline such as "*Section 9 of the v2.1 Design
/// Document*", and one that opens on a bold label, such as "**Status:**".
/// Inline code and link text are kept as plain words.
///
/// A paragraph too short to say much ("Trovato is at 0.106.0.") is kept and
/// the next one is read on after it, so the summary does not open on "that".
/// A summary that ends on the colon of a lead in to a list ends on "…"
/// instead, because the list it introduces is not part of it.
pub fn summary(markdown: &str) -> String {
    let mut depth_skip = 0usize;
    let mut in_paragraph = false;
    let mut text = String::new();
    let mut kept = String::new();
    // The first labelled paragraph, for a document that has no other prose
    // (the architecture page is tables, lists and one "Core: ..." line).
    let mut fallback = String::new();
    // Whether the paragraph holds any text outside emphasis.
    let mut plain = false;
    // Whether it opened on bold text.
    let mut labelled = false;
    let mut first = true;
    let mut emphasis = 0usize;
    let mut image = 0usize;

    for event in Parser::new_ext(markdown, Options::ENABLE_TABLES) {
        match event {
            Event::Start(
                Tag::List(_)
                | Tag::Table(_)
                | Tag::BlockQuote(_)
                | Tag::CodeBlock(_)
                | Tag::Heading { .. }
                | Tag::HtmlBlock
                | Tag::FootnoteDefinition(_),
            ) => depth_skip += 1,
            Event::End(
                TagEnd::List(_)
                | TagEnd::Table
                | TagEnd::BlockQuote(_)
                | TagEnd::CodeBlock
                | TagEnd::Heading(_)
                | TagEnd::HtmlBlock
                | TagEnd::FootnoteDefinition,
            ) => depth_skip = depth_skip.saturating_sub(1),
            Event::Start(Tag::Paragraph) if depth_skip == 0 => {
                in_paragraph = true;
                text.clear();
                plain = false;
                labelled = false;
                first = true;
            }
            Event::End(TagEnd::Paragraph) if in_paragraph => {
                in_paragraph = false;
                let collapsed = collapse(&text);
                // "Core: users, sessions, item, ..." is a label and a list
                // written as a line, the same as a bold label.
                let label = collapsed
                    .split_whitespace()
                    .next()
                    .is_some_and(|w| w.len() > 1 && w.ends_with(':'));
                if !plain
                    || labelled
                    || label
                    || collapsed.chars().filter(|c| c.is_alphabetic()).count() < 8
                {
                    if fallback.is_empty() && plain && (labelled || label) {
                        fallback = collapsed;
                    }
                    continue;
                }
                if !kept.is_empty() {
                    kept.push(' ');
                }
                kept.push_str(&collapsed);
                if kept.chars().count() >= MIN {
                    return cut(&kept);
                }
            }
            Event::Start(Tag::Strong) if in_paragraph => {
                if first {
                    labelled = true;
                }
                first = false;
                emphasis += 1;
            }
            Event::Start(Tag::Emphasis) if in_paragraph => {
                first = false;
                emphasis += 1;
            }
            Event::End(TagEnd::Emphasis | TagEnd::Strong) if in_paragraph => {
                emphasis = emphasis.saturating_sub(1);
            }
            Event::Start(Tag::Image { .. }) if in_paragraph => image += 1,
            Event::End(TagEnd::Image) if in_paragraph => image = image.saturating_sub(1),
            Event::Text(t) | Event::Code(t) if in_paragraph && image == 0 => {
                first = false;
                if emphasis == 0 && !t.trim().is_empty() {
                    plain = true;
                }
                text.push_str(&t);
            }
            Event::SoftBreak | Event::HardBreak if in_paragraph => text.push(' '),
            _ => {}
        }
    }
    if !kept.is_empty() {
        cut(&kept)
    } else if !fallback.is_empty() {
        cut(&fallback)
    } else {
        String::new()
    }
}

/// Minutes to read the document's prose, at least one. Code blocks are not
/// counted: a reader looks at them, they do not read them word by word.
pub fn reading_minutes(markdown: &str) -> usize {
    let mut in_code = false;
    let mut words = 0usize;
    for event in Parser::new_ext(markdown, Options::ENABLE_TABLES) {
        match event {
            Event::Start(Tag::CodeBlock(_)) => in_code = true,
            Event::End(TagEnd::CodeBlock) => in_code = false,
            Event::Text(t) | Event::Code(t) if !in_code => {
                words += t.split_whitespace().count();
            }
            _ => {}
        }
    }
    words.div_ceil(WORDS_PER_MINUTE).max(1)
}

fn collapse(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Where each sentence in `text` ends, as byte offsets just past its stop.
fn sentence_ends(text: &str) -> Vec<usize> {
    const NOT_AN_END: [&str; 4] = ["e.g.", "i.e.", "etc.", "vs."];
    let mut ends = Vec::new();
    let bytes = text.as_bytes();
    for (at, c) in text.char_indices() {
        if !matches!(c, '.' | '!' | '?') {
            continue;
        }
        let after = at + 1;
        // The end of the text, or a space followed by something that can start
        // a sentence. "v2.1" and "plugin.toml" have no space after the stop.
        let next_starts = text[after..]
            .strip_prefix(' ')
            .and_then(|rest| rest.chars().next())
            .is_some_and(|n| n.is_uppercase() || n == '`' || n == '*');
        if after != bytes.len() && !next_starts {
            continue;
        }
        let before = &text[..after];
        if NOT_AN_END
            .iter()
            .any(|a| before.to_lowercase().ends_with(a))
        {
            continue;
        }
        ends.push(after);
    }
    if ends.last() != Some(&text.len()) {
        ends.push(text.len());
    }
    ends
}

/// Whole sentences up to `MAX`: the first, and the next too when the first
/// is under `MIN` and both fit. Only a first sentence longer than `MAX` is cut
/// part way, at a clause, and marked with "…".
fn cut(text: &str) -> String {
    let ends = sentence_ends(text);
    let mut taken = 0usize;
    for &end in &ends {
        let len = text[..end].chars().count();
        if len > MAX {
            break;
        }
        taken = end;
        if len >= MIN {
            break;
        }
    }
    // Whole sentences whenever any fit, even a short one: a summary that
    // runs on into a second sentence and stops part way through it is cut
    // in the middle of a thought.
    if taken > 0 {
        return finish(text[..taken].trim());
    }

    // One sentence longer than the limit: stop at the last clause break that
    // leaves a useful amount, else at the last space, and say it goes on.
    let limit = text
        .char_indices()
        .nth(MAX)
        .map_or(text.len(), |(at, _)| at);
    let head = &text[..limit];
    let clause = [", ", "; ", ": "]
        .iter()
        .filter_map(|sep| head.rfind(sep))
        .filter(|&at| head[..at].chars().count() >= MIN)
        .max();
    let at = clause.or_else(|| head.rfind(' ')).unwrap_or(limit);
    format!("{}…", head[..at].trim_end_matches([',', ';', ':', ' ']))
}

/// A lead in to a list ends on "…" rather than on its colon.
fn finish(text: &str) -> String {
    match text.strip_suffix(':') {
        Some(head) => format!("{}…", head.trim_end()),
        None => text.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::{MAX, reading_minutes, summary, written};

    #[test]
    fn the_written_summaries_are_one_sentence_in_each_language() {
        for slug in ["design-architecture", "design-infrastructure"] {
            let Some((en, it)) = written(slug) else {
                panic!("{slug} has no written summary");
            };
            for s in [en, it] {
                assert!(s.ends_with('.'), "{s}");
                assert_eq!(s.matches(". ").count(), 0, "one sentence: {s}");
                assert!(s.chars().count() <= MAX, "{s}");
                assert!(!s.contains(['\u{2014}', '\u{2013}']), "{s}");
            }
            assert_ne!(en, it);
        }
        assert_eq!(written("design-overview"), None);
    }

    #[test]
    fn skips_headings_html_and_a_byline_in_emphasis() {
        let md = "# Title\n\n<p align=\"center\">A logo.</p>\n\n*Section 9 of the design*\n\n\
                  ## What it does\n\nGather builds a query from a definition. It runs it too.\n";
        assert_eq!(
            summary(md),
            "Gather builds a query from a definition. It runs it too."
        );
    }

    #[test]
    fn keeps_inline_code_and_link_text_as_words() {
        let md = "This document specifies the `trovato_sdk` crate, see [the guide](g.md) for more detail on all of it.\n";
        assert_eq!(
            summary(md),
            "This document specifies the trovato_sdk crate, see the guide for more detail on all of it."
        );
    }

    #[test]
    fn stops_after_the_first_sentence_that_is_long_enough() {
        let md = "This guide walks through a fresh installation of Trovato from source. \
                  Then it covers everything else you might ever want to know.\n";
        assert_eq!(
            summary(md),
            "This guide walks through a fresh installation of Trovato from source."
        );
    }

    #[test]
    fn joins_a_short_first_sentence_to_the_next() {
        let md = "I have used Drupal since 2002. Drupal 6 got the model right.\n";
        assert_eq!(
            summary(md),
            "I have used Drupal since 2002. Drupal 6 got the model right."
        );
    }

    #[test]
    fn a_short_first_sentence_stays_whole_when_the_next_would_not_fit() {
        let md = "I have worked with Drupal since 2002. Drupal 6 got the mental model right: \
                  everything is a node, you add fields to any content type, you query it \
                  through Views without writing SQL, and you extend it with named functions.\n";
        assert_eq!(summary(md), "I have worked with Drupal since 2002.");
    }

    #[test]
    fn an_abbreviation_or_a_version_is_not_a_sentence_end() {
        let md = "Fields (e.g. a title) are stored in v2.1 as JSONB, which keeps loading an item to one row read.\n";
        assert_eq!(
            summary(md),
            "Fields (e.g. a title) are stored in v2.1 as JSONB, which keeps loading an item to one row read."
        );
    }

    #[test]
    fn a_very_long_sentence_is_cut_at_a_clause_and_marked() {
        let md = "By the end of this part you have a Trovato site running on your machine, \
                  a content type you built yourself, three conferences, and a page that lists \
                  them, soonest first, each at a readable address like this one here.\n";
        let s = summary(md);
        assert!(s.ends_with('…'), "{s}");
        assert!(s.chars().count() <= 181, "{s}");
        assert!(!s.contains(",…"), "{s}");
    }

    #[test]
    fn a_bold_label_paragraph_is_skipped_and_a_short_one_reads_on() {
        let md = "**Status:** Design complete\n**Date:** 2026-02-22\n\n\
                  Core: users, sessions, items and roles, all of them tables.\n\n\
                  Trovato is at 0.106.0.\n\n<!-- x -->\n\n\
                  This page says what stands between that and 1.0.\n";
        assert_eq!(
            summary(md),
            "Trovato is at 0.106.0. This page says what stands between that and 1.0."
        );
    }

    #[test]
    fn a_document_with_only_labelled_lines_falls_back_to_the_first() {
        let md = "# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n1. **Web**: routes\n\n\
                  Core: users, sessions, items and roles, all of them tables.\n";
        assert_eq!(
            summary(md),
            "Core: users, sessions, items and roles, all of them tables."
        );
    }

    #[test]
    fn a_lead_in_to_a_list_ends_on_an_ellipsis() {
        let md = "New to the codebase? Follow these five rules and you will be fine:\n\n1. One\n";
        assert_eq!(
            summary(md),
            "New to the codebase? Follow these five rules and you will be fine…"
        );
    }

    #[test]
    fn reading_time_leaves_code_out_and_is_at_least_a_minute() {
        assert_eq!(reading_minutes("Short.\n"), 1);
        let prose = "word ".repeat(441);
        let code = format!("```\n{}\n```\n", "x ".repeat(5000));
        assert_eq!(reading_minutes(&format!("{prose}\n\n{code}")), 3);
    }
}
