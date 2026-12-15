# Immersive draft: visual and UI runs (brief for an orchestrating session)

Written 2026-12-11 at the end of session 6. The owner starts a Sonnet session with this file and leaves it to run.
You orchestrate; agents build and review. Work through the runs below in order, without waiting for him.
This brief replaces `ops/ORCHESTRATOR.md` for this work: the draft is a prototype outside `ops/TASKS.md`.

## Ground

- Draft: branch `t/T-158-proto`, worktree `D:/Claude/edh-lab-proto`, route `/world/`. Never merge it to `main`.
- Code: `apps/web/src/lib/world/` (world.ts engine and entry timing, hall.ts mark and gems, chaos.ts elements,
  room.ts hall, shell.ts sealed core, stations.ts five sections, cards.ts card shader, fx.ts helpers and runes,
  sound.ts) and `apps/web/src/routes/world/+page.svelte` (all the interface and its CSS).
- Dev server: `cd D:/Claude/edh-lab-proto/apps/web && pnpm exec vite dev --port 5199`. If port 5199 already
  answers, another session is serving the same worktree: use it, do not start a second.
- Checking tools: `ops/immersive-tools/README.md` in this repo (screenshots in real Chrome, frame times, crops).
- History, decisions and what the owner rejected: `docs/immersive-handoff.md`. Read "Decided by the owner" and
  the dated round notes under it before the first run; read no more of it than a run needs.
- Art and pictures live outside this repo in `D:/Claude/edh-lab-art` (its own private git repo; commit and push
  there when you add pictures).

## How to run each run

1. One run at a time (they share files). For each: a builder agent (`model: "sonnet"`), then a reviewer agent that
   did not write it (`model: "sonnet"`). Give both this file's "Rules" and the run's text.
   Owner's choice (2026-12-11): the builder for Runs 2b, 3, 4 and 6 is `model: "fable"`; their reviewers stay Sonnet.
2. The builder works directly in `D:/Claude/edh-lab-proto` on `t/T-158-proto` (no extra worktree: the dev server
   serves that folder).
3. Done for a run means all of:
   - `pnpm exec svelte-check --threshold error` in `apps/web`: 0 errors. `pnpm build` at the worktree root passes.
     (`pnpm check` fails on formatting across the draft; that is known and not yours to fix.)
   - Screenshots at 1440x900, 1920x900 and 390x844 (touch) of every view the run touches: no console errors, nothing
     off the screen.
   - Entry frame times still healthy (README) if the run touched anything drawn during the entry or in the hall.
   - The reviewer LOOKED at the screenshots (Read on the .png files) and compared them with the "before" ones, and
     says plainly what is better, what is worse and what is unchanged. Two rounds of changes at most, then move on
     and note what is left.
4. After each run: commit on `t/T-158-proto` and push; save before and after pictures under
   `D:/Claude/edh-lab-art/visual-runs/<run>/` and push that repo; add a dated entry to "Log" at the bottom of this
   file (what changed, what is still weak, anything the owner must decide), commit to `main`, push.
5. If your context gets large, write where you are into "Log", push, and stop; the owner restarts with this file.

Commit messages end with: `Co-Authored-By: Claude <noreply@anthropic.com>` naming the model that did the work.

## Rules (learned from the owner in session 6; break none of them)

- He judges by eye, in motion, and rejects anything that looks cheap. "Incredibly repetitive", "hot pixels",
  "squiggles", "plain", "neon" were all rejections. Fewer, richer things beat many identical ones.
- No repeated identical sprites or dots. Anything that sparkles must have shape and its own timing, and never be
  a single bright pixel.
- No soft additive layer (fog, haze, glow plane, light shaft) may pass through geometry: it shows as a hard line.
- Never add or remove a light, or hide an object that holds one, after start-up: three.js rebuilds every material
  and the picture freezes for seconds. Set intensity to 0 instead.
- Nothing may be built or first painted during the entry: create it at start-up and reveal it (see
  `Chaos.warm`, `Wordmark.prewarm`, `.hall-ui.pre`).
- Approved and not to be re-tuned: the wordmark's look, the gyroscope, the plate lighting, the entry choreography
  (`Mark.pose`, `Mark.ringSpin`), the hall's dim level and fog amount, the floor circle's gold. The magic in the
  centre stays the brightest thing; the hall is dim and reacts to it.
- The hall's floor lines and runes keep the circle's gold; they do not take a hovered gem's colour.
- Runes are real Elder Futhark (`runesFor`, `strokeRune` in fx.ts). No invented squiggles.
- Interface: modern (sans-serif, thin lines, dark glass, one gold accent). The world is fantasy. No stone tablets or
  ornate frames in the interface. Copy: short, plain, sentence case; prices in EUR.
- Do not spend Higgsfield credits (9.69 left; a reset is days away) and do not call ElevenLabs. Sound is settled
  for now; leave `sound.ts` cues and the files in `static/proto/sfx/` alone unless a run says otherwise.
- Phones: touch devices get lighter settings (`opts.lite`). Anything you add must have a lighter setting too.
- Do not copy other people's designs or code without a licence that allows it. MIT is fine with its notice kept;
  GPL code must not be copied in.

## Runs, in order

Owner's priority (2026-12-11): the visual work comes first. Runs 1 to 5 are the visual ones; do those before
anything else. Run 6 (interface) follows. Run 7 (review and tidy) is last and may be left for a later session;
if a visual run trips over a real bug, fix that bug there and then, without doing the whole tidy.

### Run 1: holospot test on the focused card

