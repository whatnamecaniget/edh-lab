# Four-player table: layout, seat identity and motion (T-190)

The owner plays `/lab/table` with three friends. This note records how the four-seat board is laid out, how a
seat is recognised, and which motion the board has. It is presentation only: the engine, the session and the
host are untouched, and every prompt, refusal and manual window works as before.

## References

Three MTG Arena screenshots the owner supplied (not in the repo, not copied):

- `mtg-arena-1.jpg`: jungle mat, lion and human portrait medallions with the life total in a plaque, lands
  behind and creatures in front, token piles with x4 / x6 badges, tapped cards tilted under a tap glyph.
- `magic-the-gathering-final-fantasy-1-1920x1080-5e721ef41dea.png`: land piles x9 / x4, attackers pushed
  forward with a red wedge, the hand rising from the bottom edge.
- `mtg-arena-gameplay-attack-target.webp`: a blue target arc from the spell to its target, the large card
  zoom beside it, Undo / Cancel / Submit in the bottom right corner.

What makes them work, and what we took: one continuous themed mat instead of boxes; a portrait medallion with
a big life number as the anchor of each seat; piles with a count instead of rows of identical cards; lands at
the player's edge and creatures toward the middle; a tilt for tapped cards so the slot never changes size;
lines for "who attacks whom" and "what targets what"; a large zoom; the hand as a fan; the buttons you press
all the time in the bottom right corner.

What we did not take: Arena art, frames, fonts, sounds or icons. The mat, the medallions, the plaques and the
lines are our own (felt and gold engraving in the dark theme, pale stone and bronze ink in the light theme,
Fraunces for life totals and banners). Card pictures are Scryfall's, unaltered: the full card for your own
cards and the zoom, Scryfall's own art crop for opponents' permanents and portraits.

## Tokens (scoped to the board)

| Token                         | Dark               | Light               | Use                                             |
| ----------------------------- | ------------------ | ------------------- | ----------------------------------------------- |
| `--mat-a` / `--mat-b`         | #123529 / #06140f  | #f3ead2 / #cdbb92   | mat centre and edge                             |
| `--mat-ink`                   | gold at 20%        | sepia at 32%        | engraved rosette, stitch line                   |
| `--mat-grain` / `--mat-shade` | 0.5 / black at 50% | 0.42 / umber at 34% | the grain's strength, the shade toward the edge |
| `--pool`                      | gold at 26%        | warm white at 92%   | the light on the active seat's side             |
| `--halo` / `--halo-ring`      | #ffe08a / #f2d58c  | #ffcf40 / #7d5200   | the active medallion's halo, the priority ring  |
| `--seat-0` sky                | #6cc3f5            | #0b62a0             | seat 1                                          |
| `--seat-1` ember              | #ff8a4c            | #a8410b             | seat 2                                          |
| `--seat-2` jade               | #3fd6a6            | #0a6e4f             | seat 3                                          |
| `--seat-3` orchid             | #e58fd2            | #8a2f80             | seat 4                                          |

The mat is felt in the dark theme and warm limestone in the light one: lit in the middle, shaded toward the
edge, with a fine grain (one small SVG noise tile) and an engraved rosette. On the stone the quiet text
colours (`--muted`, `--danger`, `--info`) are a shade deeper, so small text keeps 4.5:1 to the mat's edge.

Gold (`--accent`) stays reserved for "whose turn" and "who has priority"; blue (`--info`) for targets;
red (`--danger`) for damage. The four seat colours are the Okabe-Ito set (told apart with the common
colour-vision deficiencies) and avoid gold. They follow the seat number, so everyone at the table sees the
same colour for the same player.

## Layout

### 1100 px and wider: the table is the screen

The site's side rail gives way to a plain top bar at every desktop width while a game runs. The board is at
least as high as the screen below that bar, and card sizes follow the screen height (factor 0.8 to 1.25 of
the 900 px design), so on a 900 px high screen nothing needs a scroll in a normal game.

```
+--------------------------------------------------------------+-------------------+
| (o) Robin 38      | [#] Bot 2 40      | [#] Bot 3 31         | Turn 12  Bot 2    |
| lands x7 x3, rest | lands x5 x3, rest | lands x6 x2, rest    | phases . . o . .  |
| creatures         | creatures         | creatures            +-------------------+
|                                                              | Stack             |
|  - - - - -  rosette, "Waiting for Bot 2", banners  - - - - - +-------------------+
|                                                              | Log (seat colour) |
| your creatures and other permanents (one row, full cards)    |                   |
| [command zone]  your lands in piles x4 x3                    |                   |
| name, counts ------------ (o) 40 ------------ graveyard exile+-------------------+
|            your hand as a fan, full cards                    | Pass / Cast /     |
+--------------------------------------------------------------+ Cancel / More     |
                                                               +-------------------+
```

- Opponents sit across the top in turn order after you (left to right), you at the bottom. A cross layout was
  considered and dropped: side seats would need rotated or very small cards, and equal zones across the top
  read faster. With one or two opponents the zones are simply wider. Someone who only watches has no seat:
  all players sit across the top in seat order and there is no nameplate or hand at the bottom.
