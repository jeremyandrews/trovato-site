# The /learn index: a design note

Written before the change (C18). The "before" screenshots are
`docs/screenshots/c18-before-learn-1440.png` and
`docs/screenshots/c18-before-learn-390.png`.

## What the page is today

`/learn` lists 37 documents in five sections, in this order: Start here (4),
The tutorial (10), Writing plugins (5), How it works (13) and The project (5).
Each section is a heading, a one line blurb and a grid of bordered cards that
carry only a title. At 1440 the page is about 2,700 pixels tall. At 390 every
card takes a full row and the page is over 4,000 pixels tall.

## Why it is hard to scan

1. **Every card looks the same.** A card is a title in a box. Nothing tells a
   reader what "Overview" or "The plugin queue" covers, or whether it is a five
   minute read or an afternoon. The only way to find out is to open it.
2. **Every section looks the same.** The five headings are the same size and
   weight as each other and close in size to the card titles. The eye has no
   landmark to stop on, so the page reads as one long wall of boxes.
3. **A path looks like a lookup.** The tutorial is ten parts meant to be read in
   order. It renders as a grid that reads left to right and then wraps, the
   same as thirteen design documents that can be read in any order.
4. **No way to jump.** A reader who wants the plugin documents has to scroll
   past the start pages and the whole tutorial, and on a phone that is several
   screens.
5. **No way to find a page by name.** Find in page works, but only on titles,
   and only for someone who thinks of it.

## Jeremy's ideas, one by one

What current documentation landings do, in broad strokes: the Rust Book opens
on a plain numbered table of contents, which works because the whole book is
one sequence. MDN, Stripe and Astro open on a handful of entry points, each a
card with a short line of what it is for, and often an icon. Tailwind puts an
icon beside each top level group in its navigation and leads with search.
None of them hide the list of what exists behind a click.

### Icons: yes, one per section

An icon beside each section name gives the eye a landmark that works before
the words are read, and repeating it in the jump bar ties the link to the
section it lands on. One icon per section, not per card: thirty seven icons
would be noise again. They are drawn in the site's existing illustration
language (monoline strokes with round caps, one clay dot per piece, from
`static/art/gen_art.py`), inlined as SVG so nothing is fetched and they follow
the colour scheme. They are decorative (`aria-hidden`), because the section
name next to each one already says what it means.

### Colour: yes, as a second signal only

Each section gets one accent tint, used on its icon, on a rule beside its
cards and on the tutorial's step numbers. The tints are the five hues the site
already uses for code highlighting, so no new colours enter the palette, and
every one is checked for contrast in light and dark by the existing token test.
Colour is never the only signal (WCAG 1.4.1): the icon and the heading carry
the same meaning, and the page reads the same in greyscale. Text stays in the
normal text colours.

### Fonts: no new family, a clearer scale

A third type family would make the page look like a different site, and the
problem is hierarchy, not typeface. The section headings go up one step on the
existing scale and gain space above them; card titles stay semibold at body
size; summaries and reading times are smaller and muted. That is enough
contrast between the three levels.

### Backgrounds: one, for the tutorial

Tinted backgrounds behind every section would turn the page into a set of
coloured bands and fight the cards inside them. One background earns its
place: the tutorial sits on the sunken surface the site already uses for code,
so the one section that is a path, not a list, looks different at a glance.

### Hidden first, click to expand: no

Collapsing sections hides exactly what a first time visitor came to find out,
which is what exists. It breaks find in page in most browsers, it costs a
click on every visit, and with summaries on the cards the longest section
(How it works, 13 cards) fits in about two screens at 1440. Docs landings that
work well show the whole map. Nothing on this page is collapsed.

## Other checks against WCAG 2.2 AA

- **Bypass blocks and headings (2.4.1, 1.3.1):** each section is an `h2` with an
  id; the jump bar is a `nav` with its own name.
- **Focus not obscured (2.4.11):** nothing on this page stays in view while
  scrolling, so nothing can cover a focused card. Every `h2` with an id
  keeps the site's `scroll-margin-top`, and the gate checks that each
  heading a jump link lands on is the thing drawn at that point.
- **Status messages (4.1.3):** the filter announces how many pages match
  through a polite live region, and the empty message is in the page, not an
  alert.
- **Target size (2.5.8):** jump links and the filter box are at least 24 by 24
  CSS pixels, with room around them.
- **Reflow (1.4.10):** at 390 the jump bar wraps onto more lines. It is never
  hidden behind a menu.
- **Language of parts (3.1.2):** on `/it/learn` the interface is in Italian and
  every document title and summary, which are English, carries `lang="en"`.

## The design to build

1. **Jump bar** under the description: one link per section, with its icon and
   page count, to an anchor on the section heading. It wraps on a phone and
   is never behind a menu. The filter sits on its own row under the links,
   because at 1440 the five links take about 900 of the bar's 1056 pixels.
   The bar does not stay in view while scrolling, though the brief allows
   it. With the filter it is two rows, about 130 pixels at 1440. Keeping that
   on screen would cost a seventh of every screen to save a scroll back to
   the top.
   The site header's `position: sticky` does not hold either: it sits in a
   wrapper exactly its own height, so it scrolls away. That is outside this
   page and left as it is.
2. **Icons and tints**: five new icons from `gen_art.py`, one per section, in
   one inline sprite. Five tints from the code palette, declared as tokens with
   contrast checks in both schemes.
3. **Cards with a summary and a reading time.** The importer takes the summary
   from each document's first paragraph of prose and cuts it at a sentence; it
   counts the words outside code blocks for the reading time. Both are stored
   on the docs item.
4. **The tutorial as a path**: a numbered list of ten steps on the sunken
   surface, each a large step number, the part's title and its summary, joined
   by a line that runs down the left.
5. **A filter box** that narrows cards by title and summary as you type, hides
   sections with no match, and says when nothing matches. It is a static script
   under `static/js/`; without it the box is not shown and every card is.
6. **Nothing hidden by default.**
7. **Italian**: gather templates do not receive the page language on the
   pinned kernel, so every interface string on the index is rendered in both
   languages with a `lang` attribute, and the stylesheet shows the one that
   matches `<html lang>`. The filter script reads the same attribute.
