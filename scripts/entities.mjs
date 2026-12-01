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

// The pages whose teasers print stored HTML as text: the two listings in both
// languages, the archive, and the front page's own listing.
export const TEASER_PAGES = ["/", "/blog", "/blog/archive", "/news", "/it/blog", "/it/news"];
