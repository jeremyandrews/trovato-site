// What a listing and a documentation page must link, as pure functions over the
// served HTML, so the rules have tests of their own (scripts/test/links.test.mjs)
// and scripts/links.mjs only has to fetch.
//
// Why this exists. Every listing linked `/item/{uuid}`, because its template
// assumed a Gather row had no URL. Rows have carried `url` since kernel PR 85.
// The aliased page was there the whole time, and every listing linked past it.
// The crawl passed, because `/item/{uuid}` answers 200.

const UUID = /^\/item\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * An attribute value as the browser reads it: character references decoded.
 * Tera's default escaping writes a slash as `&#x2F;`, and a browser follows
 * `&#x2F;item&#x2F;{uuid}` to the same page as `/item/{uuid}`.
 */
export function decodeAttribute(value) {
  return value.replace(/&(#x[0-9a-f]+|#[0-9]+|amp|quot|apos|lt|gt);/gi, (whole, ref) => {
    const r = ref.toLowerCase();
    if (r.startsWith("#x")) return String.fromCodePoint(parseInt(r.slice(2), 16));
    if (r.startsWith("#")) return String.fromCodePoint(parseInt(r.slice(1), 10));
    return { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" }[r] ?? whole;
  });
}

/** The value of `name` on one tag's markup, decoded, or null. */
function attribute(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? decodeAttribute(m[1] ?? m[2] ?? m[3]) : null;
}

/** Every distinct `/item/{uuid}` href on a page, decoded, in order of first use. */
export function itemLinks(html) {
  const links = [];
  for (const [tag] of html.matchAll(/<a\s[^>]*>/gi)) {
    const href = attribute(tag, "href");
    if (href !== null && UUID.test(href)) links.push(href);
  }
  return [...new Set(links)];
}

/**
 * The path of a page's canonical URL, or null when it has none.
 *
 * The canonical URL is the item's alias when it has one, so an `/item/{uuid}`
 * page whose canonical path is something else is a page with a pretty path.
 */
export function canonicalPath(html) {
  let href = null;
  for (const [tag] of html.matchAll(/<link\s[^>]*>/gi)) {
    const rel = attribute(tag, "rel");
    if (rel && rel.toLowerCase().split(/\s+/).includes("canonical")) {
      href = attribute(tag, "href");
      break;
    }
  }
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
 * The "Learn" crumb has to link to `/learn`, and the page has to have one
 * `<h1>`: the page template's title, not the markdown's own as well. Through
 * kernel 0.105.0 the crumb was named for the content type, "Documentation";
 * since 0.106.0 it is named for the listing, as the main menu names it.
 */
export function docsPageProblems(html) {
  const problems = [];
  const crumbs = inside(html, '<nav class="breadcrumb"', "</nav>");
  if (crumbs === null) {
    problems.push("no breadcrumb");
  } else if (!/<a href="\/learn">Learn<\/a>/.test(crumbs)) {
    problems.push('the "Learn" crumb is not a link to /learn');
  }
  const h1s = (html.match(/<h1[\s>]/g) ?? []).length;
  if (h1s !== 1) problems.push(`${h1s} <h1> elements, expected 1`);
  return problems;
}

/** The decoded href of each server rendered search result, in order. */
export function searchResultLinks(html) {
  const links = [];
  for (const [, title] of html.matchAll(/<h2 class="teaser__title">\s*(<a\s[^>]*>)/gi)) {
    links.push(attribute(title, "href"));
  }
  return links;
}

/**
 * The problems with one server rendered search results page, as readable
 * lines; empty is good.
 *
 * Since kernel 0.106.0 a result carries `url`: the item's alias, with the
 * request's language prefix. The search template linked `/item/{uuid}` before
 * that, and the crawl passed, because `/item/{uuid}` answers 200. So every
 * result here must link a pretty path, under `/it/` on an Italian page and
 * not under it on an English one. The query has to match something, or the
 * rule proves nothing.
 */
export function searchResultProblems(html, lang) {
  const links = searchResultLinks(html);
  if (links.length === 0) return ["no search results"];
  const problems = [];
  for (const href of links) {
    if (href === null || href === "") problems.push("a result has no href");
    else if (UUID.test(href.replace(/^\/it(?=\/)/, ""))) problems.push(`a result links ${href}, not its alias`);
    else if (lang === "it" && !href.startsWith("/it/")) problems.push(`a result links ${href}, outside /it/`);
    else if (lang !== "it" && href.startsWith("/it/")) problems.push(`a result links the Italian ${href}`);
  }
  return problems;
}
