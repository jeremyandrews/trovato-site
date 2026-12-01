import { test } from "node:test";
import assert from "node:assert/strict";
import { characterReferences, TEASER_PAGES } from "../entities.mjs";

test("decimal, hexadecimal and named references are all found", () => {
  assert.deepEqual(characterReferences("It&#8217;s here"), ["&#8217;"]);
  assert.deepEqual(characterReferences("It&#x2019;s and &#X2019;"), ["&#x2019;", "&#X2019;"]);
  assert.deepEqual(characterReferences("Tom &amp; Jerry&rsquo;s"), ["&amp;", "&rsquo;"]);
  assert.deepEqual(characterReferences("&ldquo;quoted&rdquo;"), ["&ldquo;", "&rdquo;"]);
});

test("the teaser bug's own output is caught", () => {
  // What a reader saw on /blog before C23: the body's `&#8217;`, printed as text.
  const teaser = "Trovato&#8217;s item model stores twenty fields in one row.";
  assert.deepEqual(characterReferences(teaser), ["&#8217;"]);
});

test("real punctuation and a bare ampersand are not references", () => {
  assert.deepEqual(characterReferences("Trovato’s “fields” & rows"), []);
  assert.deepEqual(characterReferences("R&D, AT&T, a & b, &;, &#;, &#x;"), []);
  assert.deepEqual(characterReferences(""), []);
  assert.deepEqual(characterReferences(undefined), []);
});

test("the checked pages are the listings in both languages and the front page", () => {
  assert.deepEqual(
    [...TEASER_PAGES].sort(),
    ["/", "/blog", "/blog/archive", "/it/blog", "/it/news", "/news"],
  );
});
