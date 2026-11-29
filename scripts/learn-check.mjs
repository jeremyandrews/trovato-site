// The rules scripts/learn.mjs holds /learn to, as plain functions over a
// snapshot the browser takes, so they can be tested without a browser.
//
// A snapshot is what `snapshot()` below returns when it runs in the page:
//
//   {
//     lang: "en",
//     jumps: [{ href: "#start", visible: true }],
//     sections: [{ key, id, visible, cards: [{ title, summary, step, visible }] }],
//     filterVisible: true,
//     noneVisible: false,
//     wrongLanguage: ["Sezioni"],   // visible l10n strings in the other language
//     heading: { text: "Learn", lang: "en" },          // as shown, and its language
//     description: { text: "The Trovato …", lang: "en" },
//   }

// Runs in the page (passed to page.evaluate), so it uses nothing from here.
export function snapshot() {
  const shown = (el) => !!el && el.getClientRects().length > 0;
  const root = document.querySelector("[data-docs-index]");
  const lang = document.documentElement.lang;
  // What a reader sees in `el` and the language it is marked as: the shown
  // `.l10n` span's own `lang` when there is one, else the nearest `lang`.
  const said = (el) => {
    if (!el) return null;
    const span = [...el.querySelectorAll(".l10n")].find(shown);
    return { text: el.innerText.trim(), lang: (span ?? el).closest("[lang]")?.lang ?? "" };
  };
  return {
    lang,
    jumps: [...document.querySelectorAll(".docs-index__jump a")].map((a) => ({
      href: a.getAttribute("href"),
      visible: shown(a),
    })),
    sections: [...document.querySelectorAll("[data-docs-section]")].map((s) => ({
      key: s.dataset.docsSection,
      id: s.querySelector("h2")?.id ?? "",
      visible: shown(s),
      cards: [...s.querySelectorAll("[data-docs-card]")].map((c) => ({
        title: c.querySelector("[data-docs-title]")?.textContent.trim() ?? "",
        summary: c.querySelector("[data-docs-summary]")?.textContent.trim() ?? "",
        step: c.dataset.step ? Number(c.dataset.step) : null,
        number: c.querySelector(".docs-index__number")?.textContent.trim() ?? null,
        visible: shown(c),
      })),
    })),
    filterVisible: shown(root?.querySelector("[data-docs-filter]")),
    noneVisible: shown(root?.querySelector("[data-docs-none]")),
    wrongLanguage: [...document.querySelectorAll(".l10n")]
      .filter((el) => el.lang !== (lang === "it" ? "it" : "en") && shown(el))
      .map((el) => el.textContent.trim()),
    heading: said(root?.querySelector("h1")),
    description: said(root?.querySelector(".listing__description")),
  };
}

// What the index must list, read from the mirrored items in config/docs:
// each section's key and how many documents it holds, in reading order.
// Independent of the page, so a section or card that is missing from every
// render of it is still missed. `texts` is the content of each item file.
export function inventoryFrom(texts) {
  const sections = new Map();
  for (const text of texts) {
    if (!/^type: docs$/m.test(text)) continue;
    const key = text.match(/^ {2}section_key: (\S+)$/m)?.[1];
    const weight = Number(text.match(/^ {2}weight: (\d+)$/m)?.[1]);
    if (!key) continue;
    const s = sections.get(key) ?? { key, count: 0, first: Infinity };
    s.count += 1;
    s.first = Math.min(s.first, weight);
    sections.set(key, s);
  }
  return [...sections.values()].sort((a, b) => a.first - b.first).map(({ key, count }) => ({ key, count }));
}

// Where a jump link left its heading. `top` is the heading's top in the
// window, `headerBottom` where the site header ends in the window (0 once
// it has scrolled away), and `hit` whether the point at the heading's middle is the heading
// itself rather than something drawn over it.
// `headerExpected` is true where the header is meant to stick (64rem and
// wider): there a header that has scrolled away is itself a problem, so a
// sticky rule that does not stick cannot pass as one that is not needed.
export function landingProblems(id, { top, headerBottom, hit }, { headerExpected = false } = {}) {
  const problems = [];
  if (headerExpected && headerBottom <= 0) problems.push(`#${id}: the header is not in view where the heading lands`);
  if (!hit) problems.push(`#${id} is covered where it lands`);
  if (top < headerBottom - 1) problems.push(`#${id} lands at ${Math.round(top)}px, under the header ending at ${Math.round(headerBottom)}px`);
  if (top > headerBottom + 200) problems.push(`#${id} lands at ${Math.round(top)}px, too far below the header`);
  return problems;
}

