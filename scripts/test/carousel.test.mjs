// The front page carousel, in a real browser, against the site's own CSS and
// script and the gallery its config ships. No site needed: the page is served
// from these files by request interception.
//
// The point of the first test is C36's promise: a slide added to the config,
// and nowhere else, is a slide in the carousel. The config here is the
// shipped one grown to nine slides by copying its last `<figure>`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { LAUNCH } from "../pages.mjs";
import { ninthSlideGallery, shippedGallery } from "./shipped-config.mjs";

const repo = new URL("../../", import.meta.url);
const file = (path) => readFileSync(new URL(path, repo));
const ORIGIN = "http://carousel.test";

function section(html) {
  const start = html.indexOf('<section class="front-gallery"');
  return html.slice(start, html.indexOf("</section>", start) + "</section>".length);
}

function pageHtml(lang, gallery) {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/static/css/tokens.css"><link rel="stylesheet" href="/static/css/site.css">
</head><body><main class="main"><div class="container">${section(gallery)}</div></main>
<script src="/static/js/front-carousel.js" defer></script></body></html>`;
}

async function open(browser, { lang = "en", gallery = ninthSlideGallery(lang), width = 1440, javaScriptEnabled = true, reducedMotion = "reduce" } = {}) {
  const context = await browser.newContext({
    viewport: { width, height: 900 }, reducedMotion, javaScriptEnabled,
  });
  const page = await context.newPage();
  const sample = file("static/screenshots/front-en.webp");
  await page.route(`${ORIGIN}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: pageHtml(lang, gallery) });
    if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: file(path.slice(1)) });
    if (path.endsWith(".js")) return route.fulfill({ contentType: "text/javascript", body: file(path.slice(1)) });
    // Every slide image, including the ones the test added, is a real WebP.
    if (path.startsWith("/static/screenshots/")) return route.fulfill({ contentType: "image/webp", body: sample });
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${ORIGIN}/`);
  return { context, page };
}

const counter = (page) => page.locator(".carousel__counter").textContent();

/** The index of the slide whose left edge sits at the strip's left edge, or -1. */
const inView = (page) => page.evaluate(() => {
  const track = document.querySelector("[data-carousel-track]");
  const left = track.getBoundingClientRect().left;
  return [...track.querySelectorAll("figure")].findIndex((f) => Math.abs(f.getBoundingClientRect().left - left) < 2);
});

test("a ninth slide added to config alone is a slide in the carousel", { timeout: 120_000 }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    for (const lang of ["en", "it"]) {
      const { context, page } = await open(browser, { lang });
      assert.equal(await page.locator("[data-carousel-track] > figure").count(), 9);
      assert.equal(await page.locator(".carousel__dot").count(), 9, lang);
      const of = lang === "it" ? "di" : "of";
      assert.equal(await counter(page), `1 ${of} 9`);
      assert.equal(await page.locator(".carousel__prev").getAttribute("aria-disabled"), "true");
      for (let i = 2; i <= 9; i++) {
        await page.locator(".carousel__next").click();
        await page.waitForFunction((want) => document.querySelector(".carousel__counter").textContent === want, `${i} ${of} 9`);
      }
      assert.equal(await inView(page), 8, "the ninth slide is the one showing");
      assert.equal(await page.locator(".carousel__next").getAttribute("aria-disabled"), "true");
      assert.equal(await page.locator(".carousel__dot").nth(8).getAttribute("aria-current"), "true");
      // The ninth slide is the added one, linked to its own file.
      const ninth = page.locator("[data-carousel-track] > figure").nth(8);
      assert.equal(await ninth.locator("a").getAttribute("href"), "/static/screenshots/added-9.webp");
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test("the buttons, the dots and the arrow keys move it; the slide fills the strip", { timeout: 120_000 }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    for (const width of [1440, 390]) {
      const { context, page } = await open(browser, { width });
      const sizes = await page.evaluate(() => {
        const track = document.querySelector("[data-carousel-track]");
        const figure = track.querySelector("figure");
        return { track: track.clientWidth, figure: figure.getBoundingClientRect().width, doc: document.documentElement.scrollWidth };
      });
      assert.ok(Math.abs(sizes.track - sizes.figure) < 1, `${width}: a slide is ${sizes.figure}px in a ${sizes.track}px strip`);
      assert.ok(sizes.doc <= width, `${width}: the document scrolls sideways (${sizes.doc}px)`);
      await page.locator("[data-carousel-track]").focus();
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "2 of 9");
      assert.equal(await inView(page), 1);
      await page.keyboard.press("End");
      await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "9 of 9");
      await page.keyboard.press("ArrowLeft");
      await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "8 of 9");
      await page.keyboard.press("Home");
      await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "1 of 9");
      assert.equal(await inView(page), 0);
      if (width === 1440) {
        await page.locator(".carousel__dot").nth(4).click();
        await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "5 of 9");
        assert.equal(await inView(page), 4);
      }
      // Scrolling the strip itself, as a swipe does, moves the counter too.
      await page.evaluate(() => {
        const track = document.querySelector("[data-carousel-track]");
        const figures = track.querySelectorAll("figure");
        track.scrollLeft = figures[6].offsetLeft - figures[0].offsetLeft;
      });
      await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "7 of 9");
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

// Round 1 of the C36 critic loop found the counter, which is read aloud,
// counting through every slide a smooth jump passed. It names only where the
// strip is going; reduced motion jumps there at once.
test("a long smooth jump shows only where it is going, and reduced motion jumps at once", { timeout: 120_000 }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const { context, page } = await open(browser, { reducedMotion: "no-preference" });
    await page.evaluate(() => {
      window.seen = [];
      const c = document.querySelector(".carousel__counter");
      new MutationObserver(() => window.seen.push(c.textContent)).observe(c, { childList: true, characterData: true, subtree: true });
    });
    await page.locator(".carousel__dot").nth(8).click();
    await page.waitForFunction(() => {
      const t = document.querySelector("[data-carousel-track]");
      return Math.abs(t.scrollLeft - (t.scrollWidth - t.clientWidth)) < 2;
    });
    await page.waitForTimeout(300);
    assert.deepEqual([...new Set(await page.evaluate(() => window.seen))], ["9 of 9"]);
    assert.equal(await inView(page), 8);
    await context.close();

    const reduced = await open(browser, { reducedMotion: "reduce" });
    await reduced.page.locator(".carousel__dot").nth(8).click();
    // No animation: the strip is there by the next frame.
    assert.equal(await reduced.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => {
      const t = document.querySelector("[data-carousel-track]");
      r(Math.abs(t.scrollLeft - (t.scrollWidth - t.clientWidth)) < 2);
    }))), true);
    await reduced.context.close();
  } finally {
    await browser.close();
  }
});

// Round 2 of the C36 critic loop found the slide links' focus ring drawn
// outside the link, where the scrolling strip clips it. It is drawn inside.
test("a slide's link shows its focus ring inside the strip", { timeout: 120_000 }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const { context, page } = await open(browser);
    await page.locator("[data-carousel-track]").focus();
    await page.keyboard.press("Tab");
    // The site's reduced motion rule leaves every transition 0.01 ms long;
    // let the ring finish moving into place before it is measured.
    await page.waitForTimeout(100);
    const ring = await page.evaluate(() => {
      const a = document.activeElement;
      const track = document.querySelector("[data-carousel-track]");
      const s = getComputedStyle(a);
      const r = a.getBoundingClientRect();
      const t = track.getBoundingClientRect();
      const out = Math.max(0, -parseFloat(s.outlineOffset)) - parseFloat(s.outlineWidth);
      return {
        link: a.matches("[data-carousel-track] > figure > a"),
        visible: a.matches(":focus-visible") && s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0,
        // The ring's outer edge, inset by the offset, lies within the strip.
        inside: out >= 0 && r.left + out >= t.left && r.right - out <= t.right && r.top + out >= t.top && r.bottom - out <= t.bottom,
      };
    });
    assert.deepEqual(ring, { link: true, visible: true, inside: true });
    await context.close();
  } finally {
    await browser.close();
  }
});

// Round 3 of the C36 critic loop found a keyboard user pressing next to the
// last slide thrown out of the gallery: the button went disabled under the
// focus. The ends are marked aria-disabled and the button keeps focus.
test("pressing next to the end and previous to the start keeps the keyboard focus", { timeout: 120_000 }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const { context, page } = await open(browser);
    await page.locator(".carousel__next").focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "9 of 9");
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains("carousel__next")), true);
    assert.equal(await page.locator(".carousel__next").getAttribute("aria-disabled"), "true");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await page.evaluate(() => document.activeElement.closest(".carousel__controls") !== null), true);
    await page.locator(".carousel__prev").focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "1 of 9");
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains("carousel__prev")), true);
    assert.equal(await inView(page), 0);
    await context.close();
  } finally {
    await browser.close();
  }
});

// Round 4 of the C36 critic loop found the arrow keys moving the strip while
// a slide's link had focus, so focus sat on a slide out of view and Enter
// opened it. From a link, focus now moves with the strip.
test("from a slide's link the arrow keys carry focus to the slide now showing", { timeout: 120_000 }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const { context, page } = await open(browser);
    await page.locator("[data-carousel-track]").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "3 of 9");
    assert.equal(await inView(page), 2);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("href")), await page.locator("[data-carousel-track] > figure a").nth(2).getAttribute("href"));
    await page.keyboard.press("Home");
    await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "1 of 9");
    assert.equal(await inView(page), 0);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("href")), await page.locator("[data-carousel-track] > figure a").first().getAttribute("href"));
    await context.close();
  } finally {
    await browser.close();
  }
});

// The closing round's polish: the slides beside the one showing load ahead
// and a jump starts loading its target, while slides far from where the
// visitor is stay lazy; the showing slide's link is the only slide tab stop;
// each dot is named by its slide's caption.
test("the closing polish: neighbours load ahead, distant slides wait, one slide tab stop, dots named by caption", { timeout: 120_000 }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const { context, page } = await open(browser);
    const eager = () => page.evaluate(() => [...document.querySelectorAll("[data-carousel-track] img")].map((i) => i.loading === "eager"));
    await page.waitForFunction(() => document.querySelector(".carousel__counter")?.textContent === "1 of 9");
    assert.deepEqual(await eager(), [false, true, false, false, false, false, false, false, false]);
    const tabbable = await page.evaluate(() => [...document.querySelectorAll("[data-carousel-track] figure a")].map((a) => a.tabIndex));
    assert.deepEqual(tabbable, [0, -1, -1, -1, -1, -1, -1, -1, -1]);
    await page.locator(".carousel__next").click();
    await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "2 of 9");
    assert.equal(await page.evaluate(() => [...document.querySelectorAll("[data-carousel-track] figure a")].findIndex((a) => a.tabIndex === 0)), 1);
    assert.deepEqual(await eager(), [true, true, true, false, false, false, false, false, false]);
    // A jump to slide 7 loads it and its two neighbours, and nothing between.
    await page.locator(".carousel__dot").nth(6).click();
    await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "7 of 9");
    assert.deepEqual(await eager(), [true, true, true, false, false, true, true, true, false]);
    const caption = (await page.locator("[data-carousel-track] figcaption").nth(1).textContent()).trim();
    assert.equal(await page.locator(".carousel__dot").nth(1).getAttribute("aria-label"), `Go to image 2: ${caption}`);
    await context.close();
  } finally {
    await browser.close();
  }
});

// A swipe or a trackpad scroll moves the strip without a key; a slide link
// that had focus must not be left on a slide out of sight.
test("when the strip is scrolled away from a focused slide link, focus follows to the slide now showing", { timeout: 120_000 }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    const { context, page } = await open(browser);
    await page.locator("[data-carousel-track] > figure a").first().focus();
    await page.evaluate(() => {
      const track = document.querySelector("[data-carousel-track]");
      const [a, b] = track.querySelectorAll(":scope > figure");
      track.scrollLeft = b.offsetLeft - a.offsetLeft;
    });
    await page.waitForFunction(() => document.querySelector(".carousel__counter").textContent === "2 of 9");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("href")), await page.locator("[data-carousel-track] > figure a").nth(1).getAttribute("href"));
    assert.equal(await page.evaluate(() => document.activeElement.tabIndex), 0);
    await context.close();
  } finally {
    await browser.close();
  }
});

test("with JavaScript off the gallery is a row that scrolls sideways, every slide there", { timeout: 120_000 }, async () => {
  const browser = await chromium.launch(LAUNCH);
  try {
    for (const width of [1440, 390]) {
      const { context, page } = await open(browser, { gallery: shippedGallery("en"), width, javaScriptEnabled: false });
      assert.equal(await page.locator(".carousel__controls").count(), 0);
      const m = await page.evaluate(() => {
        const track = document.querySelector("[data-carousel-track]");
        return {
          overflow: getComputedStyle(track).overflowX,
          scrolls: track.scrollWidth > track.clientWidth,
          doc: document.documentElement.scrollWidth,
          figures: track.querySelectorAll("figure").length,
          track: track.clientWidth,
          second: track.getBoundingClientRect().right - track.querySelectorAll("figure")[1].getBoundingClientRect().left,
        };
      });
      assert.equal(m.overflow, "auto");
      // The next slide peeks in, so the row says it has more.
      assert.ok(m.second > 0 && m.second < m.track * 0.2, `${width}: ${m.second}px of slide 2 shows in a ${m.track}px row`);
      assert.ok(m.scrolls, `${width}: the row does not scroll`);
      assert.ok(m.doc <= width, `${width}: the document scrolls sideways (${m.doc}px)`);
      assert.ok(m.figures >= 4);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
