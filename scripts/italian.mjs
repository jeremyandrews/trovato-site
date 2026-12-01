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
import { italianProblems, englishProblems, snapshotInPage } from "./italian-check.mjs";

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

const browser = await chromium.launch(LAUNCH);
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
// Images and fonts say nothing about language, and the kernel rate-limits
// every GET at 100 a minute per address. The stylesheet is kept: it is what
// hides the string in the other language.
await page.route("**/*", (route) =>
  ["image", "font", "media"].includes(route.request().resourceType()) ? route.abort() : route.continue(),
);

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
  const { status, limited } = await open(BASE + expected.path);
  let problems;
  if (status !== 200) problems = [`status ${status}`];
  else if (limited) problems = [`still rate limited after retrying (${limited} request(s))`];
  else problems = rule(await page.evaluate(snapshotInPage), expected);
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
