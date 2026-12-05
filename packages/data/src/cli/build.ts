import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { EDHREC_GAP_MS } from "../edhrec/edhrec.ts";
import { runGauntlet } from "../gauntlet/run.ts";
import { createRequester, type RetryOptions } from "../http.ts";
import { downloadBulk, MIN_REQUEST_GAP_MS } from "../scryfall/bulk.ts";
import { type CompactInput, writeOutputs } from "../scryfall/compact.ts";
import { parseTagList } from "../scryfall/roles.ts";
import { SPELLBOOK_GAP_MS } from "../spellbook/combos.ts";
import { fixtureFetch } from "../weekly/fixtures.ts";
import { RULES_GAP_MS } from "../weekly/rules.ts";
import { parseOnly, runWeekly } from "../weekly/run.ts";

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

async function main(): Promise<void> {
  const argv = process.argv.slice(2).filter((a) => a !== "--");
  const { values } = parseArgs({
    args: argv,
    options: {
      out: { type: "string" },
      cache: { type: "string" },
      fixtures: { type: "boolean", default: false },
      only: { type: "string" },
      tags: { type: "string" },
      cards: { type: "string" },
      "edhrec-extra": { type: "string" },
      "edhrec-top": { type: "string" },
      edhrec: { type: "string" },
      roles: { type: "string" },
    },
  });
  const out = resolve(values.out ?? "data-out");
  // `gauntlet` is not a weekly target; parseOnly keeps its shape, so it is split off here.
  const onlyList = (values.only ?? "").split(",").map((p) => p.trim());
  const wantGauntlet = onlyList.includes("gauntlet");
  const only = parseOnly(
    values.only === undefined ? undefined : onlyList.filter((p) => p !== "gauntlet").join(",") || undefined,
  );
  if (
    wantGauntlet &&
    values.only !== undefined &&
    onlyList.filter((p) => p && p !== "gauntlet").length === 0
  ) {
    only.cards = false;
  }

  if (only.weekly.length > 0) {
    const fx = values.fixtures
      ? { fetch: fixtureFetch(resolve(pkgRoot, "test/fixtures")), sleep: async () => {} }
      : {};
    const onRetry: RetryOptions["onRetry"] = (i) =>
      console.warn(
        `retry ${i.attempt}: HTTP ${i.status} from ${i.url.slice(0, 120)}, waiting ${i.waitMs} ms`,
      );
    const extraPath = resolve(values["edhrec-extra"] ?? "commanders-extra.json");
    let edhrecExtra: string[] | undefined;
    if (existsSync(extraPath)) {
      try {
        const parsed: unknown = JSON.parse(readFileSync(extraPath, "utf8"));
        if (!Array.isArray(parsed) || !parsed.every((x) => typeof x === "string"))
          throw new Error("expected a JSON array of strings");
        edhrecExtra = parsed;
      } catch (e) {
        console.warn(`EDHREC extras ignored (${extraPath}): ${(e as Error).message}`);
      }
    }
    const meta = await runWeekly({
      out,
      cardsPath: values.cards ? resolve(values.cards) : undefined,
      edhrecExtra,
      edhrecTop: values["edhrec-top"] ? Number(values["edhrec-top"]) : undefined,
      targets: only.weekly,
      tags: values.tags ? parseTagList(values.tags) : undefined,
      http: {
        spellbook: createRequester(SPELLBOOK_GAP_MS, fx, { retries: 6, baseMs: 2000, onRetry }),
        scryfall: createRequester(MIN_REQUEST_GAP_MS, fx, { onRetry }),
        wizards: createRequester(RULES_GAP_MS, fx, { onRetry }),
        edhrec: createRequester(EDHREC_GAP_MS, fx, { retries: 4, baseMs: 3000, onRetry }),
      },
      log: console.log,
    });
    console.log(`wrote ${only.weekly.join(", ")} to ${out}: ${JSON.stringify(meta.counts)}`);
  }
  if (wantGauntlet) {
    const edhrecPath = resolve(values.edhrec ?? resolve(out, "edhrec.json.gz"));
    if (!existsSync(edhrecPath)) {
      console.log(`GAUNTLET SKIPPED: no EDHREC file at ${edhrecPath}`);
    } else {
      const rolesPath = resolve(values.roles ?? resolve(out, "roles.json"));
      const m = await runGauntlet({
        out,
        cardsPath: resolve(values.cards ?? "cards.json.gz"),
        edhrecPath,
        rolesPath: existsSync(rolesPath) ? rolesPath : undefined,
        log: console.log,
      });
      console.log(`wrote archetypes.json, archetypes-meta.json (${m.decks.length} decks) to ${out}`);
    }
  }
  if (!only.cards) return;

  let input: CompactInput;
  if (values.fixtures) {
    const dir = resolve(pkgRoot, "test/fixtures");
    input = {
      oraclePath: resolve(dir, "oracle_cards.sample.jsonl"),
      defaultPath: resolve(dir, "default_cards.sample.jsonl"),
      scryfallUpdatedAt: {
        oracle: "2000-01-01T00:00:00.000+00:00",
        default: "2000-01-01T00:00:00.000+00:00",
      },
    };
  } else {
    const cache = resolve(values.cache ?? resolve(pkgRoot, ".cache"));
    const bulk = await downloadBulk(cache);
    input = {
      oraclePath: bulk.oracle_cards.path,
      defaultPath: bulk.default_cards.path,
      scryfallUpdatedAt: {
        oracle: bulk.oracle_cards.updatedAt,
        default: bulk.default_cards.updatedAt,
      },
    };
  }

  const meta = await writeOutputs({ ...input, log: console.log }, out);
  console.log(`wrote ${meta.counts.cards} cards, ${meta.counts.prints} prints to ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
