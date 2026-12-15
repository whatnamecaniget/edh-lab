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

| Token                 | Dark              | Light             | Use                           |
| --------------------- | ----------------- | ----------------- | ----------------------------- |
| `--mat-a` / `--mat-b` | #103126 / #06140f | #eaf0ea / #cddad1 | mat centre and edge           |
| `--mat-ink`           | gold at 20%       | deep green at 18% | engraved rosette, stitch line |
| `--seat-0` sky        | #6cc3f5           | #0b62a0           | seat 1                        |
| `--seat-1` ember      | #ff8a4c           | #a8410b           | seat 2                        |
| `--seat-2` jade       | #3fd6a6           | #0a6e4f           | seat 3                        |
| `--seat-3` orchid     | #e58fd2           | #8a2f80           | seat 4                        |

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
| lands x4 x2 x1    | lands x5 x3       | lands x6 x2          | phases . . o . .  |
| creatures, rest   | creatures, rest   | creatures, rest      +-------------------+
|                                                              | Stack             |
|  - - - - - - - - - -  rosette, banners  - - - - - - - - - -  +-------------------+
|                                                              | Log (seat colour) |
| your creatures and other permanents (one row, full cards)    |                   |
| [command zone]  your lands in piles x4 x3                    |                   |
| name, counts ------------ (o) 40 ------------ graveyard exile+-------------------+
|            your hand as a fan, full cards                    | Pass / Cast /     |
+--------------------------------------------------------------+ Cancel / More     |
                                                               +-------------------+
```

- Opponents sit across the top in turn order after you (left to right), you at the bottom. A cross layout was
  considered and dropped: side seats would need rotated or very small cards, and three equal zones across the
  top read faster.
- Each opponent zone, from the edge to the middle: nameplate with medallion, a line for what else can end
  that player's game (poison, commander damage per commander), the piles' buttons (command zone, graveyard,
  exile), the back row, the front row. The three zones share these rows (a subgrid), so they line up whatever
  one seat has. Yours mirrors it: creatures nearest the middle, lands behind, then your nameplate and hand.
- Opponent permanents are small art tiles (Scryfall art crop, name, power and toughness, counters). Back row:
  lands, one pile per name with an xN badge and how many of them are tapped (what matters across the table is
  how much mana is open), then the other permanents that are not creatures. Front row: creatures; identical
  tokens are one pile with an xN badge. A row does not wrap until tiles would be less than about 40% visible:
  past the width they overlap like a fanned pile, what attacks or can be targeted comes first and lifts on
  top. Hover or long-press zooms, a tap opens the card. While a player can be targeted, "Target this player"
  takes the place of the piles' buttons, so nothing jumps.
- Your creatures and other permanents are one row of full cards; card width shrinks with the count before the
  cards overlap. Your lands pile per name and tapped state (you tap them one by one). Anything marked (an
  attacker, a target, a land chosen to pay) stands apart from its pile.
- Your hand is a fan of full cards under your nameplate; the count is on the nameplate ("Hand 8").
- The side column is as high as the screen: turn bar on top, the stack, the log (scrolls inside), and the
  actions in the bottom right corner. While something is resolved by hand, the window docks in this column
  (which then scrolls with the page) and the table stays in view beside it.

### 768 to 1099 px

One column. Turn bar and actions share the top row. Opponents fold into a summary row (portrait, name, life,
cards in hand, "has targets"); tapping one opens its zone under the row. Your zone and hand follow directly,
so both are on the first screen (T-189 item 3). The manual window is part of the page above your zone
instead of a sheet over it, so it never covers your battlefield or hand (T-189 item 4).

### Phone

As the tablet, with the actions as the bottom sheet and the hand as a grid of four across (a fan needs a
pointer to pick from; a grid does not).

### T-189 items folded in

1. Busy battlefield: one row per kind, cards shrink then overlap, lands always pile; the whole hand stays on
   the first screen with 20+ permanents per seat (e2e `table-4p.spec.ts`).
2. Hand cards at 1100 to 1250: the fan overlaps instead of shrinking, cards are about 7 rem wide at 900 px
   height (they were 5 to 5.6 rem).
3. 768 to 1099: opponents fold to the summary row.
4. 768 to 1099: manual window in the page flow.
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
  "Bot, hard" or the connection ("Connected", "Away", "Reconnecting"). Two cues that do not need colour.
- Portrait: the art crop of the seat's first commander; without a picture, the name's initial on the seat
  colour.
- Life: Fraunces, gold on dark enamel in both themes (an object on the table, like a card), in a plaque on
  the medallion. Hand and library sit on the nameplate; poison and commander damage received per commander
  on their own line, commander damage with the colour of the seat it came from; 15+ commander damage and any
  poison are marked.
- State: the active player's zone is lit (spotlight) and the medallion glows gold; the player with priority
  has a gold outer ring and "has priority" in the tag; the seat the game waits on pulses and says
  "deciding"; a seat that is out turns grey with a skull and the reason.

## Motion

Every animation moves `transform` and `opacity` only, never layout, and is off under
`prefers-reduced-motion: reduce` (CSS behind `no-preference`, script effects behind one flag). What a
motion tells is always also on the screen as a state: the lines, arrows, banners' words and numbers stay
readable without it.

| What                   | Trigger                                         | How                                                                                                                    | Reduced motion          |
| ---------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Life total             | life changes                                    | number counts to the new value in 0.5 s, plaque flashes red or green, the difference floats up                         | number changes at once  |
| Turn banner            | active player changes                           | "Your turn" / "Robin's turn" sweeps across the middle, 1.4 s                                                           | none (turn bar says it) |
| Card enters            | new permanent or stack item                     | flies from where it left (your hand card, or that seat's medallion for hidden zones)                                   | appears in place        |
| Spell leaves the stack | stack item gone                                 | slides out and fades, 0.25 s                                                                                           | disappears              |
| Permanent leaves       | permanent gone                                  | shrinks and fades toward that seat's nameplate (graveyard), 0.35 s                                                     | disappears              |
| Tap / untap            | tapped changes                                  | card tilts 13 degrees under a tap sign, 0.18 s (the small back-row tiles only dim)                                     | tilt without transition |
| Attack                 | attackers declared                              | attacker lunges and stays pushed toward the middle; a line with an arrowhead grows from it to the defender's medallion | static line, no lunge   |
| Block                  | blockers declared                               | blue line from blocker to attacker                                                                                     | static line             |
| Target                 | a target is chosen, or a stack item has targets | blue arc from the source (hand card or stack item) to the target                                                       | static arc              |
| Damage                 | damage marked on a creature                     | red number floats up from the card                                                                                     | badge only              |
| Eliminated             | a seat leaves the game                          | medallion shakes once, turns grey, skull fades in                                                                      | grey with skull at once |
| Game over              | game ends                                       | banner over the middle of the mat, then the dialog                                                                     | banner without entrance |
| Waiting                | the game waits on a seat                        | ring pulses around the medallion                                                                                       | dashed ring, no pulse   |

Lines and arcs are one SVG over the board, measured from the cards' and medallions' positions after each
change and on resize; nothing is measured per frame. Flights use the Web Animations API on the element that
arrived (first, last, invert, play).

## Testing

The table accepts a test-only global, `__podTableView`, next to the existing `__podTableTransport`: a
function the page passes each view through before drawing it. Only a test can define it. The e2e uses it to
draw a busy four-seat board (8+ permanents each, an attack, a target, a seat that is out) on top of a real
started game, without playing forty turns, and to change life totals for the motion checks.