Question to answer: does the MIT kit `dmitrykurash/holospot` (three.js foil materials and foil cards; built on our
three.js version; its guide: https://raw.githubusercontent.com/dmitrykurash/holospot/main/AGENTS.md) give a
clearly better foil than our shader on the card that flies to the camera in Collection (`Focus` in stations.ts)?

- It wants `holo.render(scene, camera)` in place of the frame's render call; ours goes through two composers and
  a wordmark pass (`World.loop`). Find the least invasive way (for example: draw the focused card with the kit in
  its own pass over the finished frame, as the wordmark does).
- Try it on the focused card only, for cards flagged foil. Compare side by side with today's shader, in stills at
  two tilts, and measure the frame time with it on.
- Keep it only if it looks clearly better AND costs under 2 ms a frame on the desktop AND the entry stays healthy.
  Otherwise remove it completely and write down why. Keep the licence notice if it stays.
- Either way, write the verdict in "Log" with the pictures' paths: the owner asked for this test by name.

### Run 2: cards

Our own shader (cards.ts), for every card in all sections, written from scratch on standard techniques:
thickness with a visible edge and a proper back; a sheen that moves across the face as the card tilts; foil that
follows the artwork's brightness instead of a flat rainbow wash; a soft shadow or contact darkening so cards sit in
space; the sharper image when a card is close. 560 cards are drawn at once in Collection: measure, and keep the
vortex smooth on the desktop and usable with `lite`.

### Run 2b: the Collection vortex reads poorly

Today the vortex (`collectionStation` in stations.ts, mode "vortex") is a dense ball of overlapping cards with a few
arms: busy, hard to read, and most cards are edge-on or hidden. Make it readable without losing the "storm of your
cards" idea. The owner has NOT given direction on this, so: keep the three views (Vortex, Wall, Curve) and their
filters working as they are, change only how the vortex is laid out and lit, and show before and after. Things to
try: fewer cards near the camera and larger; cards facing the viewer more; clearer arms per colour with space
between them; depth fade so far cards recede; the core gyroscope visible through the middle. If no layout is
clearly better than today's, leave today's and say so in the Log: this one is his call.

### Run 3: the five sections get the hall's atmosphere

They sit in a black void with old ember dots (`stageBase` in stations.ts). Give each the same family of look as
the hall (room.ts): dim stone, warm dust haze, the shaped sparkles and embers, real runes on the floor circle.
Reuse Room's pieces; do not copy-paste them. Each section may differ in tone but must feel like one place.
Remove the old ember dots from the sections.

### Run 4: Pod and Lab placeholders

Pod: plain light columns, flat confetti rectangles and box seats. Lab: plain glowing bars and box stones.
Replace with things of the hall's quality made from what exists (carved pillar texture `hall-pillar*.webp`, the
painted element sheets `fx-*.webp`, runes, the gyroscope model, gems as in hall.ts). The Lab chart must stay
readable as a chart. No new image generation.

### Run 5: whole-picture polish

Depth of field that softens the far hall and keeps the subject sharp (off or cheaper with `lite`); a final colour
grade that ties hall and sections together; check the break flash (it whitens the whole frame for an instant: tame
it if it clips); the travel between the hall and a section is still a plain colour flash over a camera cut
(`World.go`, `World.home`, `.flash` in the page): make it feel like passing through the gem. Do not change the approved things listed in "Rules".

### Run 6: interface

A strict UI pass over `+page.svelte`, no 3D changes. Goal: top-shelf, production-looking, nothing that reads as
a template.

- Audit first, at 1440, 1920, 768 and 390: spacing rhythm, type scale, alignment, contrast, focus states, hit
  areas (44 px on touch), states (hover, pressed, disabled, empty, loading), motion (timing and easing consistent),
  and copy. List the gaps, then fix them.
- Known gaps: the panels and the Collection filter bar predate the hall and do not match it; the gate text and
  loading bar are bare; the minimap is a plain pentagon; the hover line under orb labels sits oddly with long
  descriptions; four dead nav styles (glass, ring, dock, hud) and their CSS remain although only "line" is used:
  remove them; `Esc` is the only way back on desktop besides a small button; the elevenlabs.io credit the free
  plan requires is shown nowhere (add a quiet credits line or an "About" popover).
- Use the frontend-design skill for direction. Keep to the interface rules above.
- Accessibility: keyboard reachable, visible focus, labels on icon-only controls, reduced-motion respected for
  interface motion (not the 3D).

### Run 7 (last, lower priority): review and tidy what session 6 left

Session 6 wrote most of chaos.ts, room.ts, shell.ts, the entry in world.ts, the gems in hall.ts, the touch handling
and sound.ts in one long sitting, and only the phone layout got an independent review.

- A reviewer agent reads those files for real bugs (not style): state that can get stuck, work done every frame
  that could be done once, objects created per frame in the loop, anything that leaks on `dispose`, resize and
  orientation changes, the `lite` path. Fix what is confirmed.
- Remove what is dead: the old ember dots are created and then hidden in the hall (world.ts); `makeParticles`
  modes nothing uses any more; the synthesised fallback sounds in sound.ts that no longer have a caller.
- Format the draft's own files with Biome (`apps/web/src/lib/world/*`, `routes/world/+page.svelte`) so that
  `pnpm check` reports nothing for them. Do not touch files outside the draft.
- Nothing may look or sound different afterwards: compare screenshots before and after.

## Known weak points nobody is assigned (note in the Log if a run improves one)

- During the entry the gems' trails are separate painted pieces (16 per element), which read as stamps while the
  gems wheel in; the long painted streams only arrive once they are home. Better art needs credits; better use of
  the existing art (overlap, stretch along the path, fading) does not.
- The gems are faceted and flash but are simpler than the owner's reference (edh-lab-art/chaos-ref, image 4).
- The wordmark always draws on top of everything (it has its own pass).

## Only the owner can do these (list them for him in the Log, do not attempt)

- Frame rate on his real phone: open `/world/?fps=1` (needs the dev server started with `--host`) and report the
  frames a second and quality step. Nothing here can measure a phone, and the hall, fog and sparkles were added
  since the phone settings were chosen.
- His review of the wordmark's plate lighting, ring motion and floor circle from session 5 is still open.
- Judging motion and sound: agents see stills and numbers only.
- Sound: he is leaning toward a recorded sound library instead of generated sounds; nothing is bought. If he
  supplies files, check that the licence allows shipping them inside a public web page.

## Not part of this work

Real collection data in place of the 560 sample cards, and moving any of this from the draft into the product,
are product tasks for `ops/TASKS.md`, not for these runs.

## Waiting for the owner's Higgsfield reset (do not start)

The sealed core rebuilt in Blender from generated art, as the wordmark was (the shell in shell.ts is a stand-in);
five element tablets and carved walls for the hall; animated element streams. Costs and the plan are in
`docs/immersive-handoff.md` (search "PLAN for after the Higgsfield reset" and "CORE DECISION").

## Log

(newest first; one entry per run)

### 2026-12-14, Runs 18b to 20: streams round two, rack focus, enchanted doors (draft commits bb76c85, 8d092f8, c52fd22, 3f0ceb1; dcdc8f3, c42eaec)

