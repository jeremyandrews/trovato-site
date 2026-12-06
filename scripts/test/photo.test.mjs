import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PHOTO_ALT, photoElementProblems, photoResponseProblems, jpegWidth,
} from "../photo-check.mjs";

const origin = "http://127.0.0.1:3080";
const src = "/files/styles/w640/2026/12/abc_jeremy-andrews.jpg";

// The shipped original: a 768 by 1024 JPEG.
const original = readFileSync(new URL("../../config/files/jeremy-andrews.jpg", import.meta.url));

// The smallest JPEG this needs: SOI, one APP0 segment, then a baseline frame
// header declaring `width`.
function jpeg(width, marker = 0xc0) {
  return Uint8Array.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x04, 0x00, 0x00,
    0xff, marker, 0x00, 0x0b, 0x08, 0x03, 0x55, (width >> 8) & 0xff, width & 0xff, 0x01, 0x01, 0x11, 0x00,
    0xff, 0xd9,
  ]);
}

test("the photo as the page renders it passes", () => {
  const found = photoElementProblems("/about", [{ src, alt: PHOTO_ALT }], origin);
  assert.deepEqual(found.problems, []);
  assert.equal(found.url, origin + src);
});

test("a page with no photo, or two, fails", () => {
  assert.match(photoElementProblems("/about", [], origin).problems[0], /found 0/);
  assert.match(photoElementProblems("/about", [{ src, alt: PHOTO_ALT }, { src, alt: PHOTO_ALT }], origin).problems[0], /found 2/);
});

test("the wrong alt text fails", () => {
  assert.match(photoElementProblems("/about", [{ src, alt: "" }], origin).problems.join(), /alt/);
  assert.match(photoElementProblems("/about", [{ src, alt: null }], origin).problems.join(), /alt/);
});

test("a photo that is not the style address of a managed file fails", () => {
  for (const bad of [
    "/static/jeremy.jpg",
    "/files/2026/12/abc_jeremy-andrews.jpg",
    "/files/styles/thumbnail/2026/12/abc.jpg",
    "https://cdn.example/files/styles/w640/x.jpg",
    "data:image/jpeg;base64,AAAA",
  ]) {
    const found = photoElementProblems("/about", [{ src: bad, alt: PHOTO_ALT }], origin);
    assert.notDeepEqual(found.problems, [], bad);
    assert.equal(found.url, null, bad);
  }
});

test("the JPEG frame header gives the width", () => {
  assert.equal(jpegWidth(jpeg(640)), 640);
  assert.equal(jpegWidth(jpeg(640, 0xc2)), 640);
  assert.equal(jpegWidth(original), 768);
  assert.equal(jpegWidth(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])), null);
  assert.equal(jpegWidth(new Uint8Array()), null);
});

test("the styled image passes only as a 640 pixel JPEG served with 200", () => {
  const url = origin + src;
  assert.deepEqual(photoResponseProblems(url, 200, "image/jpeg", jpeg(640)), []);
  assert.match(photoResponseProblems(url, 404, "text/html", new Uint8Array()).join(), /answered 404/);
  assert.match(photoResponseProblems(url, 503, "text/html", new Uint8Array()).join(), /answered 503/);
  assert.match(photoResponseProblems(url, 200, "text/html", jpeg(640)).join(), /not image\/jpeg/);
  assert.match(photoResponseProblems(url, 200, "image/jpeg", new TextEncoder().encode("<html>")).join(), /not a JPEG/);
  // The unstyled original is 768 wide: a style that did nothing fails.
  assert.match(photoResponseProblems(url, 200, "image/jpeg", original).join(), /768 pixels wide/);
});
