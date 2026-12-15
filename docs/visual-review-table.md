# Visual review: /lab/table (T-181, independent pass 1)

Reviewer: independent agent (did not write the screen). Build: branch `worktree-agent-a63f3d57a156945fd` at `44e8d3c9` (main), `pnpm build`, `vite preview`, Windows system Chrome (`PW_CHANNEL=chrome`), real Scryfall art (`SHOT_IMAGES=1`).

Method: the table e2e flow (one person, three bots, fake BroadcastChannel transport) driven to each state, then a screenshot at 390 x 844, 768 x 1024 and 1440 x 900 (full page) in both themes, with bot timers frozen during capture so the state in the picture is the state that triggered it. 21 states, over 300 pictures, each looked at (all 6 width/theme groups for the key states, at least 2 groups for the rest). Screenshot sets (not committed): `D:\Temp\claude\s\157093307495\scratchpad\shots` and `...\shots2` (names: `<state>-<width>-<theme>[-end].png`; `-end` is scrolled to the bottom). Harness: `...\scratchpad\zz-review2-scratch.spec.ts` (copy it to `apps/web/e2e/` and run with `PW_CHANNEL=chrome PW_PORT=<n> SHOT_IMAGES=1`) and `...\scratchpad\lh-game.mjs` (Lighthouse user flow on a started game).

States covered: start, lobby, mulligan, main (own turn, castable hand), stack with an item, decision dialog (discard, CR 514.1), manual window, target being chosen (390, bottom sheet open, target tapped), cast, attackers, blockers, own and opponent graveyard dialog, card sheet (hand and battlefield), "Where to stop" dialog, more actions, concede dialog, game over, the table after the game ended (a bot eliminated), chat tab.

## Verdict

**FAIL.** Pass needs average >= 8 and no score < 7. The average is 7.2 and the 1440 groups have scores of 6. One axe serious violation exists (light theme, eliminated seat) that CI does not catch because no e2e state eliminates a bot. Lighthouse and the rest of axe are clean.

## Scores (1-10)

| Group       | Hierarchy | Typography | Spacing / alignment | Colour and MTG authenticity | States | Responsiveness | Polish | Avg     |
| ----------- | --------- | ---------- | ------------------- | --------------------------- | ------ | -------------- | ------ | ------- |
| 390 dark    | 7         | 8          | 7                   | 8                           | 8      | 7              | 7      | 7.4     |
| 390 light   | 7         | 8          | 7                   | 8                           | 8      | 7              | 7      | 7.4     |
| 768 dark    | 7         | 8          | 7                   | 8                           | 8      | 6              | 7      | 7.3     |
| 768 light   | 7         | 8          | 7                   | 8                           | 8      | 6              | 7      | 7.3     |
| 1440 dark   | 6         | 8          | 6                   | 8                           | 8      | 7              | 7      | 7.1     |
| 1440 light  | 6         | 8          | 6                   | 7                           | 8      | 7              | 6      | 6.9     |
| **Overall** | 6.5       | 8          | 6.7                 | 7.8                         | 8      | 6.7            | 6.8    | **7.2** |

Scores below 8 that must be fixed: every group except typography and states. Scores below 7 (blocking on their own): 1440 hierarchy (6), 1440 spacing (6), 768 responsiveness (6), 1440 light polish (6).

What works (keep): real card art and frames everywhere a card is shown; gold accent and the serif life totals read as Magic; the phase track with dots, the "You have priority" marker and the CR numbers in the log; tapped cards turn, summoning sickness "zz", dashed blue target highlight, commander tax; the phone fold of opponents into one summary row with "Has targets"; dialogs (zone, card sheet, concede, game over) are tidy and the card sheet is excellent; the lobby and start screen are clean; the mulligan layout on a phone puts Keep on screen.

Per-state view (average over the 6 groups): start 7.5, lobby 7.5, mulligan 7, board main 6.5, stack 7, decision dialog 7.5, manual window 7.5, target (390) 7, attackers 6.5, blockers 6.5, zone dialog 8, card sheet 7.5, stops/concede/game over 8.

## Defects, most severe first

Pointers are `apps/web/src/lib/table/ui/<file>:<line>` (current main). "Shot" names are in the scratchpad sets above.

