// What the front page must and must not contain, as a pure function over the
// served HTML, so the rules have tests of their own (scripts/test/front.test.mjs)
// and scripts/front.mjs only has to fetch.
//
// Why this exists. Kernel 0.105.0 serves `/` through the ordinary item route,
// which renders every plain string field into `children` as a labelled,
// escaped `<div class="field">`. The front page template printed `children`,
// so below the gallery the page printed its own body and proof as visible
// markup, under "Body:" and "proof:", and a breadcrumb sat over the hero. The crawl, the accessibility pass and the
// screenshots all passed, because each of them checks that things are there
// and none of them checks that a thing is there once. This does.

// Markup that must never reach the page as text, and the labels the item
// route puts in front of a plain field.
const FORBIDDEN = [
  { needle: "&lt;p", why: "escaped <p> markup" },
  { needle: "&lt;section", why: "escaped <section> markup" },
  { needle: "field__label", why: "a field label from the item route's field rendering" },
  { needle: "Body:", why: "the body field's label" },
  { needle: "proof:", why: "the proof field's label" },
  { needle: 'class="breadcrumb"', why: "a breadcrumb" },
  // No comment thread and no comment form. The front page item holds
  // `comment_mode: hidden` (kernel 0.106.0, B239), set in its config file,
  // so the kernel renders neither and refuses a comment POST. A template that hid the thread would leave the page open to comments
  // nobody can read, which is why this checks the served page and
  // scripts/check-moderation.sh checks the POST.
  { needle: '<section class="comments"', why: "a comment thread" },
  { needle: 'class="comment-form"', why: "a comment form" },
  // The kernel's own comment form, which the site's thread template prints
  // since kernel 0.107.0.
  { needle: 'id="comment_form"', why: "the kernel's comment form" },
];

