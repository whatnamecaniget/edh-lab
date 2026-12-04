# apps/web

SvelteKit front end. See `docs/PLAN.md` and the repo `CLAUDE.md` for commands and conventions.

## Unverified export formats

These are written from public documentation and could not be checked against the live sites from CI:

- Archidekt text export (deck builder): the `[Category{top}]` bracket syntax.
- Moxfield export (deck builder): the blank line after the commander, which Moxfield's importer is understood to use to split commander from main deck.
- Cardmarket Wants list (upgrade buy list): plain text, one `qty name` per line, as Cardmarket's help describes.

If an import on either site misbehaves, fix the exporter (`src/lib/deckbuild/export.ts`, `packages/core/src/upgrade/export.ts`) and its test.
