import { describe, expect, it } from "vitest";
import {
  type CommanderTaxLedger,
  commanderDestinationOptions,
  commanderTax,
  recordCommanderCast,
  recordCommanderCombatDamage,
  resolveCommanderDestination,
} from "../../../src/rules/sba/index.ts";
import { player } from "./helpers.ts";

describe("commander tax (CR 903.8)", () => {
  it("CR 903.8: the first cast from the command zone costs nothing extra", () => {
    expect(commanderTax({}, "A", "atraxa")).toBe(0);
  });

  it("CR 903.8: each previous cast adds {2}", () => {
    let ledger: CommanderTaxLedger = {};
    ledger = recordCommanderCast(ledger, "A", "atraxa");
    expect(commanderTax(ledger, "A", "atraxa")).toBe(2);
    ledger = recordCommanderCast(ledger, "A", "atraxa");
    ledger = recordCommanderCast(ledger, "A", "atraxa");
    expect(commanderTax(ledger, "A", "atraxa")).toBe(6);
  });

  it("CR 702.124d: partner commanders each have their own tax", () => {
    let ledger: CommanderTaxLedger = {};
    ledger = recordCommanderCast(ledger, "A", "thrasios");
    ledger = recordCommanderCast(ledger, "A", "thrasios");
    expect(commanderTax(ledger, "A", "thrasios")).toBe(4);
    expect(commanderTax(ledger, "A", "tymna")).toBe(0);
  });

  it("CR 903.8: tax counts casts by the player casting it (a stolen commander starts at 0 for the thief)", () => {
    const ledger = recordCommanderCast({}, "A", "atraxa");
    expect(commanderTax(ledger, "B", "atraxa")).toBe(0);
  });

  it("CR 903.8: the ledger is not mutated", () => {
    const ledger: CommanderTaxLedger = {};
    recordCommanderCast(ledger, "A", "x");
    expect(ledger).toEqual({});
  });
});

describe("commander zone-change replacement (CR 903.9b)", () => {
  it("CR 903.9b: a commander going to its owner's hand may go to the command zone instead", () => {
    expect(commanderDestinationOptions({ isCommander: true }, "hand")).toEqual(["hand", "command"]);
  });

  it("CR 903.9b: same for the library (e.g. tucked by Chaos Warp)", () => {
    expect(commanderDestinationOptions({ isCommander: true }, "library")).toEqual(["library", "command"]);
  });

  it("CR 903.9a: graveyard and exile are not replaced (the owner gets a state-based choice later)", () => {
    expect(commanderDestinationOptions({ isCommander: true }, "graveyard")).toEqual(["graveyard"]);
    expect(commanderDestinationOptions({ isCommander: true }, "exile")).toEqual(["exile"]);
  });

  it("CR 702.139a: a non-commander (a companion) has no command-zone option", () => {
    expect(commanderDestinationOptions({ isCommander: false }, "hand")).toEqual(["hand"]);
  });

  it("CR 903.9b: resolveCommanderDestination applies the owner's choice", () => {
    expect(resolveCommanderDestination({ isCommander: true }, "library", true)).toBe("command");
    expect(resolveCommanderDestination({ isCommander: true }, "library", false)).toBe("library");
    expect(resolveCommanderDestination({ isCommander: true }, "graveyard", true)).toBe("graveyard");
    expect(resolveCommanderDestination({ isCommander: false }, "hand", true)).toBe("hand");
  });
});

describe("commander damage ledger (CR 903.10a)", () => {
  it("CR 903.10a: combat damage from a commander adds up over the game", () => {
    let p = player("B");
    p = recordCommanderCombatDamage(p, "cmdr-A", 7);
    p = recordCommanderCombatDamage(p, "cmdr-A", 7);
    expect(p.commanderDamage).toEqual({ "cmdr-A": 14 });
  });

  it("CR 702.124d: partners are tracked separately", () => {
    let p = player("B");
    p = recordCommanderCombatDamage(p, "tymna", 3);
    p = recordCommanderCombatDamage(p, "thrasios", 2);
    expect(p.commanderDamage).toEqual({ tymna: 3, thrasios: 2 });
  });

  it("CR 903.10a: zero or negative amounts are ignored", () => {
    expect(recordCommanderCombatDamage(player("B"), "x", 0).commanderDamage).toEqual({});
  });
});
