/** T-116: tuned policy facts in the prompt and in the checker (mocked writer, no SDK). */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_POLICY, deckKey } from "@edh-lab/core";
import { afterEach, describe, expect, it } from "vitest";
import { createLogger } from "../src/log.ts";
import { checkPolicyFacts, policyFacts } from "../src/policy.ts";
import { runGuides } from "../src/run.ts";
import { CARDS, DECK, guide, request } from "./fixtures.ts";
import { scripted } from "./helpers.ts";

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "guide-policy-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const TUNED = { ...DEFAULT_POLICY, mulliganMinLands: 3, mulliganMaxLands: 5, rampFirst: 1 };
const policyFile = (policy: unknown = TUNED) => ({
  schema: 1,
  improved: true,
  policy,
  heldOut: { after: { keyTurn: { median: 5 } } },
});
const para = (text: string) => [{ text }];

function dataDir(contents: unknown | null): string {
  const dir = tmp();
  if (contents !== null) {
    mkdirSync(join(dir, "policy"), { recursive: true });
    writeFileSync(join(dir, "policy", `${deckKey(DECK)}.json`), JSON.stringify(contents));
  }
  return dir;
}

function run(writer: ReturnType<typeof scripted>, policyDir: string | undefined) {
  const lines: string[] = [];
  const log = createLogger({ secrets: [], sink: (_l, line) => lines.push(line) });
  return runGuides({
    request: request(),
    cards: CARDS,
    results: null,
    writer,
    outDir: tmp(),
    log,
    model: "m",
    goldfishGames: 20,
    ...(policyDir ? { policyDir } : {}),
  }).then((r) => ({ r, lines }));
}

describe("tuned policy facts (T-116)", () => {
  it("puts the policy's numbers in the prompt as facts", async () => {
    const w = scripted([
      JSON.stringify(guide({ mulligan: para("Mulligan a seven with fewer than three lands.") })),
    ]);
    const { r } = await run(w, dataDir(policyFile()));
    expect(r.ok).toBe(true);
    const p = w.prompts[0] ?? "";
    expect(p).toContain("## Tuned play policy");
    expect(p).toContain("Keep a seven with 3 to 5 lands");
    expect(p).toContain("3 to 5 lands out of seven");
    expect(p).toContain("by turn 5 in the median game");
    expect(p).toContain("Ramp: first, after the commander");
  });

  it("retries a guide whose land numbers contradict the policy, with the error", async () => {
    const wrong = guide({ mulligan: para("Keep any seven with 2 to 4 lands.") });
    const w = scripted([
      JSON.stringify(wrong),
      JSON.stringify(guide({ mulligan: para("Keep a seven with 3 to 5 lands.") })),
    ]);
    const { r } = await run(w, dataDir(policyFile()));
    expect(r.ok).toBe(true);
    expect(w.prompts).toHaveLength(2);
    const retry = w.prompts[1] ?? "";
    expect(retry).toContain("mulligan[0].text");
    expect(retry).toContain('says "2 to 4 lands"');
    expect(retry).toContain("3 to 5 lands");
  });

  it("without a policy file the prompt and the checking are unchanged", async () => {
    const w = scripted([JSON.stringify(guide({ mulligan: para("Keep any seven with 2 to 4 lands.") }))]);
    const { r } = await run(w, dataDir(null));
    expect(r.ok).toBe(true);
    expect(w.prompts).toHaveLength(1);
    expect(w.prompts[0]).not.toContain("Tuned play policy");
    const w2 = scripted([JSON.stringify(guide())]);
    await run(w2, undefined);
    expect(w2.prompts[0]).not.toContain("Tuned play policy");
  });

  it("an unusable policy file is warned about and ignored", async () => {
    const w = scripted([JSON.stringify(guide())]);
    const { r, lines } = await run(w, dataDir(policyFile({ mulliganMinLands: 9 })));
    expect(r.ok).toBe(true);
    expect(w.prompts[0]).not.toContain("Tuned play policy");
    expect(lines.join("\n")).toContain("unusable");
  });
});

describe("checkPolicyFacts", () => {
  const facts = policyFacts(policyFile());
  const g = (text: string) => guide({ openingHands: para(text) });

  it("passes matching and unrelated numbers", () => {
    expect(checkPolicyFacts(g("Keep 3 to 5 lands."), facts)).toEqual([]);
    expect(checkPolicyFacts(g("Keep hands with at least 3 lands."), facts)).toEqual([]);
    expect(checkPolicyFacts(g("Cast it on turn 2 with 2 to 3 lands in play."), facts)).toEqual([]);
    expect(checkPolicyFacts(g("Keep 2 to 4 lands."), null)).toEqual([]);
  });

  it("does not flag correct sentences about mulligans, six-card hands and flood", () => {
    for (const s of [
      "Mulligan any seven with 0 to 2 lands or 6 to 7 lands.",
      "Mulligan hands with at most 2 lands.",
      "Mulligan a seven with at least 6 lands.",
      "Keep 2 to 3 lands in a six-card hand after a mulligan.",
    ]) {
      expect(checkPolicyFacts(g(s), facts), s).toEqual([]);
      expect(checkPolicyFacts(guide({ mulligan: para(s) }), facts), s).toEqual([]);
    }
  });

  it("flags ranges and bounds that disagree", () => {
    expect(checkPolicyFacts(g("Keep 2-4 lands."), facts)).toHaveLength(1);
    expect(checkPolicyFacts(g("Only keep hands with at least 2 lands."), facts)).toHaveLength(1);
    expect(checkPolicyFacts(g("Keep at most 6 lands."), facts)).toHaveLength(1);
  });
});
