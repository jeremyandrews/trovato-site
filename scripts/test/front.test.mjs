import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shippedGallery, shippedWhy, ninthSlideGallery } from "./shipped-config.mjs";
import { gallerySlides as slidesOf } from "../front-check.mjs";
import {
  frontPageProblems, galleryImages, galleryProblems, gallerySlides, crossPageProblems,
  whyOpenerProblems, firstParagraph, WHY_OPENERS, plainText,
} from "../front-check.mjs";

const LEDE = "A content management system written in Rust.";
const card = '<a class="feature-card" href="/x"><h2>t</h2></a>';

// One carousel slide as the config writes it: a linked screenshot, its alt
// text and a caption.
function slide(src, { alt = "A site", caption = "A site, its home page" } = {}) {
  return `<figure><a href="${src}"><img src="${src}" width="1600" height="1000" loading="lazy" alt="${alt}"></a><figcaption>${caption}</figcaption></figure>`;
}

// The carousel around some slides, as the config writes it.
function carousel(figures) {
  return `<section class="front-gallery"><h2>What it looks like</h2><div class="carousel" data-carousel>` +
    `<div class="carousel__track" data-carousel-track tabindex="0">${figures}</div></div></section>`;
}

// A gallery as the site means it to be: four distinct screenshots, the first
// one the front page in the other language.
function gallery(lang = "en", srcs) {
  srcs ??= [lang === "en" ? "front-it.webp" : "front-en.webp", "terminal.webp", "admin-content.webp", "gather-builder.webp"]
    .map((f) => `/static/screenshots/${f}`);
  return carousel(srcs.map((src) => slide(src)).join(""));
}

// A front page as the site means it to be: header tagline, then one of each part.
function page(extra = "", lang = "en", galleryHtml = gallery(lang)) {
  return `<html lang="${lang}" dir="ltr"><body>
<header class="site-header"><span>${LEDE}</span></header>
<main id="main-content" class="main">
<header class="front-hero"><p class="front-hero__lede">${LEDE}</p></header>
<section class="front-features">${card.repeat(8)}</section>
${galleryHtml}
${extra}
<section class="front-listing"><h2>Recent posts</h2></section>
</main><script src="/static/js/front-carousel.js" defer></script></body></html>`;
}

test("a correct front page has no problems, the header tagline included", () => {
  assert.deepEqual(frontPageProblems(page(), "en"), []);
});

