# T-199 review (independent) — 307ac7be vs origin/main 750dc9fb

Verdict: APPROVE

## Diff

- packages/core/src/engine/effects/triggers.ts: subjectFits gets optional `left` (the leaves event); Attached subject on
  a leaves event uses hostsSource(left, src, Number(obj.id)) -> event.attached.includes(src.card.id). Only the leaves
  call site (~1184) passes it; enters/attacks/combatDamage paths unchanged.
- Both leaves emitters set `attached` (engine/core.ts attachmentsOf before the move ~314, effects/commit.ts ~496).
- fixtures/cards.json: 51 added lines, 0 removed; only Skullclamp, Sticky Fingers, Gift of Immortality (real data-branch records).
- trigger-attached-dies.test.ts: 16 tests, all titles cite CR 603.10a (correct rule: leaves-the-battlefield
  abilities look back in time, incl. "equipped/enchanted creature dies"). Assertions are exact (toEqual([h]) on the
  stack controller list, exact hand deltas, decisions empty); nothing weakened.

## Probe (scratch only, through submit(), 4 seats, h in {0,2}, h's turn and opponent's turn; extra real cards from

## origin/data cards.v2.json.gz added to a scratch copy of the fixture, then reverted)

- Heirloom Blade, Mask of Griselbrand, Skullclamp, Sticky Fingers, Gift of Immortality on h's Bears, opponent also has
  the same card on its own Bears, opponent bolts h's Bears: stack = exactly [card@p_h] in all 20 runs. No rival trigger,
  no double.
- h's Sticky Fingers on the OPPONENT's Bears, h bolts them: [Sticky Fingers@p_h], h draws 1 (Aura controller, not
  creature controller). Both turns, both seats.
- Wrath of God (h's turn and opp's turn): h has 2 Bears (Skullclamp on one, Angelic Destiny on the other), Blood Artist,
  Zulaport, unattached Bonesplitter; opp has Bears + Skullclamp. Result: Skullclamp@p_h + Skullclamp@p_opp once each,
  Angelic Destiny@p_h once, Bonesplitter none, Blood Artist x5 (5 creatures died), Zulaport x4 (h's 4 creatures).
  ("another creature" shape unaffected.) Batch event keeps per-card attached records correctly.
- Sword of the Animist on one of two attacking Bears: exactly one trigger (attacks path unchanged by the diff).
  Sword of Fire and Ice combat-damage run stopped at Animist's search decision (probe harness), not exercised further;
  that path is untouched by the diff.

## Verification (scratch worktree, one process at a time)

- pnpm check: exit 0 (6 pre-existing warnings, none in changed files).
- core vitest --maxWorkers=1: 141 files passed / 8 skipped; 3303 tests passed / 105 skipped.
- ENGINE_FUZZ=100 test/engine/fuzz.test.ts: 100/100.
- pnpm build: exit 0.

## Gift of Immortality

The trigger now goes on the stack under the right controller and the whole ability opens a "Resolve by hand" window
because the parent holds a Delayed action (HAND_ACTIONS, triggers.ts:137). This is the documented C-class gap
(docs/rules/engine-gaps.md:170 and :204, "delayed triggers about anything but their source"). Acceptable for this card:
before T-199 nothing happened at all. No new card needed now; if a delayed-trigger card is ever filed, Gift (return
"that card" now + delayed return of the Aura attached to it) belongs in it as a test case.

## Non-blocking notes

1. triggers.ts:839-844 hostsSource fallback: a leaves event without `attached` treats any detached Aura/Equipment
   (any controller) as a host. Via subjectFits this now fires a real parsed trigger, not a reminder. No engine path
   reaches it today (both emitters set it). Cheap hardening for a later card: make `attached` required on the leaves
   TriggerEvent type, or pass the fallback only to the unparsed reminder path.
2. Forgeborn Phoenix (CR 702.151b) not done, as the report says; Alchemy-only, fine to leave on the card or move.
