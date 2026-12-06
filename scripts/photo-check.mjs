// The rules for the photo on the Jeremy Andrews page, as plain functions, so
// they can be tested without a browser or a site. scripts/crawl.mjs applies
// them to the served page and to the image its address returns.
//
// The photo is a media item (config/item.0193b000-0006-7000-8000-000000000001.yml)
// referenced by the page's field_photo and shown in the `w640` image style.
// A fresh import has to produce all of it: the element, its alt text, an
// address on the site's own image style route, and a real image behind it.

// The addresses the page answers at, each of which shows the photo.
export const PHOTO_PAGES = ["/about", "/it/about"];

export const PHOTO_ALT =
  "Jeremy Andrews in a rain hat and life vest on a boat in Alaska, making a face";

// The style the page type's field_photo names, and the width it makes.
export const PHOTO_STYLE = "w640";
export const PHOTO_WIDTH = 640;

// What is wrong with the photo elements found on a page: each `{src, alt}` of
// an `img` inside `.page-photo`. Returns the problems and, when there are none,
// the image's absolute address to fetch.
export function photoElementProblems(path, images, origin) {
  if (images.length !== 1) {
    return { problems: [`${path}  expected one photo, found ${images.length}`], url: null };
  }
  const [{ src, alt }] = images;
  const problems = [];
  if (alt !== PHOTO_ALT) problems.push(`${path}  photo alt is "${alt ?? ""}"`);
  let url = null;
  try {
    url = new URL(src ?? "", origin + path);
  } catch {
    problems.push(`${path}  photo src unparseable "${src}"`);
  }
  if (url && url.origin !== origin) problems.push(`${path}  photo is served off the site: ${url.href}`);
  if (url && !url.pathname.startsWith(`/files/styles/${PHOTO_STYLE}/`)) {
    problems.push(`${path}  photo is not the ${PHOTO_STYLE} style of a managed file: ${url.pathname}`);
  }
  return { problems, url: problems.length ? null : url.href };
}

// The width a baseline or progressive JPEG declares in its frame header, or
// null when `bytes` is not a JPEG or has no frame header.
export function jpegWidth(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = (b[i + 2] << 8) | b[i + 3];
    // SOF0 to SOF15, except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return (b[i + 7] << 8) | b[i + 8];
    }
    i += 2 + length;
  }
  return null;
}

// What is wrong with the image the photo's address returned.
export function photoResponseProblems(url, status, contentType, bytes) {
  if (status !== 200) return [`${url}  answered ${status}`];
  const problems = [];
  if (!String(contentType ?? "").startsWith("image/jpeg")) {
    problems.push(`${url}  is ${contentType ?? "no type"}, not image/jpeg`);
  }
  const width = jpegWidth(bytes);
  if (width === null) problems.push(`${url}  is not a JPEG`);
  else if (width !== PHOTO_WIDTH) problems.push(`${url}  is ${width} pixels wide, not ${PHOTO_WIDTH}`);
  return problems;
}
