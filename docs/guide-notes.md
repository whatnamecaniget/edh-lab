# Play guide notes (F13, T-097)

The play guide is written in GitHub Actions only (`.github/workflows/guide.yml`) by `packages/guide` with the
Claude Agent SDK (`@anthropic-ai/claude-agent-sdk`, pinned to 0.3.337). Nothing calls Claude from the app or
from tests: tests use a scripted `GuideWriter`, and the CLI loads the SDK only after the token check.

## Add the secret (owner, once)

1. On your own machine, with Claude Code installed and signed in to your Claude subscription, run
   `claude setup-token`. It prints a long-lived OAuth token for that subscription.
2. GitHub: repo Settings > Secrets and variables > Actions > New repository secret. Name
   `CLAUDE_CODE_OAUTH_TOKEN`, value the token. Do not paste it anywhere else.
3. To revoke it, delete the secret (and sign the token out from your Claude account settings).

Without the secret the workflow fails at its first step with a message saying this. The token is read only
from the `CLAUDE_CODE_OAUTH_TOKEN` environment variable, given to the one step that runs the writer; the Claude
Code process the SDK starts inherits it. Every line the program prints goes through a redacting logger
(`src/log.ts`, tested), and GitHub masks secrets in logs as well. The token is never written to a file.

## Run it

Actions > guide > Run workflow. Inputs:

- `request` (required): the same JSON as the forge-nightly `request` (`{ schema: 1, games, opponents,
  gauntlet }`), copied from the app's request builder. `games` and `opponents` are ignored here.
- `deck` (optional): one deck id of the request; default is a guide for every deck in it.
- `model` (optional): default `claude-opus-5-5`.

From a terminal: `gh workflow run guide.yml -f request="$(cat request.json)"`.

## What it does

For each deck: resolve the card references against `cards.json.gz` (a card missing there stops the run
before any model call), run the goldfish simulator (2,000 games) for numbers, build the matchup report from
the latest Forge results (`forge/latest.json` on `data`) when the deck has games there, and send one prompt:
deck list with Oracle text, the four header values the checker demands (`schema`, `commanders`,
`colourIdentity`, `cardCount`), the answer shape and the rules (`[[Card Name]]`, only cards in the deck except
in matchup notes). The answer is parsed (`parseGuide`) and checked (`checkGuide`); on any problem the writer is
asked again with its answer and the problems (`formatGuideIssues`), at most 3 calls in all. All or nothing:
when any deck fails, nothing is written and the run is red.

Each SDK call is one turn with no tools (`tools: []`), no settings files (`settingSources: []`, so the
repo's CLAUDE.md is not loaded), no saved session, and an empty temp directory as its working directory.

## Output: `guide/<deckKey>.json` on `data`

```jsonc
{
  "schema": 1,
  "deckKey": "3f1c0a9b5d2e7c41", // see below
  "deckId": "…",
  "deckName": "…",
  "generatedAt": "2026-12-06T10:00:00.000Z",
  "model": "claude-opus-5-5",
  "attempts": 1, // writer calls it took
  "check": { "ok": true, "cards": ["Sol Ring", "…"] },
  "sources": { "goldfishGames": 2000, "matchupDate": "2026-12-05" }, // matchupDate null without results
  "guide": {
    /* core Guide, schema 1 */
  }
}
```

`deckKey` (`packages/guide/src/key.ts`, pure): 64-bit FNV-1a, as 16 lower-case hex digits, of
`c:<sorted commander oids joined by ,>|p:<companion oid or empty>|<sorted "oid*qty" joined by ,>` (repeated
entries of one oid summed). Names, order, deck id and deck name do not count, so the guide follows the exact
list. The deck page (T-098) must compute the same key; the optimiser's `deckKey` (T-093) should reuse this
definition (or move it to core and have this package import it).

## Model and cost

- Model: `claude-opus-5-5` at effort `high` (both can be changed: the workflow's `model` input, the CLI's
  `--model` and `--effort`).
- Size of one call: the deck list with Oracle text is most of the prompt, about 6,000-9,000 input tokens for
  a 100-card deck; the answer is about 3,000-5,000 tokens of JSON plus thinking.
- Cost: with the subscription token (`CLAUDE_CODE_OAUTH_TOKEN`) calls are not billed per token; they count
  against the subscription's usage limits. At API prices (Opus 5.5: $4 / $20 per million input / output
  tokens) one call is about $0.15-0.35, so a guide costs about $0.25 when accepted first time and at most
  about $1 with both retries. Every run prints the SDK's own estimate at the end (`cost estimate $…`); replace
  these figures with the measured one after the first real run.
- Runner time: a few minutes per deck (install, goldfish, one to three model calls). The repo is public, so
  Actions minutes are free.
