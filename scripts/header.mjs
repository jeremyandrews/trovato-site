// The site header, in a real browser: it stays at the top of the window while
// a reader scrolls.
//
//   npm run header
//
// For `/`, `/learn`, `/news` and a docs page, at 1440 and 390, light and dark:
//   1. Scrolled down 1500px (/news, which is shorter, to its end), at 1440 the header's top is at 0, nothing is
//      drawn over it, and its background is solid. At 390 it is not meant to
//      stick (it is four rows tall there); it may scroll away, and if it ever
//      stays it must take no more than 15% of the window.
//   2. On the docs page, a heading anchor in the middle of the page lands its
//      heading below the header and uncovered, at both widths.
//   3. No console errors.
//
// The rules are in scripts/header-check.mjs, with tests in
// scripts/test/header.test.mjs. Where /learn's jump links land is checked by
// scripts/learn.mjs.
import { chromium } from "playwright";
import { BASE, LAUNCH } from "./pages.mjs";
import { retryAfterMs } from "./ratelimit.mjs";
import { measureHeader, stickyProblems, isRateLimitMessage } from "./header-check.mjs";
import { landingProblems } from "./learn-check.mjs";

// `full`: the page is long enough to scroll the whole 1500px, and must.
// /news holds a few items and scrolls only as far as it goes.
const PATHS = [
  { path: "/", full: true },
  { path: "/learn", full: true },
  { path: "/news", full: false },
  { path: "/learn/tutorial-01-hello-trovato", full: true },
];
const DOCS = "/learn/tutorial-01-hello-trovato";
const SCROLL = 1500;
// Where the header sticks: 64rem and up (static/css/site.css).
const WIDTHS = [
  { width: 1440, height: 900, sticky: true },
  { width: 390, height: 844, sticky: false },
];

const browser = await chromium.launch(LAUNCH);
let failed = 0;

function report(label, problems) {
  if (problems.length === 0) {
    console.log(`ok    ${label}`);
  } else {
    failed++;
    console.log(`FAIL  ${label}`);
    for (const p of problems) console.log(`      ${p}`);
  }
}

// The kernel rate-limits every GET at 100 a minute per address.
async function open(page, url) {
  let response = await page.goto(url, { waitUntil: "networkidle" });
  for (let attempt = 0; attempt < 3 && response?.status() === 429; attempt++) {
    const wait = retryAfterMs(response.headers()["retry-after"]);
    console.log(`      429, waiting ${Math.ceil(wait / 1000)}s before retrying ${url}`);
    await new Promise((r) => setTimeout(r, wait + 1000));
    response = await page.goto(url, { waitUntil: "networkidle" });
  }
  return response?.status();
}

for (const scheme of ["light", "dark"]) {
  for (const { width, height, sticky } of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme });
    const page = await context.newPage();
    const errors = [];
    page.on("console", (m) => m.type() === "error" && !isRateLimitMessage(m.text()) && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("response", (r) => r.status() >= 400 && r.status() !== 429 && errors.push(`${r.status()} ${r.url()}`));

    for (const { path, full } of PATHS) {
      const status = await open(page, BASE + path);
      if (status !== 200) {
        report(`${path}  ${width} ${scheme}`, [`status ${status}`]);
        continue;
      }
      await page.evaluate((y) => window.scrollTo(0, y), SCROLL);
      await page.waitForTimeout(150);
      const m = await page.evaluate(measureHeader);
      const where = m ? `top ${Math.round(m.top)}px, ${Math.round(m.height)}px tall, scrolled ${Math.round(m.scrollY)}px` : "none";
      report(`${path}  ${width} ${scheme}  header ${where}`, stickyProblems(m, { sticky, scroll: SCROLL, full }));
    }

    // A heading anchor in the middle of a docs page.
    await open(page, BASE + DOCS);
    const id = await page.evaluate(() => {
      const hs = [...document.querySelectorAll("main h2[id], main h3[id]")];
      return hs[Math.floor(hs.length / 2)]?.id ?? null;
    });
    if (!id) {
      report(`${DOCS}  ${width} ${scheme}  heading anchor`, ["no heading with an id"]);
    } else {
      await page.evaluate(() => window.scrollTo(0, 0));
      // Through a link, as a reader follows one: a click on an anchor.
      await page.evaluate((target) => {
        const a = document.createElement("a");
        a.href = `#${target}`;
        document.body.append(a);
        a.click();
        a.remove();
      }, id);
      await page.waitForFunction((target) => location.hash === `#${target}`, id);
      await page.waitForTimeout(150);
      const landing = await page.evaluate((target) => {
        const h = document.getElementById(target);
        const r = h.getBoundingClientRect();
        const header = document.querySelector("body > header");
        const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
        const at = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2);
        return { top: r.top, headerBottom, hit: !!at && h.contains(at) };
      }, id);
      report(`${DOCS}#${id}  ${width} ${scheme}  lands at ${Math.round(landing.top)}px, header ends at ${Math.round(landing.headerBottom)}px`,
        landingProblems(id, landing, { headerExpected: sticky }));
    }

    report(`${width} ${scheme}  console`, errors);
    await context.close();
  }
}

await browser.close();
if (failed) {
  console.log(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nheader checks passed");
