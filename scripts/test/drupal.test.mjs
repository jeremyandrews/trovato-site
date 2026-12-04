import { test } from "node:test";
import assert from "node:assert/strict";
import { sitemapPaths, docsPaths, italian, addresses, drupalProblems, statusProblem } from "../drupal-check.mjs";

test("sitemap paths keep the path and drop the configured host", () => {
  const xml = `<?xml version="1.0"?><urlset>
    <url><loc>https://trovato.rs/</loc></url>
    <url><loc>https://trovato.rs/why</loc></url>
    <url><loc> https://trovato.rs/blog?page=2&amp;x=1 </loc></url>
    <url><loc>https://trovato.rs/why</loc></url>
  </urlset>`;
  assert.deepEqual(sitemapPaths(xml), ["/", "/why", "/blog?page=2&x=1"]);
  assert.deepEqual(sitemapPaths(""), []);
});

test("docs paths come from the aliases under /learn", () => {
  const files = [
    "alias: /learn/readme\nlanguage: en\n",
    "alias: '/learn/install'\n",
    "alias: /why\n",
    "source: /item/x\n",
    "alias: /learn/readme\n",
  ];
  assert.deepEqual(docsPaths(files), ["/learn/install", "/learn/readme"]);
});

test("every address in both languages, once", () => {
  assert.equal(italian("/"), "/it/");
  assert.equal(italian("/learn"), "/it/learn");
  assert.equal(italian("/it/why"), "/it/why");
  assert.deepEqual(addresses(["/", "/why", "/it/why", "/learn"]), ["/", "/it/", "/why", "/it/why", "/learn", "/it/learn"]);
});

test("/why and /it/why may name it", () => {
  for (const path of ["/why", "/it/why", "/why/"]) {
    assert.deepEqual(drupalProblems(path, "Why Trovato, not Drupal", "Inspired by Drupal."), []);
  }
});

test("any other page fails on the word in its text, in any case", () => {
  const found = drupalProblems("/learn/design-query-engine", "Gather", "In Drupal 6, Gather is a plugin. DRUPAL again.");
  assert.equal(found.length, 2);
  assert.match(found[0], /^\/learn\/design-query-engine  text: ".*In Drupal 6, Gather/);
  assert.match(found[1], /DRUPAL again/);
});

test("any other page fails on the word in its title", () => {
  const found = drupalProblems("/learn/design-terminology", "Terminology: the Drupal words | Trovato", "Nothing here.");
  assert.deepEqual(found, ['/learn/design-terminology  <title>: "Terminology: the Drupal words | Trovato"']);
});

test("a page that looks like /why but is not, is not allowed", () => {
  assert.equal(drupalProblems("/whyx", "", "drupal").length, 1);
  assert.equal(drupalProblems("/it/why-not", "", "drupal").length, 1);
  assert.equal(drupalProblems("/blog/why", "", "drupal").length, 1);
});

test("a clean page has no problems", () => {
  assert.deepEqual(drupalProblems("/blog/twenty-fields-one-row", "Twenty fields, one row", "One row per item."), []);
});

test("a page that does not serve is a problem", () => {
  assert.equal(statusProblem("/x", 200), null);
  assert.equal(statusProblem("/x", 301), null);
  assert.equal(statusProblem("/x", 404), "404  /x");
  assert.equal(statusProblem("/x", 0), "0  /x");
});