- Each opponent zone, from the edge to the middle: nameplate with medallion, a line for what else can end
  that player's game (poison, commander damage per commander), the piles (command zone, graveyard, exile),
  the back row, the front row. The zones share these rows (a subgrid), so they line up whatever one seat has.
  Yours mirrors it: creatures nearest the middle, lands behind, then your nameplate and hand.
- The piles are buttons with a sign and a count (a crown, a gravestone, a struck circle). Their names are
  always there for a screen reader, are written next to the sign where the zone is wide enough (from about
  1440 px), and otherwise show above a pile under the pointer or the keyboard focus. A pill is never narrower
  than its content, so nothing in it can be cut.
- Opponent permanents are art tiles (Scryfall's art crop) that grow with their column, lands included: 64 px
  wide at 1100, 84 px from 1440. A short screen does not shrink them. There is no name on a tile with a picture, as in the
  references; the name is in the label, the zoom and the card's sheet, and on the tile when there is no
  picture. Power and toughness and counters sit on the left edge, the part that stays in view when a row
  overlaps. Back row: lands, one pile per name with an xN badge and how many of them are tapped (what matters
  across the table is how much mana is open), then the other permanents that are not creatures. Front row:
  creatures; identical tokens are one pile with an xN badge. A pile holds only what is alike and controlled
  by one player: a token with an Aura, with a counter, or taken by someone else stands alone. A row does not
  wrap until tiles would be less than about 45% visible: up to that they overlap like a fanned pile, past it
  they wrap to a second row (a permanent and what is attached to it always share a row). What attacks or can
  be targeted comes first and lifts on top. Hover or long-press zooms, a tap opens the card.
  While a player can be targeted, "Target this player" takes the place of the piles, so nothing jumps.
- Your creatures and other permanents are one row of full cards; card width shrinks with the count before the
  cards overlap. Your lands pile per name and tapped state (you tap them one by one). Anything marked (an
  attacker, a target, a land chosen to pay) stands apart from its pile.
- Your hand is under your nameplate; the count is on the nameplate ("Hand 8"). With a mouse it is a fan of
  full cards that overlap, and the card under the pointer rises. On a touch screen nothing can rise under a
  pointer, so the hand is one row of whole cards to swipe.
- The middle of the mat says who the game waits on ("Waiting for Bot 2", "Your move") with that seat's colour.
- The side column is as high as the screen: turn bar on top, the stack, the log, and the actions in the
  bottom right corner. A tall stack and the log scroll inside themselves (their lists take the keyboard). The
  log always keeps about three lines beside its tabs and pager (the stack gives way first), and follows the
  newest line only while the reader is at the bottom of it. On a short desktop screen (under 860 px high)
  the hand and your cards are a little smaller and the middle band thinner, so the table still fits. While something is resolved by hand, the window docks in this column
  (which then scrolls with the page) and the table stays in view beside it.

### 768 to 1099 px

One column. Turn bar and actions share the top row. Opponents fold into a summary row (portrait, name, life
on the medallion, cards in hand, "has targets"; the chip's text also says "Bot, hard" or "Connected");
tapping one opens its zone under the row. Your zone and hand follow directly, so both are on the first screen
(T-189 item 3).

Resolving by hand is a strip docked at the bottom of the screen: its title, a button that opens the actions,
and Done. The table and your hand stay in view (T-189 item 4). Opened (by its button, or by tapping a card on
the table) it is a sheet over the lower part of the screen, at most 46% of its height, that scrolls inside.

### Phone

As the tablet, with these differences: the actions are the bottom sheet, the strip for resolving by hand sits
on it, and your hand is a thin strip docked above both: a row of cards to swipe that show their name and art and
run off the strip's lower edge (a tap opens the card), so the hand is on the screen whatever the battlefield
holds. Your nameplate leads your side (medallion, name, counts, your piles as signs with a count); your lands
come right under it on one line, so what you tap for mana stays on the screen; then your creatures and other
permanents scroll under the docked hand. The turn bar is shorter and a stack item is one line (its picture,
its name, whose it is, what it targets).

### T-189 items folded in

1. Busy battlefield: one row per kind, cards shrink then overlap, lands always pile; the whole hand stays on
   the first screen with 20+ permanents per seat (e2e `table-4p.spec.ts`).
2. Hand cards at 1100 to 1250: the fan overlaps instead of shrinking, cards are about 7 rem wide at 900 px
   height (they were 5 to 5.6 rem).
3. 768 to 1099: opponents fold to the summary row.
4. Below 1100: resolving by hand is a strip at the bottom that opens into a sheet.
5. Hover zoom: larger (30% of the screen height wide, 16 to 21 rem); the command zone counts as something not
   to cover, like the turn bar and the actions, and the zoom may sit up and to the side of the card (e2e). A
   press hides it: pressing means "act", not "look".
6. e2e time: the long game test keeps its flow; the new looks are tested on a prepared board, which takes
   seconds.

## Seat identity

- Colour: the seat colour rings the medallion, marks the nameplate, the summary chip, the stack item and the
  log line of that player.
- Name: always shown next to the colour (never colour alone); the log line names the player in its text.
- Human or bot: a person's medallion is round, a bot's is an octagon, and the tag under the name says
  "Bot, hard" or the connection ("Connected", "Away", "Reconnecting"). Two cues that do not need colour. The
  folded summary chip carries the same words in its text for a screen reader.
- Portrait: the art crop of the seat's first commander; without a picture, the name's initial on the seat
  colour.
- Life: Fraunces, gold on dark enamel in both themes (an object on the table, like a card), in a plaque on
  the medallion. Hand and library sit on the nameplate; poison and commander damage received per commander
  on their own line, commander damage with the colour of the seat it came from; 15+ commander damage and any
  poison are marked.
- State: the active player's medallion stands in a bright halo with rays and that side of the mat is lit; the
  player with priority has a gold outer ring and "has priority" in the tag; rings go out from the medallion
  of the seat the game waits on, and the middle of the mat names it; a seat that is out turns grey with a
  skull and the reason.

## Motion

Every animation moves `transform` and `opacity` only, never layout, and is off under
`prefers-reduced-motion: reduce` (CSS behind `no-preference`, script effects behind one flag). What a
motion tells is always also on the screen as a state: the lines, arrows, banners' words and numbers stay
readable without it.

| What                   | Trigger                                         | How                                                                                                                                                                                                                                                                    | Reduced motion          |
| ---------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Life total             | life changes                                    | number counts to the new value in 0.5 s, plaque flashes red or green, the difference floats up once                                                                                                                                                                    | number changes at once  |
| Turn banner            | active player changes                           | "Your turn" / "Robin's turn" on a plate sweeps across the middle, 1.25 s                                                                                                                                                                                               | none (turn bar says it) |
| Card enters            | new permanent or stack item                     | a card flies from where it left (your hand card, or that seat's medallion for hidden zones) to the battlefield or the stack, 0.6 s, at the size of a tile on the table (at least 84 px wide, a card back until its picture is there); the real one appears as it lands | appears in place        |
| Spell leaves the stack | stack item gone                                 | slides out and fades, 0.25 s                                                                                                                                                                                                                                           | disappears              |
| Permanent leaves       | permanent gone                                  | shrinks and fades toward its owner's graveyard or exile pile (the owner's medallion for a hand or library), 0.4 s                                                                                                                                                      | disappears              |
| Tap / untap            | tapped changes                                  | card tilts 13 degrees under a tap sign, 0.18 s (the small back-row tiles only dim)                                                                                                                                                                                     | tilt without transition |
| Attack                 | attackers declared                              | attacker lunges about 30 px toward the middle and stays pushed forward; 0.1 s later a line with an arrowhead is drawn from it to the defender's medallion in 0.35 s                                                                                                    | static line, no lunge   |
| Block                  | blockers declared                               | dotted blue line from blocker to attacker                                                                                                                                                                                                                              | static line             |
| Target                 | a target is chosen, or a stack item has targets | blue arc from the source (hand card or the stack item's card picture) to the target                                                                                                                                                                                    | static arc              |
| Damage                 | damage marked on a creature                     | red number floats up from the card                                                                                                                                                                                                                                     | badge only              |
| Eliminated             | a seat leaves the game                          | medallion shakes once, turns grey, skull fades in                                                                                                                                                                                                                      | grey with skull at once |
| Game over              | game ends                                       | the dialog; once it is closed, a plate on the middle of the mat keeps the result                                                                                                                                                                                       | plate without entrance  |
| Waiting                | the game waits on a seat                        | rings go out from its medallion                                                                                                                                                                                                                                        | still dashed ring       |
| Active                 | a seat's turn                                   | its halo's rays turn slowly                                                                                                                                                                                                                                            | still halo              |

Lines and arcs are one SVG over the board, measured from the cards' and medallions' positions after each
change and on resize; nothing is measured per frame, and on scroll only a line that starts or ends at a stack
item is measured again. A line starts at its source's edge and ends at its target's edge. Where words are (a
nameplate, the poison and commander damage line, the piles, a stack item's text) the lines are masked out, so
they pass under the words. One opponent attacking another is drawn along the middle of the table and up to
the defender's medallion, clear of the nameplates in between.

The motion's timers and its listener for the motion setting belong to one table: they are cleared when the
table is left.

## Testing

The table accepts a test-only global, `__podTableView`, next to the existing `__podTableTransport`: a
function the page passes each view through before drawing it. Only a test can define it. The e2e uses it to
draw a busy board on top of a real started game without playing forty turns: four seats (and two, three, and
a watcher), 20+ permanents each, an attack, a block, a target, a tall stack, tokens that are not alike, a seat
that is out, the end of the game. The motion test watches every frame: which properties animations and the
board's own transitions touch, which cards flew, which tiles animated out, how far an attacker lunged and
from what size a line was drawn; the reduced-motion test watches from before the change and expects none.