- Run 18b: the five streams are bent 3D ribbons coming toward the viewer with mouse parallax, shader flow (light/shadow), light touching its gem, portrait gets big streams, clips 1280x720 (3.01 MB); an invisible depth twin makes the DoF see the stream. THE OWNER LATER SAID: the streams carry a mask that un-blurs what is behind them, they run at low fps (24 fps clips), are only loosely connected to the orbs, the old particles still drive the entry: this led to the sequence brief (docs/immersive-sequence-brief.md), see below.
- Run 19: rack focus on hover (a soft-edged frame in the DoF pass around the hovered tablet; hover focus 95 percent in 0.27 s, out 0.45 s), tablets on their own fog share, gate input guard (a press counts after 0.5 s and when warm-up is done, at most 1.5 s; held presses start once), foil shader array writes rewritten (compile time not improved). The builder had also widened the rest DoF range (6..13 to 8..24 m) and cut the tablets' rest fog (1 to 0.7): the OWNER NOTICED 'no fog and depth of field': restored in 3f0ceb1 (uRange hall (6,13), TABLET_FOG_REST 1). The 'cold-load 2 s stall' was Vite's hot reload during measurements, not a visitor problem.
- Run 20: enchanted doors (D1 design: arched double doors, central disc with rune ring and star, rune channels): two 0.5 m leaves slide 2.41 m into the wall between 1.0 and 2.3 s, the disc halves push in 0.2 m, the runes light from the disc and travel (shader patch, programs 69), porch wall and real flagstone floor replaced, sound hooks World.doorCue("click") at the press and "grind" at 1.0 s (no recordings). Reviewer (c42eaec fixed a pow() of a negative base and the porch dust point size): gate about 40 percent darker than D1, floor light still a flat additive wash during the slide, seam too thick (bright bar 6 px), border runes read dotted, the gap does not blaze like D3, disc push invisible head-on, floor purple cast. Round 20b ordered.
- THE ENTRY SEQUENCE REBUILD (owner, main scene): brief in docs/immersive-sequence-brief.md. Owner's decisions so far: video/billboard layers are the only thing that has matched the references' quality (GPU ribbons and particles looked terrible); the rest state is NOT yet decided (ref 4's long streams at rest clutter the view and hide the tablets); four rest options generated (`edh-lab-art/rest-options/`: A wheel, B orbit ring, C altar with compact storms round each gem, D short arms); the owner floated generating the WHOLE sequence as video timed to the sound with a seamless rest loop and mouse tilt: assessed doable as an effects-only plate on black behind the live mark with live 3D gems at rest (alignment, aspect-ratio edges and credits are the risks); FX-only plates for the break, vivid and contained states exist in `edh-lab-art/seq-plates/`. Credits left 35.69 (kling frames clip 6.25 each).
- Credits left 35.69.

### 2026-12-14, Runs 15 to 18: floor, entrance, streams like reference 4 (draft commits 12d6228, 8dd44cd, 304e99d; 1269694; bc41c14, 1ae7602, e80c62a, fea9205)

- Run 15 (floor, Opus builder): concentric flagstone courses round the pit (baked picture from build-floor.py), a square plinth under each of the 12 pillars with finer
  paving and contact shade, a moulded base course where wall meets floor, columns raised 0.32 m. 15b: per-slab variation, thin warm joints, neutralised colour
  (B/R 1.23 to 1.07). 15c: slabs cut whole from NEW generated stone (`hall-floor3/`: flags-A-warm, flags-B-basalt, setts-C-small, 6 credits), brighter (TEMPLE_LEVEL 0.25);
  clasps recoloured to worn pale gold with the knotwork's hue (34 to 40). Weak: still cooler and flatter than F1 (right side teal under the blue tablet's light), setts barely
  show, rings read weakly; TEMPLE_ENV is dead code (three ignores it when the scene has an environment map). Download 3.05 MB desktop, 0.66 MB lite.
- Run 17 (entrance): the gate camera was OUTSIDE the rotunda looking through a bay (wall drawn BackSide): answer to the owner's question 'one room or two': one rotunda, now a
  real stone porch (ashlar walls, vault, flagstone floor, 4 steps) and a thick arched portal (three rings, gold line) cut through bay 3, two E2 columns at 0.46 scale; gate camera
  moved to (0, 3.4, 32.5) looking at (0, 3.1, 0): the dolly is 17.4 m instead of 13.4 m (about 33 percent faster), the break still lands at 2.8 s. Reviewer: accepted. Weak vs G1:
  arch rings flat/dark, opening sides near black, porch floor a flat wash, steps barely show. The OWNER THEN ASKED FOR ENCHANTED STONE DOORS in the portal (a carved double door with an
  enchanted circle in the middle: the button pushes, runes light and move, the doors open on the core exploding); references made in `hall-ref4/` (D1 closed with a pentagram disc,
  D2 big sigil, D3 opening), waiting for his pick; he also called the reveal's light 'a flat tint' and the entrance texture 'rather bad'.
- The 2 s 'cold-load stall' seen in some runs was Vite's hot reload during measurements (42 cold runs never showed it): not a real-visitor problem. Smaller finds to harden:
  the foil kit's shader takes 2.7 to 4.1 s to compile on a cold profile (a forced loop unroll, warning X3550), and Space pressed within 0.5 s of the gate gives 90 to 250 ms frames.
- Run 16 follow-up: light and growth clips regenerated with stronger motion (12.5 credits); fire's breath repeats in step with the other clips (stagger option).
- Run 18 (streams like reference 4): the owner was right that Run 16 only animated the thin ring-hugging ribbons and that the old particles buried them. The five streams were EXTRACTED from
  reference 4 onto black (`streams-v2/`, 10 credits) and animated (Kling frames mode, 31.25 credits); five camera-facing quads grow out of the gems at 6.6 to 7.8 s after the key press and
  run to the screen edges; the old ribbons are deleted, the painted disc pieces cut to 4 percent of births and 45 percent of size once the streams are out; hover swell; stills fallback.
  +0.17 MB download, +0.2 ms/frame, one more program (68). Reviewer (fea9205 removed ~55 per-frame allocations in Sweep.place): clearly closer to reference 4; weak: the streams read as flat
  pictures and do not come toward the camera, light barely moves (0.25/255 per frame) and shadow only faintly, the light stream starts about 80 px from its gem, green and shadow are thinner than
  the reference, clips look soft at 1920+, portrait gets stubs, the depth blur also softens the streams on the far wall. Depth-of-field also explains the blurry outer tablets (uRange 6 to 13 m
  in aimFinish, world.ts): the owner's idea is a rack focus on hover.
