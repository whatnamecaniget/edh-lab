import { describe, expect, it } from "vitest";
import { formatReport, type ReportEntry, ReportList } from "./report";

const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};
const e = (over: Partial<ReportEntry> = {}): ReportEntry => ({
  card: "Skullclamp",
  reason: "resolve: Resolve by hand",
  text: "Draw two cards.",
  turn: 4,
  ruleMode: "strict",
  seed: 77,
  ...over,
});

describe("the automation report list (T-196c)", () => {
  it("notes the same card and reason once per game", () => {
    const l = new ReportList(mem());
    expect(l.add(e())).toBe(true);
    expect(l.add(e({ turn: 9 }))).toBe(false);
    expect(l.add(e({ seed: 78 }))).toBe(true);
    expect(l.add(e({ reason: "enter: Enters by hand" }))).toBe(true);
    expect(l.count).toBe(3);
  });

  it("without a seed, the same window is noted once per screen visit, not once ever", () => {
    const s = mem();
    const first = new ReportList(s);
    expect(first.add(e({ seed: null }))).toBe(true);
    expect(first.add(e({ seed: null }))).toBe(false);
    const next = new ReportList(s);
    expect(next.add(e({ seed: null }))).toBe(true);
    expect(next.count).toBe(2);
  });

  it("keeps the list in the browser between visits", () => {
    const s = mem();
    new ReportList(s).add(e());
    expect(new ReportList(s).all()).toEqual([e()]);
  });

  it("ignores a damaged stored list", () => {
    const s = mem();
    s.setItem("edh-lab.table.automation-reports", "{nope");
    expect(new ReportList(s).count).toBe(0);
  });

  it("formats markdown with the card, reason, turn, mode and seed", () => {
    const md = formatReport([e(), e({ card: "Rubble Rouser", seed: null, turn: null, text: "" })]);
    expect(md).toContain("- **Skullclamp**: resolve: Resolve by hand (turn 4, rules strict, seed 77)");
    expect(md).toContain("  > Draw two cards.");
    expect(md).toContain("- **Rubble Rouser**: resolve: Resolve by hand (rules strict)");
    expect(formatReport([])).toBe("");
  });

  it("clears the list", () => {
    const l = new ReportList(mem());
    l.add(e());
    l.clear();
    expect(l.count).toBe(0);
  });
});
