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

- `--only` is a comma list of steps (`edhrec` is the weekly EDHREC cache, see below): `cards` (the nightly bulk build, the default when `--only` is absent),
  and the weekly steps `combos`, `roles`, `overrides`, `rules`, e.g. `--only combos,roles,overrides,rules`.
  `gauntlet` (T-073, see below) builds the archetype decks from the `edhrec` output.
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
- `eur`: cheapest non-foil EUR across the playable paper printings in `default_cards` (`setsPrice` in `compact.ts`); `null` if none has one.
- `img`: `image_uris.normal`, else `card_faces[0].image_uris.normal`, else `""`.
- `set`: set code of the `oracle_cards` printing (Scryfall's default printing).
- `leg`: always exactly `commander, brawl, standardbrawl, oathbreaker, duel, paupercommander, predh,
  vintage, legacy, modern, pioneer, standard, pauper`; values `legal | not_legal | banned | restricted`
  (missing or other values become `not_legal`).

### `cards.v2.json.gz`

The same records, except `leg` is a string of 13 letters in the format order above (`LEGALITY_FORMATS`):
`l` legal, `n` not_legal, `b` banned, `r` restricted (`packages/core/src/card-wire.ts`). About 9 MB less JSON.

- The app downloads this file when `meta.json` names it in `cardsFile`, and decodes it back to `CompactCard`;
  without that field (data built before this file) it reads `cards.json.gz`.
- `cards.json.gz` keeps its shape: app builds still cached by a service worker and the Actions scripts read it.
- Changing the format list or the letters needs a new file name.

### `prints.json.gz`

Gzipped JSON array of `CompactPrint` for every game printing in `default_cards` (same skip rules):
`{ id, oid, set, cn, lang, eur, eurFoil }` where `cn` = collector number and prices are numbers or `null`.

### `meta.json`

```json
{
  "schemaVersion": 1,
  "builtAt": "ISO time",
  "scryfallUpdatedAt": { "oracle": "…", "default": "…" },
  "counts": { "cards": 0, "prints": 0 },
  "cardsFile": "cards.v2.json.gz"
}
```
`schemaVersion` is `CARD_SCHEMA_VERSION`; readers should refuse a newer major than they know.

## Weekly outputs

Built by `--only combos,roles,overrides,rules,edhrec`. All HTTP goes through `src/http.ts` (throttle, User-Agent,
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
- `overrides.json` (T-012, stale check T-025): `{ schemaVersion, overrides: ManualOverride[], gameChangers: oracle_id[],
  staleOverrides: StaleOverride[] }`. `gameChangers` comes from `is:gamechanger`. Banned cards are not duplicated
  here: use `leg.commander === "banned"` from `cards.json.gz`.

### Override schema

Overrides live only in `MANUAL_OVERRIDES` in `src/weekly/overrides.ts` (the single source). The card is Lutri,
the Spellchaser (not "Spellshifter"). Companion-scoped entries must equal core's `BANNED_AS_COMPANION`; a data
test enforces that. Compatibility: `overrides.json` gained `staleOverrides`, and each override's `note` field was
renamed to `reason`; everything else is additive. The validator's own
copy of the companion ban is `BANNED_AS_COMPANION` in `packages/core/src/deck.ts`; when you add or remove an
override here, update that set too (the core tests cover Lutri).

| field            | type                                         | meaning                                                                  |
| ---------------- | -------------------------------------------- | ------------------------------------------------------------------------ |
| `name`           | string                                       | exact English name, used for `cards/named?exact=` lookup                 |
| `oracleId`       | string, optional                             | Scryfall oracle_id, for reference                                        |
| `format`         | `"commander"`                                | format the override applies to                                           |
| `scope`          | `"companion" \| "commander" \| "deck"`       | what it applies to (Lutri: `companion`)                                  |
| `scryfallStatus` | `legal \| not_legal \| banned \| restricted` | Scryfall's `legalities.commander` value the override was written against |
| `since`          | ISO date `YYYY-MM-DD`                        | date the change took effect                                              |
| `reason`         | string                                       | short plain-language reason                                              |
| `source`         | URL, or `unverified`                         | public source; `unverified` marks one still to be confirmed              |

### Stale check (weekly `overrides` step)

For each override the weekly run calls Scryfall `cards/named?exact=<name>` and reads `legalities.commander`, then
`checkOverride` compares it with `scryfallStatus`:

- agrees (same value): no entry;
- `obsolete`: Scryfall now reports `banned`. Scryfall may model the restriction itself, so the override may be
  redundant, and the validator's reading of `banned` as "companion only" needs review;
- `changed`: any other different value (`not_legal`, `restricted`, ...);
- `unverified`: no legality returned for the card.

Each stale entry goes into `staleOverrides` in `overrides.json` and into the build log as a line
`OVERRIDE STALE: <card> (<kind>): <message>`. The check never fails the build; grep the weekly log for `OVERRIDE STALE`.
What the check can and cannot see: it only detects Scryfall's commander legality moving away from the recorded
`scryfallStatus`. Scryfall has no companion field, so it cannot detect Wizards lifting a companion ban (for Lutri,
the Spellchaser the override stays "active" while Scryfall says `legal`). A lookup that throws or returns a
non-OK status is logged as `OVERRIDE CHECK FAILED` and recorded as `unverified`; it never fails the build.
Check the Wizards Commander banned list by hand when announcements are made.

- `rules.txt.gz` (T-012): the current Comprehensive Rules text, found by parsing the `.txt` link on
  `https://magic.wizards.com/en/rules`.
- `edhrec.json.gz` (T-040, step `edhrec`, optional): popularity and synergy data from EDHREC. Needs the nightly
  `cards.json.gz` (`--cards <path>`; the workflow fetches it from the `data` branch) to map names to oracle ids.
  Schema:

  ```json
  {
    "schemaVersion": 1,
    "builtAt": "ISO time",
    "commanders": {
      "<commander oracle_id>": {
        "n": 4,
        "deckCount": 46888,
        "themes": ["infect", "proliferate"],
        "cards": [["<card oracle_id>", 91.9, -0.004]]
      }
    }
  }
  ```

  - `n`: EDHREC popularity rank (1 = most played, from the last-2-years listing); omitted for extra commanders.
  - `deckCount`: decks on EDHREC for that commander.
  - `themes`: up to 8 EDHREC theme slugs, by deck count (`tokens`, `plus-1-plus-1-counters`, ...).
  - `cards`: up to 250 `[oracle_id, inclusion %, synergy]`, by inclusion descending. Inclusion = `num_decks /
    potential_decks * 100` (1 decimal; basic lands are included). Synergy is EDHREC's score (3 decimals,
    roughly -1..1; high = distinctive for this commander). The commander itself and names not in
    `cards.json.gz` are dropped.
  - `avgCost` is in the type but never written: the JSON endpoints carry no deck price, only per-card prices.
  - Size: about 5.5 KB gz per commander (~2.8 MB for 500). If the file would exceed 6 MB gz, every card list is
    trimmed uniformly until it fits.
  - Source: `https://json.edhrec.com/pages/commanders/year.json` (100 commanders, ranked; `year-2.json` ... `year-5.json`
    continue the list) and `https://json.edhrec.com/pages/commanders/<slug>.json` per commander (`container.json_dict.card`,
    `container.json_dict.cardlists[].cardviews[]` with `num_decks`, `potential_decks`, `synergy`; `panels.taglinks` for themes).
    One request per second (`EDHREC_GAP_MS`), retry/backoff via `createRequester` (4 retries, 3 s base, honours `Retry-After`).
  - Extra commanders: `commanders-extra.json` (optional, repo root or `--edhrec-extra <path>`), a JSON array of oracle ids,
    card names or EDHREC slugs, fetched after the top 500.
  - Failure handling: one bad commander page is logged and counted; a missing `cards.json.gz`, an unreachable
    listing or zero commanders written logs `EDHREC SKIPPED: ...`, writes no file and does not fail the other
    weekly outputs. The workflow keeps last week's `edhrec.json.gz` on `data` in that case.
  - Abort rules: the step stops (`EDHREC ABORTED: ...`) on HTTP 401/403, on a 429 that survives the retries, after 8
    consecutive failed commanders, or after a 30 minute wall-clock budget. Partial results are kept if at least one
    commander was written; otherwise the step is skipped. It runs last, after the other weekly outputs are on disk.
  - Names that do not match `cards.json.gz` (for example partner pairs listed under a combined name) count as
    skipped, which is tolerated. If two commanders share a slug, the first entry wins. A malformed
    `commanders-extra.json` is warned about and ignored. Relative `--cards`/`--out`/`--edhrec-extra` paths resolve
    against the directory the command runs in (`packages/data` under `pnpm --filter`), not the repo root.
  - CLI: `--only edhrec --cards cards.json.gz [--edhrec-top 500] [--edhrec-extra commanders-extra.json]`.
- `meta-weekly.json`: `{ schemaVersion, builtAt, counts: { combos, roles, gameChangers, staleOverrides,
  edhrecCommanders, edhrecSkipped }, rulesUrl }` (`edhrecSkipped` = unmapped + failed commanders).
  Separate from `meta.json` so neither job overwrites the other's counts.

## Workflow

`.github/workflows/data-nightly.yml` (`data-nightly`, 02:17 UTC daily + manual) builds into `data-out/`,
force-pushes only those three files to the orphan branch `data`, then triggers `deploy.yml`.

- `archetypes.json` + `archetypes-meta.json` (T-073, step `gauntlet`, optional): ~30 archetype decks for the Forge
  nightly. `pickArchetypes` (`src/gauntlet/pick.ts`) picks 30 commanders with >= 2,000 EDHREC decks: colourless, every
  mono colour, >= 6 two-colour, >= 3 three-plus colour, themes spread, brackets 2-4 when the data has them; ties go to
  deck count, then oracle id, so a run is repeatable. Each deck is `buildDeck` over a synthetic collection of the
  commander's top 99 EDHREC cards (basics free), then checked with `validateCommanderDeck`; an illegal deck fails the
  step naming the commander. `archetypes.json` is a `Gauntlet` (`buildGauntlet`); `archetypes-meta.json` has per deck
  the archetype tag, theme, built-deck bracket and power, EDHREC deck count and pick reason.
  - CLI: `--only gauntlet --cards cards.json.gz [--edhrec <path>] [--roles <path>] --out <dir>`. `--edhrec` and
    `--roles` default to `<out>/edhrec.json.gz` and `<out>/roles.json` (what the weekly steps write). Without an EDHREC
    file the step logs `GAUNTLET SKIPPED` and writes nothing. Roles are optional.
  - Local run against the data branch: `git fetch origin data --depth 1`, `git show FETCH_HEAD:cards.json.gz` (and
    `edhrec.json.gz`, `roles.json`) into a temp dir, then run the CLI above with those paths.

`.github/workflows/data-weekly.yml` (`data-weekly`, Mondays 03:41 UTC + manual) builds the weekly files, fetches
the current `data` branch, overwrites only the weekly files and force-pushes a fresh orphan commit holding all files.
Both workflows must preserve each other's files: the nightly job currently publishes only its three files, so it
needs the same fetch-and-overlay step (see `data-weekly.yml`) or the weekly files disappear until the next Monday.
The concurrency group `data-branch-publish` is used by the weekly job; give the nightly job the same group.

## Fixtures

`test/fixtures/*.sample.jsonl` are hand-shaped like Scryfall bulk files (JSON Lines, uncompressed; `streamCards` gunzips only `.gz` paths): normal, transform, modal DFC,
adventure, split, a token, an emblem and an art-series card (all skipped), several printings with
differing and null/foil-only prices, and a `game_changer: true` card.
