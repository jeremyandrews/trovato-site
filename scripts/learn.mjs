// The documentation index, /learn and /it/learn, in a real browser.
//
//   npm run learn
//
// For each language:
//   1. Structure: the sections and card counts the mirrored items in
//      config/docs say there are, one anchored heading per section and one
//      jump link to each, a summary on every card, the tutorial as ten
//      numbered steps in order, `<html lang>` matching the address, and no
//      interface string showing in the other language.
//   2. The page heading and the description under it are the words the
//      config gives for the page's language, and marked with it: "Impara"
//      and the Italian description on /it/learn.
//   3. Each jump link lands its section's heading near the top of the
//      window, below wherever the site header ends, and uncovered, at 1440
//      (where the header must still be in view) and at 390.
//   4. The filter: "plugin" leaves only cards that say plugin and hides the
//      sections with none; "Part 4" keeps the fourth tutorial step; nonsense
//      leaves nothing and shows the message; clearing it brings every card
//      back.
//   5. With JavaScript off, every card is on the page and the filter box is not.
//   6. axe-core at 1440 and 390, light and dark, nothing allowlisted.
//   7. No console errors on any of it.
//
// The rules are in scripts/learn-check.mjs, with tests in
// scripts/test/learn.test.mjs.
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { BASE, LAUNCH } from "./pages.mjs";
import { retryAfterMs } from "./ratelimit.mjs";
import { readdirSync, readFileSync } from "node:fs";
import {
  snapshot, structureProblems, filterProblems, visibleTitles, inventoryFrom, landingProblems,
  headingProblems, expectedHeadings,
} from "./learn-check.mjs";

// What the page must list, from the items the import wrote, not from the page.
const DOCS_DIR = new URL("../config/docs/", import.meta.url);
const EXPECTED = inventoryFrom(
  readdirSync(DOCS_DIR).filter((f) => f.startsWith("item.")).map((f) => readFileSync(new URL(f, DOCS_DIR), "utf8")),
);
if (EXPECTED.length === 0) {
  console.log("FAIL  no mirrored documents in config/docs");
  process.exit(1);
}

// The heading and description each page must show, from the same config.
const HEADINGS = expectedHeadings(
  readFileSync(new URL("../config/gather_query.trovato_site.docs_index.yml", import.meta.url), "utf8"),
);
for (const [lang, h] of Object.entries(HEADINGS)) {
  if (!h.heading || !h.description) {
    console.log(`FAIL  no ${lang} heading or description in the docs index config`);
    process.exit(1);
  }
}

const PATHS = ["/learn", "/it/learn"];
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const NONSENSE = "zqxjv wibble";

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

async function newPage(options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  // The console names the status of a failed load but not its address.
  page.on("response", (r) => r.status() >= 400 && r.status() !== 429 && errors.push(`${r.status()} ${r.url()}`));
  return { context, page, errors };
}

// Click each jump link from the top of the page and say where its heading
// landed, against the header as it is drawn at that moment.
async function jumpProblems(page, sections, options) {
  const problems = [];
  for (const s of sections) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click(`.docs-index__jump a[href="#${s.id}"]`);
    await page.waitForFunction((id) => location.hash === `#${id}`, s.id);
    await page.waitForTimeout(150);
    const landing = await page.evaluate((id) => {
      const h = document.getElementById(id);
      const r = h.getBoundingClientRect();
      // Where the header ends in the window now, 0 when it has scrolled
      // away: measured, not read off its `position`, so a sticky rule that
      // has no room to stick is not mistaken for one that does. The
      // element measured is `body > header`, the one that sticks.
      const header = document.querySelector("body > header");
      const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
      const at = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2);
      return { top: r.top, headerBottom, hit: !!at && h.contains(at) };
    }, s.id);
    problems.push(...landingProblems(s.id, landing, options));
  }
  return problems;
}

async function typeInto(page, text) {
  await page.fill("#docs-filter", text);
  // The filter runs on every input event; nothing to wait for but a frame.
  await page.waitForTimeout(100);
  return page.evaluate(snapshot);
}

