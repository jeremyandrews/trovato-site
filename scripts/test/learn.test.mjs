import { test } from "node:test";
import assert from "node:assert/strict";
import { structureProblems, filterProblems, visibleTitles, inventoryFrom, landingProblems, headingProblems, expectedHeadings } from "../learn-check.mjs";

const card = (title, extra = {}) => ({ title, summary: `About ${title}.`, step: null, number: null, visible: true, ...extra });
const steps = (n) =>
  Array.from({ length: n }, (_, i) => card(`Part ${i + 1}`, { step: i + 1, number: String(i + 1) }));

// The page as it is meant to be: two sections, a jump link to each.
function good() {
  return {
    lang: "en",
    jumps: [{ href: "#start", visible: true }, { href: "#tutorial", visible: true }],
    sections: [
      { key: "start", id: "start", visible: true, cards: [card("Read me first"), card("Plugin guide")] },
      { key: "tutorial", id: "tutorial", visible: true, cards: steps(3) },
    ],
    filterVisible: true,
    noneVisible: false,
    wrongLanguage: [],
  };
}

test("the page as meant has no problems", () => {
  assert.deepEqual(structureProblems(good(), { tutorialSteps: 3 }), []);
});

test("a section with no anchor, or no jump link, is a problem", () => {
  const snap = good();
  snap.sections[0].id = "";
  snap.jumps.pop();
  const problems = structureProblems(snap, { tutorialSteps: 3 });
  assert.ok(problems.some((p) => p.includes("start has no heading anchor")), problems.join("\n"));
  assert.ok(problems.some((p) => p.includes("tutorial has 0 jump links")), problems.join("\n"));
});

test("a jump link to nowhere and a duplicated jump link are problems", () => {
  const snap = good();
  snap.jumps.push({ href: "#start", visible: true }, { href: "#gone", visible: true });
  const problems = structureProblems(snap, { tutorialSteps: 3 });
  assert.ok(problems.some((p) => p.includes("start has 2 jump links")));
  assert.ok(problems.some((p) => p.includes("#gone has no section")));
});

test("a card with an empty summary is a problem", () => {
  const snap = good();
  snap.sections[0].cards[0].summary = "";
  assert.deepEqual(structureProblems(snap, { tutorialSteps: 3 }), ['"Read me first" has no summary']);
});

test("tutorial steps out of order, or a missing step, are problems", () => {
  const snap = good();
  snap.sections[1].cards.reverse();
  assert.ok(structureProblems(snap, { tutorialSteps: 3 }).some((p) => p.includes("not 1 to 3 in order")));
  assert.ok(structureProblems(good(), { tutorialSteps: 4 }).some((p) => p.includes("not 1 to 4 in order")));
});

test("a hidden card, a showing empty message or the other language showing is a problem", () => {
  const snap = good();
  snap.sections[0].cards[1].visible = false;
  snap.noneVisible = true;
  snap.wrongLanguage = ["Sezioni"];
  const problems = structureProblems(snap, { tutorialSteps: 3 });
  assert.ok(problems.includes('"Plugin guide" is not shown'));
  assert.ok(problems.includes("the no match message shows with nothing typed"));
  assert.ok(problems.includes('"Sezioni" shows on the en page'));
});

test("a filter that shows exactly the matching cards and hides empty sections passes", () => {
  const snap = good();
  snap.sections[0].cards[0].visible = false;
  snap.sections[1].visible = false;
  snap.sections[1].cards.forEach((c) => (c.visible = false));
  snap.jumps[1].visible = false;
  assert.deepEqual(filterProblems(snap, "plugin"), []);
  assert.deepEqual(visibleTitles(snap), ["Plugin guide"]);
});

test("a filter that leaves a non match, hides a match, or keeps an empty section is caught", () => {
  const snap = good();
  const problems = filterProblems(snap, "plugin");
  assert.ok(problems.includes('"Read me first" shows for "plugin"'));
  assert.ok(problems.some((p) => p.startsWith('"Part 1" shows')));

  const hidden = good();
  hidden.sections[0].cards[1].visible = false;
  assert.ok(filterProblems(hidden, "plugin").includes('"Plugin guide" is hidden for "plugin"'));

  const empty = good();
  empty.sections[1].cards.forEach((c) => (c.visible = false));
  empty.sections[0].cards[0].visible = false;
  assert.ok(filterProblems(empty, "plugin").includes("section tutorial is shown with 0 cards"));
});

test("nothing matching needs the message, and the message needs nothing matching", () => {
  const snap = good();
  snap.sections.forEach((s) => {
    s.visible = false;
    s.cards.forEach((c) => (c.visible = false));
  });
  snap.jumps.forEach((j) => (j.visible = false));
  assert.deepEqual(filterProblems(snap, "zzz"), ["the no match message is hidden with 0 cards"]);
  snap.noneVisible = true;
  assert.deepEqual(filterProblems(snap, "zzz"), []);
});

const item = (key, weight) => `id: x\ntype: docs\nfields:\n  section_key: ${key}\n  weight: ${weight}\n`;

test("the inventory comes from the items, in reading order, ignoring other types", () => {
  const texts = [item("tutorial", 110), item("start", 100), item("tutorial", 120), "type: page\n  section_key: start\n"];
  assert.deepEqual(inventoryFrom(texts), [{ key: "start", count: 1 }, { key: "tutorial", count: 2 }]);
});