1. **axe serious, color-contrast, light theme: an eliminated opponent seat.** `.opp.out { opacity: 0.6 }` (OpponentSeat.svelte:103-105) drops the zone buttons (Command, Graveyard, Exile and their counts) below 4.5:1. Seen at 1440 light in every state after a bot is out. CI's axe never sees it because no e2e state eliminates a bot. Shots: `blockers-1440-light`, `board-1440-light`, `ended-table-1440-light`. Fix: no opacity on the seat; mute with explicit colours that keep 4.5:1 in both themes. Add an e2e state (concede or a bot at 0 life) that runs axe with an eliminated seat.
2. **Turn bar breaks at 1440 on long steps.** In the 21rem side column "Declare attackers" plus "Turn-based action" wraps, and the second line is half hidden behind the phase track (DOM at 1440: `.prio` bottom 216 px, `.phases` top 202 px; `.now` height 81 px but scrollHeight 103 px). Shots: `turnbar-attack-1440.png`, `attack-1440-dark`, `attack-1440-light`. TurnBar.svelte:69-72 (`.now` flex-wrap) and :86-93. The same bar also changes height from turn to turn ("Stops" drops under the title for names like "Bot 3 (threat-aware)'s turn", `stack-1440-dark`, `blockers-1440-dark`), so the actions and log below it jump. Fix: give the head and now rows a stable layout (title and Stops on one row with truncation, step and priority on one line or a fixed two-line block), and remove "Turn-based action" as a priority text.
3. **Desktop: your own side is pushed off screen in a real game.** Opponents' permanents are one row each in three columns, so a mid-game opponent column is 700 px tall. At 1440 x 900 your battlefield starts at y 745 and your hand at y 1100, with only the action bar visible (`attack-1440-dark`, `blockers-1440-dark`; `board-1440-dark`). GameBoard.svelte:684-686 (`.opps` three columns), OpponentSeat.svelte perms list, OppPermanent.svelte. Fix: cap and compact opponent boards (two columns of smaller rows, lands as counts like "8x Forest", creatures first, scroll inside the seat) so your battlefield and hand stay in the first screen.
4. **Phone, your turn: the hand is not on the first screen and the bottom sheet is heavy.** At 390 the first screen is turn bar, opponent row, your zone with an empty-state paragraph, and the sheet; the hand is below the fold and, after scrolling, behind the sheet (`main-390-dark`, `stack-390-dark`). The sheet is about 125 px because "Resolve manually" wraps to a second row (ActionBar.svelte:172-176, `.row.main`; GameBoard.svelte:353-362). While choosing a target the sheet covers the lower half of the highlighted card (`target-390-dark`). Fix: hand directly under the battlefield (battlefield capped in height), "Resolve manually" into More actions at <= 480 px or a second compact button on the same row, scroll the first target into view above the sheet when a target is asked for.
5. **Cards are too small to read where decisions are made.** Hand cards are 7.2 rem (115 px) at 1440 inside a 700 px column, so five fit and the rest wrap; the opening hand at 1440 wraps 6 + 1 orphan (`mulligan-1440-dark`), at 390 the cards are about 80 px (`mulligan-390-dark`); battlefield cards are 5.4 rem (86 px) in a panel that is half empty (`attack-1440-dark`). HandTray.svelte:39, GameBoard.svelte:219, SetupPanel.svelte:49 (`fluid`). Fix: size to the space (hand and opening hand fill the row: 7 across at 1440, larger on the mulligan screen; battlefield scales up when there are few cards).
6. **P/T and counter badges cover the rules text.** On every creature in hand, on the battlefield and in the command zone, a "1/1" or "5/5" chip sits over the card's text box and repeats the printed P/T (`mulligan-390-dark`, `main-1440-dark`, `attack-1440-dark`: "2/2" cuts the text). TableCard.svelte:296-304 (`.pt`, bottom 1.25 rem). Fix: show it only on the battlefield and only when it differs from the printed value (and put it in the frame's own P/T box position), never in hand or the command zone.
7. **Card sheet prints raw braces.** The cost is drawn with mana-font but the rules text shows "{T}: Add {C}{C}{C}." and "pays {X}" (`cardsheet-hand-390-dark` Thran Dynamo, `cardsheet-bf-1440-dark` Esper Sentinel). CardSheet.svelte:50 (`<p class="text">{info.text}</p>`) and the ability labels at :26-28. CLAUDE.md: mana symbols via mana-font. Fix: render `{...}` tokens as `ms ms-cost` icons (the same helper the cost uses).
8. **Ghost buttons look like labels.** "Stop at my next priority" (the only control while waiting), "More actions", "Leave the table", log "Older/Newer", lobby "Remove" have no border, underline or hover affordance; "Stop at my next priority" reads as bold body text (`stack-390-dark`, `stack-1440-dark`, `lobby-1440-dark`). Button.svelte:76-80 (`.ghost`). Fix: a visible border or underline for ghost buttons, or use the secondary style for these.
9. **Chat input overflows its card at 1440.** The Send button ends 5 px outside the card and its focus ring would be clipped (`chat-1440-light`, `chat-1440-dark`). LogChat.svelte:111-114 (`.pane` is a grid with an implicit `auto` column; use `grid-template-columns: minmax(0, 1fr)`) and :151-154.
10. **Seat columns do not line up.** A seat name that wraps ("Bot 3 (threat-aware)") pushes its chips and permanent rows 18 px below its neighbours (`mulligan-1440-dark`, `main-1440-dark`). OpponentSeat.svelte:112-120 (`.who`, `h3` `overflow-wrap: anywhere`); give the header a fixed two-line block or truncate with the full name in a title, and put "Bot (level)" under it consistently.
11. **768 is the phone layout stretched.** One column, opponents in a 2-column grid with an empty cell, the hand is a single clipped row (the last card is cut off at the edge, no scroll cue), the sheet floats over the content (`main-768-dark-end`, `blockers-768-light`, `target-768-light`). GameBoard.svelte:646-652 and the single breakpoint at 1100. Fix: at 768 put the action/turn column beside the board (or at least wrap the hand instead of scrolling it) and give the row-scroller an edge fade.
12. **Decision dialog (discard) is names only, and its primary button is dim when disabled.** The discard choice at 1440 and 390 is a plain list of card names with no art; "Discard 0 of 1" is olive on dark with dark text (`decision-1440-dark`, `decision-390-dark`). DecisionDialog.svelte:90 (the list) and Button.svelte:92 (`.btn:disabled`). Fix: show the hand cards (the same TableCard) as the choices, and a disabled style that keeps the label readable.
13. **Stack items have no card.** The stack panel shows name and effect text only; every other zone shows art (`stack-1440-dark`, `stack-390-dark`). StackPanel.svelte:14-30. A small card thumbnail on each item would make the stack read as Magic and tie the item to its source.
14. **Lobby polish.** The Start button is two screens below the top on a phone with no sticky action (`lobby-390-dark-end`); at 1440 the Rules card sits alone in the left column with an empty right column (`lobby-1440-dark`); unchecked radios are dark grey on dark green and nearly invisible (`lobby-1440-dark`, Lobby.svelte:118 and :302); the green/blue seat dots have no legend. The start screen's two cards are inset 28 px from the title edge and from each other's height (`start-1440-dark`).
15. **Log text.** "(CR 500.1)" and "override" are glued to the sentence by a 3 px space in a smaller size, and the override row is pushed right by its border so its "T6" misaligns with the other rows (`main-1440-dark`, `manual-1440-dark`). LogChat.svelte:44 and :128-131 (use a left border via box-shadow or reserve the border on all rows).
16. **"Where to stop" dialog.** The checkbox next to the long label ("When I have something to resolve by hand") is squeezed to a smaller size on a phone, and rows are 37 px high (below 44 px) (`stops-390-dark`). GameBoard.svelte:612-623 (`.opt`, `.opt input` needs `flex: none`, rows `min-height: 2.75rem`).
17. **Heading order (axe moderate).** Opponent seat names are `h3` with no `h2` before them on the page (OpponentSeat.svelte:48). Lighthouse a11y 99 at 1350 px because of this. Use `h2` or add a visually hidden "Opponents" `h2`.
18. **Duplicate headings and jargon.** "Declare attackers" shows twice at 1440 (turn bar and action bar); "Turn-based action" is rules jargon where "no one has priority" would do (`attack-1440-dark`, `blockers-768-light`).
19. **Screenshot-only seam.** In full-page 1440 captures the page background and the left rail end at 900 px (viewport height), leaving a visible seam half way down the picture (`main-1440-dark`). Probably only how a full-page capture handles the viewport-height background, but CI screenshots use the same capture; make the background cover the document (`min-height` on the page wrapper or `background-attachment: fixed`) so the visual reviewer is not misled.

