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
 * The shipped gallery in `lang`, grown to nine slides the way a person adds
 * one: by copying the last `<figure>` in the config and changing its file.
 * Nothing else changes, which is the point.
 */
export function ninthSlideGallery(lang) {
  const html = shippedGallery(lang);
  const slides = gallerySlides(html);
  const last = slides[slides.length - 1];
  const lastSrc = last.match(/\ssrc="([^"]*)"/)[1];
  let added = "";
  for (let n = slides.length + 1; n <= 9; n++) {
    added += "\n" + last.replaceAll(lastSrc, `/static/screenshots/added-${n}.webp`);
  }
  const close = html.lastIndexOf("</figure>") + "</figure>".length;
  return html.slice(0, close) + added + html.slice(close);
}
