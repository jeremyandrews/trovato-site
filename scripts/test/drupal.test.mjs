import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sitemapPaths, isSitemapIndex, readSitemaps, aliasSources, sitemapInventoryProblems, docsPaths, italian, addresses, drupalProblems, statusProblem, requestVerdict, redirectTarget,
} from "../drupal-check.mjs";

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

test("a sitemap index is told from a list of pages", () => {
  const index = `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <sitemap><loc>https://trovato.rs/sitemap-items-1.xml</loc></sitemap>
    <sitemap><loc>https://trovato.rs/sitemap-pages.xml</loc></sitemap>
  </sitemapindex>`;
  assert.equal(isSitemapIndex(index), true);
  assert.deepEqual(sitemapPaths(index), ["/sitemap-items-1.xml", "/sitemap-pages.xml"]);
  assert.equal(isSitemapIndex(`<?xml version="1.0"?><urlset><url><loc>https://trovato.rs/</loc></url></urlset>`), false);
  assert.equal(isSitemapIndex(""), false);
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

test("the Jeremy Andrews page may name it, at each of its addresses", () => {
  const text = "Early on I moved it to Drupal and started contributing.";
  for (const path of ["/about", "/it/about", "/about/", "/authors/jeremy-andrews", "/it/authors/jeremy-andrews"]) {
    assert.deepEqual(drupalProblems(path, "Jeremy Andrews | Trovato", text), [], path);
  }
});

test("a page that looks like the Jeremy Andrews page but is not, is not allowed", () => {
  const text = "Early on I moved it to Drupal.";
  for (const path of ["/about-us", "/aboutx", "/blog/about", "/it/about/more", "/authors", "/authors/jeremy", "/authors/jeremy-andrews-2", "/it/authors/someone-else"]) {
    assert.equal(drupalProblems(path, "", text).length, 1, path);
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

test("only documents on the site's own origin are fetched", () => {
  const origin = "http://127.0.0.1:3080";
  assert.equal(requestVerdict("http://127.0.0.1:3080/why", "document", origin), "continue");
  assert.equal(requestVerdict("http://127.0.0.1:3080/static/css/site.css", "stylesheet", origin), "skip");
  // A redirect hop, a frame or a navigation that leaves the origin.
  assert.equal(requestVerdict("https://www.drupal.org/", "document", origin), "off-origin");
  assert.equal(requestVerdict("http://127.0.0.1:3081/why", "document", origin), "off-origin");
  assert.equal(requestVerdict("https://fonts.example/x.woff2", "font", origin), "off-origin");
  assert.equal(requestVerdict("not a url", "document", origin), "off-origin");
});

test("a redirect is resolved to the absolute URL of its next hop", () => {
  const from = "http://127.0.0.1:3080/it";
  assert.equal(redirectTarget(301, "/it/", from), "http://127.0.0.1:3080/it/");
  assert.equal(redirectTarget(302, "https://www.drupal.org/", from), "https://www.drupal.org/");
  assert.equal(redirectTarget(200, "/x", from), null);
  assert.equal(redirectTarget(304, undefined, from), null);
  // And that hop is then held to the origin like any other request.
  assert.equal(requestVerdict(redirectTarget(302, "https://www.drupal.org/", from), "document", "http://127.0.0.1:3080"), "off-origin");
});

test("the sitemap reader reads each sitemap once, even from an index that names itself", async () => {
  const index = `<sitemapindex>
    <sitemap><loc>https://trovato.rs/sitemap.xml</loc></sitemap>
    <sitemap><loc>https://trovato.rs/sitemap-pages.xml</loc></sitemap>
    <sitemap><loc>https://trovato.rs/sitemap-pages.xml</loc></sitemap>
  </sitemapindex>`;
  const pages = `<urlset><url><loc>https://trovato.rs/</loc></url><url><loc>https://trovato.rs/why</loc></url></urlset>`;
  const fetched = [];
  const fetchText = async (path) => {
    fetched.push(path);
    return { status: 200, text: path === "/sitemap.xml" ? index : pages };
  };
  const { locs, problems } = await readSitemaps(fetchText);
  assert.deepEqual(fetched, ["/sitemap.xml", "/sitemap-pages.xml"]);
  assert.deepEqual(locs, ["https://trovato.rs/", "https://trovato.rs/why"]);
  assert.deepEqual(problems, []);
});

test("the sitemap reader reports a child that is not absolute and one that fails", async () => {
  const index = `<sitemapindex><sitemap><loc>/sitemap-items-1.xml</loc></sitemap>
    <sitemap><loc>https://trovato.rs/sitemap-pages.xml</loc></sitemap></sitemapindex>`;
  const fetchText = async (path) =>
    path === "/sitemap.xml" ? { status: 200, text: index } : { status: 500, text: "" };
  const { problems } = await readSitemaps(fetchText);
  assert.equal(problems.length, 2, problems.join("\n"));
  assert.match(problems[0], /not an absolute URL: \/sitemap-items-1\.xml/);
  assert.match(problems[1], /\/sitemap-pages\.xml answered 500/);
});

test("the sitemap inventory wants every aliased page, absolute, once, and the front page", () => {
  const sources = aliasSources([
    "source: /item/a\nalias: /about\nlanguage: en\n",
    "source: /item/a\nalias: /authors/jeremy-andrews\nlanguage: en\n",
    "source: /gather/site.news_listing\nalias: /news\nlanguage: en\n",
    "source: /item/b\nalias: /why\nlanguage: en\n",
    "source: /item/b\nalias: /why\nlanguage: it\n",
  ]);
  assert.deepEqual([...sources.keys()], ["/item/a", "/gather/site.news_listing", "/item/b"]);
  const good = ["https://trovato.rs/", "https://trovato.rs/about", "https://trovato.rs/news", "https://trovato.rs/why"];
  assert.deepEqual(sitemapInventoryProblems(good, sources), []);

  const bad = sitemapInventoryProblems(
    ["https://trovato.rs/about", "https://trovato.rs/about", "/news", "https://trovato.rs/news"],
    sources,
  );
  assert.ok(bad.some((p) => /lists \/about 2 times/.test(p)), bad.join("\n"));
  assert.ok(bad.some((p) => /not an absolute URL: \/news/.test(p)), bad.join("\n"));
  assert.ok(bad.some((p) => /does not list \/$/.test(p)), bad.join("\n"));
  assert.ok(bad.some((p) => /no address of \/item\/b/.test(p)), bad.join("\n"));

  const twoRoots = sitemapInventoryProblems([...good, "https://trovato.rs/"], sources);
  assert.deepEqual(twoRoots, ["sitemap lists / 2 times"]);
});