## axe

Run on 21 states x 2 themes x 2 widths (1440 and 390), `@axe-core/playwright`, all rules.

- Serious or critical: **1** (defect 1): `color-contrast` on `.opp.out .zones button`, light theme, 1440, in states after a bot was eliminated (blockers, board, cardsheet, chat, moreactions, ended-table). Not reached by the current e2e, so CI is green.
- Moderate: `heading-order` (defect 17), 12 states x 2 themes at 1440 (opponent seat `h3`).
- Nothing at 390 in any state, in either theme (the eliminated seat is collapsed behind the opponent tabs there; check it when fixing defect 1).

## Lighthouse (version 12.8, Scryfall hosts blocked, devtools throttling)

| Page                                                                       | Perf | A11y | Notes                                         |
| -------------------------------------------------------------------------- | ---- | ---- | --------------------------------------------- |
| `/` home (median of 5)                                                     | 98   | 100  | LCP 902 ms, TBT 88 ms, CLS 0.079              |
| `/lab/table/` start screen (median of 5)                                   | 100  | 100  | LCP 1128 ms, TBT 72 ms, CLS 0                 |
| Started game, 1350 px, snapshot                                            | n/a  | 99   | heading-order (defect 17); best practices 100 |
| Started game, 390 px mobile, snapshot                                      | n/a  | 100  | best practices 100                            |
| Started game, timespan (open and close a card sheet, switch tabs), 1350 px | 100  | n/a  | TBT 1 ms, CLS 0.010, INP 85 ms                |
| Started game, timespan, 390 px                                             | 100  | n/a  | TBT 1 ms, CLS 0.028, INP 71 ms                |