// A form whose action is the comment route, whatever its class and however
// its action is quoted: `/item/{id}/comments`, under /api or /api/v1.
const COMMENT_FORM = /<form\b[^>]*\baction\s*=\s*["']?[^"'\s>]*\/item\/[^"'\s>\/]+\/comments(?=[?#"'\s>]|$)/gi;

// Each part of the page, and how many times it must appear.
const PARTS = [
  { re: /<header class="front-hero"/g, want: 1, what: "the hero" },
  { re: /<a class="feature-card"/g, want: 8, what: "claim cards" },
  { re: /<section class="front-gallery"/g, want: 1, what: "the gallery" },
  { re: /<section class="front-listing"/g, want: 1, what: "the recent posts listing" },
];

// The gallery. On 2026-12-05 Jeremy ruled that it shows real screenshots of a
// running Trovato, never drawings. It had been screenshots once; the C7 front
// page put four line drawings (`/static/art/shot-*.svg`) back and nothing
// noticed, because every check here asked whether the gallery was there and
// none asked what it showed. These rules ask.
//
// Since C36 the gallery is a carousel of sites built on Trovato. A slide is
// one `<figure>` in the config, holding one linked screenshot, its alt text
// and a caption; /static/js/front-carousel.js finds the slides itself. So the
// count is a range, not a number: adding a slide is a config edit, and only a
// gallery too thin to show range or too long to page through fails.
const CAROUSEL_SCRIPT = /<script\b[^>]*\ssrc\s*=\s*["']?\/static\/js\/front-carousel\.js["'\s>]/gi;
export const GALLERY_MIN = 4;
export const GALLERY_MAX = 12;
export const CAPTION_MAX_WORDS = 8;
const SCREENSHOT = /^\/static\/screenshots\/[a-z0-9][a-z0-9-]*\.(webp|png|jpe?g|avif)$/;

/** The markup of the front page gallery section, or "" when there is none. */
function gallerySection(html) {
  const start = html.indexOf('<section class="front-gallery"');
  if (start < 0) return "";
  const end = html.indexOf("</section>", start);
  return html.slice(start, end < 0 ? undefined : end);
}

/** One attribute's value from a tag, double quoted, single quoted or bare; null when absent. */
function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i"));
  return m ? (m[1] ?? m[2] ?? m[3]) : null;
}

/** Text with its tags removed, its references decoded and its white space collapsed. */
export function plainText(html) {
  return decode(html.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

function decode(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/** Every `<img>` tag in the gallery, in page order. */
function galleryTags(html) {
  return gallerySection(html).match(/<img\b[^>]*>/gi) ?? [];
}

/** Every slide in the gallery, in page order: the markup of each `<figure>`. */
export function gallerySlides(html) {
  return gallerySection(html).match(/<figure\b[^>]*>[\s\S]*?<\/figure>/gi) ?? [];
}

/** The `src` of every image in the front page gallery, in page order; null for an image without one. */
export function galleryImages(html) {
  return galleryTags(html).map((tag) => attr(tag, "src"));
}

/** What is wrong with one page's gallery, as readable lines; empty is good. */
export function galleryProblems(html) {
  const problems = [];
  const section = gallerySection(html);
  const tags = galleryTags(html);
  const images = galleryImages(html);
  const slides = gallerySlides(html);
  if (slides.length < GALLERY_MIN || slides.length > GALLERY_MAX) {
    problems.push(`the gallery has ${slides.length} slide(s), expected ${GALLERY_MIN} to ${GALLERY_MAX}`);
  }
  // Every image is a slide's image: one per figure, none loose in the section.
  if (images.length !== slides.length) {
    problems.push(`the gallery has ${images.length} image(s) in ${slides.length} slide(s); each slide is one <figure> with one <img>`);
  }
  if (section && !/\sdata-carousel[\s>=]/.test(section)) problems.push("the gallery has no data-carousel element for the carousel script to find");
  if (section && !/\sdata-carousel-track[\s>=]/.test(section)) problems.push("the gallery has no data-carousel-track strip holding the slides");
  // The script reads the strip's own <figure> children and nothing else, so
  // a figure anywhere else in the section is a slide the gate would count
  // and the carousel would never show. A figure holds no <div>, so the
  // strip's content runs from its opening tag to the first </div> after it,
  // and every figure must sit in that span with nothing wrapping it.
  const open = section.match(/<[a-z]+\b[^>]*\sdata-carousel-track(?=[\s>=])[^>]*>/i);
  if (open) {
    const start = open.index + open[0].length;
    const close = section.indexOf("</div>", start);
    const strip = section.slice(start, close < 0 ? undefined : close);
    const inStrip = strip.replace(/<figure\b[^>]*>[\s\S]*?<\/figure>/gi, "");
    const direct = (strip.match(/<figure\b[^>]*>[\s\S]*?<\/figure>/gi) ?? []).length;
    if (direct !== slides.length) problems.push(`${slides.length - direct} slide(s) sit outside the data-carousel-track strip, where the carousel never shows them`);
    if (/<[a-z]/i.test(inStrip)) problems.push("the data-carousel-track strip holds something other than <figure> slides");
  }
  // A <source> or a srcset can make the browser show a file the src rule
  // never saw, so neither is allowed in the gallery.
  if (/<source\b/i.test(section)) problems.push("the gallery has a <source> element; every image is one <img src>");
  tags.forEach((tag, i) => {
    const src = images[i];
    if (src === null) {
      problems.push(`gallery image ${i + 1} has no src`);
      return;
    }
    if (attr(tag, "srcset") !== null) problems.push(`gallery image ${src} has a srcset; the gallery uses src alone`);
    if (/\.svg(\?|#|$)/i.test(src)) problems.push(`gallery image ${src} is an SVG drawing, not a screenshot`);
    else if (src.startsWith("/static/art/")) problems.push(`gallery image ${src} is under /static/art/, where the drawings live`);
    else if (!SCREENSHOT.test(src)) problems.push(`gallery image ${src} is not a raster file under /static/screenshots/`);
    // The gallery sits below the claim cards, so a visitor who stays at the
    // top of the page should not download it.
    if (attr(tag, "loading") !== "lazy") problems.push(`gallery image ${src} does not load lazily (loading="lazy")`);
  });
  slides.forEach((slide, i) => {
    const n = i + 1;
    const imgs = slide.match(/<img\b[^>]*>/gi) ?? [];
    if (imgs.length !== 1) {
      problems.push(`slide ${n} has ${imgs.length} image(s), expected 1`);
      return;
    }
    const src = attr(imgs[0], "src");
    const alt = attr(imgs[0], "alt");
    if (alt === null || plainText(alt) === "") problems.push(`slide ${n} (${src}) has no alt text`);
    // Each slide opens its full image: the slide's first link wraps the
    // image and points at it. The first link is also the one the carousel
    // makes the slide's tab stop, so it has to be the image's.
    const link = slide.match(/<a\b[^>]*>([\s\S]*?)<\/a>/i);
    if (!link || attr(link[0].match(/<a\b[^>]*>/i)[0], "href") !== src || !/<img\b/i.test(link[1])) {
      problems.push(`slide ${n} (${src}) does not link its own image: its first link must wrap the image and point at it`);
    }
    const caption = slide.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i);
    const text = caption ? plainText(caption[1]) : "";
    if (text === "") problems.push(`slide ${n} (${src}) has no caption`);
    else {
      const words = text.split(" ").length;
      if (words > CAPTION_MAX_WORDS) problems.push(`slide ${n} caption "${text}" is ${words} words, at most ${CAPTION_MAX_WORDS}`);
    }
  });
  const seen = new Set();
  for (const src of images) {
    if (src !== null && seen.has(src)) problems.push(`gallery image ${src} appears more than once`);
    seen.add(src);
  }
  return problems;
}

/**
 * Rules that need both front pages. Both show the same number of slides, and
 * slide 1 is the front page in the other language, so it must differ between
 * `/` and `/it/`.
 */
export function crossPageProblems(enHtml, itHtml) {
  const problems = [];
  const enSlides = gallerySlides(enHtml).length;
  const itSlides = gallerySlides(itHtml).length;
  if (enSlides !== itSlides) problems.push(`the gallery has ${enSlides} slide(s) on / and ${itSlides} on /it/; both show the same slides`);
  const en = galleryImages(enHtml)[0];
  const it = galleryImages(itHtml)[0];
  if (en && it && en === it) problems.push(`gallery image 1 is ${en} on both / and /it/; each should show the other language`);
  return problems;
}

// The first paragraph of /why and /it/why, as Jeremy wrote them on
// 2026-12-09 (C36), with the sentence about the compiler as he
// shortened it on the live site (C47). A reader new to Trovato meets what it
// is, why Rust, and what it keeps from Drupal before any word about storage.
// Compared as plain text, character for character: the config writes them
// exactly as given.
export const WHY_OPENERS = {
  en: "Trovato is a content management system inspired by Drupal, the open source CMS that has run large websites for more than twenty years. It is written in Rust, a language whose compiler rejects the memory safety bugs behind many security holes. The same compiler checks every change to Trovato's Rust code and catches many mistakes before they ship. Trovato keeps Drupal's way of building a site from content types, modules (Trovato calls them plugins) and listings, and modernizes them, starting with how content is stored.",
  it: "Trovato è un sistema di gestione dei contenuti ispirato a Drupal, il CMS open source che da più di vent'anni fa funzionare grandi siti web. È scritto in Rust, un linguaggio il cui compilatore rifiuta gli errori di sicurezza della memoria all'origine di molte falle di sicurezza. Lo stesso compilatore controlla ogni modifica al codice Rust di Trovato e intercetta molti errori prima che arrivino in produzione. Trovato mantiene il modo di Drupal di costruire un sito a partire da tipi di contenuto, moduli (Trovato li chiama plugin) ed elenchi, e li modernizza, a cominciare da come vengono conservati i contenuti.",
};

/** The first paragraph inside <main>, as plain text; null when there is none. */
export function firstParagraph(html) {
  const start = html.indexOf("<main");
  const main = start < 0 ? html : html.slice(start);
  const m = main.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
  return m ? plainText(m[1]) : null;
}

/** What is wrong with the opener of /why (lang "en") or /it/why (lang "it"); empty is good. */
export function whyOpenerProblems(html, lang) {
  const want = WHY_OPENERS[lang];
  const got = firstParagraph(html);
  if (got === want) return [];
  return [`the first paragraph is "${got ?? ""}", expected "${want}"`];
}

function count(haystack, needle) {
  if (typeof needle === "string") return haystack.split(needle).length - 1;
  return (haystack.match(needle) ?? []).length;
}

/** The hero's lede sentence, or null when the page has none. */
export function ledeOf(html) {
  const m = html.match(/<p class="front-hero__lede">([^<]+)<\/p>/);
  return m ? m[1].trim() : null;
}

/**
 * The problems with one served front page, as readable lines; empty is good.
 *
 * `lang` is the language the page was asked for. The document element has to
 * name it, so the English page served at `/it/` fails here rather than passing
 * as a second copy of a correct page.
 */
export function frontPageProblems(html, lang) {
  const problems = [];
  const htmlLang = html.match(/<html[^>]*\slang="([^"]*)"/)?.[1];
  if (htmlLang !== lang) problems.push(`<html lang> is "${htmlLang ?? ""}", expected "${lang}"`);
  const start = html.indexOf("<main");
  const end = html.lastIndexOf("</main>");
  if (start < 0 || end < start) return ["no <main> element"];
  const main = html.slice(start, end);

  for (const { needle, why } of FORBIDDEN) {
    const n = count(html, needle);
    if (n > 0) problems.push(`${why}: "${needle}" appears ${n} time(s)`);
  }

  const forms = count(html, COMMENT_FORM);
  if (forms > 0) problems.push(`a form posting to the comment route appears ${forms} time(s)`);

  for (const { re, want, what } of PARTS) {
    const n = count(main, re);
    if (n !== want) problems.push(`${what}: expected ${want}, found ${n}`);
  }

  // The lede, read from the page itself so the same rule holds in every
  // language. Counted inside <main> only: the site header prints the same
  // sentence as its tagline, which is correct and not a repeat.
  const lede = ledeOf(main);
  if (!lede) {
    problems.push("no lede paragraph in the hero");
  } else {
    const n = count(main, lede);
    if (n !== 1) problems.push(`the lede "${lede}" appears ${n} times in <main>`);
  }

  problems.push(...galleryProblems(main));

  // The script that makes the strip a carousel. Without it the gallery is a
  // bare scrolling row and every check above still passes.
  const scripts = count(html, CAROUSEL_SCRIPT);
  if (scripts !== 1) problems.push(`the carousel script /static/js/front-carousel.js is loaded ${scripts} time(s), expected 1`);

  return problems;
}
