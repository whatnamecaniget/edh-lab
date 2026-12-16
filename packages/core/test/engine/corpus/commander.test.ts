/**
 * T-180 corpus: commander rules (CR 903). Real cards, the effects runtime.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import {
  answer,
  answerEffect,
  attack,
  bf,
  block,
  board,
  card,
  cast,
  castIntent,
  cmd,
  decision,
  done,
  exile,
  gy,
  hand,
  life,
  perm,
  refusal,
  resolveAll,
  runtime,
  settleTriggers,
  submit,
  toPriority,
  toStep,
} from "./helpers.ts";

const castHint = (s: GameState, seat: number, name: string) =>
  engine.legalIntents(s, seat, runtime).casts.find((c) => c.name === name && c.from === "command");

/** Answers a CR 903.9a/b choice (engine decision or effect prompt) with "move". */
function moveToCommand(s: GameState, yes = true): GameState {
  const d = s.decisions.find(
    (x) => x.kind === "commanderZone" || (x.kind === "effect" && x.prompt.type === "commanderZone"),
  );
  if (!d) throw new Error(`no commander zone choice: ${JSON.stringify(s.decisions.map((x) => x.kind))}`);
  return d.kind === "commanderZone" ? answer(s, d, { move: yes }) : answerEffect(s, d, { yes });
}

const G = (extra: object = {}) => ({ commander: "Isamaru, Hound of Konda", basic: "Plains", ...extra });
const U = (extra: object = {}) => ({ commander: "Thrasios, Triton Hero", basic: "Island", ...extra });