Home and the table start screen use the CI script settings (default mobile preset); the game flows use the desktop preset at 1350 px and the mobile preset at 390 px. Perf and a11y thresholds (>= 90, >= 95) are met on all of them. Lighthouse cannot navigate to a running game (the session lives in the page), so the game-state numbers come from a user flow on a page driven into a game (`lh-game.mjs`): a snapshot for accessibility and a timespan for perf. The CLS of 0.028 at 390 is worth watching while fixing defect 2 (the turn bar changes height).

CI change in this review: `scripts/ci/lighthouse.mjs` now also measures `/lab/table/` (5 runs, one extra batch when perf is under 90). The home page numbers stay at the top level of `lighthouse.json` (what `write-status.mjs` gates on); the table numbers are under `table`, and the step exits 1 when the table route is below perf 90 or a11y 95. The weekly `audit.mjs` already covers `/lab/table/`.

## What the re-review (third pass) should check

Fix at least defects 1-5 (they hold the scores under 7), then 6-13; re-capture with the harness above. Add e2e coverage for an eliminated seat and for the attackers state at 1440, so axe and the screenshots reach what this review found.

## Fixes (builder, branch t/T-181-fix)

Numbers are the defects above. Verified by re-capturing 20 states at 390, 768 and 1440 px in both themes with real art, and axe on each (0 violations of any impact, including a table with two eliminated seats).

