// Italian pages show their interface in Italian, and English pages in English.
//
//   npm run italian
//
// For /it/, /it/learn, /it/blog, /it/news, the Italian post and an English post
// served at its Italian address, in a real browser at 1440: `<html lang="it">`,
// the `<title>` the page should have in Italian, and no English in the header,
// footer, menus, breadcrumb, sidebar, recent posts, listing, byline, post
// footer or comments. Then /, /learn, /blog and /news: `<html lang="en">`, the
// English `<title>`, and no Italian string showing.
//
// A browser and not a fetch, because much of the Italian is printed beside the
// English and the stylesheet hides the one that does not match `<html lang>`:
// what is under test is what a reader sees. The rules are in
// scripts/italian-check.mjs, with tests in scripts/test/italian.test.mjs.
import { chromium } from "playwright";
import { BASE, LAUNCH } from "./pages.mjs";
import { retryAfterMs } from "./ratelimit.mjs";
import { readdirSync, readFileSync } from "node:fs";
import { italianProblems, englishProblems, siteTranslations, snapshotInPage, translatedTitles } from "./italian-check.mjs";

// The titles are the ones the templates and the translations give: the front
// page's own title is "trovato" in both languages, a listing's comes from
// page.html's Italian names, and a translated post's from its translation.
const ITALIAN = [
  { path: "/it/", title: "trovato" },
  { path: "/it/learn", title: "Impara" },
  { path: "/it/blog", title: "Blog" },
  { path: "/it/news", title: "Notizie" },
  { path: "/it/blog/twenty-fields-one-row", title: "Venti campi, una riga" },
  // Not translated: the post keeps its English title, and everything around
  // it is still Italian.
  { path: "/it/blog/what-a-plugin-may-reach", title: null },
];
const ENGLISH = [
  { path: "/", title: "trovato" },
  { path: "/learn", title: "Learn" },
  { path: "/blog", title: "Blog" },
  { path: "/news", title: "News" },
];

// Every translated post's English and Italian title, from the config: on /it/
// a translated post in "Recent posts" must show its Italian one.
const CONFIG = new URL("../config/", import.meta.url);
const translations = siteTranslations(
  new Map(
    readdirSync(CONFIG)
      .filter((f) => f.startsWith("item_translation.") && f.endsWith(".yml"))
      .map((f) => [f, readFileSync(new URL(f, CONFIG), "utf8")]),
  ),
);
const items = new Map(
  readdirSync(CONFIG)
    .filter((f) => f.startsWith("item.") && f.endsWith(".yml"))
    .map((f) => [f.slice("item.".length, -".yml".length), readFileSync(new URL(f, CONFIG), "utf8")]),
);
const TRANSLATED = translatedTitles(translations, items);
if (TRANSLATED.size === 0) {
  console.log("FAIL  no translated post in the config to check \"Recent posts\" against");
  process.exit(1);
}

const browser = await chromium.launch(LAUNCH);
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
// Images and fonts say nothing about language, and the kernel rate-limits
// every GET at 100 a minute per address. The stylesheet is kept: it is what
// hides the string in the other language. Nothing leaves the site's origin:
// such a request is refused before it is sent, and fails the page it came
// from.
const ORIGIN = new URL(BASE).origin;
let offOrigin = [];
await page.route("**/*", (route) => {
  const request = route.request();
  if (new URL(request.url()).origin !== ORIGIN) {
    offOrigin.push(request.url());
    return route.abort();
  }
  return ["image", "font", "media"].includes(request.resourceType()) ? route.abort() : route.continue();
});

// Load a page, and load it again if anything it asked for was refused with a
// 429: a page missing its stylesheet shows both languages at once.
async function open(url) {
  for (let attempt = 0; ; attempt++) {
    const limited = [];
    const onResponse = (r) => r.status() === 429 && limited.push(r);
    page.on("response", onResponse);
    const response = await page.goto(url, { waitUntil: "networkidle" });
    page.off("response", onResponse);
    if (limited.length === 0 || attempt === 3) return { status: response?.status(), limited: limited.length };
    const wait = retryAfterMs(limited[0].headers()["retry-after"]);
    console.log(`      429, waiting ${Math.ceil(wait / 1000)}s before retrying ${url}`);
    await new Promise((r) => setTimeout(r, wait + 1000));
  }
}

let failed = 0;
async function check(expected, rule) {
  offOrigin = [];
  const { status, limited } = await open(BASE + expected.path);
  let problems;
  if (status !== 200) problems = [`status ${status}`];
  else if (limited) problems = [`still rate limited after retrying (${limited} request(s))`];
  else problems = rule(await page.evaluate(snapshotInPage), expected, TRANSLATED);
  for (const url of offOrigin) problems.push(`asked for ${url}, off this site's origin`);
  if (problems.length === 0) {
    console.log(`ok    ${expected.path}`);
  } else {
    failed++;
    console.log(`FAIL  ${expected.path}`);
    for (const p of problems) console.log(`      ${p}`);
  }
}

for (const expected of ITALIAN) await check(expected, italianProblems);
for (const expected of ENGLISH) await check(expected, englishProblems);

await browser.close();
if (failed) process.exit(1);
