# Pod table: state, actions and what each player sees

Code: `packages/core/src/table/` (T-141). Pure TypeScript, no DOM or network. The screen (T-142) and the lobby and
sync over the relay (T-143) build on it.

## Who holds what

- The **host** holds the one `TableState`: every card, both hidden zones, the shuffle seed and the undo history. It
  is plain JSON, so it can be saved to IndexedDB and restored after a host reload.
- Only the host runs `apply(state, action, actor, { allowed })`. Guests send intents (a `TableAction`); the host
  applies them as that guest's seat.
- The host sends a guest **only that seat's view**: `viewFor(state, seat)` once on join or rejoin, then after each
  action `viewDiff(previousView, nextView)` (`sync.ts`). Never the raw state, never the seed, never the undo
  history and never other players' actions (an action can name a card the receiver must not learn about).
- Guests apply the patch with `applyViewDiff`. If it throws, the guest asks for its full view again.
- `allowed` is the host's decision (after the affected player agreed). It is an option of `apply`, not a field of
  the action, so a guest cannot grant it to themselves; an `allowed` field in a message is ignored.

## Hidden information (CR 400.2)

- A view shows another player's hand as a count, every library as a count, and a face-down card without its face
  to anyone but its controller (CR 708.5). A card exiled face down shows only to the player who exiled it
  (hideaway, foretell, Gonti), not even to its owner.
- CR 708.9: a face-down permanent leaving the battlefield, or a face-down spell leaving the stack other than by
  resolving, is revealed to everyone: its face and owner go into `revealed` (last 10), never its new id. Undoing
  such a move needs `allowed`.
- `look` lets a player see cards of a library: a look at the top N shows them in library order (scry, "look at
  the top three"), a search (`count: "all"`) shows the whole library sorted by name, never in library order.
  Shuffling the library ends every look at it.
- A card a player cannot see does not exist for them: any action naming it is refused with `no-card`, exactly as
  for an id that was never used, checked before anything else. Refusals never tell hidden cards from missing ones.
- Card ids are new on every zone change (CR 400.7) and never reused (undo does not rewind them).
- Library ids carry no history: on every shuffle, every card put into a library (Brainstorm, a mulligan, a card
  put on the bottom) and every look or search that starts, the whole library gets a fresh block of ids in a seeded
  order of its own. So a card put back cannot be picked out by its id, and an id says nothing about a card's
  place in the library or the deck list. Looks in progress follow the new ids; undo restores the old ones.

## Ownership

- Players act on their own things: what they control on the battlefield and the stack, what they own elsewhere,
  their own life, counters and library. Anything else needs `allowed`; without it the refusal is `not-yours`.
- Giving away your own permanent or spell (`move` with `to.player` set to someone else, as Donate does) needs no
  `allowed`: it only touches your card. Everything that touches another player's cards, life, counters, library
  or turn needs it.
- A card put onto the battlefield from another zone comes under the actor's control unless the move names a
  player (CR 110.2). A resolving spell and a permanent moved on the battlefield keep their controller. Hand,
  library, graveyard, exile and command zone are always the owner's (CR 400.3).

## Commander rules

- Life starts at 40; commanders start face up in the command zone (CR 903.6, 903.7).
- Colour identity: the commanders' together (CR 903.4), `commanderIdentity`.
- Commander tax: moving a commander from the command zone to the stack counts a cast; the tax is {2} per earlier
  cast (CR 903.8), `commanderTax` and `withTax`. The `tax` action corrects the count by hand.
- Commander damage is kept per commander; 21 from one commander loses (CR 903.10a). It also costs life.
- Losing is derived (`hasLost`): 0 life, a draw from an empty library, ten poison, or 21 commander damage.
- Mulligans (CR 103.5, the first one free in multiplayer, 103.5c) only on turn 0, down to a hand of zero.

## Undo

One global history, at most 50 entries: only the latest action can be undone, by the player who did it (or with
`allowed`). An action that showed hidden cards (a draw, a look, a shuffle) needs `allowed` to undo. Each entry
stores only what its action changed (`TableChange`): about 130 kB for 50 actions in a 4-player game.

## Errors

`apply` never throws; a refusal is `{ ok: false, error }` with a code from `TABLE_ERRORS` (see `types.ts`). The
UI maps each code to its own copy.

## Relay budget

A scripted 4-player game of 500 actions sends about 0.36 MB from the host as view diffs, including each seat's full
view on join (full views after every action would be about 25 MB). `sync.test.ts` keeps it under 5 MB.