- Credits left 59.69.

### 2026-12-14, Runs 13 and 14: tablet visibility and tuning, sculpted clasps (draft commits 15039bf, 462ee91; 75148a8, 8ed1d33)

- Run 13 (Fable builder, Sonnet reviewer): the five tablet bays now form an apse (inner pair 25.9 degrees, outer pair 50.3 from the middle bay, the
  other seven 32.4 each; wings keep twelve even bays), so R, G, U, B show between the pillars (medallion 70 to 100 percent clear at 1440 and 1920; before
  4 to 40 percent for the outer two). W stays behind the mark (3 to 9 percent): reviewer recommends accepting it as the unseen keystone or giving W's hover
  an effect on the arch crown. Tablet shader retuned for the new circuit: runes from both ends inward, up the central channel, round the ring, over the
  arch and down the sides, then the motif; dormant darkening removed; hover burn is a thin wire; reviewer fixed the flare using the full mask (neon tube on
  green) in 462ee91. Weak: U reads periwinkle, G borders on neon, piers between tablets slim (0.5 m) and only line up from the hall axis, upright phone shows
  no side tablets.
- Run 14 (Fable builder, Sonnet reviewer): the twelve flat plates became one sculpted clasp (instanced, 5.8k triangles each, 70k in all; built from
  `edh-lab-art/hall-clasp/clasp-top.png` by `visual-runs/run14/build-clasp.py`: bevelled plate, knotwork normal map, AO/roughness/metalness map, garnet
  boss, bar bent to the lip). Reviewer added a hue lock so blue hover light does not turn them olive (8ed1d33). OWNER'S VERDICT after seeing it live:
  much too big, no shading, bright yellow for no reason: fix round 14b ordered (about half the size, match the pillar ropes' luminance and hue within
  15 percent, no self-glow). The Fable limit hit during this round (resets 6am Europe/Warsaw): later builders run on Sonnet.
- Queued and agreed: floor F1 (concentric flagstone courses, border band, plinths under every pillar; reference `hall-ref3/floor-F1-rings.png`, tile
  `hall-floor2/flags.png`), the portal entrance (`hall-ref3/gate-G1-portal.png`: vestibule, thick arched portal, steps, flagstones continuing into the hall;
  entrance pillars must use the same E2 pillar as the hall) replacing the placeholder arches and floor seen before the click.
- Credits left 141.69.

### 2026-12-14, Runs 12 and tablet redesign: E2 pillars, glow-designed tablets (draft commits 2112405, 99935d8)

