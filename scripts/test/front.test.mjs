import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { frontPageProblems, galleryImages, galleryProblems, crossPageProblems } from "../front-check.mjs";

const LEDE = "A content management system written in Rust.";
const card = '<a class="feature-card" href="/x"><h2>t</h2></a>';

// A gallery as the site means it to be: four distinct screenshots, the first
// one the front page in the other language.
function gallery(lang = "en", srcs) {
  srcs ??= [lang === "en" ? "front-it.webp" : "front-en.webp", "terminal.webp", "admin-content.webp", "gather-builder.webp"]
    .map((f) => `/static/screenshots/${f}`);
  const figures = srcs.map((src) => `<figure><a href="${src}"><img src="${src}" width="1600" height="1100" alt="x"></a></figure>`);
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
  const text = readFileSync(new URL("variable.plugin.trovato_site.site_translations.yml", root), "utf8");
  const at = text.indexOf('"0193b000-0000-7000-8000-000000000001"');
  const line = text.slice(at).split("\n").find((l) => l.trim().startsWith('"proof":'));
  return JSON.parse(line.trim().replace(/^"proof":\s*/, "").replace(/,$/, ""));
}

test("the shipped galleries, English and Italian, are four real screenshots", () => {
  const en = shippedGallery("en");
  const it = shippedGallery("it");
  assert.deepEqual(galleryProblems(en), []);
  assert.deepEqual(galleryProblems(it), []);
  assert.deepEqual(crossPageProblems(en, it), []);
  for (const src of new Set([...galleryImages(en), ...galleryImages(it)])) {
    const size = statSync(new URL(`../..${src}`, import.meta.url)).size;
    assert.ok(size <= 300 * 1024, `${src} is ${size} bytes, over 300 KB`);
  }
});