for (const path of PATHS) {
  const url = BASE + path;
  const lang = path.startsWith("/it/") ? "it" : "en";

  // ── With JavaScript ──
  {
    const { context, page, errors } = await newPage({ viewport: { width: 1440, height: 900 } });
    const status = await open(page, url);
    if (status !== 200) {
      report(path, [`status ${status}`]);
      await context.close();
      continue;
    }
    const first = await page.evaluate(snapshot);
    const problems = structureProblems(first, { lang, expected: EXPECTED });
    if (!first.filterVisible) problems.push("the filter box is not shown with JavaScript on");
    const cards = first.sections.reduce((n, s) => n + s.cards.length, 0);
    report(`${path}  structure: ${first.sections.length} sections, ${cards} cards`, problems);

    report(`${path}  heading and description: "${first.heading?.text}" / "${first.description?.text}"`, headingProblems(first, HEADINGS[lang]));

    // Each jump link lands its heading near the top of the window, below
    // the sticky header, at 1440 where the header sticks and at 390 where
    // it does not.
    report(`${path}  jump links at 1440: ${first.sections.map((s) => s.id).join(", ")}`,
      await jumpProblems(page, first.sections, { headerExpected: true }));
    {
      const phone = await newPage({ viewport: { width: 390, height: 844 } });
      await open(phone.page, url);
      report(`${path}  jump links at 390`, [
        ...(await jumpProblems(phone.page, first.sections, { headerExpected: false })),
        ...phone.errors,
      ]);
      await phone.context.close();
    }

    await page.goto(url, { waitUntil: "networkidle" });
    const plugin = await typeInto(page, "plugin");
    const pluginProblems = filterProblems(plugin, "plugin");
    const left = visibleTitles(plugin);
    if (left.length === 0) pluginProblems.push("nothing matches \"plugin\"");
    report(`${path}  filter "plugin": ${left.length} cards: ${left.join("; ")}`, pluginProblems);

    // A tutorial part by its number: "Part 4" is in the step's title, though
    // the card shows only the number in a circle.
    const part = await typeInto(page, "Part 4");
    const partProblems = filterProblems(part, "Part 4");
    const partLeft = visibleTitles(part);
    if (!partLeft.includes("Part 4: The editorial engine")) partProblems.push("Part 4 is not among the matches");
    report(`${path}  filter "Part 4": ${partLeft.join("; ")}`, partProblems);

    const nonsense = await typeInto(page, NONSENSE);
    const nonsenseProblems = filterProblems(nonsense, NONSENSE);
    if (!nonsense.noneVisible) nonsenseProblems.push("no message for a filter that matches nothing");
    report(`${path}  filter "${NONSENSE}": no match message`, nonsenseProblems);

    const cleared = await typeInto(page, "");
    const clearedCards = cleared.sections.reduce((n, s) => n + s.cards.filter((c) => c.visible).length, 0);
    report(`${path}  filter cleared: ${clearedCards} cards`, clearedCards === cards ? [] : [`${clearedCards} of ${cards} cards show`]);

    report(`${path}  console`, errors);
    await context.close();

    // ── Without JavaScript ──
    const off = await newPage({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
    await open(off.page, url);
    // page.evaluate still runs with the page's scripts off: it is the page's
    // own script that does not.
    const plain = await off.page.evaluate(snapshot).catch(() => null);
    const plainProblems = plain ? structureProblems(plain, { lang, expected: EXPECTED }) : ["could not read the page"];
    if (plain) {
      const plainCards = plain.sections.reduce((n, s) => n + s.cards.filter((c) => c.visible).length, 0);
      if (plainCards !== cards) plainProblems.push(`${plainCards} of ${cards} cards show`);
      if (plain.filterVisible) plainProblems.push("the filter box shows with nothing to run it");
    }
    report(`${path}  JavaScript off: every card shows`, plainProblems);
    await off.context.close();
  }

  // ── Accessibility ──
  for (const scheme of ["light", "dark"]) {
    for (const width of [1440, 390]) {
      const { context, page, errors } = await newPage({ viewport: { width, height: 900 }, colorScheme: scheme });
      const status = await open(page, url);
      if (status !== 200) {
        report(`${path}  axe ${scheme} ${width}`, [`status ${status}`]);
        await context.close();
        continue;
      }
      const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      const problems = results.violations.flatMap((v) =>
        v.nodes.slice(0, 3).map((n) => `${v.id} [${v.impact}] ${n.target.join(" ")}`),
      );
      report(`${path}  axe ${scheme} ${width}`, [...problems, ...errors]);
      await context.close();
    }
  }
}

await browser.close();
if (failed) {
  console.log(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\n/learn checks passed");
