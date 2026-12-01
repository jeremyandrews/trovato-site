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
///   snap: { lang, title, regions: { [name]: text }, wrongLanguage: [text] }
///   expected: { path, title } where a null title is not checked (an English
///             post served at an Italian address keeps its own title)
export function italianProblems(snap, expected) {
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
  return problems;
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
  // Content, not interface: the titles of posts in "Recent posts", and the
  // current page's own title as the breadcrumb's last crumb.
  const SKIP = '.front-listing__link, .breadcrumb [aria-current="page"]';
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
  return { lang, title: document.title, regions, wrongLanguage };
}
