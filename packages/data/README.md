# @edh-lab/data

Node scripts that run in GitHub Actions (this sandbox cannot reach Scryfall). The nightly job turns
Scryfall bulk data into small gzipped JSON files and force-pushes them to the orphan branch `data`.

## Commands

```sh
pnpm --filter @edh-lab/data build:data -- --out data-out            # download + compact
pnpm --filter @edh-lab/data build:data -- --fixtures --out /tmp/out # use test/fixtures, no network
pnpm --filter @edh-lab/data test
pnpm --filter @edh-lab/data typecheck
```

Options: `--out <dir>` (default `data-out`), `--cache <dir>` (default `packages/data/.cache`), `--fixtures`,
`--only <list>` and `--tags <list>`.

- `--only` is a comma list of steps: `cards` (the nightly bulk build, the default when `--only` is absent),
  and the weekly steps `combos`, `roles`, `overrides`, `rules`, e.g. `--only combos,roles,overrides,rules`.
  Weekly steps never download bulk data. `--fixtures` serves them from `test/fixtures` too.
- `--tags ramp,draw,...` overrides the otag list for `roles` (default: `DEFAULT_ROLE_TAGS` in `src/scryfall/roles.ts`).

## Pipeline

1. `src/scryfall/bulk.ts` reads `https://api.scryfall.com/bulk-data`, picks `oracle_cards` and
   `default_cards`, and downloads them to the cache dir as gzipped JSON Lines (`jsonl_download_uri`, falling back to the old `download_uri`; cached as `<type>-<updated_at>.jsonl.gz`; file name includes Scryfall's `updated_at`,
   so an unchanged file is reused and stale ones are deleted). Bulk files only, at least 100 ms between
   requests, User-Agent `EDH-Lab/0.1 (+https://github.com/whatnamecaniget/edh-lab)` and an `Accept` header.
2. `src/scryfall/compact.ts` stream-parses both files (gunzip + line-by-line `JSON.parse`, constant memory; `default_cards`
   is ~500 MB) and writes the outputs.

## Outputs

Types come from `@edh-lab/core` (`CompactCard`, `CompactPrint`, `CARD_SCHEMA_VERSION`); see
`packages/core/src/card.ts` for field meanings.

### `cards.json.gz`

Gzipped JSON array of `CompactCard`, one per Scryfall `oracle_id` from `oracle_cards`.

- `oid`: top-level `oracle_id`, else `card_faces[0].oracle_id` (`reversible_card` printings have no top-level one;
  the first face is the card's identity, `name` stays Scryfall's `A // B`, `text` joins the face texts).
  The build logs how many game-card printings were dropped for having no oracle id (expected 0).
- Layouts kept: every layout not skipped below, including `normal`, `split`, `flip`, `transform`, `modal_dfc`,
  `meld`, `leveler`, `class`, `case`, `saga`, `adventure`, `mutate`, `prototype`, `battle`, `augment`, `host`,
  `reversible_card`, `prepare`, and any layout Scryfall adds later as long as it has an oracle id.
- Skipped: layouts `token`, `double_faced_token`, `emblem`, `art_series`, `front_card` (deck-type helper cards), `vanguard`, `planar`, `scheme`,
  and any object whose `object` is not `card`.
