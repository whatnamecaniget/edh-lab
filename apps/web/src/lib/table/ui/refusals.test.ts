import { engine } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { REFUSAL_RULES, refusalInfo, refusalLine } from "./refusals";

describe("refusals with their rule number", () => {
  it("every engine refusal code has a plain sentence", () => {
    for (const code of engine.ENGINE_ERRORS) expect(refusalInfo(code).text.length).toBeGreaterThan(5);
  });

  it("CR 701.15b: the engine's own number and sentence win over the code's guess (a goaded creature must attack)", () => {
    const info = refusalInfo("attack", { cr: "701.15b", message: "Goaded creatures must attack." });
    expect(info).toEqual({ text: "Goaded creatures must attack.", cr: "701.15b" });
  });

  it("CR 702.111b: a menace creature blocked by one creature names menace, not the general block rule", () => {
    const info = refusalInfo("block:confirm", {
      cr: "702.111b",
      message: "Menace: block it with two or more creatures.",
    });
    expect(info.cr).toBe("702.111b");
    expect(info.why).toBeUndefined();
  });

  it("codes that stand for several rules carry no number of their own without the engine's", () => {
    for (const code of ["attack", "block", "land-drop", "cost", "timing", "no-priority", "target"])
      expect(refusalInfo(code).cr).toBeUndefined();
  });

  it("CR 510.1c, 700.2a: the codes with one rule fall back to it, with what it says", () => {
    expect(refusalInfo("damage")).toMatchObject({ cr: "510.1c" });
    expect(refusalInfo("mode")).toMatchObject({ cr: "700.2a" });
    expect(REFUSAL_RULES.damage?.why).toMatch(/divides/);
  });

  it("CR 402.2: a wrong answer to the discard decision shows the decision's own rule", () => {
    expect(refusalInfo("decision", { decisionCr: "402.2" })).toMatchObject({ cr: "402.2" });
  });

  it("a number that is not a rule number is ignored, and session codes carry none", () => {
    expect(refusalInfo("timeout", { cr: "oops" }).cr).toBeUndefined();
    expect(refusalInfo("whatever")).toEqual({ text: "That move was refused." });
  });

  it("the line puts the rule after the sentence", () => {
    expect(
      refusalLine("land-drop", { cr: "305.2", message: "You have already played a land this turn." }),
    ).toBe("You have already played a land this turn. Rule 305.2.");
    expect(refusalLine("timeout")).toBe("The host didn't answer. Check your connection.");
  });
});
