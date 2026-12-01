import { test } from "node:test";
import assert from "node:assert/strict";
import {
  characterReferences,
  referenceProblem,
  teaserPagesNotReached,
  TEASER_PAGES,
} from "../entities.mjs";

test("decimal, hexadecimal and named references are all found", () => {
  assert.deepEqual(characterReferences("It&#8217;s here"), ["&#8217;"]);
  assert.deepEqual(characterReferences("It&#x2019;s and &#X2019;"), ["&#x2019;", "&#X2019;"]);
  assert.deepEqual(characterReferences("Tom &amp; Jerry&rsquo;s"), ["&amp;", "&rsquo;"]);
  assert.deepEqual(characterReferences("&ldquo;quoted&rdquo;"), ["&ldquo;", "&rdquo;"]);
});

test("real punctuation and a bare ampersand are not references", () => {
  assert.deepEqual(characterReferences("Trovato’s “fields” & rows"), []);
  assert.deepEqual(characterReferences("R&D, AT&T, a & b, &;, &#;, &#x;"), []);
  assert.deepEqual(characterReferences(""), []);
  assert.deepEqual(characterReferences(undefined), []);
});

test("a page's problem line names the path, the count and plain_text", () => {
  assert.equal(referenceProblem("/blog", "this site’s own code"), null);
  const line = referenceProblem("/blog", "site&#8217;s and it&#8217;s &amp;");
  assert.match(line, /\/blog  \(3: &#8217; &amp;; print stored HTML with plain_text/);
});

test("the checked pages are the listings in both languages and the front page", () => {
  assert.deepEqual(
    [...TEASER_PAGES].sort(),
    ["/", "/blog", "/blog/archive", "/it/blog", "/it/news", "/news"],
  );
});

test("only teaser pages the crawl did not reach are fetched on their own", () => {
  const seen = new Set(["/", "/blog", "/blog/archive", "/news", "/why"]);
  assert.deepEqual(teaserPagesNotReached(seen), ["/it/blog", "/it/news"]);
  assert.deepEqual(teaserPagesNotReached(new Set(TEASER_PAGES)), []);
});
