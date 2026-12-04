// Lists the top N cards by EDHREC rank (default 300) with their goldfish profile and unmodelled roles.
// Usage: node scripts/sim/top-cards.mjs [--top 300] [--all] [--no-models] [--cards cards.json --roles roles.json]
//   default: reads cards.json.gz and roles.json from origin/data (needs the ref locally: git fetch origin data --depth 1).
//   --all        also list cards that are fully captured (default lists only cards with unmodelled roles or no behaviour)
//   --no-models  profile from Oracle text alone (HAND_MODELS ignored): shows what models are still needed
//   `--all --no-models` prints the full top 300 text profile, one line per card.
// Needs Node >= 22.18 (runs the TypeScript sources directly).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { HAND_MODELS } from "../../packages/core/src/sim/models.ts";
import { MODELLED_ROLES, profileCard } from "../../packages/core/src/sim/profile.ts";

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const top = Number(opt("top", "300"));
const showAll = args.includes("--all");
const useModels = !args.includes("--no-models");

function fromBranch(path) {
  const r = spawnSync("git", ["show", `origin/data:${path}`], { maxBuffer: 512 * 1024 * 1024 });
  if (r.status !== 0) {
    console.error(`cannot read origin/data:${path} (run: git fetch origin data --depth 1)`);
    process.exit(1);
  }
  return r.stdout;
}
const cardsPath = opt("cards");
const rolesPath = opt("roles");
const cards = JSON.parse(
  cardsPath ? readFileSync(cardsPath, "utf8") : gunzipSync(fromBranch("cards.json.gz")).toString("utf8"),
);
const roles = JSON.parse(
  rolesPath ? readFileSync(rolesPath, "utf8") : fromBranch("roles.json").toString("utf8"),
);

const tagsByOid = new Map();
for (const [role, oids] of Object.entries(roles)) {
  for (const oid of oids) {
    const t = tagsByOid.get(oid);
    if (t) t.push(role);
    else tagsByOid.set(oid, [role]);
  }
}

const WUBRG = 31; // any colour: the deck identity is wide open
const ranked = cards
  .filter((c) => typeof c.rank === "number")
  .sort((a, b) => a.rank - b.rank)
  .slice(0, top);
const models = useModels ? HAND_MODELS : {};

function describe(p) {
  const bits = [];
  if (p.land)
    bits.push(`land(${p.land.amount}/${p.land.tapped}${p.land.fetch !== undefined ? ",fetch" : ""})`);
  if (p.mana) bits.push(`mana(${p.mana.amount}${p.mana.once ? ",once" : ""}${p.mana.sick ? ",sick" : ""})`);
  if (p.rampLands) bits.push(`rampLands(${p.rampLands.battlefield}+${p.rampLands.hand})`);
  if (p.draw) bits.push(`draw(${p.draw.onCast}+${p.draw.perTurn}/t)`);
  if (p.extraLandDrops) bits.push(`landDrops(+${p.extraLandDrops})`);
  if (p.tutor) bits.push(`tutor(${p.tutor.filter}>${p.tutor.to})`);
  return bits.join(" ") || "-";
}

const counts = { text: 0, model: 0, none: 0 };
let withUnmodelled = 0;
const wanted = new Set(["ramp", "draw"]); // unmodelled families of ramp / mana / draw / card-advantage cards
const needsModel = [];
for (const card of ranked) {
  const tags = tagsByOid.get(card.oid) ?? [];
  const p = profileCard(card, WUBRG, tags, models);
  counts[p.source]++;
  if (p.unmodelled.length > 0) withUnmodelled++;
  if (p.unmodelled.some((r) => wanted.has(r))) needsModel.push(card.name);
  if (showAll || p.unmodelled.length > 0 || p.source === "none") {
    console.log(
      `${String(card.rank).padStart(4)}  ${card.name.padEnd(36)} ${p.source.padEnd(5)} ${describe(p).padEnd(28)} unmodelled: ${p.unmodelled.join(", ") || "-"} | tags: ${tags.join(",")}`,
    );
  }
}
console.log("");
console.log(
  `top ${ranked.length} by EDHREC rank (${useModels ? "with" : "without"} hand models; modelled roles: ${MODELLED_ROLES.join(", ")})`,
);
console.log(`source: text ${counts.text}, model ${counts.model}, none ${counts.none}`);
console.log(`cards with unmodelled roles: ${withUnmodelled}`);
console.log(
  `ramp/mana/draw/card-advantage roles not captured: ${needsModel.length}${needsModel.length ? ` -> ${needsModel.join("; ")}` : ""}`,
);
