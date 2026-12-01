// Character references that reached the reader as text.
//
// A stored body is HTML, and HTML writes an apostrophe as `&#8217;` as often as
// it writes it as `’`. Printed as HTML that is the same character. Printed as
// text, through a filter that strips tags and leaves references alone, it is
// seven characters of markup the reader has to look at, which is what the blog
// and news teasers showed until C23. The browser decodes every reference it is
// given once, so a reference that survives into a page's visible text was
// escaped twice on the way there, and that is always a bug.
//
// Three shapes: decimal (`&#8217;`), hexadecimal (`&#x2019;`) and named
// (`&amp;`, `&rsquo;`). A bare `&` followed by a space is ordinary prose and is
// not matched.
const REFERENCE = /&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g;

/** Every character reference in `text`, in order, as written. */
export function characterReferences(text) {
  return [...String(text ?? "").matchAll(REFERENCE)].map((m) => m[0]);
}

/** The crawl's problem line for `path` when its text shows a reference, else null. */
export function referenceProblem(path, text) {
  const refs = characterReferences(text);
  if (!refs.length) return null;
  const shown = [...new Set(refs)].slice(0, 5).join(" ");
  return (
    `character reference shown as text  ${path}  (${refs.length}: ${shown}; ` +
    `print stored HTML with plain_text, not striptags)`
  );
}

// The pages whose teasers print stored HTML as text: the two listings in both
// languages, the archive, and the front page's own listing.
export const TEASER_PAGES = ["/", "/blog", "/blog/archive", "/news", "/it/blog", "/it/news"];

/**
 * The teaser pages the crawl has not visited, to be checked on their own.
 * They are not start paths: a page reached only through one of them would
 * count as reachable from the front page when it is not.
 */
export function teaserPagesNotReached(seen) {
  return TEASER_PAGES.filter((path) => !seen.has(path));
}
