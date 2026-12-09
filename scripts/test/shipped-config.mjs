// What this repository ships, read from its own config, for the tests: the
// front page gallery and the /why body, in English (the item) and Italian
// (the translations variable). Not a test file itself.
import { readFileSync } from "node:fs";
import { gallerySlides } from "../front-check.mjs";

const root = new URL("../../config/", import.meta.url);

// The variable's value is a JSON object written after `value:`; read it as
// JSON, so the tests do not depend on how the file is laid out.
function translations() {
  const text = readFileSync(new URL("variable.plugin.trovato_site.site_translations.yml", root), "utf8");
  return JSON.parse(text.slice(text.indexOf("{", text.search(/^value:/m))));
}

/** The front page's `proof` field in `lang` ("en" or "it"), the gallery in it. */
export function shippedGallery(lang) {
  if (lang === "en") return readFileSync(new URL("item.0193b000-0000-7000-8000-000000000001.yml", root), "utf8");
  return translations()["0193b000-0000-7000-8000-000000000001"].it.fields.proof;
}

/** The /why body in `lang`. */
export function shippedWhy(lang) {
  if (lang === "en") {
    const text = readFileSync(new URL("item.0193b000-0003-7000-8000-000000000001.yml", root), "utf8");
    return text.slice(text.indexOf("value: |"));
  }
  return translations()["0193b000-0003-7000-8000-000000000001"].it.fields.body.value;
}

/**
 * A gallery of exactly nine slides whose ninth was added the way a person
 * adds one: by copying the last `<figure>` in the config and changing its
 * file to `/static/screenshots/added-9.webp`. The first eight come from the
 * shipped gallery in `lang` (or from `html`), cut to eight if it has more,
 * or padded the same way if it has fewer, so the fixture holds whatever
 * number of slides the config ships, four to twelve.
 */
export function ninthSlideGallery(lang, html = shippedGallery(lang)) {
  const slides = gallerySlides(html);
  const first = html.indexOf(slides[0]);
  const end = html.lastIndexOf(slides[slides.length - 1]) + slides[slides.length - 1].length;
  const kept = slides.slice(0, 8);
  const copy = (n) => {
    const last = kept[kept.length - 1];
    const src = last.match(/\ssrc="([^"]*)"/)[1];
    return last.replaceAll(src, `/static/screenshots/added-${n}.webp`);
  };
  while (kept.length < 8) kept.push(copy(kept.length + 1));
  kept.push(copy(9));
  return html.slice(0, first) + kept.join("\n") + html.slice(end);
}