describe("corpus: commanders", () => {
  it("CR 903.8: commander tax counts casts from the command zone only, not from the hand", () => {
    let s = board([
      G({ battlefield: ["Plains", "Plains", "Plains", "Plains", "Plains", "Plains"], autoPass: false }),
      U({ hand: ["Unsummon"], battlefield: ["Island"] }),
    ]);
    expect(castHint(s, 0, "Isamaru, Hound of Konda")?.cost).toBe("{W}");
    s = cast(s, 0, "Isamaru, Hound of Konda", { from: "command" });
    s = resolveAll(s);
    expect(s.table.players[0]?.commanderCasts[0]).toBe(1);
    // Ben bounces it; Ann keeps it in her hand (CR 903.9b) and casts it from there: no tax, no count.
    s = submit(s, 1, { type: "holdPriority" });
    s = toPriority(s, 1);
    s = cast(s, 1, "Unsummon", { targets: { t0: [{ card: perm(s, 0, "Isamaru, Hound of Konda") }] } });
    s = resolveAll(s);
    s = moveToCommand(s, false);
    expect(hand(s, 0)).toContain("Isamaru, Hound of Konda");
    s = resolveAll(s);
    const fromHand = engine
      .legalIntents(s, 0, runtime)
      .casts.find((c) => c.name === "Isamaru, Hound of Konda");
    expect(fromHand).toMatchObject({ from: "hand", cost: "{W}" });
    s = cast(s, 0, "Isamaru, Hound of Konda");
    s = resolveAll(s);
    expect(s.table.players[0]?.commanderCasts[0]).toBe(1);
  });

  it("CR 903.9b: a commander bounced to its owner's hand may go to the command zone instead", () => {
    let s = board([U({ hand: ["Unsummon"], battlefield: ["Island"] }), G({ commanderOnBattlefield: true })]);
    s = cast(s, 0, "Unsummon", { targets: { t0: [{ card: perm(s, 1, "Isamaru, Hound of Konda") }] } });
    s = resolveAll(s);
    const d = s.decisions[0];
    expect(d?.seat).toBe(1);
    s = moveToCommand(s, true);
    expect(cmd(s, 1)).toContain("Isamaru, Hound of Konda");
    expect(hand(s, 1)).not.toContain("Isamaru, Hound of Konda");
  });

  it("CR 903.9a, 608.2h: Swords to Plowshares on a commander: it may go to the command zone; its controller still gains life", () => {
    let s = board([
      {
        commander: "Sigarda, Host of Herons",
        basic: "Plains",
        hand: ["Swords to Plowshares"],
        battlefield: ["Plains"],
      },
      { commander: "Ghalta, Primal Hunger", basic: "Forest", commanderOnBattlefield: true },
    ]);
    s = cast(s, 0, "Swords to Plowshares", {
      targets: { t0: [{ card: perm(s, 1, "Ghalta, Primal Hunger") }] },
    });
    s = resolveAll(s);
    expect(life(s, 1)).toBe(52);
    s = moveToCommand(s, true);
    expect(cmd(s, 1)).toContain("Ghalta, Primal Hunger");
    expect(exile(s, 1)).toEqual([]);
  });

  it("CR 903.9a: the owner may leave a dead commander in the graveyard", () => {
    let s = board([
      {
        commander: "Krenko, Mob Boss",
        basic: "Mountain",
        hand: ["Lightning Bolt"],
        battlefield: ["Mountain"],
      },
      G({ commanderOnBattlefield: true }),
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 1, "Isamaru, Hound of Konda") }] } });
    s = resolveAll(s);
    s = moveToCommand(s, false);
    expect(gy(s, 1)).toContain("Isamaru, Hound of Konda");
    s = resolveAll(s);
    expect(s.decisions.some((d) => d.kind === "commanderZone")).toBe(false);
  });

  it("CR 603.6c, 903.9a: a commander that dies still triggers dies abilities before it goes to the command zone (Blood Artist)", () => {
    let s = board([
      {
        commander: "Meren of Clan Nel Toth",
        basic: "Swamp",
        hand: ["Murder"],
        battlefield: ["Swamp", "Swamp", "Swamp"],
      },
      G({ commanderOnBattlefield: true, battlefield: ["Blood Artist"] }),
    ]);
    s = cast(s, 0, "Murder", { targets: { t0: [{ card: perm(s, 1, "Isamaru, Hound of Konda") }] } });
    s = resolveAll(s);
    for (let i = 0; i < 6 && s.decisions.length; i++) {
      const d = s.decisions[0];
      if (!d) break;
      if (d.kind === "commanderZone") s = answer(s, d, { move: true });
      else if (d.kind === "triggerTargets") s = answer(s, d, { targets: { t0: [{ player: 0 }] } });
      else s = settleTriggers(s);
      s = resolveAll(s);
    }
    expect(cmd(s, 1)).toContain("Isamaru, Hound of Konda");
    expect(life(s, 0)).toBe(39);
    expect(life(s, 1)).toBe(41);
  });

  it("CR 702.124d, 903.8: partners each have their own tax", () => {
    let s = board([
      {
        commander: ["Thrasios, Triton Hero", "Tymna the Weaver"],
        basic: "Island",
        battlefield: [
          "Command Tower",
          "Command Tower",
          "Command Tower",
          "Command Tower",
          "Command Tower",
          "Command Tower",
        ],
      },
      G(),
    ]);
    s = cast(s, 0, "Thrasios, Triton Hero", { from: "command" });
    s = resolveAll(s);
    expect(s.table.players[0]?.commanderCasts).toEqual([1, 0]);
    expect(castHint(s, 0, "Tymna the Weaver")?.cost).toBe("{1}{W}{B}");
    s = cast(s, 0, "Tymna the Weaver", { from: "command" });
    s = resolveAll(s);
    expect(s.table.players[0]?.commanderCasts).toEqual([1, 1]);
  });

  it("CR 903.10a: commander damage from two partners is counted separately", () => {
    let s = board([
      {
        commander: ["Thrasios, Triton Hero", "Tymna the Weaver"],
        basic: "Island",
        commanderOnBattlefield: true,
      },
      G(),
      G(),
    ]);
    // T-197: Tymna's "each of your postcombat main phases" trigger (the board stops in one), closed by hand.
    s = done(s);
    const players = s.table.players.map((p) =>
      p.seat === 1 ? { ...p, commanderDamage: [[19, 19], [0], [0]] } : p,
    );
    s = { ...s, table: { ...s.table, players } };
    s = attack(s, 0, [
      ["Tymna the Weaver", 1],
      ["Thrasios, Triton Hero", 2],
    ]);
    s = toStep(s, "end");
    // 19 + 2 from Tymna = 21: Ben loses (Thrasios' 19 don't add to it).
    expect(s.table.players[1]?.commanderDamage[0]).toEqual([19, 21]);
    expect(s.left[1]).toMatchObject({ reason: "commander-damage" });
    expect(s.table.players[2]?.commanderDamage[0]).toEqual([1, 0]);
    expect(s.left[2]).toBeNull();
  });

  it("CR 903.10a: 20 from one partner plus 2 from the other doesn't eliminate", () => {
    let s = board([
      {
        commander: ["Thrasios, Triton Hero", "Tymna the Weaver"],
        basic: "Island",
        commanderOnBattlefield: true,
      },
      G(),
    ]);
    // T-197: Tymna's "each of your postcombat main phases" trigger (the board stops in one), closed by hand.
    s = done(s);
    const players = s.table.players.map((p) =>
      p.seat === 1 ? { ...p, commanderDamage: [[20, 0], [0]] } : p,
    );
    s = { ...s, table: { ...s.table, players } };
    s = attack(s, 0, [["Tymna the Weaver", 1]]);
    s = toStep(s, "end");
    expect(s.left[1]).toBeNull();
    expect(s.table.players[1]?.commanderDamage[0]).toEqual([20, 2]);
  });

  it("CR 903.3, 400.7: a commander blinked (Cloudshift) is a new object but still a commander", () => {
    let s = board([
      {
        commander: "Sigarda, Host of Herons",
        basic: "Plains",
        hand: ["Cloudshift"],
        battlefield: ["Plains"],
        commanderOnBattlefield: true,
      },
      G(),
    ]);
    const before = perm(s, 0, "Sigarda, Host of Herons");
    s = cast(s, 0, "Cloudshift", { targets: { t0: [{ card: before }] } });
    s = resolveAll(s);
    const after = perm(s, 0, "Sigarda, Host of Herons");
    expect(after).not.toBe(before);
    const c = s.table.players[0]?.zones.battlefield.find((x) => x.id === after);
    expect(c?.commander).not.toBeNull();
  });

  it("CR 903.10a: combat damage from a commander counts for its owner even when another player controls it (Act of Treason)", () => {
    let s = board([
      {
        commander: "Krenko, Mob Boss",
        basic: "Mountain",
        hand: ["Act of Treason"],
        battlefield: ["Mountain", "Mountain", "Mountain"],
      },
      { commander: "Ghalta, Primal Hunger", basic: "Forest", commanderOnBattlefield: true },
      G(),
    ]);
    s = cast(s, 0, "Act of Treason", { targets: { t0: [{ card: perm(s, 1, "Ghalta, Primal Hunger") }] } });
    s = resolveAll(s);
    for (let i = 0; i < 3 && s.decisions.some((d) => d.kind === "manual"); i++) {
      const d = decision(s, "manual");
      // By hand: Ann gains control, untaps it; it has haste.
      s = answer(s, d, { done: true });
    }
    if (!bf(s, 0).includes("Ghalta, Primal Hunger")) throw new Error("control change not automated");
    s = attack(s, 0, [["Ghalta, Primal Hunger", 2]]);
    s = toStep(s, "end");
    expect(s.table.players[2]?.commanderDamage[1]).toEqual([12]);
  });

  it("CR 903.4: Command Tower adds only colours of its controller's commander identity", () => {
    let s = board([
      {
        commander: "Krenko, Mob Boss",
        basic: "Mountain",
        hand: ["Lightning Bolt"],
        battlefield: ["Command Tower"],
      },
      G(),
    ]);
    const ab = engine
      .legalIntents(s, 0, runtime)
      .abilities.find((a) => a.card === perm(s, 0, "Command Tower"));
    expect(ab?.activatable).toBe(true);
    // Asking for blue still makes red: blue is outside Krenko's identity.
    const blue = submit(s, 0, {
      type: "activateAbility",
      card: perm(s, 0, "Command Tower"),
      ability: 0,
      mana: ["U"],
    });
    expect(engine.viewForSeat(blue, 0).pools[0]).toBe("{R}");
    s = submit(s, 0, { type: "activateAbility", card: perm(s, 0, "Command Tower"), ability: 0, mana: ["R"] });
    // CR 106.4, 500.5: the mana floats until the step ends; auto-pass doesn't pass it away while it can be spent.
    expect(engine.viewForSeat(s, 0).pools[0]).toBe("{R}");
    expect(s.turn?.turn.step).toBe("main");
    expect(s.turn?.priority).toBe("p0");
  });

  it("CR 903.8, 601.2f: a colour cost reducer applies to a commander cast (Emerald Medallion, Kodama)", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Forest",
        battlefield: ["Emerald Medallion", "Forest", "Forest", "Forest", "Forest", "Forest"],
      },
      G(),
    ]);
    // {4}{G}{G} - {1} = {3}{G}{G}: five Forests are enough.
    expect(castHint(s, 0, "Kodama of the East Tree")?.castable).toBe(true);
    s = cast(s, 0, "Kodama of the East Tree", { from: "command" });
    s = resolveAll(s);
    expect(bf(s, 0)).toContain("Kodama of the East Tree");
  });

  it("CR 903.6, 903.8: a commander can't be cast from the command zone at instant speed", () => {
    let s = board([G({ battlefield: ["Plains"], autoPass: false }), U()]);
    s = toStep(s, "upkeep", 1);
    s = toPriority(s, 0);
    expect(s.turn?.turn.step).toBe("upkeep");
    const e = refusal(s, 0, castIntent(s, 0, "Isamaru, Hound of Konda", { from: "command" }));
    expect(e.code).toBe("timing");
  });

  it("CR 903.5c: a deck with a card outside its commander's colour identity is refused", () => {
    const r = engine.createGame(
      [
        {
          name: "Ann",
          commanders: [{ card: card("Isamaru, Hound of Konda") }],
          cards: [{ card: card("Lightning Bolt") }, { card: card("Plains"), qty: 98 }],
        },
        {
          name: "Ben",
          commanders: [{ card: card("Krenko, Mob Boss") }],
          cards: [{ card: card("Mountain"), qty: 99 }],
        },
      ],
      { seed: 1 },
    );
    expect(r.ok).toBe(false);
  });

  it("CR 702.124a, 903.3: two commanders without partner are refused", () => {
    const r = engine.createGame(
      [
        {
          name: "Ann",
          commanders: [{ card: card("Isamaru, Hound of Konda") }, { card: card("Sigarda, Host of Herons") }],
          cards: [{ card: card("Plains"), qty: 98 }],
        },
        {
          name: "Ben",
          commanders: [{ card: card("Krenko, Mob Boss") }],
          cards: [{ card: card("Mountain"), qty: 99 }],
        },
      ],
      { seed: 1 },
    );
    expect(r.ok).toBe(false);
  });

  it("CR 903.10a, 510.2: a blocked commander deals no commander damage to the defending player", () => {
    let s = board([
      G({ commanderOnBattlefield: true }),
      { commander: "Krenko, Mob Boss", basic: "Mountain", battlefield: ["Darksteel Myr"] },
    ]);
    s = attack(s, 0, [["Isamaru, Hound of Konda", 1]]);
    s = block(s, 1, [["Darksteel Myr", 0, "Isamaru, Hound of Konda"]]);
    s = toStep(s, "end");
    expect(s.table.players[1]?.commanderDamage[0]).toEqual([0]);
    expect(life(s, 1)).toBe(40);
  });
});
