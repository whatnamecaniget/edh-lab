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

Options: `--out <dir>` (default `data-out`), `--cache <dir>` (default `packages/data/.cache`), `--fixtures`.

## Pipeline

1. `src/scryfall/bulk.ts` reads `https://api.scryfall.com/bulk-data`, picks `oracle_cards` and
   `default_cards`, and downloads them to the cache dir (file name includes Scryfall's `updated_at`,
   so an unchanged file is reused and stale ones are deleted). Bulk files only, at least 100 ms between
   requests, User-Agent `EDH-Lab/0.1 (+https://github.com/whatnamecaniget/edh-lab)` and an `Accept` header.
2. `src/scryfall/compact.ts` stream-parses both files (`stream-json`, constant memory; `default_cards`
   is ~500 MB) and writes the outputs.

## Outputs

Types come from `@edh-lab/core` (`CompactCard`, `CompactPrint`, `CARD_SCHEMA_VERSION`); see
`packages/core/src/card.ts` for field meanings.

### `cards.json.gz`

Gzipped JSON array of `CompactCard`, one per Scryfall `oracle_id` from `oracle_cards`.

- Skipped: layouts `token`, `double_faced_token`, `emblem`, `art_series`, `vanguard`, `planar`, `scheme`,
  and any object whose `object` is not `card`.
- `mc`: top-level `mana_cost`, else the front face's. `mv` = `cmc`. `type` = `type_line`.
- `text`: top-level `oracle_text`, else face texts joined with `\n//\n`.
- `ci`, `colors`, `ind`: WUBRG-ordered strings (`""` = colourless). `colors` falls back to the front face's.
- `faces`: from `card_faces` as `{ name, mc, type, text, colors?, ind? }`. Absent for single-faced cards.
- `pow`, `tou`, `loy`: top-level, else front face; omitted if absent.
- `gc`: copied from Scryfall's `game_changer` boolean when present (omitted otherwise).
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

## Workflow

`.github/workflows/data-nightly.yml` (`data-nightly`, 02:17 UTC daily + manual) builds into `data-out/`,
force-pushes only those three files to the orphan branch `data`, then triggers `deploy.yml`.

## Fixtures

`test/fixtures/*.sample.json` are hand-shaped like Scryfall bulk files: normal, transform, modal DFC,
adventure, split, a token, an emblem and an art-series card (all skipped), several printings with
differing and null/foil-only prices, and a `game_changer: true` card.
