import { execFileSync } from "node:child_process";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../../src/card.ts";
import { decodeCards } from "../../../src/card-wire.ts";
import { createSetup, detectPregameHook, validateSetupDeck } from "../../../src/rules/setup/index.ts";
import { def } from "./helpers.ts";

/** Real card data from the `data` branch (CLAUDE.md); the suite is skipped where that ref is not fetched. */
function loadCards(): CompactCard[] | null {
  try {
    const gz = execFileSync("git", ["show", "origin/data:cards.v2.json.gz"], { maxBuffer: 1 << 28 });
    return decodeCards(JSON.parse(gunzipSync(gz).toString("utf8")) as unknown[]);
  } catch {
    return null;
  }
}

const cards = loadCards();
const byName = (n: string): CompactCard => {
  const c = cards?.find((x) => x.name === n);
  if (!c) throw new Error(`missing ${n}`);
  return c;
};

describe.skipIf(!cards)("real cards", () => {
  it("CR 103.6: real Leylines, Chancellors and Gemstone Caverns are recognised from oracle text", () => {
    expect(detectPregameHook(byName("Leyline of Sanctity"))?.kind).toBe("begin_on_battlefield");
    expect(detectPregameHook(byName("Chancellor of the Annex"))?.kind).toBe("reveal_opening_hand");
    expect(detectPregameHook(byName("Gemstone Caverns"))).toMatchObject({
      notStartingPlayer: true,
      exileFromHand: 1,
    });
    expect(detectPregameHook(byName("Sol Ring"))).toBeNull();
    expect(detectPregameHook(byName("Serum Powder"))?.kind).toBe("mulligan_alternative");
  });

  it("CR 903.5a: a real 100-card Thrasios + Tymna deck validates, deals, and replays from the seed", () => {
    const thrasios = byName("Thrasios, Triton Hero");
    const tymna = byName("Tymna the Weaver");
    const pool = (cards ?? [])
      .filter(
        (c) =>
          c.leg.commander === "legal" && c.ci === "" && !/Basic Land/.test(c.type) && c.layout === "normal",
      )
      .slice(0, 98);
    const seat = (id: string) => ({
      id,
      name: id,
      deck: { commanders: [thrasios, tymna], cards: pool.map((card) => ({ card, qty: 1 })) },
    });
    const seats = [seat("a"), seat("b"), seat("c"), seat("d")];
    expect(validateSetupDeck(def(seats[0]))).toEqual([]);
    const one = createSetup(seats, { seed: 2024 });
    const two = createSetup(seats, { seed: 2024 });
    expect(one.ok && two.ok).toBe(true);
    if (!one.ok || !two.ok) return;
    expect(JSON.stringify(one.state)).toBe(JSON.stringify(two.state));
    for (const p of one.state.players) {
      expect(p.command.map((c) => c.name)).toEqual([thrasios.name, tymna.name]);
      expect(p.hand.length + p.library.length).toBe(98);
    }
  });
});
