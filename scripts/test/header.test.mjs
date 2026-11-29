import { test } from "node:test";
import assert from "node:assert/strict";
import { stickyProblems, isRateLimitMessage } from "../header-check.mjs";

const stuck = { top: 0, bottom: 139, height: 139, scrollY: 1500, maxScroll: 9000, viewportHeight: 900, hit: true, opaque: true, visible: true };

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

test("a page that must scroll 1500px fails when it stops short", () => {
  assert.match(stickyProblems({ ...stuck, scrollY: 120, maxScroll: 120 }, { sticky: true })[0], /scrolled to 120px, not 1500px/);
  assert.match(stickyProblems({ ...stuck, scrollY: 0 }, { sticky: true })[0], /not 1500px/);
});

test("a short page passes only when scrolled to its end, and at least 100px", () => {
  assert.deepEqual(stickyProblems({ ...stuck, scrollY: 383, maxScroll: 383 }, { sticky: true, full: false }), []);
  assert.match(stickyProblems({ ...stuck, scrollY: 200, maxScroll: 383 }, { sticky: true, full: false })[0], /too short to tell/);
  assert.match(stickyProblems({ ...stuck, scrollY: 60, maxScroll: 60 }, { sticky: true, full: false })[0], /too short to tell/);
});

test("a rate limited request's console message is not a page error", () => {
  assert.ok(isRateLimitMessage("Failed to load resource: the server responded with a status of 429 (Too Many Requests)"));
  assert.ok(!isRateLimitMessage("Failed to load resource: the server responded with a status of 404 (Not Found)"));
  assert.ok(!isRateLimitMessage("TypeError: x is undefined"));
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
