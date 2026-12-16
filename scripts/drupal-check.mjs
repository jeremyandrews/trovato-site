// The rules scripts/drupal.mjs holds the site to, as plain functions, so they
// can be tested without a browser or a site.
//
// The rule: the site describes Trovato in its own terms. Two pages may name
// Drupal. /why says where the content model came from, in English and in
// Italian. The Jeremy Andrews page tells his story, and Drupal is a large part
// of it. Every other page, the /learn mirror of the kernel's documents
// included, must not: not in its text and not in its <title>.

// The addresses allowed to name it, each exact: /why and its Italian
// translation, and every address the Jeremy Andrews page (item
// 0193b000-0003-7000-8000-000000000009) answers at, in English and under /it/.
// It has two aliases, /about (the canonical one) and /authors/jeremy-andrews.
// It has no Italian translation, so its /it/ addresses show the English text.
export const ALLOWED = new Set([
  "/why",
  "/it/why",
  "/about",
  "/it/about",
  "/authors/jeremy-andrews",
  "/it/authors/jeremy-andrews",
]);

const WORD = /drupal/i;

// Whether a sitemap is an index of other sitemaps rather than a list of pages.
// The kernel's /sitemap.xml is one: it names sitemap-items-N.xml and
// sitemap-pages.xml, and the pages are in those.
export function isSitemapIndex(xml) {
  return /<sitemapindex[\s>]/.test(String(xml));
}

// Every `<loc>` in a sitemap, as written, with `&amp;` read back as `&`.
export function sitemapLocs(xml) {
  return [...String(xml).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replaceAll("&amp;", "&"));
}

// The path of an absolute URL, or null for anything that is not one.
function absolutePath(loc) {
  if (!/^https?:\/\//.test(loc)) return null;
  try {
    const url = new URL(loc);
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

// Read /sitemap.xml and every sitemap it names, each once, however the index
// refers to them, so an index that names itself or names a child twice ends.
// `fetchText(path)` resolves to { status, text }. Returns every page loc, in
// order and with repeats kept so the inventory can see them, and the
// problems met on the way.
export async function readSitemaps(fetchText, start = "/sitemap.xml") {
  const seen = new Set();
  const locs = [];
  const problems = [];
  const queue = [start];
  while (queue.length) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    seen.add(path);
    const { status, text } = await fetchText(path);
    if (status !== 200) {
      problems.push(`${path} answered ${status}`);
      continue;
    }
    if (!isSitemapIndex(text)) {
      locs.push(...sitemapLocs(text));
      continue;
    }
    for (const child of sitemapLocs(text)) {
      const childPath = absolutePath(child);
      if (childPath === null) problems.push(`${path} names a sitemap that is not an absolute URL: ${child}`);
      else queue.push(childPath);
    }
  }
  return { locs, problems };
}

// The English url_alias files, as a map from each source to its aliases. A
// file is the text of one url_alias YAML file.
export function aliasSources(files) {
  const out = new Map();
  for (const text of files) {
    const field = (name) => new RegExp(`^${name}:\\s*'?([^'\\s]+)'?\\s*$`, "m").exec(text)?.[1];
    const source = field("source");
    const alias = field("alias");
    if (!source || !alias || field("language") !== "en") continue;
    if (!out.has(source)) out.set(source, []);
    out.get(source).push(alias);
  }
  return out;
}

// What is wrong with the pages a sitemap lists: a loc that is not an absolute
// URL, a page listed twice, the front page not listed exactly once, and a page
// the config gives an English alias that is listed under none of its aliases.
export function sitemapInventoryProblems(locs, sources) {
  const problems = [];
  const count = new Map();
  for (const loc of locs) {
    const path = absolutePath(loc);
    if (path === null) {
      problems.push(`sitemap loc is not an absolute URL: ${loc}`);
      continue;
    }
    count.set(path, (count.get(path) ?? 0) + 1);
  }
  for (const [path, n] of count) {
    if (n > 1) problems.push(`sitemap lists ${path} ${n} times`);
  }
  if (!count.has("/")) problems.push("sitemap does not list /");
  for (const [source, aliases] of sources) {
    if (!aliases.some((a) => count.has(a))) {
      problems.push(`sitemap lists no address of ${source} (${aliases.join(", ")})`);
    }
  }
  return problems;
}

// The paths a sitemap lists, in order and without repeats. The sitemap names
// the host the site is configured for (https://trovato.rs), not the one the
// check runs against, so only the path is kept.
export function sitemapPaths(xml) {
  const out = [];
  for (const match of String(xml).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    let path;
    try {
      const url = new URL(match[1].replaceAll("&amp;", "&"));
      path = url.pathname + url.search;
    } catch {
      continue;
    }
    if (!out.includes(path)) out.push(path);
  }
  return out;
}

// The docs pages, from the url_alias files the import wrote into config/docs.
// A file is the text of one url_alias YAML file.
export function docsPaths(files) {
  const out = [];
  for (const text of files) {
    const alias = /^alias:\s*'?([^'\s]+)'?\s*$/m.exec(text)?.[1];
    if (alias && alias.startsWith("/learn/") && !out.includes(alias)) out.push(alias);
  }
  return out.sort();
}

