import { engine } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { REFUSAL_RULES, refusalInfo, refusalLine } from "./refusals";

describe("refusal codes with their rule", () => {
  it("every engine refusal code has a plain sentence, and the rule codes carry a rule number", () => {
    for (const code of engine.ENGINE_ERRORS) {
      const info = refusalInfo(code);
      expect(info.text.length).toBeGreaterThan(5);
      if (info.cr) expect(info.cr).toMatch(/^\d{3}(\.\d+[a-z]?)?$/);
    }
  });

  it("CR 117.1: acting without priority names the priority rule", () => {
    expect(refusalInfo("no-priority")).toMatchObject({ cr: "117.1" });
    expect(refusalInfo("no-priority").why).toMatch(/priority/i);
  });

  it("CR 117.1a: a spell at the wrong time names the timing rule", () => {
    expect(refusalInfo("timing")).toMatchObject({ cr: "117.1a" });
  });

  it("CR 305.2: a second land names the land-drop rule", () => {
    expect(refusalInfo("land-drop")).toMatchObject({ cr: "305.2" });
  });

  it("CR 601.2c: illegal targets name the targeting rule", () => {
    expect(refusalInfo("target")).toMatchObject({ cr: "601.2c" });
  });

  it("CR 601.2h: a cost that can't be paid (mana) names the paying rule", () => {
    expect(refusalInfo("cost")).toMatchObject({ cr: "601.2h" });
  });

  it("CR 508.1a: an illegal attacker names the attack rule", () => {
    expect(refusalInfo("attack")).toMatchObject({ cr: "508.1a" });
  });

  it("CR 509.1a: an illegal blocker names the block rule", () => {
    expect(refusalInfo("block")).toMatchObject({ cr: "509.1a" });
  });

  it("CR 402.2: the discard decision's hand-size refusal names the hand-size rule", () => {
    expect(refusalInfo("decision", "402.2")).toMatchObject({ cr: "402.2" });
    expect(REFUSAL_RULES.decision?.cr).toBeUndefined();
  });

  it("session codes and unknown codes carry no rule number", () => {
    expect(refusalInfo("timeout").cr).toBeUndefined();
    expect(refusalInfo("whatever")).toEqual({ text: "That move was refused." });
  });

  it("an assist-mode confirmation reads like its code, and the line puts the rule after the sentence", () => {
    expect(refusalInfo("timing:confirm").cr).toBe("117.1a");
    expect(refusalLine("land-drop")).toBe(
      "You have already played a land this turn. Rule 305.2: you can play one land a turn unless an effect lets you play more.",
    );
    expect(refusalLine("timeout")).toBe("The host didn't answer. Check your connection.");
  });
});