1. Eliminated seat: no opacity. The seat gets a dashed border and a flat surface, the name and life use the muted token, art is greyscale. New e2e: a guest concedes and the host's table runs axe in both themes.
2. Turn bar: the step name used the class `.step`, which the app stylesheet also defines (a flex card with padding), so the row was 59 px high. Renamed; head and step rows are one line each (cut with an ellipsis, full text in a title), so the bar is 154 px high at every step. "Turn-based action" is now "No one has priority". Opponent names drop the bot level ("Bot 3's turn").
3. Desktop: page padding is slimmer in a game (board column 800 px at 1440), opponent seats are compact (two-line header, one row of zones, lands as "4x Forest" chips first, permanents in a box capped at 9 rem that scrolls inside the seat). At 1440 x 900 the battlefield starts at about y 355 and the hand is on screen (new e2e assertion).
4. Phone: command zone beside the battlefield, shorter empty state, so the first row of the hand is above the sheet. "Resolve manually" moves into More actions at 480 px and below, so the sheet is one row. A target asked for is scrolled into view above the sheet (scroll margin from the sheet height).
5. Sizes: hand cards fill the row (seven across, four on a phone, a small hand gets bigger cards up to 8.4 rem); opening hand is four and three centred (three across on a phone), up to 12.5 rem; battlefield cards grow when there are few permanents.
6. P/T chip only on the battlefield, only when +1/+1 or -1/-1 counters change it, over the frame's own P/T box. Counter, token, damage, commander, summoning-sick and count/attachment badges sit on the art under the title bar.
7. Card sheet and ability buttons draw {T}, {2}, {W/U} with mana-font (RulesText.svelte).
8. Ghost buttons in a game have a border and surface; More actions is a bordered button; a disabled primary keeps a readable label. Lobby Remove and Leave are secondary buttons.
9. Chat pane: single `minmax(0, 1fr)` column, Send stays inside its card.
10. Seat header is two fixed lines with ellipsis, so seats line up.
11. 768 to 1099: turn bar and actions side by side on top (actions are no longer a floating sheet), opponents in three columns, hand wraps. Phone keeps the bottom sheet.
12. Discard decision shows the cards (the checkbox covers each card); disabled primary button restyled.
13. Stack items show the source card's art when the source is still in sight (spells always; abilities while the permanent is on the table).
14. Lobby: Start stays on screen on a phone (above the bottom nav), seats+deck left and rules+bots right at 900 px and up, visible radios and checkboxes, a seat-dot legend; start screen cards line up with the title and have equal height.
15. Log: the CR tag has a left margin, every row reserves the override border.
16. "Where to stop": checkboxes stay 20 px, rows 44 px high.
17. Opponent names are h2.
18. Action bar titles are "Choose attackers" and "Choose blockers" (no duplicate of the step name).
19. The glow moves to the page canvas on the table route, so full-page pictures have no hard edge at the viewport height. The fixed left rail still ends at the viewport height in a full-page capture (it is a fixed element).

## Pass 3 (independent third-pass review of the fixes)

Reviewer: independent agent (did not write the screen, the pass-1 review or the fixes). Build: `t/T-181-fix` at `db932e13`, `pnpm install && pnpm build`, hand-started `vite preview`, Windows system Chrome, real Scryfall art. Same harness as pass 1 (the table e2e flow driven to each state, bot timers frozen while shooting) at 390 x 844, 768 x 1024 and 1440 x 900, both themes, plus extra runs for 600 / 900 / 1024 / 1100 / 1180 / 1250 px, a run with card images blocked (placeholders), full-page phone captures and a check of horizontal overflow. 21 states (lobby, mulligan, main, decision, manual window, stack, target, cast, attackers, blockers, zone dialogs, stops, hand card sheet, chat, more actions, concede, game over, the table after the game with two eliminated seats). The battlefield card sheet did not open in the harness run, so only the hand card sheet was reviewed. Pictures (not committed): `D:\Temp\claude\s\157093307495\scratchpad\shots3a` to `shots3f`.

### Verdict

**FAIL.** Average 7.6 (needs >= 8) and one score below 7 (390 responsiveness, 6). The 19 pass-1 defects are fixed or mostly fixed and axe and Lighthouse are clean, but the fixes introduced a phone overflow, the narrow-desktop layout (1100 to 1250 px) was never reviewed, and the new e2e test fails every time.

### Scores (1-10)

| Group       | Hierarchy | Typography | Spacing / alignment | Colour and MTG authenticity | States | Responsiveness | Polish | Avg     |
| ----------- | --------- | ---------- | ------------------- | --------------------------- | ------ | -------------- | ------ | ------- |
| 390 dark    | 8         | 8          | 7                   | 8                           | 8      | 6              | 7      | 7.4     |
| 390 light   | 8         | 8          | 7                   | 8                           | 8      | 6              | 7      | 7.4     |
| 768 dark    | 8         | 8          | 7                   | 8                           | 8      | 8              | 7      | 7.7     |
| 768 light   | 8         | 8          | 7                   | 8                           | 8      | 8              | 7      | 7.7     |
| 1440 dark   | 8         | 8          | 7                   | 8                           | 8      | 7              | 7      | 7.6     |
| 1440 light  | 8         | 8          | 7                   | 8                           | 8      | 7              | 7      | 7.6     |
| **Overall** | 8         | 8          | 7                   | 8                           | 8      | 7.2            | 7      | **7.6** |

1440 responsiveness is 7 because the same layout at 1100 to 1250 px (the desktop breakpoint starts at 1100) has a hand of 62 px cards. Pass 1 was 7.2; the real gains are hierarchy (6.5 to 8), spacing at 1440 (6 to 7) and 768 responsiveness (6 to 8).

