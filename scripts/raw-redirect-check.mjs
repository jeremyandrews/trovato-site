// The old raw markdown addresses, /learn/raw/<slug>, answer a permanent
// redirect to the static file the docs importer writes,
// /static/docs/raw/<slug>.md. scripts/crawl.mjs asks for each one without
// following it; the rule is here so it can be tested without a site.

// The old address and the new one for a docs page's slug.
export function rawAddresses(slug) {
  return { from: `/learn/raw/${slug}`, to: `/static/docs/raw/${slug}.md` };
}

// The slugs of the docs pages, from their /learn/<slug> paths.
export function docsSlugs(paths) {
  return paths.map((p) => /^\/learn\/([a-z0-9-]+)$/.exec(p)?.[1]).filter(Boolean);
}

// What is wrong with the answer to an old address, or null. `location` may be
// a path or an absolute URL on the site's own origin.
export function rawRedirectProblem(slug, status, location, origin) {
  const { from, to } = rawAddresses(slug);
  if (status !== 301) return `${from} answered ${status}, not a permanent redirect`;
  let target;
  try {
    target = new URL(location ?? "", origin);
  } catch {
    return `${from} redirects to an address that is not one: ${location}`;
  }
  if (target.origin !== origin || target.pathname !== to || target.search !== "") {
    return `${from} redirects to ${location}, not ${to}`;
  }
  return null;
}