- `mc`: top-level `mana_cost`, else the front face's. `mv` = `cmc`. `type` = `type_line`.
- `text`: top-level `oracle_text`, else face texts joined with `\n//\n`.
- `ci`, `colors`, `ind`: WUBRG-ordered strings (`""` = colourless). `colors` falls back to the front face's.
- `faces`: from `card_faces` as `{ name, mc, type, text, colors?, ind? }`. Absent for single-faced cards.
- `pow`, `tou`, `loy`: top-level, else front face; omitted if absent.
- `gc`: `true` only when Scryfall's `game_changer` is true; omitted otherwise (missing means false).
- `rank`: `edhrec_rank`, omitted if absent.
- `eur`: cheapest non-foil EUR across all printings in `default_cards`; `null` if none has one.
- `img`: `image_uris.normal`, else `card_faces[0].image_uris.normal`, else `""`.
- `set`: set code of the `oracle_cards` printing (Scryfall's default printing).
- `leg`: always exactly `commander, brawl, standardbrawl, oathbreaker, duel, paupercommander, predh,
  vintage, legacy, modern, pioneer, standard, pauper`; values `legal | not_legal | banned | restricted`
  (missing or other values become `not_legal`).

### `prints.json.gz`

Gzipped JSON array of `CompactPrint` for every game printing in `default_cards` (same skip rules):
`{ id, oid, set, cn, lang, eur, eurFoil }` where `cn` = collector number and prices are numbers or `null`.

### `meta.json`

```json
{
  "schemaVersion": 1,
  "builtAt": "ISO time",
  "scryfallUpdatedAt": { "oracle": "…", "default": "…" },
  "counts": { "cards": 0, "prints": 0 }
}
```
`schemaVersion` is `CARD_SCHEMA_VERSION`; readers should refuse a newer major than they know.

## Weekly outputs

Built by `--only combos,roles,overrides,rules`. All HTTP goes through `src/http.ts` (throttle, User-Agent,
Accept, retry on 429/5xx; each retry is logged as `retry N: HTTP <status> ... waiting <ms> ms`, since Scryfall 429s with Retry-After made the 2026-12-03 weekly run spend ~7 of its 8 minutes waiting).

- `combos.json.gz` (T-010): array of `{ id, cards: [{ name, oracleId?, zone?, state?, commander? }], produces: string[],
  identity, popularity?, bracketTag?, prerequisites?, steps? }` from `https://backend.commanderspellbook.com/variants/`
  (`limit=100`, the server's cap; follows `next`, >= 250 ms between requests, ordered `-popularity`). Only variants
  with `legalities.commander === true`, and only the first `MAX_COMBOS` (10,000) kept, so the run stops after ~100
  pages instead of walking all ~22.5k+ (that tripped HTTP 429). 429/5xx are retried up to 6 times with exponential
  backoff from 2 s, honouring `Retry-After` (each wait capped at 120 s).
  `identity` is WUBRG-ordered (`""` = colourless); `zone` letters are Spellbook's (B, H, G, E, L, C).
  `prerequisites` <= 300 chars, `steps` <= 600 chars.
- `roles.json` (T-011, incl. `protects-creature`, T-033): `{ [tag]: oracle_id[] }` from `cards/search?q=otag:<tag> f:commander&unique=cards`,
  following `has_more`/`next_page`, >= 100 ms apart. Unknown or empty tags give `[]` and a log line.
  The tag list is configurable (`--tags`, or `fetchRoles({ tags })`).
- `overrides.json` (T-012): `{ schemaVersion, overrides: [{ name, scope, since, note }], gameChangers: oracle_id[] }`.
  `overrides` is the hand-maintained `MANUAL_OVERRIDES` in `src/weekly/overrides.ts` (starts with Lutri, the
  Spellchaser: legal in the deck, banned as companion since 2026-02-09). `gameChangers` comes from
  `is:gamechanger`. Banned cards are not duplicated here: use `leg.commander === "banned"` from `cards.json.gz`.
- `rules.txt.gz` (T-012): the current Comprehensive Rules text, found by parsing the `.txt` link on
  `https://magic.wizards.com/en/rules`.
- `meta-weekly.json`: `{ schemaVersion, builtAt, counts: { combos, roles, gameChangers }, rulesUrl }`.
  Separate from `meta.json` so neither job overwrites the other's counts.

## Workflow

`.github/workflows/data-nightly.yml` (`data-nightly`, 02:17 UTC daily + manual) builds into `data-out/`,
force-pushes only those three files to the orphan branch `data`, then triggers `deploy.yml`.

`.github/workflows/data-weekly.yml` (`data-weekly`, Mondays 03:41 UTC + manual) builds the weekly files, fetches
the current `data` branch, overwrites only the weekly files and force-pushes a fresh orphan commit holding all files.
Both workflows must preserve each other's files: the nightly job currently publishes only its three files, so it
needs the same fetch-and-overlay step (see `data-weekly.yml`) or the weekly files disappear until the next Monday.
The concurrency group `data-branch-publish` is used by the weekly job; give the nightly job the same group.

## Fixtures

`test/fixtures/*.sample.jsonl` are hand-shaped like Scryfall bulk files (JSON Lines, uncompressed; `streamCards` gunzips only `.gz` paths): normal, transform, modal DFC,
adventure, split, a token, an emblem and an art-series card (all skipped), several printings with
differing and null/foil-only prices, and a `game_changer: true` card.
