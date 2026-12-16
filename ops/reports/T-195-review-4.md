# T-195 review round 4 (independent, narrow: 885d45b7..d1b091ef vs review-3 required changes 1 and 2)

Scratch worktree at d1b091ef (clean for the official commands), comparison worktree at main d40dcf02. Probe test and its
JSONL output kept in this folder: `zz-review4.test.ts.txt`, `r4-probes.jsonl` (branch), `r4-probes-main.jsonl` (main).
The probe used real cards from origin/data (cards.json.gz), 4 seats, through engine.submit() with the effects runtime,
and a wrapper around runtime.triggersFor that logged every leaves event's `attached` record.

## Verdict: APPROVE

## (1) The look-back `attached` record

There are only two leaves emitters in src: core.ts firedLeaving (tbl + triggersAround) and effects/commit.ts:469.
Both read `attachmentsOf` before the move (core.ts:293 via leavingBattlefield before apply; commit.ts:178 library
branch, commit.ts:199 before safeTable). I checked through submit(), with the trigger's controller in seat 0 and in
seat 2. The record was present and correct on every path:

| path                                          | how                                                                          | record        | Kaya's Ghostform                                                |
| --------------------------------------------- | ---------------------------------------------------------------------------- | ------------- | --------------------------------------------------------------- |
| SBA (lethal damage)                           | Lightning Bolt, by the controller in their turn and by an opponent in theirs | [Ghostform]   | reminds its controller only                                     |
| destroy                                       | Murder (commit)                                                              | [Ghostform]   | reminds                                                         |
| sacrifice                                     | Diabolic Edict by an opponent                                                | [Ghostform]   | reminds                                                         |
| by hand                                       | requestManual + move to graveyard (triggersAround)                           | [Ghostform]   | reminds                                                         |
| commander dies, then command zone (CR 903.9a) | Bolt on Krenko                                                               | [Ghostform]   | reminds                                                         |
| commander replacement to command (CR 903.9b)  | Unsummon / Griptide on Krenko, yes                                           | [Ghostform]   | silent (correct)                                                |
| exile                                         | Swords to Plowshares (Bears; Krenko)                                         | [Ghostform]   | silent: see N2, already so on main                              |
| bounce                                        | Unsummon                                                                     | [Ghostform]   | silent (correct)                                                |
| library                                       | Griptide (commit library branch)                                             | [Ghostform]   | silent (correct)                                                |
| Aura and host leave together                  | Planar Cleansing                                                             | [old Aura id] | reminds (source matched through its LKI in `batch`, CR 603.10a) |

- Fallback: an event without the record keeps a detached Aura/Equipment/Fortification as a possible host. No engine
  path reaches it, because both emitters always set `attached`. It can only remind the source's own controller.
- Wrong player: X on seat h's Bears, then the opponent's own Bears bolted, for all 9 cards and both seats: silent.
- Unattached Heirloom Blade / Skullclamp / Mask: silent (correct).
- No reminder went to the wrong player.
- Mutation check: with `hostsSource` ignoring the record, the 6 Ghostform tests in trigger-lookback fail. They bite.

## (2) Real cards, both turns, seat 0 and seat 2

- Kaya's Ghostform reminds its controller (p0 / p2) in both turns. Main did the same.
- Five more from the data branch: Sticky Fingers, Gift of Immortality, Angelic Destiny, Heirloom Blade, Mask of Griselbrand.
  Also Skullclamp and Curator's Ward on a legendary host. All of them are silent on the branch and also on main.
  They are PARSED (`subject.kind === "Attached"`), so this is not a T-195 regression: see N1.
- Forgeborn Phoenix is silent through submit(). The cause is the SBA module, which unattaches it at once ("An attachment
  falls off"). It is an Equipment creature, and the engine doesn't apply reconfigure's "isn't a creature". With a
  recorded attachment, `triggersFor` reminds it correctly. See N3.

## (3) counters / Badgermole Cub

- `EventObject.counters` comes from obj.counters.
- The override only lifts the type check for a land with counters, after the "you tap" actor check. So other
  players' taps stay silent.
- Mutation check: with the override off, the "+1/+1 Forest reminds" tests fail (seat 0 and seat 2), and so does one
  unparsed.test case.
- The "tap a X for mana" shapes in the data are creature, land, land creature, Swamp, Island, Forest, Mountain,
  artifact token, nonland permanent and this land. The override can only add reminders, never a silence.

## (4) Review-2 items, no regression

trigger-owners 14, trigger-matrix 15, trigger-lookback 10, unparsed 13 passed; unparsed-oracle skipped (no EDH_DATA_DIR).

## (5) Commands (one at a time, --maxWorkers=1, clean d1b091ef)

- pnpm check: exit 0. Biome gives 6 warnings (the old ones); all typechecks have 0 errors.
- pnpm --filter @edh-lab/core test: exit 0.
- pnpm build: exit 0.
- ENGINE_FUZZ=100: 100/100.

## Not blocking. All of these predate T-195; file them as cards.

- N1 triggers.ts:83-84 `subjectFits` "Attached" reads `src.card.attachedTo`, which is already null on a leaves event.
  So every PARSED "enchanted/equipped creature dies" trigger is silent.
  - Cards: Skullclamp (rank 39), Sticky Fingers, Gift of Immortality, Angelic Destiny, Heirloom Blade, Mask of
    Griselbrand.
  - Same result on main. Even `triggersFor` with `attached: [aura]` returns nothing.
  - Now that the record exists, this is a one-line fix: use `hostsSource(event, src, Number(obj.id))`.
- N2 unparsed.ts:70 `manualMatch` lets a leaves event through only on "leaves the battlefield", or on "dies" when it
  dies. So the "is put into exile" half of Kaya's Ghostform never reminds (Swords on the enchanted Bears or Krenko,
  both seats). Main had the same gate (triggers.ts:168).
- N3 Forgeborn Phoenix (Alchemy, not Commander-legal): the SBA unattaches a reconfigured Equipment creature (CR 702.151b).
