import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalPath, docsPageProblems, itemLinks, searchResultLinks, searchResultProblems } from "../links-check.mjs";

const ID = "0193b000-0001-7000-8000-000000000003";

test("item links are found once each, and pretty paths are not item links", () => {
  const html =
    `<a href="/item/${ID}">a</a><a href="/item/${ID}">again</a>` +
    '<a href="/news/a-post">b</a><a href="/item/not-a-uuid">c</a>';
  assert.deepEqual(itemLinks(html), [`/item/${ID}`]);
});

test("an item link with entity encoded slashes is still an item link", () => {
  const html = `<a class="x" href="&#x2F;item&#x2F;${ID}">a</a><a href='&#47;item&#47;${ID}'>b</a>`;
  assert.deepEqual(itemLinks(html), [`/item/${ID}`]);
});

test("the canonical path is read whatever order the attributes are in", () => {
  assert.equal(canonicalPath('<link href="https://trovato.rs/news/a-post" rel="canonical">'), "/news/a-post");
  assert.equal(canonicalPath('<link rel="stylesheet" href="/s.css"><link rel="canonical" href="/b">'), "/b");
});

test("the canonical path is read from the canonical link", () => {
  const html = '<link rel="canonical" href="https://trovato.rs/news/a-post">';
  assert.equal(canonicalPath(html), "/news/a-post");
  assert.equal(canonicalPath("<head></head>"), null);
});

// A documentation page as the site means it to be.
function page({ crumb = '<a href="/learn">Learn</a>', body = "<h2>Step 1</h2>" } = {}) {
  return `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a>${crumb}` +
    `<span aria-current="page">Part 1</span></nav>` +
    `<article><h1 class="item__title">Part 1</h1><div class="docs__body">${body}</div></article>`;
}

test("a correct documentation page has no problems", () => {
  assert.deepEqual(docsPageProblems(page()), []);
});

test("a plain text Learn crumb fails", () => {
  assert.match(docsPageProblems(page({ crumb: "<span>Learn</span>" })).join("\n"), /not a link/);
});

test("a crumb linking somewhere else fails", () => {
  assert.notDeepEqual(docsPageProblems(page({ crumb: '<a href="">Learn</a>' })), []);
});

test("the markdown's own title as a second h1 fails", () => {
  const problems = docsPageProblems(page({ body: '<h1 id="part-1">Part 1</h1>' }));
  assert.match(problems.join("\n"), /2 <h1> elements/);
});

test("an escaped h1 in a code sample is not an h1", () => {
  assert.deepEqual(docsPageProblems(page({ body: "<code>&lt;h1&gt;</code>" })), []);
});

// Server rendered search results.
function results(...hrefs) {
  return hrefs.map((h) => `<li class="teaser"><h2 class="teaser__title"><a href="${h}">t</a></h2></li>`).join("");
}

test("search results that link their aliases pass, in each language", () => {
  assert.deepEqual(searchResultProblems(results("/blog/a-post", "/learn/part-8"), "en"), []);
  assert.deepEqual(searchResultProblems(results("/it/blog/a-post", "&#x2F;it&#x2F;learn&#x2F;part-8"), "it"), []);
});

test("a search result linking its uuid fails", () => {
  assert.match(searchResultProblems(results(`/item/${ID}`), "en").join("\n"), /not its alias/);
  assert.match(searchResultProblems(results(`&#x2F;item&#x2F;${ID}`), "en").join("\n"), /not its alias/);
  assert.match(searchResultProblems(results(`/it/item/${ID}`), "it").join("\n"), /not its alias/);
});

test("an Italian result outside /it/, or an English one inside it, fails", () => {
  assert.match(searchResultProblems(results("/blog/a-post"), "it").join("\n"), /outside \/it\//);
  assert.match(searchResultProblems(results("/it/blog/a-post"), "en").join("\n"), /the Italian/);
});

test("a search with no results fails rather than passing empty", () => {
  assert.deepEqual(searchResultProblems("<p>Nothing matched.</p>", "en"), ["no search results"]);
});

test("only result titles are read, not other links on the page", () => {
  const html = `<a href="/item/${ID}">x</a>` + results("/blog/a-post");
  assert.deepEqual(searchResultLinks(html), ["/blog/a-post"]);
});
