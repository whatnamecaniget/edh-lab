import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { downloadBulk } from "../scryfall/bulk.ts";
import { type CompactInput, writeOutputs } from "../scryfall/compact.ts";

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

async function main(): Promise<void> {
  const argv = process.argv.slice(2).filter((a) => a !== "--");
  const { values } = parseArgs({
    args: argv,
    options: {
      out: { type: "string" },
      cache: { type: "string" },
      fixtures: { type: "boolean", default: false },
    },
  });
  const out = resolve(values.out ?? "data-out");

  let input: CompactInput;
  if (values.fixtures) {
    const dir = resolve(pkgRoot, "test/fixtures");
    input = {
      oraclePath: resolve(dir, "oracle_cards.sample.json"),
      defaultPath: resolve(dir, "default_cards.sample.json"),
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

  const meta = await writeOutputs(input, out);
  console.log(`wrote ${meta.counts.cards} cards, ${meta.counts.prints} prints to ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
