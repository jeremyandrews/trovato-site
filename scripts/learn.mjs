// The documentation index, /learn and /it/learn, in a real browser.
//
//   npm run learn
//
// For each language:
//   1. Structure: one anchored heading per section and one jump link to each,
//      a summary on every card, the tutorial as ten numbered steps in order,
//      and no interface string showing in the other language.
//   2. Each jump link lands its section's heading at the top of the window.
//   3. The filter: "plugin" leaves only cards that say plugin and hides the
//      sections with none; nonsense leaves nothing and shows the message;
//      clearing it brings every card back.
//   4. With JavaScript off, every card is on the page and the filter box is not.
//   5. axe-core at 1440 and 390, light and dark, nothing allowlisted.
//   6. No console errors on any of it.
//
// The rules are in scripts/learn-check.mjs, with tests in
// scripts/test/learn.test.mjs.
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { BASE, LAUNCH } from "./pages.mjs";
import { retryAfterMs } from "./ratelimit.mjs";
import { snapshot, structureProblems, filterProblems, visibleTitles } from "./learn-check.mjs";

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

async function typeInto(page, text) {
  await page.fill("#docs-filter", text);
  // The filter runs on every input event; nothing to wait for but a frame.
  await page.waitForTimeout(100);
  return page.evaluate(snapshot);
}

for (const path of PATHS) {
  const url = BASE + path;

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
    const problems = structureProblems(first);
    if (!first.filterVisible) problems.push("the filter box is not shown with JavaScript on");
    const cards = first.sections.reduce((n, s) => n + s.cards.length, 0);
    report(`${path}  structure: ${first.sections.length} sections, ${cards} cards`, problems);

    // Each jump link lands its heading near the top of the window, below
    // the sticky header.
    const jumpProblems = [];
    for (const s of first.sections) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.click(`.docs-index__jump a[href="#${s.id}"]`);
      await page.waitForFunction((id) => location.hash === `#${id}`, s.id);
      await page.waitForTimeout(150);
      const top = await page.evaluate((id) => document.getElementById(id).getBoundingClientRect().top, s.id);
      if (top < 0 || top > 200) jumpProblems.push(`#${s.id} lands at ${Math.round(top)}px`);
    }
    report(`${path}  jump links: ${first.sections.map((s) => s.id).join(", ")}`, jumpProblems);

    await page.goto(url, { waitUntil: "networkidle" });
    const plugin = await typeInto(page, "plugin");
    const pluginProblems = filterProblems(plugin, "plugin");
    const left = visibleTitles(plugin);
    if (left.length === 0) pluginProblems.push("nothing matches \"plugin\"");
    report(`${path}  filter "plugin": ${left.length} cards: ${left.join("; ")}`, pluginProblems);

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
    const plainProblems = plain ? structureProblems(plain) : ["could not read the page"];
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
