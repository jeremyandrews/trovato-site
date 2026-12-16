import { test } from "node:test";
import assert from "node:assert/strict";
import { rawAddresses, docsSlugs, rawRedirectProblem } from "../raw-redirect-check.mjs";

const ORIGIN = "https://trovato.rs";

test("each docs page's old raw address goes to its static file", () => {
  assert.deepEqual(rawAddresses("install"), { from: "/learn/raw/install", to: "/static/docs/raw/install.md" });
  assert.deepEqual(docsSlugs(["/learn/install", "/learn/tutorial-01-hello-trovato", "/learn", "/news"]), [
    "install",
    "tutorial-01-hello-trovato",
  ]);
});

test("a permanent redirect to the static file passes, as a path or on the origin", () => {
  assert.equal(rawRedirectProblem("install", 301, "/static/docs/raw/install.md", ORIGIN), null);
  assert.equal(rawRedirectProblem("install", 301, "https://trovato.rs/static/docs/raw/install.md", ORIGIN), null);
});

test("a missing, temporary, misdirected or off origin redirect fails", () => {
  assert.match(rawRedirectProblem("install", 404, undefined, ORIGIN), /answered 404/);
  assert.match(rawRedirectProblem("install", 302, "/static/docs/raw/install.md", ORIGIN), /answered 302/);
  assert.match(rawRedirectProblem("install", 301, "/static/docs/raw/readme.md", ORIGIN), /not \/static\/docs\/raw\/install\.md/);
  assert.match(rawRedirectProblem("install", 301, "https://example.com/static/docs/raw/install.md", ORIGIN), /not \/static/);
  assert.match(rawRedirectProblem("install", 301, "/static/docs/raw/install.md?x=1", ORIGIN), /not \/static/);
});