- Owner's notes: the old pillar base and top were empty, the gold rings flat; pillars should take the place of the chosen reference's pillars, with
  less going on. He picked E2 (hybrid of the architectural pillar's carved-out parts, base and top with the calm knotwork pillar). Textures made
  with Higgsfield (6 credits): `edh-lab-art/hall-pillar-tex/` shaft, frieze, baseband.
- Built (Fable builder, Sonnet reviewer, nothing to fix): stepped base with rune drum and collar; fluted shaft with two knotwork panels and a
  rune band; flaring capital with frieze, four volutes and two-step abacus; six rope mouldings per pillar as real relief with their own normal
  map on the aged gold; glow through uniforms (mark energy, hover tint, break); instanced (2 draws per chamber); lite uses half-size and no normals.
  Triangles 49k to 88k in the hall, programs 63 to 65 at the gate and none later, +0.1 s load warm (+0.4 to 0.6 cold). The wings got the same pillars.
- Reviewer: closest to E2 in structure; at rest the pillars are dimmer and less carved-looking than E2 or hall-3 (fits "stay dim", the owner may call it
  too quiet); the sheet runs slightly blue; break flare on the pillars faint; Pod/Lab props and deck boxes still use the old pillar picture.
  Frame times: pillars add nothing beyond noise (machine was loaded: 66 percent CPU, median 7 ms, key press 53 to 73 ms for old and new alike).
- Tablets redesigned for the glow engine (owner: the glow felt forced on designs that were not made for it): Higgsfield made, per element, a
  dormant version with thin dark inlaid channels forming one connected circuit (rune band, central vertical channel, arch, rings, motif) and a lit
  twin; for W U B R a second lit pass also lights the motif (sun rays, wave lines, moon corona, flame). Masks are lit minus dormant. All five are
  swapped into the hall as pictures only (no code change). The shader's climb order and the 30 percent dormant darkening were tuned for the old masks:
  expect a tuning round. Sources: `edh-lab-art/hall-tablets/v4/`. Credits left 153.69.
- Pictures: `edh-lab-art/visual-runs/run12/` (JPEG).
- Owner decides: pillar brightness and warmth (`COL_GLOW`, `ROPE_GLOW`), flutes as real geometry, whether props take the new sheet; tablet tuning.

### 2026-12-14, Run 11: the ritual floor (draft commits up to 1ec3d55)

- Owner's idea: the circle and rune lines should sit in physical slots, as if the hall was built for the ritual. References made with Higgsfield
  (`edh-lab-art/hall-ref2/`: floor-A basin, D2, D3; the merged floor-C was wrong and rejected; owner's notes: carved-out pit with a
  lifted centre slab, circle built as before with the rune ring OUTERMOST, plain SHALLOW channels for the moving runes, symbols on the slab's
  side, outside lip and gold clasps where the lines meet the circle, slab runes move counterclockwise).
- Built (Fable builder, Sonnet reviewer, nothing to fix): real geometry in `hall.ts` (`floorWithCircle`, `PIT`, `LIP`) and `room.ts`
  (`addFloorRunes(drop)`): tread at -0.20 m carrying the rune ring, pit floor at -0.46 m with the thin rings and pentagram, a round slab
  (radius 1.7 m) carrying the circle's centre, 12 channels (6 cm deep) at the old angles with the gold rails and travelling runes lowered into
  them, an 11 cm lip with a gold line, twelve fixed-gold two-tier clasps, and a band of Elder Futhark words with geometric signs on the slab's side,
  locked to the rune ring's angle (reviewer verified: both counterclockwise, same angle). Circle 6 percent larger. Wings unchanged.
- Numbers: draw cost +0.14 ms desktop, +0.03 ms lite; floor build 140 ms at start-up (67 ms lite); 63 programs at the gate, none later.
  Reviewer found the floor adds nothing beyond noise to entry frames; the machine was loaded (key press 50 to 57 ms either way).
- Pictures: `edh-lab-art/visual-runs/run11/` (JPEG).
- Still weak: low camera crops the pit's front half at 1440 and the steps are a few pixels tall; slab nearly flush rather than standing as in D3;
  clasps read as dull khaki plates, their knot is unreadable at distance; hall dimmer than D3; the lip carries a carved braid (owner may or may
  not want that); at about 1.09 s of the entry the lower-right gem skims the lip for 1 to 2 frames.
- Owner decides: slab size and height, clasp shape and glow (`CLASP_GLOW`), whether the gold rails stay, a camera nudge to show more of the pit.

### 2026-12-14, Run 10: tablet glow rework (draft commit ddcfddf)

- Owner feedback on Run 9: light-up too slow; glow washed out the stone shading and gold; blue and white lost their colour. Glow maps were
  regenerated: Higgsfield made a "lit" version of each tablet (16 credits in all with the references), the difference to the dormant
  tablet is the new mask (thin channels only: ring and medallion line-work, arch line, border lines, every rune of the rune band).
  Sources: `edh-lab-art/hall-tablets/lit/`.
- Built (Fable builder, Sonnet reviewer, nothing to fix): the shader lights only the mask plus a few texels of spill; relief and gold
  are identical outside the lines (reviewer diffed paused frames); dormant channels read as a 30 percent darker inlay; hover to full
  burn about 0.4 s, drain about 0.5 s; each tablet has its own saturated line colour, brightness capped so blue stays blue; the break
  shows colour by 0.1 s. Rest glow raised 0.34 to 0.5. Desktop loads full-size masks (R8, +0.63 MB), lite the half-size ones.
- Numbers: entry median 4.2 ms, key press 38 to 44 ms, hover worst 5 to 8 ms, break worst 6 to 7 ms. First hover after entry has one
  17 to 28 ms frame that also occurs on the old code (cold GPU, not the textures).
- Still weak: W and R tablets barely visible at 1440 (W behind the mark everywhere), tablets only about 200 px wide so lines are 1 to
  2 px; B's long straight border line is the most neon part; break flare thinner than before; hall light still tints the stone on hover.
- Owner decides: tablet visibility (camera, wider bays, pillars), TABLET_LIT and TAB_SPILL strengths.
- Art repo note: `visual-runs/run10` is 336 MB of PNG; later runs save JPEG.

### 2026-12-14, Run 9: tablets glow like the floor circle (draft commits 4a62a0a, 727ef8f)

- Owner feedback on Run 8: tablets must line up with the gems, glow only in specific places like the floor circle and runes (not a flat
  tint), burn when their gem is hovered, and flare at the core break. Order is now R G W U B left to right (bays 7 to 11); a reviewer
  projected all 120 assignments at 1440 and 1920 and confirmed it beats sorting by x (G R W B U).
- Glow: one shared shader program (`tabletGlow` in room.ts, uniforms only): the carved lines, runes, ring and medallion shine; runes light
  in turn, pulses climb the border and arch into the medallion, the hovered tablet burns in its gem's colour (climbs about 1 s, others dim),
  the break tears white-gold along the lines and cools through the gem colours in about 2 s. Lite drops the noise and the hot head.
- Reviewer fixed three shader defects (pow of a negative base, an infinite reach, a hard step seam across the arch).
- Numbers: entry median 4.2 ms, key-press frame 40.6 to 41.2 ms, hover worst 8 ms, break worst 5.7 ms; svelte-check 0, build, Biome clean.
- Pictures: `edh-lab-art/visual-runs/run9/`.
- Still weak: at 1440 only G and U tablets show properly (R and B slivers, W behind the mark), so hovering those gems shows little; U and W
  glow near-white when hot; first 0.4 s of the break is near white.
- Owner decides: tablet visibility at 1440 (camera, wider bays or fewer pillars in front); keep more colour on hot U and W; strengths
  (`TABLET_REST` 0.34, `TABLET_LIT` 1.7, `TABLET_FLARE` 3).
- Waiting for the owner's pick of floor (A basin or B dais) and pillars (A refined or B architectural) from `edh-lab-art/hall-ref2/`.

### 2026-12-14, Run 8: carved tablets, wall and floor in the hall (draft commit 1e29179; Higgsfield credits back)

- Art made with Higgsfield (Nano Banana Pro, 259.69 to 221.69 credits): five carved tablets (W sun, U moon and wave, B eclipse, R flame, G tree
  of life), one shared construction (frame, gold arch band, plant border, medallion, lower motif, rune band), a plain ashlar wall and plain
  flagstone floor. Owner-led rounds: animals are not part of the template (only herons and stags stayed), the black disc must read as carved
  stone, rune bands differ per tablet. Glow maps were made for free from the tablets by a gold-hue mask (pixel-aligned). Sources, prompts and
  rejected versions: `edh-lab-art/hall-tablets/` (PROMPTS.md).
- Built (Fable builder, Sonnet reviewer, nothing to fix): tablets only in the five bays facing the viewer (owner chose this over repeating
  them), W U B R G left to right, set into the niche with normal maps; inlay breathes with the mark, the hovered gem lights its own tablet
  in its colour, flare at the core break; new wall on the hall (and so the wings); new floor with the circle's gold untouched. Lite: half-size
  pictures, no normal maps. No new lights, everything uploaded before the gate.
- Numbers: entry median 4.2 ms, key-press frame 41 to 48 ms (as before), load to gate +0.1 to 0.2 s (texture upload), new webp 3.2 MB desktop,
  0.8 MB lite. svelte-check 0, build, Biome clean, no console errors.
- Pictures: `edh-lab-art/visual-runs/run8/` (before-* and after-*).
- Still weak: at 1440 only the U and R tablets show fully (W and G are slivers at the frame edge, B hides behind the mark; all five only at 1920,
  partly behind the near pillars; none on an upright phone); tablets at rest are quiet bronze; core-break flare is mild; floor joints are
  quiet on desktop but compete a little with the pentagram on an upright phone; a bright rune course peeks out beside the left pillar.
- Owner decides: tablet rest and hover strength (`TABLET_REST` 0.13, `TABLET_LIT` 0.68), floor joints (`FLOOR_BUMP`), whether the tablets
  should be more visible (wider bays, fewer pillars in front, or a camera nudge), full-size versus half-size pictures on desktop.

### 2026-12-12, Decks: fixes to the deck view, then category icons (draft commits 8cb3fcc, bf74804, a4a14e8)

- Fix round (the weak points of the "Decks open" entry): hover label with name, type and cost over a table card (desktop only);
  scroll cues (head and foot fades, last row clears the fade; guide strip fades at 390); guide names tap within 10 px; deck title clamps
  to two lines; the guide only names cards that fit a turn window, no card in more than two sections, "finisher" only from type, mana
  value and text, one consistent creature count ("14 creature cards (9 in the Creatures group)"); categoriser fixes (Aetherflux
  Reservoir, Ephemerate, Conjurer's Closet no longer Removal; reviewer also fixed Smothering Tithe being filed as draw, which put wrong
  advice in 5 of 15 guides). 17 guide tests (8 new fail on the old code).
- Owner's idea: rune letters on the categories replaced by rune-style icons. Nine icons on one stroke grid (24 x 32, one width, square
  ends, single tint), one source (categoryicons.ts), drawn on the 3D medallions, the panel's category buttons, the Breakdown legend and
  role rows: crown (commander), horned head (creatures), sprout (ramp), eye (card advantage), dagger (removal), burst (board wipes),
  key (tutors and combo), cog (utility), peaks (lands). Hall runes untouched (strokeRune shares a path tracer with the new
  strokeIcon; verified identical).