test("the fields printed again through children fail", () => {
  // What the item route on 0.105.0 put below the gallery.
  const children =
    '<div class="field field-body"><strong class="field__label">Body:</strong> ' +
    `&lt;p class=&quot;front-hero__lede&quot;&gt;${LEDE}&lt;/p&gt;</div>` +
    '<div class="field field-proof"><strong class="field__label">proof:</strong> ' +
    "&lt;section class=&quot;front-features&quot;&gt;</div>";
  const problems = frontPageProblems(page(children), "en").join("\n");
  for (const needle of ["&lt;p", "&lt;section", "field__label", "Body:", "proof:", "appears 2 times"]) {
    assert.match(problems, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("a breadcrumb fails", () => {
  assert.notDeepEqual(frontPageProblems(page('<nav class="breadcrumb"></nav>'), "en"), []);
});

test("a comment thread or a comment form fails", () => {
  const thread = '<section class="comments" aria-labelledby="comments-heading"><h2>Comments</h2></section>';
  assert.match(frontPageProblems(page(thread), "en").join("\n"), /a comment thread/);
  assert.match(frontPageProblems(page(thread, "it"), "it").join("\n"), /a comment thread/);
  const form = '<form class="comment-form" method="post" action="/api/item/0193b000-0000-7000-8000-000000000001/comments"></form>';
  const problems = frontPageProblems(page(form), "en").join("\n");
  assert.match(problems, /a comment form/);
  assert.match(problems, /a form posting to the comment route/);
  // A form with another class still posts a comment.
  const bare = '<form method="post" action="/api/v1/item/0193b000-0000-7000-8000-000000000001/comments"></form>';
  assert.match(frontPageProblems(page(bare), "en").join("\n"), /a form posting to the comment route/);
});

test("a form posting to the comment route fails however its action is quoted", () => {
  for (const action of ["action='/api/item/123/comments'", "action=/api/item/123/comments", 'action="/api/v1/item/123/comments?x=1"']) {
    const form = `<form method="post" ${action}></form>`;
    assert.match(frontPageProblems(page(form), "en").join("\n"), /a form posting to the comment route/, action);
  }
});

test("a link that merely ends in /comments is not a comment form", () => {
  for (const html of ['<a href="/comment-policy">The comment policy</a>', '<a href="/comments">Comments</a>', '<form action="/search"></form>']) {
    assert.deepEqual(frontPageProblems(page(html), "en"), [], html);
  }
});

test("the English page served for Italian fails", () => {
  const problems = frontPageProblems(page(), "it");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /<html lang> is "en", expected "it"/);
  assert.deepEqual(frontPageProblems(page("", "it"), "it"), []);
});

test("a missing or doubled part fails", () => {
  assert.notDeepEqual(frontPageProblems(page().replace('<section class="front-gallery">', "<section>"), "en"), []);
  assert.notDeepEqual(frontPageProblems(page(card), "en"), []);
});

// The gallery: real screenshots, never drawings. What main shipped on
// 2026-12-05, copied verbatim from its config into the fixture, is the
// regression these rules exist for.
const MAIN_GALLERY = readFileSync(new URL("./fixtures/front-gallery-main-2026-12-05.html", import.meta.url), "utf8");

test("the drawings main shipped on 2026-12-05 fail the gallery rules", () => {
  const problems = frontPageProblems(page("", "en", MAIN_GALLERY), "en").join("\n");
  assert.match(problems, /shot-installer\.svg is an SVG drawing/);
  assert.match(problems, /shot-terminal\.svg is an SVG drawing/);
  assert.match(problems, /shot-admin-content\.svg is an SVG drawing/);
  assert.match(problems, /shot-gather-builder\.svg is an SVG drawing/);
  // Main used the same four on both languages, so image 1 matched too.
  assert.notDeepEqual(crossPageProblems(page("", "en", MAIN_GALLERY), page("", "it", MAIN_GALLERY)), []);
});

test("the gallery is read in page order, only inside its own section", () => {
  const html = `<img src="/static/art/hero.svg">${gallery("en")}<section><img src="/static/art/x.svg"></section>`;
  assert.deepEqual(galleryImages(html), [
    "/static/screenshots/front-it.webp", "/static/screenshots/terminal.webp",
    "/static/screenshots/admin-content.webp", "/static/screenshots/gather-builder.webp",
  ]);
});

test("a drawing under /static/art/ fails, whatever its extension", () => {
  for (const src of ["/static/art/shot-terminal.svg", "/static/art/terminal.webp", "/static/screenshots/terminal.svg", "/static/screenshots/terminal.SVG?v=2"]) {
    const srcs = ["/static/screenshots/a.webp", src, "/static/screenshots/c.webp", "/static/screenshots/d.webp"];
    assert.equal(galleryProblems(gallery("en", srcs)).length, 1, src);
  }
});

test("an image outside /static/screenshots/ or off the site fails", () => {
  for (const src of ["/static/shots/terminal.png", "https://example.com/static/screenshots/a.webp", "/static/screenshots/sub/a.webp", "/static/screenshots/a.gif"]) {
    const srcs = [src, "/static/screenshots/b.webp", "/static/screenshots/c.webp", "/static/screenshots/d.webp"];
    assert.match(galleryProblems(gallery("en", srcs)).join(), /not a raster file under \/static\/screenshots\//, src);
  }
});

// Since C36 the gallery is a carousel, and its size is a range: adding a
// slide is a config edit, so five to twelve pass where only four used to.
test("four to twelve slides pass; three, thirteen or a repeated image fail", () => {
  const s = (f) => `/static/screenshots/${f}.webp`;
  const names = (n) => Array.from({ length: n }, (_, i) => s(`slide-${i + 1}`));
  for (const n of [4, 5, 9, 12]) assert.deepEqual(galleryProblems(gallery("en", names(n))), [], `${n} slides`);
  assert.match(galleryProblems(gallery("en", names(3))).join(), /has 3 slide\(s\), expected 4 to 12/);
  assert.match(galleryProblems(gallery("en", names(13))).join(), /has 13 slide\(s\), expected 4 to 12/);
  assert.match(galleryProblems(gallery("en", [s("a"), s("b"), s("c"), s("a")])).join(), /a\.webp appears more than once/);
  assert.match(frontPageProblems(page("", "en", '<section class="front-gallery"></section>'), "en").join(), /has 0 slide/);
});

test("image 1 must differ between / and /it/", () => {
  assert.deepEqual(crossPageProblems(page("", "en"), page("", "it")), []);
  const same = gallery("it", ["front-it", "terminal", "admin-content", "gather-builder"].map((f) => `/static/screenshots/${f}.webp`));
  assert.match(crossPageProblems(page("", "en"), page("", "it", same)).join(), /front-it\.webp on both/);
});

test("/ and /it/ must show the same number of slides", () => {
  const five = gallery("it", ["front-en", "terminal", "admin-content", "gather-builder", "extra"].map((f) => `/static/screenshots/${f}.webp`));
  assert.match(crossPageProblems(page("", "en"), page("", "it", five)).join(), /4 slide\(s\) on \/ and 5 on \/it\//);
});

test("every slide needs alt text, a caption of at most eight words, and a link to its own image", () => {
  const s = (f) => `/static/screenshots/${f}.webp`;
  const rest = [s("b"), s("c"), s("d")].map((src) => slide(src)).join("");
  const one = (html) => galleryProblems(carousel(html + rest)).join("\n");
  assert.match(one(slide(s("a"), { alt: "" })), /slide 1 \(\/static\/screenshots\/a\.webp\) has no alt text/);
  assert.match(one(slide(s("a"), { alt: " &#32; " })), /slide 1 .* has no alt text/);
  assert.match(one(slide(s("a")).replace(/ alt="[^"]*"/, "")), /slide 1 .* has no alt text/);
  assert.match(one(slide(s("a"), { caption: "" })), /slide 1 .* has no caption/);
  assert.match(one(slide(s("a"), { caption: "<span> </span>" })), /slide 1 .* has no caption/);
  assert.match(one(slide(s("a")).replace(/<figcaption>.*<\/figcaption>/, "")), /slide 1 .* has no caption/);
  assert.match(one(slide(s("a"), { caption: "one two three four five six seven eight nine" })), /is 9 words, at most 8/);
  assert.deepEqual(galleryProblems(carousel(slide(s("a"), { caption: "one two three four five six seven eight" }) + rest)), []);
  assert.match(one(slide(s("a")).replace('href="/static/screenshots/a.webp"', 'href="/somewhere"')), /slide 1 .* does not link its own image/);
});

test("an image outside a slide, or a slide with two images, fails", () => {
  const s = (f) => `/static/screenshots/${f}.webp`;
  const four = [s("a"), s("b"), s("c"), s("d")].map((src) => slide(src)).join("");
  assert.match(galleryProblems(carousel(four + `<img src="${s("e")}" loading="lazy" alt="x">`)).join(), /5 image\(s\) in 4 slide\(s\)/);
  const two = slide(s("a")).replace("</a>", `</a><img src="${s("e")}" loading="lazy" alt="x">`);
  assert.match(galleryProblems(carousel(two + four.slice(four.indexOf("<figure>", 1)))).join(), /slide 1 has 2 image\(s\), expected 1/);
});

test("a gallery the carousel script cannot find fails", () => {
  const html = gallery("en").replace(" data-carousel>", ">");
  assert.match(galleryProblems(html).join(), /no data-carousel element/);
  const noTrack = gallery("en").replace(" data-carousel-track", "");
  assert.match(galleryProblems(noTrack).join(), /no data-carousel-track strip/);
});

// The gallery this repository ships, read from its own config (shipped-config.mjs):
// the English front page item and the Italian overlay. Both pass, the files
// exist, and each is within the 300 KB budget.
// The width and height a raster file declares in its own header, or null when
// the bytes are not a WebP or PNG image. Only the formats the gallery uses.
export function rasterSize(buf) {
  if (buf.length >= 30 && buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") {
    const chunk = buf.toString("latin1", 12, 16);
    if (chunk === "VP8 " && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
      return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === "VP8L" && buf[20] === 0x2f) {
      const bits = buf.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8X") {
      return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
    }
    return null;
  }
  if (buf.length >= 24 && buf.toString("latin1", 1, 4) === "PNG" && buf.toString("latin1", 12, 16) === "IHDR") {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  return null;
}

test("the raster check reads real headers and refuses anything else", () => {
  // A 3 by 2 lossy WebP header, a 3 by 2 lossless one, an extended one and a PNG.
  const vp8 = Buffer.alloc(30); vp8.write("RIFF", 0, "latin1"); vp8.write("WEBPVP8 ", 8, "latin1");
  vp8.set([0x9d, 0x01, 0x2a], 23); vp8.writeUInt16LE(3, 26); vp8.writeUInt16LE(2, 28);
  assert.deepEqual(rasterSize(vp8), { width: 3, height: 2 });
  const vp8l = Buffer.alloc(30); vp8l.write("RIFF", 0, "latin1"); vp8l.write("WEBPVP8L", 8, "latin1");
  vp8l[20] = 0x2f; vp8l.writeUInt32LE((3 - 1) | ((2 - 1) << 14), 21);
  assert.deepEqual(rasterSize(vp8l), { width: 3, height: 2 });
  const vp8x = Buffer.alloc(30); vp8x.write("RIFF", 0, "latin1"); vp8x.write("WEBPVP8X", 8, "latin1");
  vp8x.writeUIntLE(3 - 1, 24, 3); vp8x.writeUIntLE(2 - 1, 27, 3);
  assert.deepEqual(rasterSize(vp8x), { width: 3, height: 2 });
  const png = Buffer.alloc(24); png.write("\x89PNG\r\n\x1a\n", 0, "latin1"); png.write("IHDR", 12, "latin1");
  png.writeUInt32BE(3, 16); png.writeUInt32BE(2, 20);
  assert.deepEqual(rasterSize(png), { width: 3, height: 2 });
  assert.equal(rasterSize(Buffer.alloc(0)), null);
  assert.equal(rasterSize(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 520"></svg>')), null);
});

test("the shipped galleries, English and Italian, are four to twelve real screenshots", () => {
  const en = shippedGallery("en");
  const it = shippedGallery("it");
  assert.deepEqual(galleryProblems(en), []);
  assert.deepEqual(galleryProblems(it), []);
  assert.deepEqual(crossPageProblems(en, it), []);
  for (const html of [en, it]) {
    const section = html.slice(html.indexOf('<section class="front-gallery"'));
    const tags = section.slice(0, section.indexOf("</section>")).match(/<img\b[^>]*>/g);
    assert.ok(tags.length >= 4 && tags.length <= 12, `${tags.length} slides`);
    assert.equal(tags.length, gallerySlides(html).length);
    for (const tag of tags) {
      const src = tag.match(/\ssrc="([^"]*)"/)[1];
      const bytes = readFileSync(new URL(`../..${src}`, import.meta.url));
      assert.ok(bytes.length <= 300 * 1024, `${src} is ${bytes.length} bytes, over 300 KB`);
      const size = rasterSize(bytes);
      assert.ok(size, `${src} is not a WebP or PNG image`);
      assert.ok(size.width <= 1600, `${src} is ${size.width} px wide, over 1600`);
      const w = Number(tag.match(/\swidth="(\d+)"/)?.[1]);
      const h = Number(tag.match(/\sheight="(\d+)"/)?.[1]);
      assert.deepEqual({ width: w, height: h }, size, `${src}: the markup says ${w}x${h}`);
    }
  }
});

test("attributes count however they are quoted", () => {
  const ok = ["a", "b", "c", "d"].map((f) =>
    `<figure><a href='/static/screenshots/${f}.webp'><img src='/static/screenshots/${f}.webp' loading='lazy' alt='x'></a><figcaption>A site</figcaption></figure>`).join("");
  const section = (inner) => `<section class="front-gallery"><div class='carousel' data-carousel><div data-carousel-track>${inner}</div></div></section>`;
  assert.deepEqual(galleryProblems(section(ok)), []);
  assert.deepEqual(galleryProblems(section(ok.replaceAll("'", ""))), []);
  // A fifth image, single quoted, is still counted and still a drawing.
  const fifth = galleryProblems(section(ok + "<img src='/static/art/shot-terminal.svg' loading=lazy>")).join("\n");
  assert.match(fifth, /has 5 image\(s\)/);
  assert.match(fifth, /shot-terminal\.svg is an SVG drawing/);
  assert.match(galleryProblems(section(ok + "<img alt='x'>")).join(), /image 5 has no src/);
});

test("srcset and <source> are refused, since either can swap the file shown", () => {
  const srcs = ["a", "b", "c", "d"].map((f) => `/static/screenshots/${f}.webp`);
  const html = gallery("en", srcs).replace('<img src="/static/screenshots/a.webp"', '<img srcset="https://example.com/x.svg 1x" src="/static/screenshots/a.webp"');
  assert.match(galleryProblems(html).join(), /a\.webp has a srcset/);
  const picture = gallery("en", srcs).replace("<figure>", '<figure><picture><source srcset="/static/art/x.svg">');
  assert.match(galleryProblems(picture).join(), /<source> element/);
});

test("a gallery image that loads eagerly fails", () => {
  const html = gallery("en").replace(' loading="lazy"', "");
  assert.match(galleryProblems(html).join(), /front-it\.webp does not load lazily/);
});

// A ninth slide is a config edit and nothing else: the shipped gallery, grown
// to nine slides in its markup alone, still passes every gallery rule. That
// the carousel then shows it is proven in a browser, in carousel.test.mjs.
test("the shipped gallery grown to nine slides in config alone passes", () => {
  for (const lang of ["en", "it"]) {
    const html = ninthSlideGallery(lang);
    assert.equal(gallerySlides(html).length, 9);
    assert.deepEqual(galleryProblems(html), [], lang);
  }
});

test("the shipped /why and /it/why open with the paragraphs Jeremy wrote", () => {
  assert.deepEqual(whyOpenerProblems(shippedWhy("en"), "en"), []);
  assert.deepEqual(whyOpenerProblems(shippedWhy("it"), "it"), []);
});

test("the old /why opener, a changed word or a missing paragraph fails", () => {
  const old = '<main><nav class="breadcrumb"><a href="/">Home</a></nav><article><h1>Why Trovato</h1><div class="prose">' +
    "<p>Trovato is a content management system written in Rust. It uses a content model inspired by Drupal. " +
    "Instead of creating a new database table for each new field, Trovato picks a different storage model.</p></div></article></main>";
  assert.match(whyOpenerProblems(old, "en").join(), /the first paragraph is "Trovato is a content management system written in Rust\./);
  const served = (text) => `<main><article><h1>Why</h1><div class="prose"><p>${text}</p><p>Next.</p></div></article></main>`;
  // Character for character: an apostrophe set typographically is not the
  // paragraph as given; one written as a reference still is.
  assert.deepEqual(whyOpenerProblems(served(WHY_OPENERS.en), "en"), []);
  assert.deepEqual(whyOpenerProblems(served(WHY_OPENERS.it.replaceAll("'", "&#39;")), "it"), []);
  assert.notDeepEqual(whyOpenerProblems(served(WHY_OPENERS.en.replaceAll("'", "\u2019")), "en"), []);
  assert.notDeepEqual(whyOpenerProblems(served(WHY_OPENERS.it.replaceAll("'", "&#8217;")), "it"), []);
  assert.notDeepEqual(whyOpenerProblems(served(WHY_OPENERS.en.replace("twenty", "thirty")), "en"), []);
  assert.notDeepEqual(whyOpenerProblems(served(WHY_OPENERS.en), "it"), []);
  assert.notDeepEqual(whyOpenerProblems("<main><h1>Why</h1></main>", "en"), []);
  assert.equal(firstParagraph("<main><p>One <a href='/x'>two</a> &amp; three</p></main>"), "One two & three");
});

test("plain text decodes references and drops tags", () => {
  assert.equal(plainText("<b>A</b>&#8217;s &amp; &lt;b&gt; &#x41;"), "A\u2019s & <b> A");
});

// The carousel reads only the strip's own <figure> children, so the gate
// counts slides there: an empty strip beside valid figures shows nothing.
test("slides outside the strip, or wrapped inside it, fail", () => {
  const s = (f) => `/static/screenshots/${f}.webp`;
  const figures = ["a", "b", "c", "d", "e", "f"].map((f) => slide(s(f))).join("");
  const empty = `<section class="front-gallery"><h2>x</h2><div class="carousel" data-carousel>` +
    `<div class="carousel__track" data-carousel-track tabindex="0"></div>${figures}</div></section>`;
  assert.match(galleryProblems(empty).join("\n"), /6 slide\(s\) sit outside the data-carousel-track strip/);
  const wrapped = carousel(`<div>${figures}</div>`);
  assert.notDeepEqual(galleryProblems(wrapped), []);
  const extra = carousel(figures + "<p>more</p>");
  assert.match(galleryProblems(extra).join(), /holds something other than <figure> slides/);
  assert.deepEqual(galleryProblems(carousel(figures)), []);
});

// Clicking the screenshot opens it: the first link wraps the image. A link
// to the file in the caption, with the image bare, opens nothing on click.
test("a slide whose image is not inside its first link fails", () => {
  const s = (f) => `/static/screenshots/${f}.webp`;
  const rest = [s("b"), s("c"), s("d")].map((src) => slide(src)).join("");
  const bare = `<figure><img src="${s("a")}" loading="lazy" alt="A site"><figcaption><a href="${s("a")}">A site, its home page</a></figcaption></figure>`;
  assert.match(galleryProblems(carousel(bare + rest)).join(), /slide 1 .* does not link its own image/);
  const first = `<figure><a href="/elsewhere">x</a><a href="${s("a")}"><img src="${s("a")}" loading="lazy" alt="A site"></a><figcaption>A site</figcaption></figure>`;
  assert.match(galleryProblems(carousel(first + rest)).join(), /slide 1 .* does not link its own image/);
});

// The template's script tag is what makes the strip a carousel.
test("a front page that does not load the carousel script, or loads it twice, fails", () => {
  const without = page().replace('<script src="/static/js/front-carousel.js" defer></script>', "");
  assert.match(frontPageProblems(without, "en").join(), /front-carousel\.js is loaded 0 time\(s\), expected 1/);
  const twice = page().replace("</body>", '<script src="/static/js/front-carousel.js"></script></body>');
  assert.match(frontPageProblems(twice, "en").join(), /loaded 2 time\(s\)/);
});

// The nine slide fixture holds whatever the config ships, four to twelve
// slides, ordinary names included: a ninth or twelfth real slide added to
// the config does not break the tests that use it.
test("the nine slide fixture works for any shipped count from four to twelve", () => {
  const s = (f) => `/static/screenshots/${f}.webp`;
  for (const n of [4, 6, 8, 9, 12]) {
    const shipped = carousel(Array.from({ length: n }, (_, i) => slide(s(`site-${i + 1}`))).join(""));
    const nine = ninthSlideGallery("en", shipped);
    assert.equal(slidesOf(nine).length, 9, `${n} shipped`);
    assert.deepEqual(galleryProblems(nine), [], `${n} shipped`);
    assert.equal(galleryImages(nine)[8], "/static/screenshots/added-9.webp", `${n} shipped`);
  }
});
