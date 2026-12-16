// Every page the site serves, English and Italian, read for the word Drupal.
//
//   npm run drupal
//
// The site describes Trovato in its own terms. Two pages are allowed to name
// Drupal: /why, which says where the content model came from, with its Italian
// translation at /it/why, and the Jeremy Andrews page (/about and
// /authors/jeremy-andrews, with their /it/ addresses), which tells his story.
// This reads every other page and fails on any that names it, in the text a
// reader sees or in the page <title>.
//
// It also holds the sitemap to the config: every page with an English alias in
// config/ or config/docs/ listed under one of its aliases, every loc absolute,
// no page listed twice, and the front page listed.
//
// The pages: every path in /sitemap.xml, the listings the sitemap leaves out
// (the front page, /news, /blog, /blog/archive, /learn and the author page,
// which carry teasers of other pages), the plugin pages (search, contact and
// the account forms), and every docs page the mirror in
// config/docs declares, each at its English address and its Italian one. The
// docs pages are listed from config rather than from the sitemap so a mirrored
// document the sitemap left out is still read.
//
// The rules are in scripts/drupal-check.mjs, with tests in
// scripts/test/drupal.test.mjs.
import { chromium } from "playwright";
import { readdirSync, readFileSync } from "node:fs";
import { BASE, LAUNCH } from "./pages.mjs";
import { retryAfterMs } from "./ratelimit.mjs";
import {
  sitemapPaths, readSitemaps, aliasSources, sitemapInventoryProblems, docsPaths, addresses, drupalProblems,
  statusProblem, requestVerdict, redirectTarget,
} from "./drupal-check.mjs";

const DOCS_DIR = new URL("../config/docs/", import.meta.url);
const docs = docsPaths(
  readdirSync(DOCS_DIR)
    .filter((f) => f.startsWith("url_alias."))
    .map((f) => readFileSync(new URL(f, DOCS_DIR), "utf8")),
);

const origin = new URL(BASE).origin;
const problems = [];

const browser = await chromium.launch(LAUNCH);
const page = await browser.newPage();

// Documents on the site's origin only, as the crawl does: the text and the
// title are in the HTML, and the kernel rate-limits every GET, so fetching each
// page's stylesheets and fonts would 429 the check against itself. A request
// off the origin, from a redirect or a frame as much as a navigation, is
// refused before it leaves and fails the check. Redirects are followed here,
// one hop at a time, because the browser follows a redirect it is handed
// without passing the next hop through this route.
const MAX_HOPS = 10;
await page.route("**/*", async (route) => {
  const request = route.request();
  let url = request.url();
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const verdict = requestVerdict(url, request.resourceType(), origin);
    if (verdict !== "continue") {
      if (verdict === "off-origin") problems.push(`off-origin request refused: ${url} (from ${request.url()})`);
      return route.abort();
    }
    const response = await route.fetch({ url, maxRedirects: 0 });
    const next = redirectTarget(response.status(), response.headers()["location"], url);
    if (!next) return route.fulfill({ response });
    url = next;
  }
  problems.push(`more than ${MAX_HOPS} redirects: ${request.url()}`);
  return route.abort();
});

async function fetchPage(path) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await page.goto(origin + path, { waitUntil: "domcontentloaded" });
    if (response?.status() !== 429) return response;
    const wait = retryAfterMs(response.headers()["retry-after"]);
    console.log(`      429, waiting ${Math.ceil(wait / 1000)}s before retrying ${path}`);
    await new Promise((r) => setTimeout(r, wait + 1000));
  }
  return page.goto(origin + path, { waitUntil: "domcontentloaded" });
}

// The kernel's /sitemap.xml is an index: the pages are in the sitemaps it
// names, and each of those is read once. Its pages are held to the config's
// own inventory: every page with an English alias listed, absolute, once.
async function fetchText(path) {
  const response = await fetchPage(path);
  return { status: response?.status() ?? 0, text: response ? await response.text() : "" };
}
const sitemap = await readSitemaps(fetchText);
problems.push(...sitemap.problems);
const aliasFiles = [new URL("../config/", import.meta.url), DOCS_DIR].flatMap((dir) =>
  readdirSync(dir)
    .filter((f) => f.startsWith("url_alias."))
    .map((f) => readFileSync(new URL(f, dir), "utf8")),
);
problems.push(...sitemapInventoryProblems(sitemap.locs, aliasSources(aliasFiles)));
const listed = [...new Set(sitemap.locs.flatMap((loc) => sitemapPaths(`<loc>${loc}</loc>`)))];
if (listed.length === 0) problems.push("/sitemap.xml lists no pages");
if (docs.length === 0) problems.push("config/docs declares no docs pages");

const LISTINGS = ["/", "/news", "/blog", "/blog/archive", "/learn", "/authors/jeremy-andrews"];
// The plugin pages, which no sitemap lists. Search is read without a query:
// what a reader types into it is echoed back, and that is not the site's copy.
const PLUGIN_PAGES = ["/search", "/contact", "/user/login", "/user/register", "/user/recover"];
const toRead = addresses([...LISTINGS, ...PLUGIN_PAGES, ...listed, ...docs]);
console.log(`${listed.length} sitemap pages, ${docs.length} docs pages, ${toRead.length} addresses`);

for (const path of toRead) {
  const response = await fetchPage(path);
  const status = response?.status() ?? 0;
  const bad = statusProblem(path, status);
  if (bad) {
    problems.push(bad);
    continue;
  }
  // innerText with no stylesheet loaded: every string in the page, including
  // the other language's interface strings that CSS would hide, so neither
  // language can hide the word from the check.
  const { title, text } = await page.evaluate(() => ({
    title: document.title,
    text: document.body?.innerText ?? "",
  }));
  problems.push(...drupalProblems(path, title, text));
}

await browser.close();

if (problems.length) {
  console.log(`\nFAIL  ${problems.length} problem(s) in ${toRead.length} pages:\n`);
  for (const p of problems) console.log(`  ${p}`);
  process.exit(1);
}
console.log(`\nPASS  ${toRead.length} pages, no Drupal outside /why and the Jeremy Andrews page`);
