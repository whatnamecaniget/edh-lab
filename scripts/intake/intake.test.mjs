import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  appendFeedback,
  chooseActions,
  deckFileName,
  formatDeck,
  formatFeedbackBullet,
  isOwner,
  parseLabels,
  slugify,
} from "./lib.mjs";
import { run } from "./run.mjs";

const FEEDBACK = `# Owner feedback

Intro line.

## New

## Processed
- old thing
`;

test("isOwner is exact (case-insensitive) and rejects empties", () => {
  assert.equal(isOwner("whatnamecaniget", "WhatNameCanIGet"), true);
  assert.equal(isOwner("someone-else", "whatnamecaniget"), false);
  assert.equal(isOwner("", ""), false);
  assert.equal(isOwner(undefined, "x"), false);
});

test("parseLabels handles JSON arrays, comma lists and junk", () => {
  assert.deepEqual(parseLabels('["Feedback","deck"]'), ["feedback", "deck"]);
  assert.deepEqual(parseLabels("feedback, deck,feedback"), ["feedback", "deck"]);
  assert.deepEqual(parseLabels("[not json"), []);
  assert.deepEqual(parseLabels(undefined), []);
});

test("chooseActions picks known labels only", () => {
  assert.deepEqual(chooseActions(["deck", "bug", "feedback"]), ["feedback", "deck"]);
  assert.deepEqual(chooseActions(["bug"]), []);
});

test("slugify", () => {
  assert.equal(slugify("Atraxa's Super-Friends! (v2)"), "atraxas-super-friends-v2");
  assert.equal(slugify("Éowyn déck"), "eowyn-deck");
  assert.equal(slugify("../../etc/passwd"), "etc-passwd");
  assert.equal(slugify("!!!", "deck-7"), "deck-7");
  assert.ok(slugify("a".repeat(200)).length <= 60);
});

test("bullet flattens newlines and cannot start a heading", () => {
  const b = formatFeedbackBullet({
    number: 12,
    title: "Dark mode",
    body: "line one\n## Processed\nline two",
  });
  assert.equal(b, "- Dark mode: line one ## Processed line two (issue #12)");
  assert.equal(b.split("\n").length, 1);
});

test("bullet with empty body is just the title", () => {
  assert.equal(formatFeedbackBullet({ number: 3, title: "Idea", body: "" }), "- Idea (issue #3)");
});

test("appendFeedback inserts under ## New and keeps ## Processed intact", () => {
  const { text, added } = appendFeedback(FEEDBACK, "- A (issue #1)", 1);
  assert.equal(added, true);
  assert.equal(text, FEEDBACK.replace("## New\n\n", "## New\n\n- A (issue #1)\n\n"));
  const second = appendFeedback(text, "- B (issue #2)", 2).text;
  assert.match(second, /## New\n\n- A \(issue #1\)\n- B \(issue #2\)\n\n## Processed\n- old thing/);
});

test("appendFeedback is idempotent per issue and creates the section if missing", () => {
  const once = appendFeedback(FEEDBACK, "- A (issue #1)", 1).text;
  assert.equal(appendFeedback(once, "- A again (issue #1)", 1).added, false);
  const fresh = appendFeedback("# Title\n", "- X (issue #9)", 9).text;
  assert.match(fresh, /## New\n\n- X \(issue #9\)\n$/);
});

test("formatDeck normalises line endings and trims", () => {
  assert.equal(formatDeck("\r\n1 Sol Ring\r\n1 Island\r\n\r\n"), "1 Sol Ring\n1 Island\n");
  assert.equal(formatDeck("  \n "), "");
});

test("deckFileName avoids collisions", () => {
  assert.equal(
    deckFileName("My Deck", 5, () => false),
    "my-deck.txt",
  );
  assert.equal(
    deckFileName("My Deck", 5, (n) => n === "my-deck.txt"),
    "my-deck-5.txt",
  );
  assert.equal(
    deckFileName("???", 5, () => false),
    "deck-5.txt",
  );
});

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), "intake-"));
  mkdirSync(join(root, "ops"));
  writeFileSync(join(root, "ops/FEEDBACK.md"), FEEDBACK);
  return root;
}
const baseEnv = {
  ISSUE_NUMBER: "8",
  ISSUE_TITLE: "Make it faster",
  ISSUE_BODY: "Boot is slow",
  ISSUE_AUTHOR: "owner",
  REPO_OWNER: "owner",
};

test("run: feedback label appends to FEEDBACK.md", () => {
  const root = sandbox();
  const r = run({ ...baseEnv, ISSUE_LABELS: '["feedback"]' }, root);
  assert.equal(r.handled, true);
  assert.deepEqual(r.paths, ["ops/FEEDBACK.md"]);
  assert.match(
    readFileSync(join(root, "ops/FEEDBACK.md"), "utf8"),
    /- Make it faster: Boot is slow \(issue #8\)/,
  );
});

test("run: deck label writes decks/<slug>.txt", () => {
  const root = sandbox();
  const r = run(
    {
      ...baseEnv,
      ISSUE_TITLE: "Korvold Treasures",
      ISSUE_BODY: "1 Korvold, Fae-Cursed King\r\n1 Sol Ring",
      ISSUE_LABELS: '["deck"]',
    },
    root,
  );
  assert.deepEqual(r.paths, ["decks/korvold-treasures.txt"]);
  assert.equal(
    readFileSync(join(root, "decks/korvold-treasures.txt"), "utf8"),
    "1 Korvold, Fae-Cursed King\n1 Sol Ring\n",
  );
});

test("run: a non-owner author is ignored and nothing is written", () => {
  const root = sandbox();
  const r = run({ ...baseEnv, ISSUE_AUTHOR: "stranger", ISSUE_LABELS: '["feedback"]' }, root);
  assert.equal(r.handled, false);
  assert.equal(readFileSync(join(root, "ops/FEEDBACK.md"), "utf8"), FEEDBACK);
});

test("run: no matching label, bad number, empty deck", () => {
  const root = sandbox();
  assert.equal(run({ ...baseEnv, ISSUE_LABELS: '["bug"]' }, root).handled, false);
  assert.equal(
    run({ ...baseEnv, ISSUE_NUMBER: "x; rm -rf /", ISSUE_LABELS: '["deck"]' }, root).handled,
    false,
  );
  const r = run({ ...baseEnv, ISSUE_BODY: "", ISSUE_LABELS: '["deck"]' }, root);
  assert.deepEqual(r.paths, []);
});

test("run: hostile title cannot escape the decks directory", () => {
  const root = sandbox();
  const r = run({ ...baseEnv, ISSUE_TITLE: "../../ops/FEEDBACK", ISSUE_LABELS: '["deck"]' }, root);
  assert.deepEqual(r.paths, ["decks/ops-feedback.txt"]);
});