- Numbers: svelte-check 0 errors, build passes, Biome clean, tests pass, axe clean; entry median 4.2 ms and key-press frame as before;
  open table about 2 ms.
- Pictures: `edh-lab-art/visual-runs/deck-icons/`.
- Still weak: board wipes reads as "burst" more than "wipe"; burst and cog are close at 14 to 16 px; creatures reads as a goat or fox;
  medallions on the table are only about 26 px so the icons are small there; the Lands row in the Breakdown roles has no icon; remaining
  categoriser misfiles (The One Ring, Red Elemental Blast, Sheoldred) and a few overstated guide phrases ("instant removal" for
  counterspells); curve columns 38 px at 844x390.
- Owner decides: board wipes icon (blast or flame); card advantage eye or open book; utility cog or hammer; icons or colour swatches
  in the curve legend; the dark disc and gold ring behind the icons in the panel buttons; larger medallions on the table.

### 2026-12-12, Decks open: the box opens, the deck is shown by category, with breakdown, guide and stats (draft commits 12870d1 to 0cf2f52)

- Asked by the owner: boxes that open, and a way to present the deck content: cards with categories, a breakdown, access to the
  guide and tips and tricks, and stats if the deck has been simulated in the Lab. Before this, "Open deck" only played a click.
- The box: "Open deck", Enter or a click on the picked box lifts the lid on its hinges, light comes up in the mouth, the card stack
  rises and the cards leave it onto a deck table (about 1.3 s; closing about 1 s; reversible at any moment). Esc, Close, the Hall
  button and browser Back close the deck first. Simulate (closed panel) now goes to the Lab.
- The table: Categories layout (commander large and glowing beside the open box; eight category fans on shelves, each with its own
  rune, tint and count; basics collapsed into one pile "x 20") and a Curve layout (columns by mana value with category tabs).
  Hover lifts a fan, a click holds a card in the existing focus view; labels fall back to short names so they never overlap.
- The panel (Cards, Breakdown, Guide, Stats): Breakdown = stacked mana curve, type bar, colour symbols vs sources, role meters
  against sample targets, average mana value, sample price; hover or click a bar or role highlights those cards in 3D. Guide = a
  sample guide generated from the deck list (plan, opening hand with exact land odds, key turns, tips and tricks, watch out for,
  ten card notes; card names are chips that light or hold the card; a check enforces that every name is in the deck). Stats = the
  Lab's results for a simulated deck (kill-turn chart, win rates, mulligans) or an honest empty state with "Simulate in the Lab".
  Real tabs (arrows, Home, End; [ and ] step tabs because the digits change sections).
- Sample data: deckdata.ts builds a deterministic 100-card deck per commander from the 560 sample cards with keyword rules for the
  categories (real roles come from Scryfall otags later); Syr Konrad carries the Lab's own numbers (median 7, 64% by turn 8), the
  third deck slower sample results, the others are "not simulated". Guide text is rule-written from the deck (the product's guide
  would be written by Claude from the deck and its simulations).
- Builders Fable (A and B), reviewers Sonnet; review fixes: Hall button with a held card, arrow keys during closing, wrong
  commander-tax wording in the guide, a 1-drop commander told "turns 3 to 4", Alt+Left swallowed by the tab keys, colour-source wording.
- Numbers: svelte-check 0 errors, build passes, Biome clean, axe clean on every tab; entry median 4.2 ms and key-press frame as
  before; open table about 2 ms uncapped; first open worst frame about 45 ms; Decks arrival about 30 ms worse (160 to 170 ms, under the gem).
- Pictures: `edh-lab-art/visual-runs/deck-open/`.
- Still weak: card names at rest are small (about 95 px cards at 1440, art and frame only; reading needs the focused card); on upright
  phones the reading tabs use a taller sheet that covers the lower table and highlighted cards can sit under it; touch targets of
  guide chips and curve columns are under 44 px; the guide copy is generic and repeats Sol Ring and Signet; "20 creatures" (by type)
  next to "Creatures 16" (by category) may confuse; a long deck title takes four lines on desktop; the last row of a tab sits half
  faded under the footer fade with no clear scroll cue; sample heuristics misfile some cards (Aetherflux Reservoir is "Removal").
- Owner decides: commander and open box standing beside the panel instead of centred; whether the other boxes should vanish while a
  deck is open; the runes per category; portrait: tabs at the foot with a taller reading sheet or one height; role targets and the
  three status colours; [ and ] as tab keys; whether reopening a deck should remember its tab; whether "Win rate when going first"
  is the right reading of the sim result.

### 2026-12-12, Decks: plain nameplate; the vault-picture redo was rejected

