import { test } from "node:test";
import assert from "node:assert/strict";
import { stickyProblems } from "../header-check.mjs";

const stuck = { top: 0, bottom: 139, height: 139, scrollY: 1500, viewportHeight: 900, hit: true, opaque: true, visible: true };

test("a header stuck at the top, drawn on top and solid, has no problems", () => {
  assert.deepEqual(stickyProblems(stuck, { sticky: true }), []);
});

test("a header that scrolled away is a problem where it should stick", () => {
  const gone = { ...stuck, top: -1500, bottom: -1361, hit: false };
  const problems = stickyProblems(gone, { sticky: true });
  assert.match(problems[0], /top is at -1500px/);
  assert.ok(problems.includes("something is drawn over the header"));
});

test("a covered or see through header is a problem", () => {
  assert.deepEqual(stickyProblems({ ...stuck, hit: false }, { sticky: true }), ["something is drawn over the header"]);
  assert.deepEqual(stickyProblems({ ...stuck, opaque: false }, { sticky: true }), ["the header's background is see through"]);
});

test("a page that did not scroll proves nothing", () => {
  assert.match(stickyProblems({ ...stuck, scrollY: 0 }, { sticky: true })[0], /too short to tell/);
});

test("on a phone the header may scroll away, but not stay and take a quarter of the screen", () => {
  const phoneGone = { ...stuck, top: -1500, bottom: -1261, height: 239, viewportHeight: 844, hit: false };
  assert.deepEqual(stickyProblems(phoneGone, { sticky: false }), []);
  const phoneStuck = { ...stuck, bottom: 239, height: 239, viewportHeight: 844 };
  assert.match(stickyProblems(phoneStuck, { sticky: false })[0], /takes 28% of the window/);
  const small = { ...stuck, bottom: 80, height: 80, viewportHeight: 844 };
  assert.deepEqual(stickyProblems(small, { sticky: false }), []);
});

test("no header at all is a problem", () => {
  assert.deepEqual(stickyProblems(null, { sticky: true }), ["no `body > header` on the page"]);
});