test("a section missing from the page is caught even when every render agrees", () => {
  const snap = good();
  const expected = [{ key: "start", count: 2 }, { key: "tutorial", count: 3 }, { key: "project", count: 5 }];
  const problems = structureProblems(snap, { tutorialSteps: 3, expected });
  assert.ok(problems.some((p) => p.includes("not [start 2, tutorial 3, project 5]")), problems.join("\n"));
  const exact = [{ key: "start", count: 2 }, { key: "tutorial", count: 3 }];
  assert.deepEqual(structureProblems(snap, { tutorialSteps: 3, expected: exact }), []);
});

test("a card missing from one section is caught by its count", () => {
  const snap = good();
  snap.sections[0].cards.pop();
  const expected = [{ key: "start", count: 2 }, { key: "tutorial", count: 3 }];
  assert.ok(structureProblems(snap, { tutorialSteps: 3, expected }).some((p) => p.startsWith("sections are")));
});

test("the Italian address served in English is caught", () => {
  const snap = good();
  assert.deepEqual(structureProblems(snap, { tutorialSteps: 3, lang: "it" }), ['the page is in "en", not "it"']);
  assert.deepEqual(structureProblems(snap, { tutorialSteps: 3, lang: "en" }), []);
});

test("a heading that lands under the sticky header, or covered, is caught", () => {
  assert.deepEqual(landingProblems("start", { top: 110, headerBottom: 104, hit: true }), []);
  assert.ok(landingProblems("start", { top: 0, headerBottom: 104, hit: false }).length === 2);
  assert.match(landingProblems("start", { top: 40, headerBottom: 104, hit: true })[0], /under the header/);
  assert.match(landingProblems("start", { top: 500, headerBottom: 104, hit: true })[0], /too far below/);
  assert.deepEqual(landingProblems("start", { top: 20, headerBottom: 0, hit: true }), []);
});

test("filtering by a part number keeps that part, whose number is in its title", () => {
  const snap = good();
  snap.sections[0].cards.forEach((c) => (c.visible = false));
  snap.sections[0].visible = false;
  snap.jumps[0].visible = false;
  snap.sections[1].cards.forEach((c) => (c.visible = c.title === "Part 2"));
  assert.deepEqual(filterProblems(snap, "Part 2"), []);
  snap.sections[1].cards[1].visible = false;
  assert.ok(filterProblems(snap, "Part 2").includes('"Part 2" is hidden for "Part 2"'));
});

test("where the header should stick, a heading landing with no header in view is a problem", () => {
  const landed = { top: 155, headerBottom: 139, hit: true };
  assert.deepEqual(landingProblems("start", landed, { headerExpected: true }), []);
  assert.match(landingProblems("start", { top: 16, headerBottom: 0, hit: true }, { headerExpected: true })[0], /header is not in view/);
  assert.deepEqual(landingProblems("start", { top: 16, headerBottom: 0, hit: true }, { headerExpected: false }), []);
});

test("the Italian page's heading and description are Italian and marked so", () => {
  const it = {
    lang: "it",
    heading: { text: "Impara", lang: "it" },
    description: { text: "La documentazione di Trovato, copiata dal repository di Trovato.", lang: "it" },
  };
  assert.deepEqual(headingProblems(it), []);
  const english = { ...it, heading: { text: "Learn", lang: "en" }, description: { text: "The Trovato documentation.", lang: "en" } };
  const problems = headingProblems(english);
  assert.ok(problems.some((p) => p.includes('heading "Learn" is marked lang="en"')), problems.join("\n"));
  assert.ok(problems.some((p) => p.includes("heading on the it page is English")), problems.join("\n"));
  assert.ok(problems.some((p) => p.includes("description on the it page is English")), problems.join("\n"));
  // Italian words marked as English are still wrong.
  assert.match(headingProblems({ ...it, description: { ...it.description, lang: "en" } })[0], /marked lang="en"/);
  assert.deepEqual(headingProblems({ lang: "en", heading: { text: "Learn", lang: "en" }, description: { text: "The docs.", lang: "en" } }), []);
  assert.deepEqual(headingProblems({ lang: "it", heading: null, description: { text: "", lang: "it" } }), ["no heading", "no description"]);
});

test("an English sentence marked Italian fails against the words the config gives", () => {
  const expected = { heading: "Impara", description: "La documentazione di Trovato." };
  const snap = {
    lang: "it",
    heading: { text: "Impara", lang: "it" },
    description: { text: "Read this guide to get started.", lang: "it" },
  };
  assert.deepEqual(headingProblems(snap, expected), [
    'the description reads "Read this guide to get started.", not "La documentazione di Trovato."',
  ]);
  snap.description.text = "La documentazione di Trovato.";
  assert.deepEqual(headingProblems(snap, expected), []);
});

test("the expected headings are read from the docs index config", () => {
  const yaml = "query_id: x\nlabel: Learn\ndescription: The docs.\ndisplay:\n  footer: null\n  header: La documentazione.\n";
  assert.deepEqual(expectedHeadings(yaml), {
    en: { heading: "Learn", description: "The docs." },
    it: { heading: "Impara", description: "La documentazione." },
  });
});
