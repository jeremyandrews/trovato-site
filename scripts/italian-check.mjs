// Rules for `npm run italian`: an Italian page shows its interface in Italian.
//
// The page is read in the browser into a snapshot (see `snapshotInPage`), and
// the rules here judge the snapshot, so they can be tested without a site.
//
// What counts as the interface: the header (with the main menu and the search
// box), the footer (with its menu), the breadcrumb, the sidebar, the front
// page's recent posts, a listing's heading, description and links, a post's
// byline and footer, and the comments. Not the content: a post written in
// English is English on an Italian page until it is translated, and the titles
// of English posts in "Recent posts" are content too, so `.front-listing__link`
// is left out, as is the breadcrumb's last crumb, which is the page's title. Text inside an element marked `lang="en"` is also left out,
// because it says it is English on purpose: the link to the English page.

// The English the site's templates print, by the strings themselves. A page
// that shows one of these where Italian is expected has an untranslated
// string. Kept beside the templates' Italian, so a new English string in a
// template should be added here too.
export const ENGLISH_CHROME = [
  "Why",
  "Get started",
  "Learn",
  "News",
  "Community",
  "Accessibility",
  "Search",
  "Contact",
  "Log in",
  "Log out",
  "Profile",
  "Admin",
  "Site",
  "Built with",
  "Recent posts",
  "Skip to main content",
  "Comments",
  "One comment",
  "All posts",
  "All news",
  "Archive",
  "Every post, by year",
  "Documentation",
  "Blog Post",
  "Filter pages",
  "min read",
  "A content management system",
  // An English date: the date filter writes English month names.
  "January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December",
];

// Short English words that Italian does not use. Any of them in the interface
// of an Italian page is a sentence left in English, whatever the sentence.
export const ENGLISH_WORDS = [
  "the", "and", "of", "to", "is", "are", "for", "with", "on", "by", "your",
  "this", "that", "from", "or", "be", "has", "runs", "how", "what", "posts",
];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/// English found in `text`: the chrome strings and the English words, each
/// once, as whole words.
export function englishIn(text) {
  const found = new Set();
  for (const phrase of ENGLISH_CHROME) {
    if (new RegExp(`(^|[^\\p{L}])${escape(phrase)}($|[^\\p{L}])`, "u").test(text)) found.add(phrase);
  }
  const words = text.toLowerCase().split(/[^\p{L}]+/u);
  for (const w of ENGLISH_WORDS) if (words.includes(w)) found.add(w);
  return [...found];
}

/// The regions an Italian page must have, by page.
export function requiredRegions(path) {
  const need = ["header", "footer"];
  if (path === "/it/") need.push("recent posts");
  return need;
}

/// Problems with one Italian page's snapshot.
///
///   snap: { lang, title, regions: { [name]: text }, wrongLanguage: [text],
///           postLinks: [text] }
///   expected: { path, title } where a null title is not checked (an English
///             post served at an Italian address keeps its own title)
///   translated: Map of English title to Italian title, for every post the
///               site translates. A post in "Recent posts" whose English
///               title is in it must be shown under its Italian one.
export function italianProblems(snap, expected, translated = new Map()) {
  const problems = [];
  if (snap.lang !== "it") problems.push(`<html lang="${snap.lang}">, expected "it"`);
  if (expected.title !== null && snap.title !== expected.title) {
    problems.push(`<title> is "${snap.title}", expected "${expected.title}"`);
  }
  for (const name of requiredRegions(expected.path)) {
    if (!(name in snap.regions)) problems.push(`no ${name} on the page`);
  }
  for (const [name, text] of Object.entries(snap.regions)) {
    const english = englishIn(text);
    if (english.length) problems.push(`English in the ${name}: ${english.map((e) => `"${e}"`).join(", ")}`);
  }
  for (const text of snap.wrongLanguage) problems.push(`an English string is showing: "${text}"`);
  for (const text of snap.postLinks ?? []) {
    if (translated.has(text)) {
      problems.push(`"Recent posts" lists "${text}", which is translated as "${translated.get(text)}"`);
    }
  }
  return problems;
}

