// The rules scripts/header.mjs holds the site header to, as plain functions
// over what the browser measures, so they can be tested without a browser.

// The share of the window a header in view may take on a screen where it is
// not meant to stick. The header sticks from 64rem; below that it is three or
// four rows, and sticking it would cost a reader a fifth to a quarter of
// every screen.
export const MAX_SHARE_UNSTUCK = 0.15;

// Runs in the page (passed to page.evaluate), so it uses nothing from here.
// What the header looks like in the window now. `body > header` is the
// element that sticks; `.site-header` is the bar drawn inside it.
export function measureHeader() {
  const header = document.querySelector("body > header");
  if (!header) return null;
  const r = header.getBoundingClientRect();
  const bar = header.querySelector(".site-header");
  // The point a reader would look at: the middle of the bar, in the window.
  const y = Math.min(Math.max(r.top + r.height / 2, 0), window.innerHeight - 1);
  const at = document.elementFromPoint(window.innerWidth / 2, y);
  const bg = bar ? getComputedStyle(bar).backgroundColor : "";
  // rgb() is opaque; rgba() and color(… / a) carry an alpha.
  const alpha = /rgba?\(([^)]+)\)/.exec(bg)?.[1].split(",")[3];
  const slash = /\/\s*([\d.]+)\s*\)/.exec(bg)?.[1];
  return {
    top: r.top,
    bottom: r.bottom,
    height: r.height,
    scrollY: window.scrollY,
    // How far the page can scroll at all.
    maxScroll: document.documentElement.scrollHeight - window.innerHeight,
    viewportHeight: window.innerHeight,
    hit: !!at && header.contains(at),
    opaque: Number(alpha ?? slash ?? 1) === 1 && bg !== "transparent",
    visible: getComputedStyle(header).visibility !== "hidden" && r.height > 0,
  };
}

// What is wrong with the header after the page has been scrolled down.
// `sticky` is whether the header is meant to stick at this width. `scroll`
// is how far the page was asked to scroll: a page that must be that long
// (`full`) fails when it stopped short; a page allowed to be shorter must
// have scrolled to its end, and at least 100px.
export function stickyProblems(m, { sticky, scroll = 1500, full = true }) {
  if (!m) return ["no `body > header` on the page"];
  const problems = [];
  if (full && m.scrollY < scroll - 1) {
    problems.push(`the page scrolled to ${Math.round(m.scrollY)}px, not ${scroll}px`);
  } else if (!full && (m.scrollY < 100 || m.scrollY < Math.min(scroll, m.maxScroll) - 1)) {
    problems.push(`the page only scrolled to ${Math.round(m.scrollY)}px, too short to tell`);
  }
  if (sticky) {
    if (Math.abs(m.top) > 0.5) problems.push(`the header's top is at ${Math.round(m.top)}px, not 0`);
    if (!m.visible) problems.push("the header is not visible");
    if (!m.hit) problems.push("something is drawn over the header");
    if (!m.opaque) problems.push("the header's background is see through");
  } else if (m.bottom > 0 && m.height / m.viewportHeight > MAX_SHARE_UNSTUCK) {
    problems.push(
      `the header stays in view and takes ${Math.round((100 * m.height) / m.viewportHeight)}% of the window, ` +
        `more than ${Math.round(100 * MAX_SHARE_UNSTUCK)}%`,
    );
  }
  return problems;
}

// A console error that only says a request was rate limited. The gates
// retry a 429 (and drop it from the failed responses they report), so the
// message it leaves in the console is not an error in the page.
export function isRateLimitMessage(text) {
  return /status of 429\b/.test(text);
}
