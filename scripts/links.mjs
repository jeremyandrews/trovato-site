// Every listing links each item at its pretty path, and a documentation page
// links its "Learn" crumb and shows its title once.
//
//   npm run links
//
// Fetches `/learn`, `/news`, `/blog` and `/blog/archive` from SITE_BASE
// (default http://127.0.0.1:3080). For each `/item/{uuid}` link on them it
// fetches that page, and fails when its canonical path is anything other than
// the `/item/` address itself: that item has an alias, and the listing should
// have linked it. A page with no canonical URL fails too, because then the
// gate cannot tell. Then it applies the rules in scripts/links-check.mjs to one
// documentation page and to the server rendered search results, in English and
// Italian. Plain HTTP, no browser.
import { BASE } from "./pages.mjs";
import { canonicalPath, docsPageProblems, itemLinks, searchResultProblems } from "./links-check.mjs";
import { retryAfterMs } from "./ratelimit.mjs";

const LISTINGS = ["/learn", "/news", "/blog", "/blog/archive"];
const DOCS_PAGE = "/learn/tutorial-01-hello-trovato";
// A word in a blog post and a documentation page, so the search has results.
// `engine=server`, because since kernel 0.107.0 (B284) a page that the
// in-browser search serves carries no server results at all; this is the page
// a reader with JavaScript off is sent on to.
const SEARCHES = [["/search?q=downtime&engine=server", "en"], ["/it/search?q=downtime&engine=server", "it"]];

async function get(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(url, { redirect: "manual" });
    if (response.status !== 429) return response;
    const wait = retryAfterMs(response.headers.get("retry-after"));
    console.log(`      429, waiting ${Math.ceil(wait / 1000)}s before retrying ${url}`);
    await new Promise((r) => setTimeout(r, wait + 1000));
  }
  return fetch(url, { redirect: "manual" });
}

let failed = 0;
function report(path, problems) {
  if (problems.length === 0) {
    console.log(`ok    ${path}`);
  } else {
    failed++;
    console.log(`FAIL  ${path}`);
    for (const p of problems) console.log(`      ${p}`);
  }
}

for (const path of LISTINGS) {
  const response = await get(BASE + path);
  if (response.status !== 200) {
    report(path, [`status ${response.status}`]);
    continue;
  }
  const html = await response.text();
  const problems = [];
  for (const link of itemLinks(html)) {
    const item = await get(BASE + link);
    if (item.status !== 200) {
      problems.push(`${link} answers ${item.status}`);
      continue;
    }
    // No canonical link means the gate cannot tell whether the item has an
    // alias, and a gate that cannot tell does not pass.
    const canonical = canonicalPath(await item.text());
    if (canonical === null) problems.push(`links ${link}, which names no canonical URL`);
    else if (canonical !== link) problems.push(`links ${link}, which is ${canonical}`);
  }
  report(path, problems);
}

const docs = await get(BASE + DOCS_PAGE);
report(DOCS_PAGE, docs.status === 200 ? docsPageProblems(await docs.text()) : [`status ${docs.status}`]);

for (const [path, lang] of SEARCHES) {
  const page = await get(BASE + path);
  report(path, page.status === 200 ? searchResultProblems(await page.text(), lang) : [`status ${page.status}`]);
}

if (failed) process.exit(1);