/// Every translation the site ships, as item id, then language, then
/// `{title, fields}`, from `files`: a Map of each
/// `item_translation.<item>.<language>.yml` file name to its text. The files
/// are comment lines and then one JSON object, which is YAML too.
export function siteTranslations(files) {
  const out = {};
  for (const [name, text] of files) {
    const json = text.split("\n").filter((l) => !l.startsWith("#")).join("\n");
    const t = JSON.parse(json);
    if (name !== `item_translation.${t.item_id}.${t.language}.yml`) {
      throw new Error(`${name} holds ${t.item_id} in ${t.language}`);
    }
    (out[t.item_id] ??= {})[t.language] = { title: t.title, fields: t.fields };
  }
  return out;
}

/// English title to Italian title for every translated blog post and news
/// item, from the site's translations and the items' own config.
///
///   translations: what `siteTranslations` returns
///   items: Map of item id to its config file's text
export function translatedTitles(translations, items) {
  const titles = new Map();
  for (const [id, languages] of Object.entries(translations)) {
    const it = languages?.it?.title;
    const text = items.get(id);
    if (!it || !text || !/^type: (blog|news)$/m.test(text)) continue;
    const en = text.match(/^title: (.*)$/m)?.[1]?.trim().replace(/^'(.*)'$/, "$1");
    if (en) titles.set(en, it);
  }
  return titles;
}

/// Problems with one English page's snapshot: the English interface is
/// untouched by the Italian one.
export function englishProblems(snap, expected) {
  const problems = [];
  if (snap.lang !== "en") problems.push(`<html lang="${snap.lang}">, expected "en"`);
  if (snap.title !== expected.title) problems.push(`<title> is "${snap.title}", expected "${expected.title}"`);
  for (const text of snap.wrongLanguage) problems.push(`an Italian string is showing: "${text}"`);
  return problems;
}

/// Read the page. Runs in the browser, so it uses nothing from this module.
export function snapshotInPage() {
  const REGIONS = {
    header: "body > header",
    footer: "body > footer",
    "skip link": ".skip-link",
    breadcrumb: "nav.breadcrumb",
    sidebar: ".page-sidebar",
    "recent posts": ".front-listing",
    "listing heading": ".listing > h1",
    "listing description": ".listing__description",
    "listing links": ".listing__more",
    "listing dates": ".teaser__meta",
    byline: ".item__meta",
    "post footer": ".item__footer",
    comments: ".comments",
  };
  // Content, not interface: the titles of posts in "Recent posts" (checked on
  // their own, below), the current page's own title as the breadcrumb's last
  // crumb, and what a reader wrote in a comment, under their own name.
  const SKIP =
    '.front-listing__link, .breadcrumb [aria-current="page"], .comment__body, .comment__author';
  const lang = document.documentElement.lang;
  const shown = (el) => {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
    }
    return true;
  };
  const textOf = (root) => {
    const parts = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim()) continue;
      if (el.closest("script, style, " + SKIP)) continue;
      const marked = el.closest("[lang]");
      if (marked && marked !== document.documentElement && marked.getAttribute("lang") !== lang) continue;
      if (!shown(el)) continue;
      parts.push(n.textContent.trim());
    }
    // Words a reader sees or hears that are not text nodes: a placeholder, a
    // button's value, and a landmark's or control's accessible label.
    for (const el of [root, ...root.querySelectorAll("[placeholder], [aria-label], input[type=submit][value], input[type=button][value]")]) {
      if (el.closest(SKIP) || !shown(el)) continue;
      const marked = el.closest("[lang]");
      if (marked && marked !== document.documentElement && marked.getAttribute("lang") !== lang) continue;
      for (const attr of ["placeholder", "aria-label", "value"]) {
        const v = el.getAttribute(attr);
        if (v && (attr !== "value" || el.matches("input[type=submit], input[type=button]"))) parts.push(v.trim());
      }
    }
    return parts.join(" ").replace(/\s+/g, " ");
  };
  const regions = {};
  for (const [name, selector] of Object.entries(REGIONS)) {
    const els = [...document.querySelectorAll(selector)];
    if (els.length) regions[name] = els.map(textOf).join(" ");
  }
  const other = lang === "it" ? "en" : "it";
  const wrongLanguage = [...document.querySelectorAll(`.l10n[lang="${other}"]`)]
    .filter(shown)
    .map((e) => e.textContent.trim());
  const postLinks = [...document.querySelectorAll(".front-listing__link")]
    .filter(shown)
    .map((e) => e.textContent.trim());
  return { lang, title: document.title, regions, wrongLanguage, postLinks };
}