- The owner asked for a normal nameplate (players name their decks) and for the boxes to be closer to the Higgsfield vault
  picture (C6-2). A rebuild from that picture (projected, de-lit face, gilt relief, art cameo in a bezel, plain plate; then a
  warmer second round) was made and looked at; **the owner did not like it** and chose to keep the stone boxes. Both commits
  (96f53df, 16231f5) are in history and reverted (8408fd3, 7dd3825); the work is recoverable from them (the face maps were
  made by a script that was only in a scratchpad and is gone).
- Kept: the stone boxes, with the plate now in plain letters (Fraunces, Georgia fallback; shrink, wrap to two lines, ellipsis;
  clip to the frame; same string as the panel title, via `deckTitle()`). Tested with empty, very long, CJK, Cyrillic, RTL, emoji
  and stacked-accent names. Reviewed by Sonnet (one latent clip fix).
- Pictures: `edh-lab-art/visual-runs/deckbox-plate/` (and `vault-redo-rejected/`).
- Still weak: side boxes' plates are tiny and dim at 1440.

### 2026-12-11, Decks: real deck boxes (draft commits ac9497a, 086f3b3)

- The plan (higgsfield-brief A6, immersive-3d.md) called for deck boxes; the Decks section had shown a card on a brass slab.
  Now each deck is a box (new deckbox.ts): fluted pillar stone body, a lid with a seam and one of the pillar's rune bands, the
  commander's art in an arched gold window, the deck's name as Elder Futhark on a plaque, a gold clasp with a cut gem in the
  deck's colour, gold corners and foot. Selected box centred, lit, turned about 11 degrees; the others fall into shade. Phones
  get fewer segments, no hinges or glint. Commander and Collection unchanged.
- Builder Fable, reviewer Sonnet (found and fixed: long deck names cut mid-word in the plaque). Frames in Decks 1.21 to 1.32 ms
  uncapped; entry unchanged (median 4.2 ms, one frame about 41 ms); first Decks visit about 90 to 100 ms worst frame, as before.
- Pictures: `edh-lab-art/visual-runs/deckbox/` (`before/`, `after/`).
- Still weak: boxes share one silhouette and gold (only art, gem, plaque and one of three lid bands differ); the selection glow is
  a flat rectangle; side boxes are very dark; the card sheen reads as a grey haze over small dark art; the gold is brighter than
  the hall's and the brass map streaks like wood grain; hover is dead over a box's roof and foot; the seventh box hides under the
  panel at 1920; a colourless deck has no gem.
- Owner decides: whether this is good enough or a Blender model (bevels, real hasp and hinges, sculpted lid) is worth it; whether
  boxes should rest square on instead of turned 11 degrees; per-deck gems (all colours) versus one element gem.

### 2026-12-11, Run 7: review and tidy (draft commits b38bf81 to c8409b8)

- A reviewer read chaos, room, shell, world, hall, sound, the page's touch code and (lightly) the later files; a builder
  fixed what held; a second reviewer checked the diffs, ran svelte-check (0 errors), build and Biome, and looked at the
  pictures. Verdict: nothing looks or sounds different.
- Fixed: section keys no longer act on the section being left (a stale panel or a held card could stay behind); sound
  (context and hall loop) stops when the page is left; leaving during loading no longer starts a render loop;
  hall bolts rewrite their buffer in place (3695 GL buffers in 3 s, now 0); the camera takes the new framing after a
  rotation during a flight; hidden Commander cards can no longer be hovered or clicked; `dispose()` now frees the
  glow composer, wordmark target, scene resources and line materials and releases the GL context; a failed card image
  no longer throws; Collection column count read once per layout; a hovered-gem reset on travel (guard only: Chrome
  did not show the bug); browser Back during a flight keeps the section's history entry (the builder thought this was
  not a bug; the second reviewer and a live test showed it was, fixed with `World.flying`).
- Removed: ember dots, `makeParticles` (all modes), `Textures.circle` (a blurred 2048 px canvas drawn at load),
  `Textures.gold` and `gold.jpg` (642 KB), `Gyro.sockets`, `TYPE_NAMES`, `CardSwarm.loaded`, the unused `TABS`,
  `Callout.color`, `Hud.wordmark`. Left on purpose: the storm vortex, the `__hud`/`__world` hooks, and every
  synthesised fallback sound (all still have a caller; they play only if an mp3 fails to load).
- Biome: the draft's files in `lib/world` and `routes/world` now pass `biome check` with nothing reported. The two sample
  json files in `static/proto` stay minified (formatting grew `cards.json` by 43 KB), so `pnpm check` still lists them.
- Entry frames before and after: median 4.2 ms, one 39 to 46 ms frame at the key press, nothing else over 25 ms, no console errors.
- Pictures (hall, sections, 390 views, hover, open card): `edh-lab-art/visual-runs/run7/` (`before-*`, `after-*`).
- Still weak: nothing new. The draft's CRLF/LF state may make `biome check` list other files; not touched.
- Owner decides: nothing from this run.
- Everything in the brief's Runs 1 to 7 is now done. What is left is the owner's list ("Only the owner can do these").

### 2026-12-11, Run 1b: kit foil back, real card back (owner's request)

- The holospot Prism foil is on the focused foil card's front, loaded and built after the gate (ready about 4 s later;
  an earlier click shows our own foil). Gate time unchanged, click frames about 25 ms at worst. Touch keeps our foil.
- The real Magic card back (Scryfall CDN, not committed) replaces ours; ours only if it fails to load within 2 s.
- Owner's choice (2026-12-11): the original Run 1 foil look, not the stronger art foil the reviewer asked for. Do not
  raise it again. Pictures: `edh-lab-art/visual-runs/run1b/five-tilts-original.png`.
- Still weak: a 159 KB (gzipped) chunk is precached even on phones, which never use it.
- Before the site is public: the card back carries Wizards' logo; check the Fan Content Policy.

### 2026-12-11, handoff: Runs 1 to 6 done, only Run 7 left

The orchestrating session stopped here because its context was large. To continue, start a new session and tell it to
carry out Run 7 from this brief. Draft and art repos are committed and pushed. The dev server may need starting.

### 2026-12-11, Run 6: interface

- Interface rebuilt (+page.svelte): sentence-case type, one gold loading line, quiet hall numbers, one Collection bar
  with a Filters sheet and empty state, panels that keep the card clear, a compass in place of the minimap, an About
  popover (keys, elevenlabs.io and Scryfall credits, fan-content line), browser Back, keyboard focus and labels, 44 px
  touch targets, reduced motion for the interface. The four dead nav styles are gone.