### The 19 pass-1 defects, verified one by one

1. Eliminated seat contrast: **fixed** (dashed border, flat surface, muted tokens; axe 0 in both themes on a table with two eliminated seats and a conceded me; "Out: took 21 commander damage." reads well). New e2e for it: see defect 2 below, it fails.
2. Turn bar: **fixed**. 154 px high at every step ("Declare attackers", "Bot 3's turn", blockers), one line for head and step, "No one has priority".
3. Desktop own side off screen: **fixed** at 1440 x 900 (battlefield from about y 355, hand at about y 700 in mid-game). Not when the manual window is open (new defect 8).
4. Phone hand and sheet: **mostly fixed**. Sheet is one row ("Resolve manually" moved into More actions), the first hand row sits above it in the main phase, a target is scrolled above the sheet. In attackers and blockers the sheet is two rows and the hand is below the fold, and the battlefield overflows (new defect 1).
5. Card sizes: **partly fixed**. At 1440 the hand is 135 px cards and the opening hand 4+3 at about 180 px (good). At 1100 px the hand is 62 px and the opening hand 95 px (new defect 3); battlefield cards are still about 100 px (lands 70 px) in a panel that is half empty at 1440.
6. P/T badges over rules text: **fixed**.
7. Card sheet braces: **fixed** (mana-font symbols in text and in the cost).
8. Ghost buttons: **fixed** (bordered, readable disabled primary).
9. Chat overflow: **fixed** (Send inside its card).
10. Seat columns line up: **fixed**.
11. 768: **fixed** (turn bar and actions side by side, three opponent columns, hand wraps, no floating sheet).
12. Decision dialog: **fixed** (cards with art, readable disabled button).
13. Stack cards: **fixed**, but the item text is now clipped (new defect 5).
14. Lobby: **fixed** (sticky Start on a phone, two columns at 900+, visible radios, legend). Small: at 768 the sticky Start bar is translucent and the next heading shows through its lower edge.
15. Log text: **fixed**.
16. Where to stop: **fixed** (20 px boxes, 44 px rows).
17. Heading order: **fixed** (axe has no moderate findings either).
18. Duplicate headings: **fixed** ("Choose attackers" / "Choose blockers").
19. Seam: **fixed for the page background**. In a full-page 1440 capture the fixed left rail's line and the dialog backdrop still stop at the viewport height; that is only how fixed elements are captured, not a user-visible bug.

### New and remaining defects (the ones that keep scores below 8)

