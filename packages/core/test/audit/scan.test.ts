/** T-196a: the card scan (parser routes of triggered abilities, popularity weights) and the baseline check. */
import { describe, expect, it } from "vitest";
import type { CardAudit } from "../../src/audit/audit.ts";
import {
  baselineOf,
  checkBaseline,
  foldCondition,
  renderReport,
  shortId,
  summariseAudit,
} from "../../src/audit/report.ts";
import { deckWeights, scanCard, summarise } from "../../src/audit/scan.ts";
import { CARDS, card } from "./helpers.ts";

const route = (name: string): (string | undefined)[] =>
  scanCard(card(name))
    .abilities.filter((a) => a.kind === "Triggered")
    .map((a) => a.route);

describe("card scan", () => {
  it("CR 603.2: a parsed trigger with an engine event is on the event route (Lotus Cobra, Soul Warden)", () => {
    expect(route("Lotus Cobra")).toEqual(["event"]);
    expect(route("Soul Warden")).toEqual(["event"]);
    expect(scanCard(card("Lotus Cobra")).manual).toEqual([]);
  });

  it("CR 305.1 + 510.2: parsed kinds without an engine event are reminders (Burgeoning) or never trigger (Face-Breaker)", () => {
    expect(route("Burgeoning")).toEqual(["reminder"]);
    expect(route("Professional Face-Breaker")).toEqual(["never"]);
    expect(route("Coalition Relic")).toEqual(["never"]);
  });

  it("CR 603.1: the summary lists fallback triggers most played first and weights coverage by decks", () => {
    const weights = deckWeights({
      commanders: {
        "commander-1": { deckCount: 1000, cards: [[card("Burgeoning").oid, 50, 0.1]] },
        "commander-2": {
          deckCount: 200,
          cards: [
            [card("Burgeoning").oid, 10, 0],
            [card("Soul Warden").oid, 100, 0],
          ],
        },
      },
    });
    expect(weights.get(card("Burgeoning").oid)).toBe(520);
    expect(weights.get(card("Soul Warden").oid)).toBe(200);
    const s = summarise(CARDS.map((c) => scanCard(c, weights.get(c.oid) ?? 0)));
    expect(s.cards).toBe(CARDS.length);
    expect(s.parseFailures).toBe(0);
    expect(s.fallback[0]?.name).toBe("Burgeoning");
    expect(s.routes.event.cards).toBeGreaterThan(5);
    expect(s.tiers.all?.cards).toBe(s.commanderLegal);
    expect(s.weightedPercent).toBeGreaterThan(0);
    for (const shape of s.shapes) expect(shape.phrase).not.toMatch(/\d/);
  });
});

describe("audit report", () => {
  const finding = (cls: "window-wrong" | "fires-wrong"): CardAudit => ({
    card: "Suki, Courageous Rescuer",
    oid: card("Suki, Courageous Rescuer").oid,
    abilities: 1,
    read: 1,
    compared: 10,
    unmatched: 0,
    findings: [
      {
        card: "Suki, Courageous Rescuer",
        oid: card("Suki, Courageous Rescuer").oid,
        ability:
          "Whenever another permanent you control leaves the battlefield during your turn, create a 1/1 white Ally creature token.",
        cls,
        count: 3,
        example: {
          tape: "fetch",
          step: "crack Arid Mesa",
          source: 2,
          actor: 0,
          active: 0,
          event: "leaves land of seat 0 to graveyard (sacrificed)",
          oracle: "silent",
          engine: "reminder",
        },
        played: { confirmed: 2, of: 2, byHand: ["Cat (by hand): creates 1 1/1 Ally."] },
      },
    ],
  });
  const info = () => ({ legal: true, rank: 100, decks: 50 });
  const scan = summarise(CARDS.map((c) => scanCard(c)));

  it("CR 603.2: the nightly check fails on any card that isn't filed under its class, even when the class shrank", () => {
    const audit = summariseAudit([finding("window-wrong")], [], info);
    expect(audit.classes["window-wrong"]).toEqual({ cards: 1, legal: 1, scenarios: 3 });
    expect(audit.played).toEqual({ findings: 1, confirmed: 1, botActed: 1 });
    const suki = shortId(card("Suki, Courageous Rescuer").oid);
    expect(suki).toMatch(/^[0-9a-f]{10}$/);
    expect(audit.cards["window-wrong"]).toEqual([{ id: suki, name: "Suki, Courageous Rescuer" }]);
    const base = baselineOf(scan, audit);
    expect(base.mismatch["window-wrong"]).toEqual([suki]);
    expect(checkBaseline(base, scan, audit)).toEqual({ failures: [], lower: [] });
    // Five other cards of the class were fixed and Suki is new: a count would pass, the ids don't.
    const others = {
      ...base,
      mismatch: { "window-wrong": ["0000000001", "0000000002", "0000000003", "0000000004", "0000000005"] },
    };
    const hidden = checkBaseline(others, scan, audit);
    expect(hidden.failures).toHaveLength(1);
    expect(hidden.failures[0]).toMatch(/^window-wrong: 1 card\(s\) not filed.*Suki, Courageous Rescuer/);
    expect(hidden.lower[0]).toMatch(/^window-wrong: 5 filed card\(s\) no longer show/);
    // Filed under another class is not filed.
    const wrong = summariseAudit([finding("fires-wrong")], [], info);
    expect(checkBaseline(base, scan, wrong).failures[0]).toMatch(/^fires-wrong: 1 card\(s\) not filed/);
    // The word-matched fallback is held by its count.
    const words = scan.routes.words.cards;
    expect(checkBaseline({ ...base, fallbackCommanderLegal: words - 1 }, scan, audit).failures).toHaveLength(
      1,
    );
    expect(checkBaseline({ ...base, fallbackCommanderLegal: words + 1 }, scan, audit).lower).toHaveLength(1);
  });

  it("CR 603.1: findings group by the folded condition, and the report names classes, shapes and the baseline", () => {
    expect(foldCondition("Whenever you cast an instant, sorcery, or Wizard spell, draw 2 cards.")).toBe(
      "Whenever you cast an instant, sorcery, or Xx spell",
    );
    expect(foldCondition("Landfall — Whenever a land you control enters, add {G}.")).toBe(
      "Whenever a land you control enters",
    );
    const audit = summariseAudit([finding("window-wrong")], [], info);
    const md = renderReport({
      date: "2026-12-16",
      scan,
      audit,
      seconds: 1,
      baseline: { note: "", mismatch: { "window-wrong": ["0000000001"] }, fallbackCommanderLegal: 0 },
    });
    expect(md).toMatch(/\| window-wrong \| 1 \| 1 \| 3 \|/);
    expect(md).toMatch(
      /Whenever another permanent you control leaves the battlefield during your turn {2}→ {2}leaves: reminder/,
    );
    expect(md).toMatch(/## 6\. Baseline/);
  });
});