- svelte-check 0 errors, build passes, axe clean; first card click 66 to about 20 ms; entry re-measured three times:
  median 4.2 ms, only the key-press frame over 40 ms (43 to 51 ms).
- Pictures: `edh-lab-art/visual-runs/run6/`.
- Still weak: "sample" placeholder values in the Commanders and Decks panels; the gate buttons look like a standard web
  app; compass spheres do not match the faceted gems; no real phone or screen reader test; Lighthouse not run.
- Owner may decide: gate line "Your Commander collection, as a place."; the fan-content wording in About; compass
  position (bottom-left); filters closed by default on desktop.

### 2026-12-11, Run 5: whole-picture polish

- Depth of field softens the far hall (off on touch); a subtle grade; the break flash no longer clips (peak mean
  brightness 185 to 107) and its ring is soft; travel now passes through a faceted gem in the section's colour
  (0.55 s on screen, fully covered 0.12 s, total about as before); arrival no longer crowds the near pillars.
  New file post.ts.
- Frames and entry unchanged.
- Pictures: `edh-lab-art/visual-runs/run5/` (`after-gems.png`, travel and break sequences).
- Still weak: the first Collection visit still freezes about 0.3 s, now under the gem; blur and grade are hard to see
  except side by side; phone cost unmeasured.
- Owner to judge in motion: the gem passage and the softer break.

### 2026-12-11, Run 4: Pod and Lab

- Pod: a table drum of the pillars' carved stone, a carved pedestal with a card stack and gem per deck, and six painted
  element streams for the matchups (from the favoured deck, wider the more one-sided). The panel lists all six.
- Lab: one carved column per kill turn on a stone dais, a gold band every 5% of games, turn and percent labels, a gem
  on the median turn. The sample distribution was adjusted to agree with "median 7, 64% by turn 8".
- Narrow landscape windows and phones on their side keep the scene clear of the panel.
- New file props.ts. Frames: both about 1.4 ms on the desktop; entry unchanged.
- Pictures: `edh-lab-art/visual-runs/run4/`.
- Still weak: at 768 upright the panel covers the feet of the front pedestals; thin streams (48%, 55%) are wisps and
  direction is hard to read in stills; the Lab is darker than the old glowing bars; the Pod's first visit hitches
  about 190 ms.
- Owner may decide: the deck elements (chosen for contrast: Korvold green, Krenko fire); whether the Lab should be
  brighter.

### 2026-12-11, Run 3: the sections get the hall's atmosphere

- Each section now stands in a wing of the hall (room.ts: shared `Chamber`, hall `Room`, section `Wing`): stone,
  arches, floor rune lines, dust, sparkles, a turning circle. Each floor and haze leans to its gem's colour (umber,
  blue, violet, maroon, green). Old ember dots and the Collection and Lab dot streams are gone. Hall unchanged.
- Frames, uncapped on the desktop: sections cost about 0.3 to 0.8 ms more (Pod highest, about 3 ms); gate and entry
  unchanged.
- Pictures: `edh-lab-art/visual-runs/run3/`.
- Still weak: wing stone is flat under ambient light; on arrival two near pillars briefly crowd the frame (Run 5);
  below about 900 px with a mouse the panel covers the selected card (Run 6).
- Owner may decide: whether the per-section tint is right.

### 2026-12-11, Run 2b: Collection vortex (your call)

- Today's vortex stays the default. A second layout is behind `?vortex=storm`; open both and compare in motion:
  http://localhost:5199/world/?auto=1&station=1 and http://localhost:5199/world/?auto=1&station=1&vortex=storm
- Storm: arms per colour with dark lanes, cards upright and facing you, the gyroscope visible through the middle,
  far side darkened, a tidy row for ten cards or fewer. Much easier to read on the desktop. Why it is not the default:
  the outer flanks (and the whole thing on a phone or upright tablet) look like regular combs, it has less energy
  than today's, and cards are harder to catch under the pointer (24 of about 38 probed).
- Frames, uncapped: 1.4 ms against 1.05 ms today (touch 1.2 against 1.0).
- Pictures: `edh-lab-art/visual-runs/run2b/` (`before-*` today, `after-*` storm).
- Owner decides: storm or today's (the other one then gets removed); whether phones should show fewer cards.

### 2026-12-11, Run 2: cards

- Changed (cards.ts, stations.ts, world.ts): cards are thin rounded solids with a lit paper edge and our own back
  (gold frame, runes, five stones); a highlight sweeps with tilt; foil follows the art's brightness and holds back
  over rules text (Three Visits reads again); face-on cards keep their image colours and no longer bloom; soft
  shadows; sharper images on hover and focus; touch devices get a gentle sway and simpler corners and shadows.
- Fixed on the way: a filter change no longer whites the screen out orange; Wall and Curve no longer hide a light
  (that rebuilt materials); first-card stutter down from about 93 ms to one 63 ms frame (the panel's first paint,
  for Run 6).
- Frames, uncapped on the desktop: vortex 1.0 to 1.1 ms, wall 1.3 to 1.4 ms; entry unchanged.
- Pictures: `edh-lab-art/visual-runs/run2/`.
- Still weak: shadows barely show against black; the highlight is faint on white cards; foil is subtler than before;
  Curve piles read as dark blocks; phone frame rate unmeasured.
- Owner may decide: keep our card back or use the real Magic back; whether the card thickness (exaggerated) is right.

### 2026-12-11, Run 1: holospot foil kit tried and removed

- Verdict: the kit looked clearly better in stills (a real rainbow band that moves with tilt, richer art, readable
  text; duller at steep tilts) and cost under 1 ms a frame, but it failed start-up health. The first foil click froze
  for 2.9 s (2.3 s on low); drawing it once at load fixed that but moved the gate from 4.1 s to 10.9 s. It also
  needed its shader string-patched to show card art, and added 1.33 MB (380 KB gzipped). Nothing of it remains.
- Pictures: `edh-lab-art/visual-runs/run1/` (`before-*` today's shader, `after-*` the removed kit,
  `after-tilt-strip-comparison.png` both at five tilts).
- Fixed on the way: only cards near the middle of Collection could be hovered or clicked (bounding sphere, cards.ts).
- Still weak: today's foil washes card text out (Three Visits is partly unreadable). Goes to Run 2.
- Owner may decide: if a load about 7 s longer is acceptable for that foil, the kit can come back.
