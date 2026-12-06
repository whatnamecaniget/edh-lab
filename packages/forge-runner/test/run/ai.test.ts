import { deckKey } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import {
  aiLabel,
  aiTag,
  armKey,
  DEFAULT_AI_PROFILE,
  hasPodAi,
  parseAi,
  parseAiProfile,
  podAi,
  profileTable,
} from "../../src/run/ai.ts";
import { deck } from "./helpers.ts";

describe("parseAi (T-110)", () => {
  it("accepts a profile, a Monte Carlo mode or both, and nothing else", () => {
    expect(parseAi({ profile: "Reckless" }, "deck 1")).toEqual({ profile: "Reckless" });
    expect(parseAi({ mc: "on" }, "deck 1")).toEqual({ mc: "on" });
    expect(parseAi({ mc: "max", profile: "Cautious" }, "deck 1")).toEqual({ profile: "Cautious", mc: "max" });
    expect(parseAi({ mc: "off" }, "deck 1")).toEqual({ mc: "off" });
  });

  it("rejects an empty setting, unknown fields, unsafe profile names and other modes, naming the deck", () => {
    expect(() => parseAi({}, "deck 2")).toThrow(/deck 2 has no valid ai \(needs profile or mc\)/);
    expect(() => parseAi(null, "deck 2")).toThrow(/deck 2 has no valid ai/);
    expect(() => parseAi(["Default"], "deck 2")).toThrow(/not an object/);
    expect(() => parseAi({ profile: "Default", seed: 1 }, "d")).toThrow(/unknown field seed/);
    for (const bad of ["", "-mc", "two words", "Default.ai", "../x", 7, "x".repeat(41)]) {
      expect(() => parseAi({ profile: bad }, "d")).toThrow(/profile must be/);
    }
    expect(() => parseAi({ mc: "true" }, "d")).toThrow(/mc must be "on", "max" or "off"/);
  });
});

describe("arm keys (T-110)", () => {
  const d = deck("x", [{ name: "Sol Ring" }]);

  it("a deck without ai keeps its core deckKey", () => {
    expect(armKey(d)).toBe(deckKey(d));
    expect(aiTag(undefined)).toBe("");
  });

  it("an AI setting changes the key, each setting to its own key, in a fixed field order", () => {
    const keys = [
      armKey({ ...d, ai: { profile: "Reckless" } }),
      armKey({ ...d, ai: { profile: "Cautious" } }),
      armKey({ ...d, ai: { mc: "on" } }),
      armKey({ ...d, ai: { profile: "Reckless", mc: "on" } }),
    ];
    expect(new Set([deckKey(d), ...keys]).size).toBe(5);
    expect(keys[0]).toBe(`${deckKey(d)}+ai:profile=Reckless`);
    expect(armKey({ ...d, ai: { mc: "on", profile: "Reckless" } })).toBe(keys[3]);
    expect(aiTag({ mc: "on", profile: "Reckless" })).toBe("profile=Reckless,mc=on");
  });

  it("labels settings for reports", () => {
    expect(aiLabel(undefined)).toBe("none");
    expect(aiLabel({ profile: "Reckless" })).toBe("Reckless");
    expect(aiLabel({ mc: "on" })).toBe("mc on");
    expect(aiLabel({ profile: "Reckless", mc: "max" })).toBe("Reckless + mc max");
  });
});

describe("podAi (T-110)", () => {
  it("passes nothing when no seat has a setting", () => {
    const p = podAi([undefined, undefined, undefined, undefined]);
    expect(p).toEqual({});
    expect(hasPodAi(p)).toBe(false);
  });

  it("gives -a one profile per seat, Default for the seats without one", () => {
    expect(podAi([undefined, { profile: "Reckless" }, undefined, undefined])).toEqual({
      profiles: [DEFAULT_AI_PROFILE, "Reckless", DEFAULT_AI_PROFILE, DEFAULT_AI_PROFILE],
    });
  });

  it("passes -mc for the whole process, and refuses two different modes in one pod", () => {
    expect(podAi([{ mc: "on" }, undefined, { mc: "on" }, undefined])).toEqual({ mc: "on" });
    expect(hasPodAi({ mc: "off" })).toBe(true);
    expect(() => podAi([{ mc: "on" }, { mc: "max" }, undefined, undefined])).toThrow(
      /cannot mix Monte Carlo modes/,
    );
  });
});

describe("Forge .ai profile files (T-110)", () => {
  it("reads Java properties: = : and space separators, comments, continuations, BOM and CRLF", () => {
    const text = `${String.fromCharCode(0xfeff)}# Forge AI profile\r\n! also a comment\r\nMoveEquipmentToBetterCreatures=from_useless_only\r\nPlayAggro : true\r\nChance  25\r\nLong=a,\\\r\n   b\r\n\r\nEmpty=\r\nPlayAggro=false\r\n`;
    expect([...parseAiProfile(text)]).toEqual([
      ["MoveEquipmentToBetterCreatures", "from_useless_only"],
      ["PlayAggro", "false"],
      ["Chance", "25"],
      ["Long", "a,b"],
      ["Empty", ""],
    ]);
  });

  it("compares profiles: Default first, every key, and the keys that differ (unset counts as different)", () => {
    const t = profileTable({
      Reckless: "PlayAggro=true\nChance=50\nOnlyHere=1\n",
      Default: "PlayAggro=false\nChance=50\n",
      Cautious: "PlayAggro=false\nChance=50\n",
    });
    expect(t.profiles).toEqual(["Default", "Cautious", "Reckless"]);
    expect(t.keys).toEqual(["Chance", "OnlyHere", "PlayAggro"]);
    expect(t.differing).toEqual(["OnlyHere", "PlayAggro"]);
    expect(t.values.Reckless).toEqual({ PlayAggro: "true", Chance: "50", OnlyHere: "1" });
  });
});
