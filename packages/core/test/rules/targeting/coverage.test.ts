/**
 * Coverage of the targeting parser on real cards (CR 115). Needs the `data` branch snapshot and is skipped
 * otherwise: `git show origin/data:cards.json.gz > <dir>/cards.json.gz` (or the gunzipped cards.json), then
 * `EDH_DATA_DIR=<dir> pnpm --filter @edh-lab/core exec vitest run test/rules/targeting/coverage`.
 * EDH_REPORT=<file> writes the JSON report (rates and top unparsed templates).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../../src/card.ts";
import { stripReminderText } from "../../../src/card-helpers.ts";
import type { TargetSource, TargetSpec } from "../../../src/rules/targeting/index.ts";
import {
  allTargetSpecs,
  checkTargetsOnResolution,
  isLegalTarget,
  legalTargets,
  parseCardTargets,
  targetObjectFromCard,
  wardTriggers,
} from "../../../src/rules/targeting/index.ts";

const dir = process.env.EDH_DATA_DIR;

function loadCards(d: string): CompactCard[] {
  const plain = join(d, "cards.json");
  if (existsSync(plain)) return JSON.parse(readFileSync(plain, "utf8")) as CompactCard[];
  return JSON.parse(gunzipSync(readFileSync(join(d, "cards.json.gz"))).toString("utf8")) as CompactCard[];
}

describe.skipIf(!dir)("targeting parser coverage on real cards", () => {
  const cards = dir ? loadCards(dir) : [];
  const legal = cards.filter((c) => c.leg.commander === "legal");
  const targeting = legal.filter((c) => /\btargets?\b/i.test(stripReminderText(c.text)));
  const byRank = [...targeting]
    .filter((c) => c.rank !== undefined)
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  const results = new Map(targeting.map((c) => [c.oid, parseCardTargets(c)]));
  const ok = (c: CompactCard) => results.get(c.oid)?.status !== "unparsed";
  const rate = (list: readonly CompactCard[]) => (list.length ? list.filter(ok).length / list.length : 1);

  it("CR 115.1: reports the share of real targeting cards that parse fully", () => {
    const templates = new Map<string, { count: number; example: string }>();
    for (const c of targeting) {
      for (const f of results.get(c.oid)?.faces ?? []) {
        for (const a of f.abilities) {
          for (const u of [...a.unparsed, ...(a.modes?.modes.flatMap((m) => m.unparsed) ?? [])]) {
            const key = u.template.split(" ").slice(0, 6).join(" ");
            const t = templates.get(key) ?? { count: 0, example: c.name };
            t.count++;
            templates.set(key, t);
          }
        }
      }
    }
    const report = {
      cards: targeting.length,
      parsedAll: rate(targeting),
      top100: rate(byRank.slice(0, 100)),
      top500: rate(byRank.slice(0, 500)),
      top1000: rate(byRank.slice(0, 1000)),
      top5000: rate(byRank.slice(0, 5000)),
      unparsedTop1000: byRank
        .slice(0, 1000)
        .filter((c) => !ok(c))
        .map((c) => c.name),
      topTemplates: [...templates.entries()]
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 60)
        .map(([template, v]) => ({ template, ...v })),
    };
    if (process.env.EDH_REPORT) writeFileSync(process.env.EDH_REPORT, JSON.stringify(report, null, 2));
    console.log(
      `targeting coverage: all ${(report.parsedAll * 100).toFixed(1)}% of ${report.cards}, top100 ${(report.top100 * 100).toFixed(1)}%, top1000 ${(report.top1000 * 100).toFixed(1)}%, top5000 ${(report.top5000 * 100).toFixed(1)}%`,
    );
    expect(report.top1000).toBeGreaterThanOrEqual(0.9);
    expect(report.parsedAll).toBeGreaterThanOrEqual(0.8);
  });

  it("CR 115.4 / 702.6a: real staples parse to the expected targets", () => {
    const byName = new Map(legal.map((c) => [c.name, c]));
    const specsOf = (name: string) => {
      const c = byName.get(name);
      expect(c, name).toBeDefined();
      const p = parseCardTargets(c as CompactCard);
      expect(p.status, name).toBe("parsed");
      return p.faces.flatMap((f) => f.abilities.flatMap((a) => allTargetSpecs(a)));
    };
    expect(specsOf("Swords to Plowshares").map((s) => s.text)).toEqual(["target creature"]);
    expect(specsOf("Counterspell")[0]?.options).toEqual([{ kind: "spell", filter: {} }]);
    expect(specsOf("Cyclonic Rift")[0]?.text).toBe("target nonland permanent you don't control");
    expect(specsOf("Kolaghan's Command")).toHaveLength(4);
    expect(specsOf("Lightning Greaves")[0]?.options[0]).toMatchObject({
      kind: "permanent",
      filter: { types: ["Creature"], controller: { rel: "you" } },
    });
    expect(specsOf("Chaos Warp")[0]?.text).toBe("target permanent");
    expect(specsOf("Reanimate")[0]?.options[0]).toMatchObject({ kind: "card", zone: "graveyard" });
  });

  it("CR 702.11b / 702.21a / 608.2b: real cards on a four-player board", () => {
    const byName = new Map(legal.map((c) => [c.name, c]));
    const card = (name: string) => {
      const c = byName.get(name);
      expect(c, name).toBeDefined();
      return c as CompactCard;
    };
    const swords = card("Swords to Plowshares");
    const stp = parseCardTargets(swords).faces[0]?.abilities[0]?.targets[0] as TargetSpec;
    const sigarda = targetObjectFromCard(card("Sigarda, Host of Herons"), {
      id: "sig",
      zone: "battlefield",
      owner: "B",
    });
    const adeline = targetObjectFromCard(card("Adeline, Resplendent Cathar"), {
      id: "ade",
      zone: "battlefield",
      owner: "C",
    });
    const warded = targetObjectFromCard(card("Adrix and Nev, Twincasters"), {
      id: "adx",
      zone: "battlefield",
      owner: "D",
    });
    const ownSigarda = targetObjectFromCard(card("Sigarda, Host of Herons"), {
      id: "sig2",
      zone: "battlefield",
      owner: "A",
    });
    const view = {
      players: [{ id: "A" }, { id: "B" }, { id: "C" }, { id: "D" }],
      objects: [sigarda, adeline, warded, ownSigarda],
    };
    const source: TargetSource = {
      id: "stp",
      controller: "A",
      kind: "spell",
      colours: swords.colors,
      types: ["Instant"],
    };
    expect(
      isLegalTarget(stp, { kind: "object", object: sigarda }, { source, players: view.players }),
    ).toMatchObject({
      legal: false,
      reason: "hexproof",
    });
    expect(legalTargets(stp, view, { source }).map((r) => r.id)).toEqual(["ade", "adx", "sig2"]);
    expect(wardTriggers({ [stp.id]: [{ kind: "object", id: "adx" }] }, view, { source })[0]?.cost).toEqual({
      kind: "mana",
      mana: "{2}",
    });
    // Adeline is flickered in response: a new object, so Swords doesn't resolve
    const after = { ...view, objects: view.objects.filter((o) => o.id !== "ade") };
    expect(
      checkTargetsOnResolution([stp], { [stp.id]: [{ kind: "object", id: "ade" }] }, after, { source })
        .fizzles,
    ).toBe(true);
  });
});
