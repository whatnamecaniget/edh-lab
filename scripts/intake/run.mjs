// Entry point for .github/workflows/intake.yml. Reads the issue only from environment
// variables (ISSUE_NUMBER, ISSUE_TITLE, ISSUE_BODY, ISSUE_LABELS, ISSUE_AUTHOR, REPO_OWNER),
// edits files in the checkout, writes a comment to COMMENT_FILE and results to GITHUB_OUTPUT.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  appendFeedback,
  chooseActions,
  deckFileName,
  formatDeck,
  formatFeedbackBullet,
  isOwner,
  MAX_DECK_BYTES,
  parseLabels,
} from "./lib.mjs";

export function run(env, root = process.cwd()) {
  const number = Number.parseInt(env.ISSUE_NUMBER ?? "", 10);
  if (!Number.isInteger(number) || number <= 0) return { handled: false, reason: "bad issue number" };
  if (!isOwner(env.ISSUE_AUTHOR, env.REPO_OWNER)) return { handled: false, reason: "not the owner" };
  const actions = chooseActions(parseLabels(env.ISSUE_LABELS));
  if (actions.length === 0) return { handled: false, reason: "no intake label" };

  const done = [];
  const paths = [];
  for (const action of actions) {
    if (action === "feedback") {
      const file = resolve(root, "ops/FEEDBACK.md");
      const current = existsSync(file) ? readFileSync(file, "utf8") : "";
      const bullet = formatFeedbackBullet({
        number,
        title: env.ISSUE_TITLE,
        body: env.ISSUE_BODY,
      });
      const { text, added } = appendFeedback(current, bullet, number);
      if (added) {
        mkdirSync(resolve(root, "ops"), { recursive: true });
        writeFileSync(file, text);
        paths.push("ops/FEEDBACK.md");
        done.push("Added to `ops/FEEDBACK.md` under `## New`.");
      } else {
        done.push("Already in `ops/FEEDBACK.md`.");
      }
    } else {
      const deck = formatDeck(env.ISSUE_BODY);
      if (!deck) {
        done.push("The issue body is empty, so no deck file was written.");
        continue;
      }
      if (Buffer.byteLength(deck) > MAX_DECK_BYTES) {
        done.push("The deck list is too large (over 200 KB), so no deck file was written.");
        continue;
      }
      const dir = resolve(root, "decks");
      mkdirSync(dir, { recursive: true });
      const name = deckFileName(env.ISSUE_TITLE, number, (n) => existsSync(resolve(dir, n)));
      writeFileSync(resolve(dir, name), deck);
      paths.push(`decks/${name}`);
      done.push(`Saved the list to \`decks/${name}\`.`);
    }
  }
  return {
    handled: true,
    paths,
    comment: `${done.join("\n")}\n\nClosing this issue.\n`,
  };
}

function main() {
  const result = run(process.env);
  const out = process.env.GITHUB_OUTPUT;
  const emit = (k, v) => out && appendFileSync(out, `${k}=${v}\n`);
  emit("handled", String(result.handled));
  if (!result.handled) {
    console.log(`intake skipped: ${result.reason}`);
    return;
  }
  if (process.env.COMMENT_FILE) writeFileSync(process.env.COMMENT_FILE, result.comment);
  emit("changed", String(result.paths.length > 0));
  console.log(`intake wrote: ${result.paths.join(", ") || "(nothing new)"}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