// What is wrong with the page as first rendered, with every card showing.
// `lang` is the language the address asks for; `expected` is the inventory.
export function structureProblems(snap, { tutorialSteps = 10, lang = null, expected = null } = {}) {
  const problems = [];
  if (snap.sections.length === 0) problems.push("no sections");
  if (lang && snap.lang !== lang) problems.push(`the page is in "${snap.lang}", not "${lang}"`);
  if (expected) {
    const got = snap.sections.map((s) => `${s.key} ${s.cards.length}`).join(", ");
    const want = expected.map((s) => `${s.key} ${s.count}`).join(", ");
    if (got !== want) problems.push(`sections are [${got}], not [${want}]`);
  }

  const ids = snap.sections.map((s) => s.id);
  for (const s of snap.sections) {
    if (!s.id) problems.push(`section ${s.key} has no heading anchor`);
    const links = snap.jumps.filter((j) => j.href === `#${s.id}`);
    if (links.length !== 1) problems.push(`section ${s.key} has ${links.length} jump links, not 1`);
    if (s.cards.length === 0) problems.push(`section ${s.key} has no cards`);
    for (const c of s.cards) {
      if (!c.title) problems.push(`a card in ${s.key} has no title`);
      if (!c.summary) problems.push(`"${c.title}" has no summary`);
      if (!c.visible) problems.push(`"${c.title}" is not shown`);
    }
  }
  if (new Set(ids).size !== ids.length) problems.push("two sections share an anchor");
  for (const j of snap.jumps) {
    if (!ids.includes(j.href.slice(1))) problems.push(`jump link ${j.href} has no section`);
  }

  const tutorial = snap.sections.find((s) => s.key === "tutorial");
  if (!tutorial) {
    problems.push("no tutorial section");
  } else {
    const steps = tutorial.cards.map((c) => c.step);
    const want = Array.from({ length: tutorialSteps }, (_, i) => i + 1);
    if (JSON.stringify(steps) !== JSON.stringify(want)) {
      problems.push(`tutorial steps are ${JSON.stringify(steps)}, not 1 to ${tutorialSteps} in order`);
    }
    const shownNumbers = tutorial.cards.map((c) => Number(c.number));
    if (JSON.stringify(shownNumbers) !== JSON.stringify(want)) {
      problems.push(`tutorial shows the numbers ${JSON.stringify(shownNumbers)}`);
    }
  }

  if (snap.noneVisible) problems.push("the no match message shows with nothing typed");
  for (const text of snap.wrongLanguage) {
    problems.push(`"${text}" shows on the ${snap.lang} page`);
  }
  return problems;
}

// After typing `term`: what is wrong with what the filter left showing.
export function filterProblems(snap, term) {
  const problems = [];
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  for (const s of snap.sections) {
    const here = s.cards.filter((c) => c.visible);
    shown += here.length;
    for (const c of here) {
      const text = `${c.title} ${c.summary}`.toLowerCase();
      if (!words.every((w) => text.includes(w))) problems.push(`"${c.title}" shows for "${term}"`);
    }
    for (const c of s.cards.filter((c) => !c.visible)) {
      const text = `${c.title} ${c.summary}`.toLowerCase();
      if (words.every((w) => text.includes(w))) problems.push(`"${c.title}" is hidden for "${term}"`);
    }
    if (s.visible !== here.length > 0) {
      problems.push(`section ${s.key} is ${s.visible ? "shown" : "hidden"} with ${here.length} cards`);
    }
    const jump = snap.jumps.find((j) => j.href === `#${s.id}`);
    if (jump && jump.visible !== here.length > 0) {
      problems.push(`jump link to ${s.key} is ${jump.visible ? "shown" : "hidden"} with ${here.length} cards`);
    }
  }
  if (snap.noneVisible !== (shown === 0)) {
    problems.push(`the no match message is ${snap.noneVisible ? "shown" : "hidden"} with ${shown} cards`);
  }
  return problems;
}

// The titles left showing, for the report.
export function visibleTitles(snap) {
  return snap.sections.flatMap((s) => s.cards.filter((c) => c.visible).map((c) => c.title));
}

// English words that have no place in the Italian heading or description.
const ENGLISH = /\b(the|learn|documentation|copied|from|carries|yet)\b/i;

// The page heading and the description under it: shown in the page's
// language and marked as it. On /it/learn neither may be the English text.
// `expected`, when given, is `{ heading, description }`, the exact words the
// page must show, read from the configuration the import wrote.
export function headingProblems(snap, expected = null) {
  const problems = [];
  const want = snap.lang === "it" ? "it" : "en";
  for (const [name, part] of [["heading", snap.heading], ["description", snap.description]]) {
    if (!part || !part.text) {
      problems.push(`no ${name}`);
      continue;
    }
    if (part.lang !== want) problems.push(`the ${name} "${part.text}" is marked lang="${part.lang}" on the ${want} page`);
    if (want === "it" && ENGLISH.test(part.text)) problems.push(`the ${name} on the it page is English: "${part.text}"`);
    if (expected?.[name] && part.text !== expected[name]) {
      problems.push(`the ${name} reads "${part.text}", not "${expected[name]}"`);
    }
  }
  return problems;
}

// The heading and description each language must show, from the text of
// config/gather_query.trovato_site.docs_index.yml: the label and the
// description in English; "Impara" and `display.header` in Italian.
export function expectedHeadings(yaml) {
  const field = (re) => yaml.match(re)?.[1]?.trim() ?? null;
  return {
    en: { heading: field(/^label: (.+)$/m), description: field(/^description: (.+)$/m) },
    it: { heading: "Impara", description: field(/^ {2}header: (.+)$/m) },
  };
}