1. **390: the battlefield row overflows its panel and the page (blocking, responsiveness 6).** `.mine .row` is `flex-wrap: nowrap; overflow-x: auto` (Battlefield.svelte:111-115) but the row is a flex item with `align-items: flex-start` in a column, so it takes its content width and never scrolls. With four or more tapped or non-creature permanents the last cards stick out of the panel and past the screen edge; `document.scrollWidth` is 449 to 510 px at a 390 px viewport in every mid-game state (full-page captures are 449 or 475 or 510 px wide: `target-390-*-full`, `blockers-390-*-full`, `cast-390-*-full`). Fix: `.mine .row { max-width: 100%; min-width: 0 }` (and `.main { align-items: stretch }`) so it scrolls inside the panel, plus an edge fade as a cue.
2. **The new e2e "a seat that conceded stays readable" fails every time (6 of 6 runs here).** It clicks "Keep this hand" on the host first, but with the fixed seed the guest is the first player and the host sees "Waiting for Robin to keep or mulligan." (CR 103.5); table.spec.ts:528-529. With the order swapped the test passes (axe clean in both themes), so the app is fine and the test is order-dependent. Click for whichever seat is asked first, or keep the guest first. `pnpm test` / CI e2e would be red.
3. **1100 to 1250 px (desktop breakpoint start): hand cards are tiny and opponents leave an empty cell.** `--cols: clamp(4, var(--n), 7)` always puts seven across (HandTray.svelte:46-48, :56-58) so at 1100 px the hand cards are 62 px wide and unreadable, and a hand of 8 wraps to 7+1; opponents are 2 + 1 with an empty cell (GameBoard.svelte:775-782 area); the opening hand is 95 px at 1100. Give the hand a minimum card width (for example 5.5 rem) and let it wrap or scroll, or move the breakpoint for the side column to about 1250.
4. **Opponent permanents are mostly hidden in a scroll box with only a sliver visible.** Lands are listed first and the box is capped at 9 rem (OpponentSeat.svelte:257-263, template :75-83), so in mid-game the creatures show as one row plus a 5 to 14 px slice of the next (the attacker you must block, highlighted, is that slice in `blockers-1440-dark` and `blockers-768-*`). There is no scroll cue. Fix: creatures first, lands as the count chips only, and snap the box height to whole rows or add a fade/scrollbar.
5. **Clipped text with no cue.** The stack item text is cut mid-line at 1440 ("then shuffle" half visible, StackPanel.svelte:112-113, `max-height: 6.5rem`; `stack-1440-*`), and the last log row is cut mid-line at 1440 whenever the page is shorter than the log (LogChat.svelte:143-144, `max-height: 17rem`; `attack-1440-*`, `cast-1440-dark`). Let the stack text grow (the panel has room) and make the log's page size fit the height, or snap to rows.
6. **Hand orphan row.** Eight cards wrap 7+1 at 768, 1250 and 1440 and leave a lone card on a second row (`main-1440-*`, `main-768-*`); size the hand so a hand up to about 9 fits one row, or balance the rows.
7. **Battlefield cards stay small.** At 1440 your permanents are about 100 px and tapped lands about 70 px in a panel with a lot of empty space (`cast-1440-dark`); the scale-up for few permanents (Battlefield.svelte, `w` prop in GameBoard.svelte) could go further.
8. **Manual window above the opponents at 1440 pushes your side down.** With "Resolve by hand" open (465 px tall, GameBoard.svelte:167 `.s-manual`) your battlefield starts at y 715 and your hand at y 960 of a 900 px screen, and you are told to "tap a card on the table". Put it in the side column or under your own zone.
9. **Eliminated own seat copy contradicts itself.** After conceding, your zone says "You are out: conceded. You can keep watching." and then "Nothing here yet. Play a land from your hand." (Battlefield.svelte:22), indented 40 px.
10. **Blocked or failed images.** Opponent permanent thumbnails show the browser's broken-image glyph (OppPermanent.svelte:57, the `onerror` fallback did not replace it in the run with images blocked) and the commander placeholder's name is hidden under the star badge ("igarda, Host of Herons", `w-board-390-dark`, `w-board-1440-dark` in shots3d).
11. **Lighthouse INP on the started game** is 268 ms (1350 px) and 232 ms (390 px) in this run, up from 85 and 71 ms in pass 1 (the machine load differs, so treat it as a flag to re-measure; perf is still 95 and 97).

### axe

`@axe-core/playwright`, all rules, 21 states x 2 themes x 2 widths (1440 and 390): **0 violations of any impact** (no serious or critical, and no moderate either). Includes the table after the game with two eliminated seats and a conceded me, in both themes.

### Lighthouse (version 12.8, Scryfall hosts blocked, devtools throttling, machine otherwise idle)

| Page                                                  | Perf | A11y | Notes                                      |
| ----------------------------------------------------- | ---- | ---- | ------------------------------------------ |
| `/` home (median of 5, `scripts/ci/lighthouse.mjs`)   | 92   | 100  | 93 in a second run; LCP 1.18 s, TBT 293 ms |
| `/lab/table/` start screen (median of 5, same script) | 98   | 100  | 97 in the second run; LCP 1.13 s, CLS 0    |
| Started game, 1350 px, snapshot / timespan            | 95   | 100  | TBT 143 ms, CLS 0, INP 268 ms              |
| Started game, 390 px mobile, snapshot / timespan      | 97   | 100  | TBT 152 ms, CLS 0.015, INP 232 ms          |

Thresholds (perf >= 90, a11y >= 95) are met everywhere. Home perf varies 88 to 95 per run on this machine.

### Review of the `scripts/ci/lighthouse.mjs` change

