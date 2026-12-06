import { describe, expect, it } from "vitest";
import { resolveDeck } from "../src/deck.ts";
import { generateGuide, MAX_ATTEMPTS } from "../src/generate.ts";
import { createLogger } from "../src/log.ts";
import type { GuideWriter } from "../src/writer.ts";
import { BAD_GUIDE, CARDS, DECK, guide } from "./fixtures.ts";
import { scripted } from "./helpers.ts";

const quiet = createLogger({ secrets: [], sink: () => {} });
const resolved = resolveDeck(DECK, new Map(CARDS.map((c) => [c.oid, c])));
const oracle = CARDS.map((c) => c.name);
const run = (writer: GuideWriter) =>
  generateGuide({ writer, prompt: "BASE PROMPT", deck: resolved.input, oracleNames: oracle, log: quiet });

describe("generateGuide", () => {
  it("accepts a clean response on the first attempt", async () => {
    const w = scripted([JSON.stringify(guide())]);
    const r = await run(w);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.attempts).toBe(1);
    expect(r.check.ok).toBe(true);
    expect(r.guide.commanders).toEqual(["Atraxa, Praetors' Voice"]);
    expect(w.prompts).toEqual(["BASE PROMPT"]);
  });

  it("retries an invented card with the checker's error text, then accepts", async () => {
    const w = scripted([JSON.stringify(BAD_GUIDE), `\`\`\`json\n${JSON.stringify(guide())}\n\`\`\``]);
    const r = await run(w);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.attempts).toBe(2);
    const retry = w.prompts[1] ?? "";
    expect(retry.startsWith("BASE PROMPT")).toBe(true);
    expect(retry).toContain("planSummary[0].text");
    expect(retry).toContain('"Sol Rign" is not a card name; did you mean "Sol Ring"?');
    expect(retry).toContain("[[Llanowar Elfs]]");
  });

  it("feeds back unparsable JSON and schema errors too", async () => {
    const noCount = { ...guide(), cardCount: "lots" };
    const w = scripted(["I cannot do that", JSON.stringify(noCount), JSON.stringify(guide())]);
    const r = await run(w);
    expect(r.ok).toBe(true);
    expect(w.prompts[1]).toMatch(/no JSON object/);
    expect(w.prompts[2]).toContain("cardCount must be an integer");
  });

  it(`fails after ${MAX_ATTEMPTS} bad responses with the last problems`, async () => {
    const bad = JSON.stringify(BAD_GUIDE);
    const w = scripted([bad, bad, bad, JSON.stringify(guide())]);
    const r = await run(w);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.attempts).toBe(MAX_ATTEMPTS);
    expect(w.prompts).toHaveLength(MAX_ATTEMPTS);
    expect(r.problems.join("\n")).toContain("Sol Rign");
  });

  it("does not retry when the writer itself throws (auth, network): the error propagates", async () => {
    const w: GuideWriter = {
      write: async () => {
        throw new Error("401 unauthorized");
      },
    };
    await expect(run(w)).rejects.toThrow("401 unauthorized");
  });
});
