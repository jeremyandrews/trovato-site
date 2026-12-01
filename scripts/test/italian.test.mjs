// The rules behind `npm run italian`, and the snapshot it takes in a browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { LAUNCH } from "../pages.mjs";
import { englishIn, italianProblems, englishProblems, snapshotInPage, translatedTitles } from "../italian-check.mjs";

test("finds the English the templates print, as whole words", () => {
  assert.deepEqual(englishIn("Why Come iniziare Impara"), ["Why"]);
  assert.deepEqual(englishIn("Recent posts"), ["Recent posts", "posts"]);
  assert.deepEqual(englishIn("Trovato is dual licensed under MIT or Apache-2.0."), ["is", "or"]);
  assert.deepEqual(englishIn("Search this site"), ["Search", "this"]);
  assert.deepEqual(englishIn("12 min read"), ["min read"]);
  assert.deepEqual(englishIn("A content management system written in Rust."), ["A content management system"]);
});

test("passes the Italian the templates print, and names", () => {
  for (const text of [
    "Perché Come iniziare Impara Rust Blog Notizie Comunità Cerca Accedi",
    "Il nome Trovato viene dall’italiano. Questo sito gira su una versione pubblicata di Trovato, senza modifiche, e il repository del sito mostra come è costruito.",
    "Sito Fatto con Rust PostgreSQL axum Redis Wasmtime Tera Inter JetBrains Mono axe-core Playwright",
    "Trovato ha una doppia licenza, MIT o Apache-2.0. Il codice sorgente è su GitHub.",
    "Articoli recenti Blog · 2026-07-27 Notizie · 2026-09-18",
    "Home › Blog",
    "Tutti gli articoli · Archivio · RSS",
    "Accedete o create un account per commentare. Le regole sui commenti spiegano cosa succede dopo.",
    "Vai al contenuto principale",
    "Searching", // a longer word that only starts with a chrome string
  ]) {
    assert.deepEqual(englishIn(text), [], text);
  }
});

const good = {
  lang: "it",
  title: "Impara",
  regions: { header: "Perché Impara", footer: "Sito Fatto con" },
  wrongLanguage: [],
};

test("an Italian page in Italian passes", () => {
  assert.deepEqual(italianProblems(good, { path: "/it/learn", title: "Impara" }), []);
});

test("an Italian page fails on its lang, its title, a missing region, English, or a visible English string", () => {
  const bad = {
    lang: "en",
    title: "Learn",
    regions: { header: "Why Impara" },
    wrongLanguage: ["Recent posts"],
  };
  assert.deepEqual(italianProblems(bad, { path: "/it/", title: "trovato" }), [
    '<html lang="en">, expected "it"',
    '<title> is "Learn", expected "trovato"',
    "no footer on the page",
    "no recent posts on the page",
    'English in the header: "Why"',
    'an English string is showing: "Recent posts"',
  ]);
});

test("a translated post listed under its English title fails; an untranslated one passes", () => {
  const translated = new Map([["Twenty fields, one row", "Venti campi, una riga"]]);
  const front = { ...good, regions: { ...good.regions, "recent posts": "Articoli recenti" } };
  assert.deepEqual(
    italianProblems({ ...front, postLinks: ["Venti campi, una riga", "What a plugin may reach"] }, { path: "/it/", title: "Impara" }, translated),
    [],
  );
  assert.deepEqual(
    italianProblems({ ...front, postLinks: ["Twenty fields, one row"] }, { path: "/it/", title: "Impara" }, translated),
    ['"Recent posts" lists "Twenty fields, one row", which is translated as "Venti campi, una riga"'],
  );
});

test("translated titles come from blog and news items only", () => {
  const items = new Map([
    ["a", "id: 'a'\ntype: blog\ntitle: Twenty fields, one row\n"],
    ["b", "id: 'b'\ntype: page\ntitle: Why Trovato\n"],
    ["c", "id: 'c'\ntype: news\ntitle: 'Quoted: title'\n"],
  ]);
  const titles = translatedTitles(
    { a: { it: { title: "Venti campi, una riga" } }, b: { it: { title: "Perché Trovato" } }, c: { it: { title: "Titolo" } } },
    items,
  );
  assert.deepEqual([...titles], [["Twenty fields, one row", "Venti campi, una riga"], ["Quoted: title", "Titolo"]]);
});

test("a null title is not checked: an untranslated post keeps its own", () => {
  const post = { ...good, title: "What a plugin may reach" };
  assert.deepEqual(italianProblems(post, { path: "/it/blog/x", title: null }), []);
});

test("an English page fails on its lang, its title or a visible Italian string", () => {
  assert.deepEqual(
    englishProblems({ lang: "en", title: "Learn", regions: {}, wrongLanguage: [] }, { title: "Learn" }),
    [],
  );
  assert.deepEqual(
    englishProblems({ lang: "it", title: "Impara", regions: {}, wrongLanguage: ["Impara"] }, { title: "Learn" }),
    ['<html lang="it">, expected "en"', '<title> is "Impara", expected "Learn"', 'an Italian string is showing: "Impara"'],
  );
});

test("the snapshot reads what is shown, in the page's language, and skips content", { timeout: 120_000 }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><html lang="it"><head><title>Impara</title><style>
      html:not(:lang(it)) .l10n[lang="it"], html:lang(it) .l10n[lang="en"] { display: none; }
      .gone { display: none; }
    </style></head><body>
      <header><nav aria-label="Principale"><a>Perché</a><span class="gone">Why</span></nav>
        <input placeholder="Cerca"></header>
      <section class="comments"><h2>Commenti</h2><span class="comment__author">Someone</span>
        <div class="comment__body">This is the reader's own English.</div></section>
      <nav class="breadcrumb"><a>Home</a> <span aria-current="page">What a plugin may reach</span></nav>
      <section class="front-listing"><h2><span class="l10n" lang="en">Recent posts</span><span class="l10n" lang="it">Articoli recenti</span></h2>
        <a class="front-listing__link">This site runs on a released Trovato</a></section>
      <footer><p>Sito</p><a lang="en">This site is also available in English</a></footer>
    </body></html>`);
    const snap = await page.evaluate(snapshotInPage);
    assert.equal(snap.lang, "it");
    assert.equal(snap.title, "Impara");
    assert.equal(snap.regions.header, "Perché Principale Cerca");
    assert.equal(snap.regions.comments, "Commenti");
    assert.deepEqual(snap.postLinks, ["This site runs on a released Trovato"]);
    assert.equal(snap.regions.breadcrumb, "Home");
    assert.equal(snap.regions["recent posts"], "Articoli recenti");
    assert.equal(snap.regions.footer, "Sito");
    assert.deepEqual(snap.wrongLanguage, []);

    // Without the stylesheet both languages show, and the English one is named.
    await page.evaluate(() => document.querySelector("style").remove());
    const bare = await page.evaluate(snapshotInPage);
    assert.deepEqual(bare.wrongLanguage, ["Recent posts"]);

    // An English placeholder alone is English in the header.
    await page.evaluate(() => document.querySelector("input").setAttribute("placeholder", "Search"));
    const english = await page.evaluate(snapshotInPage);
    // (The stylesheet is gone by now, so the hidden "Why" shows as well.)
    assert.ok(englishIn(english.regions.header).includes("Search"), english.regions.header);
    assert.ok(!englishIn(english.regions.header.replace("Search", "Cerca")).includes("Search"));
  } finally {
    await browser.close();
  }
});