- **Measures the table route correctly**: it audits `/lab/table/` (the start screen; a running game cannot be reached by Lighthouse navigation, which pass 1 noted) with the same flags, blocked hosts and median-of-5 as home. It reported 98/100 here.
- **Keeps the home numbers' shape**: `lighthouse.json` is the old object (perf, a11y, lcp, tbt, cls, retried, runs) with one extra key `table`. Readers: `scripts/ci/write-status.mjs` reads only `perf`, `a11y`, `lcp`, `tbt`, `cls`, `runs`; nothing else in `scripts/ci`, `ops`, `.github` reads the file (the weekly `audit.mjs` has its own Lighthouse code and already covers the table route). `latest.json` is unchanged, so the table numbers are not visible on `ci-status`; only a table failure shows (the step outcome goes to failure, which makes `ok` false).
- **Fails properly under threshold**: verified with a copy of the script with `A11Y_THRESHOLD = 101`: it wrote the JSON, printed "table route below the bar" and exited 1 (`EXIT=1`). The retry rule only gives a borderline perf an extra batch, as before.
- **Weak spot**: the JSON is written only after both routes finish, so a timeout or crash on the table route (a thrown error) loses the home numbers too and `latest.json` gets null perf/a11y for a problem that is not on home. Write the file per route (or catch per route) so one failing route keeps the other's numbers. Minor.
- `node --test scripts/ci/*.test.mjs`: 26 tests pass.

### Other pages and specs

- Home, commanders and decks at 390 and 1440 px (one theme each) look as before (the card data is not mocked there, so commanders and decks show their "Card data did not load" state; layout, rail, header, background and theme toggle are unchanged). The table's global rules are all scoped to `html.table-page` / `html.table-game`; a client-side navigation from the table to Decks leaves neither class on `<html>` (asserted).
- e2e on a hand-started preview, 2 workers: `design.spec.ts`, `app.spec.ts`, `table-net.spec.ts`, `table.spec.ts`: 47 of 48 pass; the one failure is the new conceded-seat test (defect 2).

### What the next pass needs

Fix defects 1 and 2 (blocking), 3, 4, 5, then 6 to 10; re-run the same harness plus the 1100 / 1180 / 1250 widths and `document.scrollWidth` at 390 in every state (add a scrollWidth assertion to the e2e review helper so it cannot come back).

## Fixes after pass 3 (builder, branch t/T-181-fix)

Numbers are the pass-3 defects. Re-captured at 390, 768, 1100, 1250 and 1440 px in both themes (and a run with card images blocked); axe 0 violations in 14 states x 2 themes x 2 widths; `document.scrollWidth` is now asserted in the e2e `review()` helper at 390, 768 and 1440 (and 600, 1100, 1250) for every state.

1. The phone battlefield row is a flex item of a grid that sized to its content; it now has `max-width: 100%; min-width: 0` (and `align-items: stretch` in the column), so it scrolls inside its panel. No state overflows at any width.
2. The conceded-seat e2e acts for whichever seat is asked to keep (the first player is not always the host); 3 of 3 runs pass.
3. The side-by-side layout (board column plus 20 rem side column) starts at 1300 px; from 768 to 1299 px the turn bar and actions sit on top and the table has the full width. The hand sizes from its measured width (cards at least 90 px, balanced rows), the opening hand from its width (at least 96 px).
4. Opponent permanents: the box shows three whole rows (five when something attacks or can be chosen), creatures first, attackers and targets before the rest, a fade when more is below; lands are chips under it. (Scroll-snap was removed: it left the box scrolled by part of a row.)
5. Stack text is no longer cut; the log has no height cap.
6. A hand of eight is one row from about 800 px of width; larger hands get balanced rows.
7. Battlefield cards: 7.6 rem with up to three non-land permanents, 6.8 up to five, 6.0 up to eight; lands 0.78 of that (0.68 above seven lands).
8. At 1300 px and up the manual window is in the side column, so your battlefield and hand stay in the first screen.
9. After conceding: "Your permanents left with you."; an empty command zone no longer takes a column.
10. The opponent thumbnail checks for a failed image on mount (placeholder letter); the card placeholder name is smaller and the badges sit lower, so the commander's name is readable.
11. INP: a started game measured with the pass-1 Lighthouse flow gives 128 ms at 1350 px and 110 ms at 390 px (a11y 100). The pass-1 UI measured as slow as the new one in the same noisy local test, so the 268 ms was largely machine load; the one change that clearly helps is no blurred backdrop on the table dialogs (the whole table repaints under it when a dialog opens).

Also: the sticky Start bar in the lobby is opaque; `scripts/ci/lighthouse.mjs` writes the JSON after each route, so a failing table run keeps the home numbers. The battlefield card sheet opens by click and by Enter at 390, 768 and 1440 (in the review harness its state was a declare-blockers step, where tapping a creature chooses a blocker instead; the sheet is reachable there by long press or right click).
