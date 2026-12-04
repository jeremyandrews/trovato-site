// The rules scripts/drupal.mjs holds the site to, as plain functions, so they
// can be tested without a browser or a site.
//
// The rule: the site describes Trovato in its own terms. One page, /why, says
// where the content model came from, and it is the only page that names Drupal,
// in English and in Italian. Every other page, the /learn mirror of the kernel's
// documents included, must not: not in its text and not in its <title>.

// The two addresses allowed to name it: /why and its Italian translation.
export const ALLOWED = new Set(["/why", "/it/why"]);

const WORD = /drupal/i;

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

export { WORD };
