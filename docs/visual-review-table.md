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
