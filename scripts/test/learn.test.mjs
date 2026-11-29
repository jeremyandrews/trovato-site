import { test } from "node:test";
import assert from "node:assert/strict";
import { structureProblems, filterProblems, visibleTitles } from "../learn-check.mjs";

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
