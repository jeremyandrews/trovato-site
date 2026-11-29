// What a listing and a documentation page must link, as pure functions over the
// served HTML, so the rules have tests of their own (scripts/test/links.test.mjs)
// and scripts/links.mjs only has to fetch.
//
// Why this exists. Every listing linked `/item/{uuid}`, because its template
// assumed a Gather row had no URL. Rows have carried `url` since kernel PR 85.
// The aliased page was there the whole time, and every listing linked past it.
// The crawl passed, because `/item/{uuid}` answers 200.

const ITEM_LINK = /href="(\/item\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"/g;

/** Every distinct `/item/{uuid}` href on a page, in order of first use. */
export function itemLinks(html) {
  return [...new Set([...html.matchAll(ITEM_LINK)].map((m) => m[1]))];
}

/**
 * The path of a page's canonical URL, or null when it has none.
 *
 * The canonical URL is the item's alias when it has one, so an `/item/{uuid}`
 * page whose canonical path is something else is a page with a pretty path.
 */
export function canonicalPath(html) {
  const href = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
  if (!href) return null;
  try {
    return new URL(href, "http://x").pathname;
  } catch {
    return null;
  }
}

function inside(html, open, close) {
  const start = html.indexOf(open);
  if (start < 0) return null;
  const end = html.indexOf(close, start);
  return end < 0 ? null : html.slice(start, end);
}

/**
 * The problems with one served documentation page, as readable lines; empty
 * is good.
 *
 * The "Documentation" crumb has to link to `/learn`, and the page has to have
 * one `<h1>`: the page template's title, not the markdown's own as well.
 */
export function docsPageProblems(html) {
  const problems = [];
  const crumbs = inside(html, '<nav class="breadcrumb"', "</nav>");
  if (crumbs === null) {
    problems.push("no breadcrumb");
  } else if (!/<a href="\/learn">Documentation<\/a>/.test(crumbs)) {
    problems.push('the "Documentation" crumb is not a link to /learn');
  }
  const h1s = (html.match(/<h1[\s>]/g) ?? []).length;
  if (h1s !== 1) problems.push(`${h1s} <h1> elements, expected 1`);
  return problems;
}
