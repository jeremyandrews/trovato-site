import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { frontPageProblems, galleryImages, galleryProblems, crossPageProblems } from "../front-check.mjs";

const LEDE = "A content management system written in Rust.";
const card = '<a class="feature-card" href="/x"><h2>t</h2></a>';

// A gallery as the site means it to be: four distinct screenshots, the first
// one the front page in the other language.
function gallery(lang = "en", srcs) {
  srcs ??= [lang === "en" ? "front-it.webp" : "front-en.webp", "terminal.webp", "admin-content.webp", "gather-builder.webp"]
    .map((f) => `/static/screenshots/${f}`);
  const figures = srcs.map((src) => `<figure><a href="${src}"><img src="${src}" width="1600" height="1100" loading="lazy" alt="x"></a></figure>`);
  return `<section class="front-gallery"><h2>What it looks like</h2><div class="front-gallery__grid">${figures.join("")}</div></section>`;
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
</main></body></html>`;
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

test("three, five or a repeated image fail", () => {
  const s = (f) => `/static/screenshots/${f}.webp`;
  assert.match(galleryProblems(gallery("en", [s("a"), s("b"), s("c")])).join(), /has 3 image\(s\), expected 4/);
  assert.match(galleryProblems(gallery("en", [s("a"), s("b"), s("c"), s("d"), s("e")])).join(), /has 5 image\(s\), expected 4/);
  assert.match(galleryProblems(gallery("en", [s("a"), s("b"), s("c"), s("a")])).join(), /a\.webp appears more than once/);
  assert.match(frontPageProblems(page("", "en", '<section class="front-gallery"></section>'), "en").join(), /has 0 image/);
});

test("image 1 must differ between / and /it/", () => {
  assert.deepEqual(crossPageProblems(page("", "en"), page("", "it")), []);
  const same = gallery("it", ["front-it", "terminal", "admin-content", "gather-builder"].map((f) => `/static/screenshots/${f}.webp`));
  assert.match(crossPageProblems(page("", "en"), page("", "it", same)).join(), /front-it\.webp on both/);
});

// The gallery this repository ships, read from its own config: the English
// front page item and the Italian overlay. Both pass, the files exist, and
// each is within the 300 KB budget.
function shippedGallery(lang) {
  const root = new URL("../../config/", import.meta.url);
  if (lang === "en") return readFileSync(new URL("item.0193b000-0000-7000-8000-000000000001.yml", root), "utf8");
  // The variable's value is a JSON object written after `value:`; read it as
  // JSON, so the test does not depend on how the file is laid out.
  const text = readFileSync(new URL("variable.plugin.trovato_site.site_translations.yml", root), "utf8");
  const json = text.slice(text.indexOf("{", text.search(/^value:/m)));
  return JSON.parse(json)["0193b000-0000-7000-8000-000000000001"].it.fields.proof;
}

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

test("the shipped galleries, English and Italian, are four real screenshots", () => {
  const en = shippedGallery("en");
  const it = shippedGallery("it");
  assert.deepEqual(galleryProblems(en), []);
  assert.deepEqual(galleryProblems(it), []);
  assert.deepEqual(crossPageProblems(en, it), []);
  for (const html of [en, it]) {
    const section = html.slice(html.indexOf('<section class="front-gallery"'));
    const tags = section.slice(0, section.indexOf("</section>")).match(/<img\b[^>]*>/g);
    assert.equal(tags.length, 4);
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
  const ok = ["a", "b", "c", "d"].map((f) => `<figure><img src='/static/screenshots/${f}.webp' loading='lazy' alt='x'></figure>`).join("");
  const section = (inner) => `<section class="front-gallery">${inner}</section>`;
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