// The Italian address of an English path: "/" is "/it/", anything else gets the
// prefix. A path already in Italian is returned as it is.
export function italian(path) {
  if (path === "/it" || path.startsWith("/it/")) return path;
  return path === "/" ? "/it/" : `/it${path}`;
}

// Every address the check reads: each page in both languages, English first,
// each once.
export function addresses(paths) {
  const out = [];
  for (const path of paths) {
    for (const p of [path, italian(path)]) {
      if (!out.includes(p)) out.push(p);
    }
  }
  return out;
}

// What is wrong with one page: a line per place the word appears, naming the
// page, whether it was the title or the text, and the words around it. Nothing
// for an allowed address.
export function drupalProblems(path, title, text) {
  const bare = path.split("?")[0].replace(/\/$/, "") || "/";
  if (ALLOWED.has(bare)) return [];
  const problems = [];
  if (WORD.test(String(title ?? ""))) {
    problems.push(`${path}  <title>: "${String(title).trim()}"`);
  }
  const body = String(text ?? "");
  for (const match of body.matchAll(/drupal/gi)) {
    const from = Math.max(0, match.index - 50);
    const around = body.slice(from, match.index + 56).replace(/\s+/g, " ").trim();
    problems.push(`${path}  text: "…${around}…"`);
  }
  return problems;
}

// Whether a page the site must serve came back as one. A 404 on an Italian
// address the site does not translate is still a page the reader can reach
// only by typing it, so it is reported rather than skipped.
export function statusProblem(path, status) {
  return status >= 200 && status < 400 ? null : `${status}  ${path}`;
}

// What the browser may fetch while the check runs: a document on the site's own
// origin and nothing else. Anything off the origin, a redirect hop or a frame
// included, is refused before it is sent and reported; a stylesheet, script or
// image on the origin is refused quietly, because the kernel rate-limits every
// GET and the text and title are in the HTML.
//
// Returns "continue", "skip" (refuse, nothing wrong) or "off-origin".
export function requestVerdict(url, resourceType, origin) {
  let target;
  try {
    target = new URL(url);
  } catch {
    return "off-origin";
  }
  if (target.origin !== origin) return "off-origin";
  return resourceType === "document" ? "continue" : "skip";
}

// Where a response redirects to, as an absolute URL, or null when it does not.
// The check follows redirects itself so that every hop passes requestVerdict
// before it is fetched: a browser follows a redirect it was handed without
// asking the route again.
export function redirectTarget(status, location, url) {
  if (status < 300 || status >= 400 || !location) return null;
  try {
    return new URL(location, url).href;
  } catch {
    return null;
  }
}

export { WORD };
