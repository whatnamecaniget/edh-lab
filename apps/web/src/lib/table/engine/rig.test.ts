import { type CompactCard, engine } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import raw from "../../../../../../packages/core/test/engine/fixtures/decks.json";
import { modeAnswer, pickAnswer, scryAnswer, yesAnswer } from "../ui/decisions";
import { RUNTIME } from "./engine-game";
import { answer, atDecision, keepAll, openDecision, passUntil, setText } from "./rig";

const decks = raw.decks;
const cards = raw.cards as unknown as CompactCard[];
const byName = new Map(cards.map((c) => [c.name, c]));

/** Seat 0 plays deck `mine`; seat 1 plays Sigarda's deck. */
function newGame(mine: number, theirs = 0): engine.GameState {
  const seatOf = (i: number, name: string) => {
    const d = decks[i];
    if (!d) throw new Error("no deck");
    const card = (n: string) => ({ card: byName.get(n) as CompactCard });
    return { name, commanders: [card(d.commander)], cards: d.cards.map(card) };
  };
  const r = engine.createGame([seatOf(mine, "Kami"), seatOf(theirs, "Bot")], { seed: 7, startingSeat: 0 });
  if (!r.ok) throw new Error(r.errors.join("; "));
  return keepAll(r.state);
}

const nameOf = (s: engine.GameState, seat: number, id: number): string | undefined =>
  Object.values(s.table.players[seat]?.zones ?? {})
    .flat()
    .find((c) => c.id === id)?.face.name;

const effect = (s: engine.GameState) => {
  const d = openDecision(s, 0);
  if (d?.kind !== "effect") throw new Error(`no effect decision: ${JSON.stringify(s.decisions)}`);
  return d;
};

describe("effect decisions the engine really produces, answered the way the screens answer (CR 608.2d)", () => {
  it("CR 701.22a: Preordain asks for a scry 2; keeping one on top sends the other to the bottom", () => {
    const s = atDecision(newGame(1), {
      hand: ["Preordain"],
      battlefield: ["Island"],
      top: ["Opt", "Ponder"],
      cast: "Preordain",
    });
    const d = effect(s);
    expect(d.prompt.type).toBe("scry");
    const [first, second] = d.prompt.cards as number[];
    const [a, b] = [nameOf(s, 0, first as number), nameOf(s, 0, second as number)];
    expect([a, b]).toEqual(["Opt", "Ponder"]);
    const after = answer(s, d, scryAnswer([second as number]));
    const lib = after.table.players[0]?.zones.library ?? [];
    expect(lib.at(-1)?.face.name).toBe("Opt");
    expect(lib[0]?.face.name).not.toBe("Ponder");
  });

  it("CR 701.23d: Demonic Tutor lists every card of the library and must find one", () => {
    const base = newGame(2);
    const s = atDecision(base, {
      hand: ["Demonic Tutor"],
      battlefield: ["Swamp", "Swamp"],
      cast: "Demonic Tutor",
    });
    const d = effect(s);
    expect(d.prompt.type).toBe("search");
    expect(d.prompt.min).toBe(1);
    expect(d.prompt.max).toBe(1);
    expect(d.prompt.candidates?.length).toBe(s.table.players[0]?.zones.library.length);
    const none = engine.submit(s, { type: "answerDecision", decision: d.id, answer: pickAnswer([]) }, 0, {
      runtime: RUNTIME,
    });
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.error).toMatchObject({ code: "decision", cr: "701.23d" });
    const pick = (d.prompt.candidates as number[]).find((id) => nameOf(s, 0, id) === "Sol Ring");
    expect(pick).toBeDefined();
    const found = answer(s, d, pickAnswer([pick as number]));
    expect(found.table.players[0]?.zones.hand.some((c) => c.face.name === "Sol Ring")).toBe(true);
  });

  it("CR 701.25a: surveil sends the cards that are not kept to the graveyard", () => {
    const s = atDecision(setText(newGame(1), "Opt", "Scry 1", "Surveil 2"), {
      hand: ["Opt"],
      battlefield: ["Island"],
      top: ["Ponder", "Preordain"],
      cast: "Opt",
    });
    const d = effect(s);
    expect(d.prompt.type).toBe("surveil");
    const after = answer(s, d, scryAnswer([(d.prompt.cards as number[])[1] as number]));
    expect(after.table.players[0]?.zones.graveyard.map((c) => c.face.name)).toContain("Ponder");
  });

  it("CR 608.2d: a you-may answered yes goes on to the search; answered no it does not", () => {
    const spot = {
      hand: ["Solemn Simulacrum"],
      battlefield: ["Forest", "Forest", "Forest", "Forest", "Forest"],
      cast: "Solemn Simulacrum",
    };
    const s = atDecision(newGame(2), spot);
    const may = effect(s);
    expect(may.prompt.type).toBe("optional");
    expect(may.prompt.text).toContain("you may search your library");
    const yes = answer(s, may, yesAnswer(true));
    const search = effect(yes);
    expect(search.prompt).toMatchObject({ type: "search", min: 0, max: 1, purpose: "battlefield" });
    const no = answer(s, may, yesAnswer(false));
    expect(no.decisions).toEqual([]);
  });

  it("CR 700.2a: a modal trigger offers its modes and takes the chosen ones", () => {
    let s = setText(
      newGame(2),
      "Black Market Connections",
      "At the beginning of your first main phase",
      "At the beginning of your end step",
    );
    s = atDecision(s, { hand: [], battlefield: ["Black Market Connections", "Forest"] });
    s = passUntil(s, (x) => x.decisions.some((d) => d.seat === 0));
    const d = effect(s);
    expect(d.prompt).toMatchObject({ type: "modes", min: 1, max: 3 });
    expect(d.prompt.options).toHaveLength(3);
    const after = answer(s, d, modeAnswer([1, 0]));
    expect(after.decisions.some((x) => x.kind === "effect")).toBe(false);
  });
});
