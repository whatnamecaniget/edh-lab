# Immersive 3D lab: handoff (2026-12-10)

NEXT (2026-12-11): the visual and UI runs are briefed in `docs/immersive-visual-runs.md`; an orchestrating session
starts from that file. This file is the history and the owner's decisions.

Start here in a new session. Plan and art direction: docs/immersive-3d.md. Higgsfield brief: docs/higgsfield-brief.md.

## Phone layout (done 2026-12-10, session 6; not yet seen by the owner)

On `t/T-158-proto`. Checked in Chrome at 390x844, 768x1024, 844x390 (phone on its side) and 1440x900 (unchanged):
no element off the screen, no console errors. Pictures: `edh-lab-art/blender/phone-layout/`.

- Hall: below 900 px wide and upright, the names sit under their orbs (the top one stays beside its orb), no leader
  lines. A phone on its side keeps the side labels. Hint says "Tap an orb" on touch screens. Nav-style switcher
  removed (`?nav=` still picks a style).
- Touch (`+page.svelte` down/move/up, `World.tap`, `World.step`): tap an orb, label or card; drag up or down to
  move the wall or spin the vortex; swipe sideways for the next commander or deck. Touch has no hover and no parallax.
- Sections: top bar shortened; filter chips sit behind a "Filters" button; the wall has 5 columns and the curve
  stands further back when upright; the panel is a sheet along the bottom and the scene is drawn higher while it is
  open (`World.applyLift`). "Upright" is one test, `World.upright`: under 900 px wide and taller than wide.
- Cost: touch devices load `gyroscope-lite.glb` (67k triangles instead of 270k, same textures and node names; made
  by `edh-lab-art/blender/gyro_lite.py` from the shipped .glb, run headless). On those devices the picture also steps
  down by itself when it stays under 26 frames a second (`QUALITY` in world.ts: pixel ratio 1.75, then 1.25, then 1
  with less anti-aliasing). Desktop never steps down.
- NOT done: frame rate on a real phone. Nothing here could measure it. Open `/world/?fps=1` on the phone: the top-left
  line shows frames a second, the quality step and the drawn size. `?q=0|1|2` holds one step, `?gyro=full|lite`
  picks the model. Step 2 looks coarse on a sharp phone screen; if phones land there, the next thing to cut is the
  second scene render for the glow.
- The draft still fails `pnpm check` on formatting (it did before this work); type check, tests and build pass.

## Wordmark export handoff (START HERE for the next session; written 2026-12-10 end of session 4)

State: the 3D wordmark is in the draft hall on `t/T-158-proto`, with the owner's first round of feedback built in
(session 5). Next step: the owner's review of the plate lighting, ring motion and floor circle. Do not re-tune the look
without asking.

Where it is:

- Scene: edh-lab-art/blender/wordmark2.blend, scene "wm2". Since 2026-12-10 D:/Claude/edh-lab-art is its own git repo,
  pushed to the PRIVATE GitHub repo edh-lab-art (same account as edh-lab): commit and push there after Blender work.
  Not tracked there: *.blend1, c42.npy, *.pkl. A copy of the scripts only is also in ops/wordmark-build/ in this repo.
- Approved look: blender/wordmark2-full-v12-compare.png (C4-2 top, ours bottom), wordmark2-full-v12.png,
  wordmark2-full-v12-34.png.
- Rebuild from scratch, in Blender, in this order (about 40 s): exec wordmark/build_wm2.py, build_atom.py, scene_wm2.py,
  paint_pass.py. The materials are rebuilt by the first three, so paint_pass.py must always run last.
  Inputs they read: layers_<letter>.json (contours_letter.py <letter>), slab_all.json (slab_all.py), plate_all.json
  (plate_all.py), tex/plate_shade.png, tex/runes_*.png (rune_strips.py), C/C4-2.png. System Python for the .py
  generators: C:/Users/kamil/AppData/Local/Python/bin/python3.exe.
- Compare helpers (system Python): wordmark/sbs_full.py <render> <out>, cmp_zoom.py <render> x0,y0,x1,y1 <zoom> <out>,
  stats_vs_c42.py <render>.
- Objects: L2_P..L2_D (letters), d2_slab, d2_plate, d2_halo_slab (glow mesh), atom_hoop, atom_orbit_0..2,
  atom_finial_0..3, wm2_core, wm2_coreglow, wm2_corehalo; cameras wm2_cam (registered to C4-2), wm2_cam34, wm2_camside.
- How the look is made: real geometry + C4-2 projected through wm2_cam into UV map "paint" on letters, slab and plate,
  mixed in as EMISSION on viewer-facing faces (factors in paint_pass.py). The gyro is not painted.
- Render limits: Cycles on CPU, a full frame takes about 2 min; an MCP call times out near 3 min, so start the render
  and poll for the output file (keep samples at 110 or below per call).

Export (done 2026-12-10):

- Run: from `blender/wordmark`, `blender -b ../wordmark2.blend --python export_web.py` (headless, about 3 min on the RTX 5070
  with OptiX, never saves the .blend), then system Python `to_webp.py D:/Claude/edh-lab-proto/apps/web/static/proto`.
- Output: `wordmark.glb` (Draco, about 146k tris), `wordmark.json`, `wm-*.webp`; about 3 MB in all. Textures are 2048
  atlases for letters and stone, baked as seen from wm2_cam (Combined + tangent normal), 1024 for the gyro.
- In the draft: `lib/world/wordmark.ts` (class Wordmark). It renders in its own pass over the finished frame, so the
  hall's tone mapping, bloom, vignette and fog leave the approved colours alone; it therefore always draws on top.
- Plate light (owner, 2026-12-10): on entry the carved EDH paths and the side runes light up together, then die down;
  side runes go dark (colour: amber, not gold), and small runes stay glowing and flickering inside the dark EDH path. No magic circle on the plate.
  Masks come from the painting: `blender/wordmark/carve_masks.py <static/proto>` writes `wm-carve*.webp`; the shader
  is `addCarveLight` in wordmark.ts; timing is in `World.enter`.
- Motion (owner): the logo may move slightly. Gyro rings turn, slow and go back the other way. The floor circle is
  three layers: rune ring one way, pentagram and centre the other, each at its own speed (`CIRCLE_SPEEDS`, world.ts).
- It is real 3D geometry with front-projected paint and no backs: fine for small turns, not for walking round.
- Checked at 390 / 768 / 1440 px, no console errors. Pictures in `blender/`: `wordmark2-web-compare.png`,
  `wordmark2-web-edh-light.png`, `wordmark2-web-turned.png`.
- Not tested: frame rate on a phone (240 fps on the owner's desktop GPU).

Known gaps the owner has seen and accepted for now (fix only if asked):

- From a strong side angle the unpainted side faces look plainer.
- EDH carving and the painted EDH letters do not line up exactly (faint double edge up close).
- The ring cage stands further off the slab than in views/sheet2.png (closer would need a dish carved in the slab).
- The gyro uses our own materials, so it looks a little cleaner than the painted parts.

Reference assets made this session (blender/views): cross-section-D.png (approved layer stack), map_shading.png and
map_normal.png (clay and normal maps of C4-2, pixel-aligned: use for structure), map_plate_shading.png, closeGyro.png,
close_plateFront.png, close_plateCorner.png; closeJoint.png / close_joint*.png overstate the plate/slab step, do not
trust them for depth. Higgsfield: CLI `higgsfield`, about 65.7 credits left, C4-2 upload id
41ed6520-8e55-419b-9454-b1d391bacc52.

Owner preferences learned this session: show comparisons against C4-2 side by side and open them on screen; say plainly
what is still off; he reviews in short rounds and corrects by eye, so check zoomed crops before claiming a match.

## Where things are

- Draft (throwaway prototype, not for main as is): branch `t/T-158-proto`, worktree `D:/Claude/edh-lab-proto`.
  Code: `apps/web/src/lib/world/` (world.ts engine and intro, hall.ts mark/chaos/wordmark, stations.ts five areas,
  cards.ts card shaders and atlas, fx.ts particles/lightning, sound.ts procedural sound) and `apps/web/src/routes/world/+page.svelte` (HUD).
  Assets: `apps/web/static/proto/` (560 top-ranked cards as a stand-in collection, wordmark images, textures).
- Run it: `cd D:/Claude/edh-lab-proto/apps/web && pnpm exec vite dev --port 5199`, open http://localhost:5199/world/
  (`?auto=1` skips the gate, `?station=1..5` jumps to an area, `?nav=line|glass|ring|dock|hud`, `?fps=1` shows the frame rate).
- Screenshots for checking: Playwright with `channel: 'chrome'` and `--use-angle=d3d11` renders WebGL on the real GPU;
  `window.__hud()` gives orb/label screen positions.
- Reference art: `D:/Claude/edh-lab-art/` (outside the repo), picks in its PICKS.md; references H1-1 (card panel) and H2-2 (nav).

## Decided by the owner

- Gate: press space (tap/click/Enter also work). Wordmark "EDH Playground" sits at the top, above the mark, lights up on entry then dims.
- World is fantasy (ancient tomb, alchemy circle, gyroscope mark, five orbs W U B R G); interface is modern (sans-serif, thin lines, dark glass, gold accent). No stone tablets or ornate frames in UI.
- Navigation = the five orbs, "Line" style labels (no boxes, soft darkened area behind each label, one gold hover colour, description wipes in under the name). The nav-style switcher at bottom-left is draft-only; remove it.
- Hall chaos was reduced; keep it calm behind the mark. Avoid heavy drop shadows.
- The floating elements are NOT literal objects (owner, 2026-12-10): chaotic magical particles, deconstructed matter
  that reads like the elements. The primitive shapes in `Chaos` (hall.ts) are placeholders to replace.
  Owner's examples: tiny specks of earth, small rocks, fire sparks and particles, water droplets, metal pieces, leaves,
  plant pieces, dark particles, light particles, "etc." (so the list is open).
- REJECTED by the owner 2026-12-10 (the sprite build described in the next point): "not what I had in mind at all",
  "incredibly repetitive and not high quality". It must be high fidelity. What he wants, in his words: a congestion /
  vortex / magical chaos cloud of many elements gathering around the gyro and core. One bigger core/vortex comes
  first; it breaks into the main middle core and five coloured magical gems; at the same moment the gems send out
  magical particles, ribbons, streams and flashes, which cycle around, go from orb to orb and around the mark, and
  keep floating around and behind the mark. References (Higgsfield, 12 credits, 53.69 left) with their prompts:
  `edh-lab-art/chaos-ref/` (1 one core, 2 the break, 3 to 6 the settled state). Owner's pick (2026-12-11): image 4 is the look he likes most and
  shows the orbs best (round faceted gems), BUT its streams fly off screen, which is wrong; image 6's literal ribbons
  are not wanted. 7 to 10 tried to contain image 4 and failed (the model keeps 4's streams when given 4 as a
  reference; 9 and 10 are plain copies). 11 is contained (a closed wheel, gem to gem) but waits for his verdict.
  20 credits spent in all, 43.69 left. Agreed with him: build from painted or pre-rendered animated element textures
  on moving 3D layers, not from simple particles. Do not build it from repeated point sprites again.
- BUILT 2026-12-11 (session 6, first round, owner has not seen it): `lib/world/chaos.ts` rewritten. Sequence the
  owner asked for: one big core at the gate (painted vortex, `fx-core.webp`); on entry it is crushed and breaks; the
  gems are thrown straight out, caught, pulled back wheeling two turns round the mark with their elements trailing
  wide, then settle (`Mark.pose`, `GEM_INTRO` in hall.ts; timing in `World.enter`; `Chaos.burst / squeeze / fling`).
  Settled: each gem feeds its element into a clockwise wheel through the gems, some lanes cut through the rings and
  some run wide behind; rock and gold lumps turn in a painted dust disc behind the gyro; arcs and flashes.
  Elements are painted sheets of 16 pieces each (`static/proto/fx-*.webp`), made by Higgsfield (16 credits, 27.69
  left) and cut by `edh-lab-art/chaos-tex/make_atlas.py`; prompts beside it. Gems are faceted with their own shader
  (`gemMaterial`). Pictures of each stage: `edh-lab-art/chaos-build/`.
- Round 2 (2026-12-11), after the owner's notes on round 1 ("what code gave us is not it"; the sequence was wrong):
  - Entry, as he described it: gems shoot out and strain; when they give in they spiral inward in ONE movement
    (spin and pull together), fast at first, slowing, running a little past their places and swaying back; at rest
    they keep a tiny sway (`Mark.pose`). The gyro rings drive it (`Mark.ringSpin`): racing after the break, braked
    hard to a stop (that catches the gems), thrown into reverse (that pulls them in), easing down as they settle.
  - Look: one long painted stream per element (`fx-strip-*.webp`, 10 credits, 17.69 left; prompts in
    `chaos-tex/PROMPTS-strips.md`) laid along the wheel from each gem (`Strip` in chaos.ts), a second fainter one
    wide behind; a moving warp and a travelling wave make the still paint flow. They fade in as the gems come home
    (`Chaos.calm`). The 16-piece sheets remain as trails during the entry and as loose accents afterwards.
  - Still open: the streams are warped stills, not truly animated fire or water (that would need video-derived
    frames); entry trails are still separate pieces; motion not yet seen by the owner.
- Round 3 (2026-12-11), from the owner's notes after watching round 2 (hitch when the logo appears; not dynamic
  enough; gems only shoot out a little and stay flat; trails stay on screen; wants ambience; hall still dark):
  - Hitch: measured, it was a 100 ms frame when the hall labels and top bar were first painted, not the logo. They
    are now built and painted from the gate on at near-zero opacity (`.hall-ui.pre` in the page), and the chaos and
    wordmark are drawn once before the gate shows (`Chaos.warm`, `Wordmark.prewarm`). Entry now has no frame over
    25 ms on the owner's desktop; one 50 ms frame remains at the key press (sound starting).
  - Throw: gems go out to the screen edges AND toward the viewer (z 6.2 of the camera's 14.6, about 1.7x bigger),
    then wheel three turns on a wide swing that passes the screen edges, so trails leave the screen
    (`GEM_NEAR`, `GEM_SWING`, `Mark.reach` set from the view in `World.resize`). Shockwave ring and camera shake
    at the break (`Chaos.shockwave`, `World.shake`).
  - Stream lights: one coloured point light per element a quarter-turn on from its gem (`Chaos.lights`).
  - Sound round 2: all effects regenerated with a "premium card game" brief, plus two ambience loops (deep vault
    tone from the first key press, elemental loop once the gems are home).
  - Hall: three lit-hall references in `edh-lab-art/hall-ref/`: 1 torch-lit tomb, 2 moonlit vault, 3 sanctum lit
    by the magic. OWNER PICKED 3 (2026-12-11), with a condition: it matches the scene's colours, but if everything
    is that bright it takes away from the gyro and wordmark; he wants it "dimly lit, reactive, immersive".
    Built: `lib/world/room.ts` (class Room) replaces makeRoom. Twelve banded pillars (painted texture
    `hall-pillar*.webp`, made by `edh-lab-art/hall-tex/make_hall_tex.py`), arched bays with gold edge lines and a
    faint rune emblem in each, cornice, ribbed dome, rune lines on the floor to each pillar, darker polished floor.
    Almost no light of its own: the five stream lights (`Chaos.lights`, now long-range) light it in their colours.
    Reactive: the gem under the pointer takes over the hall's light and tints the gold (`Chaos.hover`,
    `Room.tint`); gold and emblems wake with the mark's energy and flare at the break (`Room.flash`).
    The wall is plain stone plus geometry: the painted wall picture was not made because Higgsfield credits ran
    out (9.69 left; a 2k image was refused). Pictures: `edh-lab-art/hall-build/`. Owner has not seen it.
  - Hall round 2 (2026-12-11), owner's notes on the first hall: gold far too vivid, pillars too blue, "doesn't give
    the reference", too simple and plain; rune squiggles low fidelity; hover sound annoying.
    Done with no credits: pillar stone made near-neutral dark grey and gold aged (make_hall_tex.py, room.ts);
    real Elder Futhark runes (`runesFor` / `strokeRune` in fx.ts) on the floor circle and on the floor lines,
    which now carry words running from each pillar toward the circle; atmosphere pass in `Room.buildAir`: coloured
    haze per element behind the mark (swells for the hovered gem), slow light shafts from the core, floor mist,
    drifting sparkles with glints (replacing most of the old ember dots). Hover sound regenerated soft and low;
    new rune-flicker sound when the logo's runes light.
    Owner's sound references: youtu.be/RjmfulwDWBc ("Arcane Sound Redesign") and youtu.be/ARxPffaOESQ (BOOM
    Library "Magic - Alchemy" trailer). I cannot listen to them; only his description was used.
  - Hall round 3 (2026-12-11): runes travel along the floor lines toward the circle (`Room.runeFlow`); floor lines
    and runes always keep the circle's gold (owner: they must not change colour on hover). Owner could not see the
    fog and said the sparkles "read as hot pixels": fog is now nine rolling banks of mist (`banks` in buildAir)
    tinted by the element on their side; sparkles are fewer, never smaller than 7 px, a faint mote that now and
    then flares into a four-pointed star; the old ember dots are hidden in the hall. Owner then saw "lines cutting
    through the scene": soft layers (fog banks, haze, light shafts, mist) were passing through the floor and
    pillars. All now stand above the floor and clear of the pillars, and the stream lights have no cut-off
    distance. RULE: no soft additive layer may intersect geometry.
  - Sound round 4: entry sounds regenerated from the owner's description of his references (explosion, runes
    flickering, energy swooshing and spinning, core spinning, second softer burst). Hover: five different glass
    tones (`tick1..5`), never the same twice running, each at a random pitch (owner: the gems are glass; no
    repeated identical sound).
  - Round 4 (2026-12-11), owner's notes: "way too much fog", the amount and placement in hall-ref/hall-3 is right;
    fog must be there from the start, not appear after the sequence; more amber fire-like sparkles; hover made two
    sounds; the first entry sound matched nothing. Done: fog cut to a low warm dust haze over the floor and pillar
    feet, present from the gate (plain dust colour, the elements only tint it); about 45% of the sparkles are now
    rising amber embers; one hover tone per visit to a gem (`World.lastTick`); first sound replaced by a sealed
    core straining.
  - SEALED CORE (owner's idea, 2026-12-11): instead of the bare vortex at the gate, a shell of carved plates that
    cannot contain what is inside, strains, and is blown apart to start the sequence. His references were the
    Hexcore from Arcane (card art and a model sheet; a video he named was not viewed). Built as OUR OWN design, not
    a copy: `lib/world/shell.ts`, a dodecahedron of twelve five-sided plates carved with our Elder Futhark runes,
    each lit in one of the five colours or gold, the vortex showing through the seams. `Shell.strain` lifts and
    rattles the plates during the wind-up; `Shell.burst` throws them outward tumbling at the break.
    First pass, procedural: the plates are flat with a glowing line carving. Owner has not seen it.
  - Sound round 5 (2026-12-11): owner likes most sounds now. Hover tones were a mix of glass and electric: all
    five regenerated as one glass tone with small differences. He disliked a "slurping" sound just before the
    settle: my reading is the tail of `spiral`, now faded out early (`Sound.playFaded`, 2.2 to 3.3 s); not
    confirmed by him. Settle chime regenerated softer and played quieter ("less in your face").
  - Sound rounds 6 and 7 (2026-12-11): depth ambience removed (owner disliked it); card pick-up (`select`) and
    button (`press`) are separate sounds; whoosh is plain rushing air; crackle is paper burning to ash with its
    harsh first half-second cut off. Owner said most sounds did not line up with the picture: each recording's
    loudness over time was measured (scratch script env.py: ffmpeg to PCM, RMS per 0.1 s) and the cues moved so
    peaks land on events: rise +0.5 s after the key press; from the break: brake 0.4, spiral 0.95 (2 s long,
    matching the gems' turning), logo runes 2.2, floor-rune flicker GEM_INTRO - 0.9. When a sound is regenerated,
    measure it again before placing it. Owner still dislikes the spinning sound's character; I cannot hear his
    reference, so this needs his description or a file.
  - Sound rounds 8 to 12 (2026-12-11): the spinning sound is the OWNER'S OWN file (he made four and picked take 2).
    Filter change: candidate C cut to 0.9 s. Card hover: three paper rustle takes (`rustle`), separate from the
    gems' glass tones. Rune flicker and the last sound turned well down; last sound cut to 1.2 s. Listening page
    for auditioning sounds is rebuilt per session in the scratchpad (not in the repo). Owner now thinks sound banks
    (recorded libraries, e.g. BOOM Library, Sonniss) would serve better than generating; nothing bought yet.
  - CORE DECISION (owner, 2026-12-11): the procedural shell in shell.ts is a stand-in. After the Higgsfield reset,
    build the core the way the wordmark was built: generate concept art and shading / light maps, model it in
    Blender, project the paint, export. Then animate it like his reference video
    (C:/Users/kamil/Downloads/m2-res_1080p.mp4: a spiked shell of bevelled plates with gold edge lines and glowing
    glyphs, turning slowly while the glyphs and seams pulse and flare; his model sheet shows plates lifting off to
    reveal nested rings round a sphere, which for us is the gyroscope). Our own design, not a copy of the Hexcore.
  - PLAN for after the Higgsfield reset (owner's idea, agreed): the five bays that face the viewer each get a
    carved stone tablet themed to one gem and element (glyphs, runes, the element's emblem), with a glow map so the
    carving lights in that gem's colour and answers hover. Plus a carved wall texture, a carved floor texture, and
    arch/capital ornament. About 20 to 30 credits for the hall; the element animations are the separate 120 to 150.
  - Blender simulations for the elements: ruled out by the owner (2026-12-11), the shading would not be painterly
    enough. The look to keep is the painted one of reference 4. Plan for true motion: animate our own painted
    streams with Higgsfield image-to-video once his credits reset (about 120 to 150 credits; prices in chat:
    5 to 7.5 per clip on Seedance 2.0 Mini / Kling 3.0 Turbo / Wan 3.0).
- Built 2026-12-10 (session 6): `lib/world/chaos.ts` replaces the placeholder shapes and the
  coloured stream dots. One shader draws light motes, water beads, dark blots, sparks (streaks along their motion),
  leaves and plant pieces, and earth crumbs as sprites sized in metres; rock lumps and metal slivers are small solid
  pieces. Sorting is in the vertex shader (`uNear`, `uFar`, `Chaos.sort`): the pull grows as a particle nears its orb.
  Counts are in `KINDS`; phones draw 60%. Pictures: `edh-lab-art/blender/particles/`.
  Still weak: earth, rock and metal are hard to pick out in the dark behind the mark.
- Approved by the owner (2026-12-10): each kind drifts toward its own orb as it gets close, so the chaos sorts into the
  five colours: light to W, water to U, dark particles to B, sparks to R, leaves and plants to G. Earth, rock and metal
  stay mixed through the swirl.
- Collection: Vortex / Wall / Curve views, filters (fits colours, types, mana value, price, sort), cards close to the camera, hover lifts a card toward you.
- Sound on every action plus ambience; ElevenLabs free plan is fine (non-commercial, credit elevenlabs.io).
  Done 2026-12-11: ten recorded effects in `static/proto/sfx/` (prompts beside them), made through the ElevenLabs
  sound-generation API. The key is the owner's user environment variable `ELEVENLABS_API_KEY` (never in the repo; it
  has no permission to read the account, so the remaining quota cannot be checked from here). `sound.ts` plays the
  recording when loaded and falls back to the old synthesised sound. Entry cues: rise, boom, brake (rings stop),
  spiral (gems come in), chime, then the hall loop. Nobody has listened to them yet. The credit line for
  elevenlabs.io is not shown anywhere in the interface yet.
- Spend little on Higgsfield. Credits left: 142.69. CLI: `higgsfield` (workspace already set). No more reference images needed.

## Blender

- Blender 5.3 at `D:/Install/Blender Foundation/Blender 5.3`. MCP for Blender add-on installed and connected on localhost;
  MCP server "blender" registered in this project's local Claude config with DISABLE_TELEMETRY=true. Blender tools load at session start.
- Keep Blender work and exports in `D:/Claude/edh-lab-art/blender/`; copy final compressed .glb files into the draft's `static/proto/`.

## Gyroscope (done 2026-12-10, owner approved)

- Source: `edh-lab-art/blender/gyroscope.blend`, built by a Python script (revolved profiles, so every part is parametric);
  finish textures in `edh-lab-art/blender/tex/`. Export: `gyroscope.glb` (Draco + WebP, 981 KB, ~270k tris) copied to
  the draft's `static/proto/`; Draco decoder in `static/proto/draco/`.
- Structure: `frame` (fixed mount) and `ring_outer > ring_mid > ring_inner > socket_0..4`. Pins sit on each ring's turning
  axis: outer turns about Y, mid about X, inner about Y. Don't add an in-plane spin to the inner ring, it pulls it off its pins.
- Metals: gold, steel, gold (outer to inner) on a glossy dark enamel band; brushed and lightly hammered finish.
- Runes are real Elder Futhark, raised relief, spelling "EDH PLAYGROUND" (outer), "WHITE BLUE BLACK RED GREEN" (mid),
  "COMMANDER" (inner), with two-dot word dividers. C/Y/V use the nearest rune.
- Five faceted glowing gems on the inner ring; `Gyro.sockets` exposes their nodes as targets for the energy arcs.
- In hall.ts: the model loads once in `loadTextures`; `Gyro` clones it. The whole mark sways gently (about 8 degrees) while
  the rings spin. Core light lowered to 7 and halo to 1.5 so the gold inner ring doesn't wash out.
- Meshopt from Blender was 4x bigger than Draco and the KTX2 option didn't apply; gltf-transform via npx was not allowed.
- Frame bloom FIXED 2026-12-10: the core light made the metal bright enough to bloom. Glow is now gathered in its own
  render with the gyro metals drawn black (`unlitForBloom` in world.ts), so only emitters glow. That is a second scene
  render per frame: check its cost on a phone.
- Lighter copy for phones: done, see "Phone layout".

## Wordmark (in progress, owner wants C4-2 recreated 1:1 in 3D)

- Owner chose the letter shapes of C4-2 exactly (not a font). Letters are constructed as clean vector glyphs: corners and
  side types (line/curve) are given by hand, then each side is measured against the picture's bevel-to-stone edge and
  fitted (lines, intersections, cubic Béziers). Tools and data in `edh-lab-art/blender/wordmark/`: glyphs.json (paths
  in C4-2 full-res pixel coords, y down; keys P L A Y G R U N D and edh_E edh_D edh_H), wm*.py (grid crops, overlay,
  fitter; exec them in order inside Blender), traced.json (old auto-trace, only used to snap guide corners).
- Pixel to metres: s = 6.07 / ((2360 - 290) * 2752/2576); centre (1325, 790) * 2752/2576; y flips.
- EDH = Cinzel Bold (static, from the NDISCOVER/Cinzel repo), condensed per letter to the measured width.
- The O follows D1-2: runes on the rings, vivid light; the O core is a real light that lights the R and U.
- Layering to build: hammered gold face, wide polished orange-gold bevel (about a seventh of the stroke), thin dark seam,
  extruded sides, dark slate slab with chiselled edges; tablet with recessed panel, carved EDH, rune columns each side.
- Rejected on the way: New Rocker reshaped (version A) and pixel tracing (version B); both still in wordmark.blend
  (collections A_font, B_traced, excluded from the view layer).
- State 2026-12-10 01:00: in wordmark.blend, scene "wordmark", collection C_final under empty root_C (rotated upright):
  - gold letters gl_P..gl_D: build_letters.py (sides 3.5 cm, bevel 10 px wide x 1.8 cm, 2.5 mm seam, hammered face);
  - slab: build_slab.py (outline traced from C4-2's stone, glyphs.json "slab"; 12 cm deep, 3.5 cm chisel chamfer);
  - tablet: build_tablet.py (body, raised frame with 3 panels, panel floors boolean-carved, EDH and rune wells);
  - camera/lights: cam_setup.py (camera wm_cam, near-frontal from slightly below, 85 mm).
    Shared helpers: wm_helpers.py (curve_from_paths closes paths that end with Z; px-to-metre mapping m()).
- Done since: gyroscope O placed (build_o.py: instance of collection gyro_asset, core sphere wm_core, point light
  core_light 90 W), materials pass 1 (hammer normal flipped, vertex-colour "shade" gradient on gold faces, slab chamfer
  faces get wm_stone_edge), view transform set to Standard (AgX washed the gold out). Side-by-side:
  edh-lab-art/blender/wordmark-C-v1.png. Shapes, layout, tablet and O placement match; surfaces do not yet.
- Owner review 2026-12-10 (fix FIRST, before surfaces): (1) feet on one baseline, (2) slab outline built like the
  letters, (3) tablet chips, notches and cracks as real geometry.
  - (1) DONE (session 2). Fitter got shared-line groups (wordmark/wmconstr.py): per letter all foot bottoms are one
    line (A, R, N) and all tops one cap line (Y, U, N); singles are grouped too so curve ends project onto them.
    Group lines use the steepest gold-to-dark step, i.e. the bevel's own edge. The old outermost-step rule had put some
    feet on the bottom of C4-2's dark side band (P foot about 5 px low, Y about 5 px low). Checked at 2-8x against
    C4-2: feet now P 1104.5, L 976.5, A 951.4 (both feet one line), Y 917.2, R 897.7/898.7 (matches C4-2's bevel bottoms).
    The re-check found real shape errors, now fixed: Y stem was 10 px thin on the left (guide outside the search
    window), Y arm outer sides and A legs are concave (were straight lines), Y and A have serif brackets at the
    arm tops, A right foot was missing its inner serif (old trace snap), A counter was 25 px too narrow on the
    left, L stem was 10 px too fat on the left and has flares at top and bottom. Letters rebuilt in wordmark.blend.
    Side-by-side: edh-lab-art/blender/wordmark-C-v2-AY.png (C4-2 top, render bottom); full ortho render
    wordmark-C-v2-ortho.png.
  - New camera wm_cam_ortho (ORTHO, ortho_scale 2752*SM, centred on m(1376, 768)) is the scene camera now; at
    100% it overlays C4-2 pixel for pixel (render_v2 vs c42). wm_cam (perspective) is kept.
  - (2) IN PROGRESS. The old slab trace is up to 50 px outside the stone on the left (the mask took in the glow).
    Stone vs background separates cleanly by saturation (stone sat < 0.12, glow 0.4-0.6): wmslab*.py walk rays
    inward from outside the old outline, take the first grey-stone pixel (stop at gold), drop outliers,
    Douglas-Peucker (tol 5 px) for facet corners, fit one line per facet, corners by intersection. Result
    wordmark/slab_v3_corners.npy (104 corners, C4-2 px; samples in slab_v3_samples.pkl): top, left, right and
    the D/P ends are good (median residual 0.5 px). NOT good yet: the bottom edge under P L A Y G R O U N
    (x 450-2200). There the slab's lower chamfer is lit orange by the glow (saturated, lum 0.3-0.5), so the grey
    rule stops 40-60 px too high; measured lip bottoms: x=800 ~1025, x=1200 ~971, x=1600 ~977. A first "lip rule"
    (wmslab4.py, USE_LIP) is too noisy. Next: hand-place the bottom facet corners from zoomed grid crops
    (gridcrop/ov2 at 2x, x 450-2200, y 880-1060), keep v3 for the rest, then replace G['slab'] in glyphs.json
    and rerun build_slab.py. Tablet samples above y 597 between x 990-1760 must stay excluded (beige tablet
    reads as stone).
  - (3) not started.
- Session 3 (2026-12-10): owner supplied D:/Claude/edh-lab-art/wordmark-type.svg = the bevel FRONT-FACE outline of
  PLAYGROUND + EDH (O is a placeholder: only its centre/size is used). It now replaces the traced letters.
  SVG to C4-2 px: x*0.99541 + 308.37, y*0.99541 + 386.61 (wordmark/wmsvg.py parses it; glyphs.json keys P..D and
  edh_E/D/H are SVG now, old traced ones kept as v2_*; O_svg kept). Gyroscope recentred to (1656.3, 773.9), outer
  ring radius 125.1 px. Hammered face = distance-field inner line 10 px inside the outline (wmoffset.py; glyphs.json
  inner10/inner11), so no miter spikes; build_letters2.py makes walls, sloped bevel ring, 1.2 px dark seam, face.
  When the owner traces the real face line, put it in glyphs.json inner10 and rerun build_letters2.py.
  Materials from Higgsfield (Nano Banana Pro, C4-2 crops as references; 14 credits): edh-lab-art/blender/matgen
  (gold1 + gold1_height, slate2, tablet1; *_tile = made seamless, *_normal = derived). mat_pass2.py rebuilds
  wm_gold_face, wm_stone, wm_stone_edge, wm_tablet, wm_tablet_well from them (stone specular cut to 0.08; the
  lights are strong, so stone tints are low). Render vs C4-2: edh-lab-art/blender/wordmark-C-v3-svg.png.
  Still to do: plates (slab outline bottom edge, chisel rim, cracks; EDH plate chips/notches, deeper wells),
  gold colour/glow/lighting pass (C4-2 face is brighter yellow with top-light and an orange rim glow).
- Session 3, owner feedback round 2 (2026-12-10): "EDH plate not carved, looks like paper"; "hammered gold doesn't
  match"; layering = hammered face LIFTED above the bevel (a little darker/rougher), bevel one level below and running
  deep down to the stone; "ring looks cut off". Done:
  - build_letters3.py: bevel ring from the outline (z -0.004, in the stone) up to inner10 (z 0.032), face plateau on
    top (z 0.039) with its own short wall; no vertical side walls. Gold tuned by measurement (wmcolor.py compares
    C4-2 and render face/bevel means, std, top/bottom): face mean now within 0.02-0.04 of C4-2. shade_pass.py =
    top-to-bottom colour (bottom 0.36/0.27/0.19), world_pass.py = warm reflection dome (camera rays stay black),
    gold albedo softened (gold1_soft_tile = 30% texture + 70% blurred, dents come from the height map).
  - Gyroscope: the C_final slot is o_slot.001 (o_slot belongs to the excluded A_font set; earlier edits hit it by
    mistake). Now at (1656.3, 773.9) px, radius 125.1 px, z 0.22 in front of the slab (was half inside it = "cut off").
  - EDH plate: build_tablet2.py, no booleans any more (they failed silently: the body's front was 2 cm too far
    forward and coplanar with the cutter). Frame and floors are curve fills with their openings; EDH carved with
    5.5 px chisel walls to a dark floor 2.5 cm deep, runes 1.6 px / 1.2 cm. SVG outlines had end points 0.02 px off
    their start (H, D hole...), which made Blender's fill fail: closures are snapped now.
    Tablet colour matched to C4-2 by measurement (stone mean equal, carved mean equal).
  - Renders: edh-lab-art/blender/wordmark-C-v4.png (+ -EDH, -O, -LAYG).
    Open: dents still read as pits (C4-2: soft cloudy hammering); bevel should glow more evenly; ortho front view hides
    vertical steps, so the tablet frame, chips and notches must be sloped chamfers to read; slab outline bottom,
    chisel rim and cracks; core sphere blows out white (needs bloom/glare, smaller hot centre); ask owner whether the O
    should copy C4-2's all-gold atom mark (rivets, finials) or keep the approved gyroscope materials.
- Found on the way, owner to decide: C4-2 shows thick side walls (6-12 px) on letter sides that face the image
  centre and under every foot; the 3D letters are only 3.5 cm deep and the camera is near-orthographic, so the
  walls barely show. Outlines now follow the bevel edge (walls excluded). To match C4-2 the walls likely need an
  oblique extrusion (sheared outward from the wordmark centre and downward) rather than a deeper extrusion.
  Also visible in the ortho render: thin dark lines across some letter faces (A, R, Y), likely sliver faces or
  shading seams from the inset/triangulation in letter_mesh; check before the surfaces pass.
- Remaining gaps vs C4-2, do these next: (a) camera: switch wm_cam to ORTHO with ortho_scale = 2752*SM, centred on
  m(1376, 768), so renders overlay C4-2 pixel for pixel; (b) slab darker navy-grey (about 0.10, 0.11, 0.14) with bright
  chisel edges; (c) tablet light beige (about 0.62, 0.55, 0.45), EDH wells wider (w 0.012) and deeper (0.02) so EDH reads
  bold; (d) gold bevel brighter/glossier orange, maybe 12 px wide; (e) orange outer glow around the whole wordmark and a
  big core glow (compositor glare for renders; bloom plus a backing glow sprite in three.js); then export and hall.ts.
- Old notes (kept for reference): (1) gyroscope O in the O slot (centre px 1663,778 approx; ring radius ~128*2752/2576 px), D1-2 look,
  strong warm point light in the core lighting the R and U; (2) materials: gold face warm yellow with a top-to-bottom
  darkening (vertex colour), dimples must read as dents (normal map currently reads as bumps), bevel bright orange,
  dark seam, slate slab darker and bluish with pale chisel highlights, tablet warm grey, EDH wells dark;
  (3) lighting and an orange outer glow to match C4-2; render side by side with C4-2 and iterate;
  (4) export (Draco + WebP) to the draft's static/proto, replace the wordmark image plane in hall.ts (Mark), lit/rest
  states via emissive intensity.

## Wordmark restart (read this first; session 3 ended here, 2026-12-10)

Owner verdict on sessions 1-3: still flat, letter shapes look cut, materials don't match, too many mistakes. The
owner will redo the wordmark in a new session on Fable. Don't continue tuning the current build; restart with the
method below (also in memory: feedback-wordmark-structure-first).

Method:

1. First agree the layer cross-section with the owner (draw it: heights and angles), using the views below.
2. Build ONE letter (the D) plus its piece of slab to final quality, judged in a PERSPECTIVE render lit like C4-2
   (key from top-left front, orange glow, shadows). Never judge in the orthographic camera; it hides all depth.
   The ortho camera (wm_cam_ortho) is only for checking outlines against C4-2.
3. Only then repeat for the other letters, the EDH plate, the O.
4. After every scene edit, check it hit the intended object (C_final's O slot is o_slot.001, not o_slot).
5. Also offer the 2.5D option (C4-2 itself + depth/normal maps, gyroscope in 3D in the O) if 1:1 matters most.

Consistent reference views (Nano Banana Pro, C4-2 + sheet as references; edh-lab-art/blender/views/):

- sheet2.png: front, three-quarter from below-left, true side profile. Use this one. sheet1.png: its "side" view is a
  skewed three-quarter, ignore that panel. closeD.png: layer stack at the D. closeEDH.png: the plate.
- Ignore invented details: beaded rim on the D face and green patina (closeD), pinkish plate colour (closeEDH).
- Upload ids on Higgsfield: C4-2 = 41ed6520-8e55-419b-9454-b1d391bacc52. Credits left 120.69.
  Image-to-3D costs 9 (Tripo H3.1) to 11 (Hunyuan3D v3) credits per try; not tried yet.

More Higgsfield assets (2026-12-10, 37 credits, left 83.69), all in edh-lab-art/blender/assets2/:

- albedo.png / depth.png: C4-2 de-lit and as a depth map, 5504x3072, framing identical to C4-2 (gold-mask overlap
  best at zero shift). albedo is a clean flat-colour ID map (gold / slate / plate / carved), not a texture; depth is
  plausible (faces brightest, slab mid, carved EDH darker): use for relative heights and the 2.5D option.
- sw_face + h_face (hammered face with cloudy brown patches, closest so far), sw_bevel (polished orange), sw_side
  (dark bronze, looks a bit like wood), sw_slate + h_slate (a chiselled block face WITH borders, not tileable: use for
  the slab front/edges by projection), sw_plate + h_plate (grey-beige, good), decal_cracks (white on black),
  decal_chips (edge chip height strips).
- tripo_c42.glb: Tripo H3.1 image-to-3D of C4-2 (1.45M faces, 46 MB, front faces +X, 1.0 wide). Surprisingly good
  structure (slab block, letters standing off it, bevels, carved plate), but soft wobbly letters, wrong EDH/H and
  ring, plastic shading. Use as the depth/proportion reference, not as the asset. Raycast depth grids saved as
  tripo_front_depth.npy / tripo_back_depth.npy. Its layers, scaled to a 6.07 m wide wordmark: letter faces 0.845,
  bevel tops ~0.83, slab front 0.72, EDH plate front ~0.67 (behind the slab front), back 0 => letters stand ~0.12 m
  off the slab, face lifted ~0.015 m over the bevel; slab very deep (~0.7 m, probably overstated by the model).
  The open Blender has a scene "tripo_test" with it (not saved).

Layer reading from the views (to confirm with the owner):

- Slab: dark blue-grey slate BLOCK, deep (about a quarter of the letter height, roughly 0.2-0.3 m at our scale; ours
  is 0.12), front edge chiselled into irregular facets, rough broken sides.
- Letter, back to front: thick bronze/copper SIDE WALL rising out of the slab (deep, roughly a third to half of the
  stroke width), lit orange by the glow; polished orange BEVEL band (rounded, about 1/7 of the stroke wide);
  hammered gold FACE as its own plate lifted a little above the bevel with a small edge, a bit darker and rougher.
  The face continues into serifs and tips (the bevel narrows there; it does not swallow them).
- EDH plate: thick beige block on top of the slab, chipped irregular edges, two rune columns separated from the
  centre panel by vertical grooves, letters carved with lit chisel walls and darker floors.

Assets that stay useful: owner's SVG pipeline (wmsvg.py, fit to C4-2 px x*0.99541+308.37, y*0.99541+386.61), adaptive
distance-field inner line (wmoffset.py offset_contours(..., adaptive=0.45)), Higgsfield textures in
blender/matgen, measurement tools (wmcolor.py), build scripts build_letters2/3/4.py and build_tablet2.py (no booleans).
Known state of wordmark.blend: last save has the session-3 letters (build_letters3) and carved plate; the open Blender
lost the gl_* letters after a failed build_letters4 run (not saved). Revert the file before using it.

### Restart, session 4 (2026-12-10, Fable): cross-section approved, first D built

- Owner APPROVED the layer cross-section (edh-lab-art/blender/views/cross-section-D.png, made by
  wordmark/cross_section_D.py). Heights above the slab front, wordmark 6.07 m wide: side wall 0-70 mm (dark bronze,
  vertical, set 4 mm into the stone), polished bevel roll 70-108 mm over 30 mm width, face plate lip 6 mm, hammered
  face at 120 mm; stone margin about 85 mm, chisel edge 40 mm at about 45 degrees, slab 240 mm deep. Walls are
  straight; they show in C4-2 through perspective only.
- New file edh-lab-art/blender/wordmark2.blend, scene "wm2" (old wordmark.blend untouched). Only the D and its piece
  of slab exist. Pipeline (all in blender/wordmark/):
  1. contours_D.py + contours_D_tojson.py (system Python, C:/Users/kamil/AppData/Local/Python/bin/python3.exe; they
     write to the session scratchpad, change the paths): distance-field rings of the SVG outline at each profile
     depth, plus the hammered face as a REAL height field (soft overlapping blows 3-6 mm, sparse round punches) sampled
     on a 3 mm point grid -> D_layers.json (also holds the hand-placed slab ridge line around the D).
  2. build_D.py (exec in Blender): zips the rings into one mesh (d2_letter: face, bevel, lip, wall slots; "cav"
     attribute darkens pits), face cap by constrained Delaunay; d2_slab from the ridge line with jittered chamfer facets.
  3. mats_D.py (Cycles, procedural) and scene_D.py: camera wm2_cam is PERSPECTIVE and still registers to C4-2 pixels
     (6.9 m away, 0.55 m below centre, lens shift), key light top-left, orange glow lights, reflection-only sky,
     halo card. Render border = C4-2 box (2090,470)-(2630,1250). Cycles on CPU takes about 10-30 s.
- Renders for the owner: blender/wordmark2-D-v1-front.png (C4-2 left, render right), wordmark2-D-v1-34.png.
- Known gaps in this D, to do after the owner's verdict: slate has no cracks or painted texture and its ridge
  highlights are weak; glow is an oval card, not a halo hugging the silhouette; gold face is a bit too even and orange
  compared with C4-2's cloudy pale-to-brown; hammer dents are deeper (3-6 mm) than the approved 2 mm because 2 mm
  did not read; slab ridge line is hand-placed for this piece only.
- Owner said the D's structure "looks about right" (v1). Surface pass v2 (wordmark2-D-v2-front.png, -34.png): glow is now
  a halo mesh that follows the slab outline (d2_halo, "glow" attribute), slate has the matgen slate2 texture, crack
  decals (assets2/decal_cracks.png, front faces only) and contact darkening, gold face has brown cloud patches over
  pale gold with matching roughness, more varied blows and more pits. Still open: slate reads brown-grey, C4-2 is
  bluer with brighter chisel strokes; halo mesh folds at the concave corner on the left (visible from the side);
  mid-face a little duller than C4-2.
- Owner on v2: gold is good; slate needs more work, cracks looked painted, and the slab at the D's top-left corner ran
  too far left with a cut corner. v3 (wordmark2-D-v3-front.png, -34.png): slab ridge retraced from 4-5x grid crops with
  a chamfer width per point (wordmark/D_slab_ridge.json; side walls of the D block get a narrow chamfer, corners are
  mitred, not cut); the left wall of the D block is the slanted line (2176,516)-(2210,608), what looks like extra
  slab left of it in C4-2 is that wall seen in perspective. Slab front is now a dense mesh with slight undulation
  and CARVED cracks traced from C4-2 (D_cracks.json: polylines in C4-2 px, width, open end), groove depth about
  1.9 x width, floors darkened through a "cav" attribute; the decal cracks are gone. Halo rings are outward level
  sets of the ridge polygon (no folds). Still open on the slate: front is smooth and plain next to C4-2's painted
  grain, chisel strokes are fainter, halo shows faint radial streaks.
- Owner on v3: start the other letters, refine the slab later. Done: all nine letters P L A Y G R U N D built with the
  D recipe (wordmark/contours_letter.py <letter> writes layers_<letter>.json; build_wm2.py builds L2_<letter> objects,
  the D's slab piece + halo, and a flat PLACEHOLDER slab d2_slab_rest from the old glyphs.json "slab" trace cut at
  x=2130; scene_wm2.py = full-word camera/lights). Render vs C4-2: blender/wordmark2-letters-v1.png (71 s on CPU,
  about 1.1 M faces). Ring topology was stable for every letter (same loop count at all 16 levels).
  Lighting lesson: the gold faces are lit almost only by the reflection sky; the key light's specular made the left
  letters yellower, and any sideways tilt of the sky does the same, so tilt is 0 and the key is weak (520 W).
  Still open: P L A Y are a little yellower / less cloudy than U N D; slab under P..N is the placeholder (wrong
  bottom edge, no chisel facets, cracks or halo); O (gyroscope) and the EDH plate are not in wm2 yet.
- Owner on letters v1: the N's V cuts were too rounded, and the face / lip / bevel blended together. Both analysed on
  3-8x zooms and fixed for all letters (wordmark2-letters-v2.png, wordmark2-N-v2-compare.png):
  - Cause 1: distance-field offsets wrap every inward corner of the outline in an arc. contours_letter.py now MITRES
    them: at each outline vertex that turns more than 25 degrees and cuts into the letter, the field in that corner's
    zone becomes max(distance to side A's line, distance to side B's line), capped at 4.2 x the offset, so bevel and
    face edge run straight to a point like C4-2 (about 40 px past the notch tip on the N). The field band had to grow
    from 20 to 52 px for this.
  - Cause 2: lip and bevel were the same glossy orange and nothing separated them. Now: bevel roll ends at 27 mm, a
    dark seam groove 27.7-29.5 mm (2.5 mm deep, material wm2_seam, slot 4), lip 29.75-36.5 mm in pale cream gold,
    rougher, with a little emission so it stays pale on shadow sides; face roughness raised (0.40-0.64) so it is
    more matte than the bevel. The groove is a small addition to the approved cross-section.
- Night run (owner asleep; brief: "continue until it's perfect and match the lighting in the picture"). State so far:
  - Whole slab: ridge traced by hand from 3-5x grid crops (wordmark/slab_ridge_all.json, 209 points with chamfer width
    each); slab_all.py makes dense front points, carved cracks (D_cracks.json, 27 cracks, only the D's are traced, the
    rest are placed by eye) and halo rings; block_part.py builds any stone block (slab, plate) from such a json.
  - EDH plate: plate_all.py (ridge by hand, three pillowed fields, two grooves, EDH carved 38 mm with sloped walls from
    glyphs.json edh_*, runes as V-cuts) -> plate_all.json; front 50 mm behind the slab front.
  - The O: owner wants the gyro SHAPE of C4-2 / the generated views (flat hoop + three interlocking orbit bands), with
    runes on the rings and D1-2's stronger light. build_atom.py makes it (revolved bands, rune strips from
    rune_strips.py in blender/tex, core sphere + point light 85 W + additive glow sprite). The old gimbal gyroscope is
    NOT used in the wordmark any more (I first misread "the one with runes" as the gimbal one).
  - Lighting: gold is lit by the reflection sky; a SUN "wm2_stonekey" is light-linked to slab + plate only, so stone
    gets top-left shading and crisp carving without extra sheen on the gold. stats.py (session scratchpad) compares
    mean colours of fixed boxes in C4-2 and the render; slab, plate, glow and background are within about 0.05.
  - build order in Blender: build_wm2.py, build_atom.py, scene_wm2.py (about 25 s), full render about 90 s on CPU.
- Night run result (2026-12-10, about 06:50): whole mark built and lit. Renders: blender/wordmark2-full-v1-compare.png
  (C4-2 top, ours bottom), wordmark2-full-v1.png (ours alone, 2752x1536, 160 samples), wordmark2-full-v1-34.png.
  What changed late in the run:
  - Gold: face roughness 0.24-0.40 and a bright band in the reflection sky (elevation band at ramp 0.22-0.30) give the
    hammering real highlights; dents are blurred 6 mm, pits are bowl-shaped 26-46 mm, darkened by "cav"; the painted
    top-to-bottom tone is (0.96,0.93,0.86) at the cap line down to (0.17,0.075,0.055) at the feet; bevel has a little
    orange emission (0.22).
  - Stone: slab base (0.026,0.030,0.052) with strong slate2 texture and bump, chisel edge (0.15,0.16,0.20); edges
    that face down get a 20 px chamfer (slab_ridge_all.json cw) and an orange "under" emission, which stands in for
    C4-2's thick glowing underside. A lower camera (DROP 1.15) was tried for that and rejected: it shifts what the
    gold reflects and washes the faces out; DROP stays 0.55.
  - Gyro: brass darkened, core sphere 0.105 x R with 50 W light and a 1.3 glow sprite (front-facing only).
  - stats (C4-2 vs ours, mean sRGB): slab 0.16-0.17 vs 0.19-0.21, plate field 0.48/0.41/0.35 vs 0.44/0.37/0.30,
    face D top 0.86/0.71/0.40 vs 0.86/0.67/0.38, mid 0.62/0.42/0.24 vs 0.68/0.47/0.24, bottom 0.37/0.22/0.17 vs
    0.44/0.24/0.11, glow under G 0.20/0.15/0.09 vs 0.22/0.15/0.07.
    Known gaps, in order of how much they show: (1) hammer facets are more angular than C4-2's round dents and the
    pits read as beads in places; (2) chisel edge is an even band, C4-2's is chipped and irregular; (3) plate is
    softer and lower-contrast than C4-2's (letter floors lighter); (4) slab cracks outside the D are placed by eye;
    (5) gyro proportions: hoop is wider than C4-2's to carry the runes, core has no fiery corona; (6) P L A Y read
    slightly brighter than C4-2's; (7) glow sprite is a flat disc, wrong from the side. Not started: export for the
    site (about 2.6 M faces now: needs normal-map bake to low-poly) and the hall.ts swap.
- Night run, last pass (about 07:05): renders wordmark2-full-v2-compare.png, wordmark2-full-v2.png, wordmark2-full-v2-34.png
  replace the v1 set. Changes after v1: pits shallower (2.4-4 mm) and only lightly darkened, so they stop reading as
  beads; chisel edge gets random chipped bites and more jitter (block_part.py); plate uses matgen/tablet1_tile, its
  own raking SUN "wm2_platekey" (light-linked to d2_plate; the slab keeps "wm2_stonekey"), crisper panel edges, and is
  lifted 13 px to line up with C4-2 through the perspective camera. A full render over about 170 s exceeds the MCP call
  limit: keep samples at 160 or below per call (the render still finishes in Blender if it times out).
  Remaining gaps: chisel edge still more regular than C4-2's; plate is cleaner and a little warmer; gyro hoop wider
  than C4-2's and the core has no fiery corona; cracks outside the D placed by eye; P L A Y slightly brighter at
  the top. Export for the site not started.
- Owner review of v2 (2026-12-10 morning) and the fixes in v3 (wordmark2-full-v3-compare.png, -v3-plate-compare.png,
  -v3-gyro-compare.png, wordmark2-full-v3.png):
  - "rings rotated differently / look different": C4-2's orbit rings are FLAT ribbons (washers), not cylinder bands.
    build_atom.py now revolves flat profiles (radial width 0.125 x inner hoop radius, 12 mm thick), three radii so
    they never intersect, tilt about 61 degrees, turned 2 / -56 / +50 degrees; hoop thinned to 0.095 R.
  - "core smaller": core sphere 0.165 R with a facing-based sun gradient, fiery additive sprite (noise-modulated);
    the core point light (95 W) is light-linked to the gold letters and the gyro only, so the stone behind stays dark.
  - "EDH smaller/thinner, too smooth and calm, no cuts": the plate sits behind the registration plane, so it is now
    scaled 1.019 about the camera's principal point (replaces the 13 px lift); carve walls 3 px (wider dark floors),
    40 mm deep; letter edges get random wobble and bites; 9 cracks/cuts (PCR list in plate_all.py); 260 small
    undulations; grooves wider and darkened; pillow edges 15 mm.
  - "gap under H": plate ridge bottom extended from y 606 to 690 (hidden behind the slab except in the V notch).
  - "white outline on slab cracks": it was the Bevel-node edge highlight on the crack rims; slate() has edgek, set
    0.22 for the slab front and 0.2 for the plate front.
  - "white highlights at the top and around the rings, orange with brown/purple undertone at the bottom, highlights
    on the top edges of slab and plate": gold tone ramp now (1,1,0.97) at the cap line to (0.21,0.085,0.085) at the
    feet; slate() has "over" (pale emission on faces that look up) next to "under" (orange on faces that look down),
    used on both edge materials; plate has a small warm point light "wm2_plateglow" linked to it.
    Still to judge with the owner: plate colours ("painted nicer" in C4-2: more grey-brown with warm centre), gyro
    brass is brighter and shinier than C4-2's antique brass, the corona is noise-based, not flame-shaped.
- Correction (owner, 2026-12-10): the orbit rings are NOT flat. The generated side view (views/sheet2.png, right
  panel) shows curved band hoops forming a ball-shaped cage; my flat-washer reading of C4-2 was wrong. v4
  (wordmark2-full-v4-compare.png, wordmark2-v4-gyro-compare.png): bands again (40 mm wide, 9 mm thick, runes on outer
  and inner faces), radii 0.935 / 0.89 / 0.845 of the hoop's inner radius (nearly equal, almost filling the hoop; they
  sit 0.31 m in front of the slab so perspective enlarges them), each tipped 60 degrees with its LOWER half towards
  the viewer, turned 0, 56 clockwise and 46 anticlockwise as read from C4-2.
- v5 (2026-12-10, owner feedback round 3; wordmark2-full-v5-compare.png, -v5-gyro-compare.png, -v5-plate-compare.png):
  - Higgsfield CLI works from this machine (`higgsfield generate create nano_banana_pro --prompt ... --image-references
    <C4-2 upload id> --wait --json`, 2 credits per 2k image; 79.69 left). New references in blender/views:
    closeJoint.png (plate resting on the slab, seen from above-left) and closeGyro.png (front close-up of the O).
    closeGyro confirms chunky band rings and a sun core with a thin flame fringe; closeJoint invents a paler plate.
  - Plate and slab are on the SAME level now (ZF 0 for both, no perspective scaling): the plate's bottom ridge follows
    the slab's top ridge (points copied from slab_ridge_all.json, 10 px higher), so the two chisel edges meet in a
    groove. block_part.py takes CHIP_P, JIT, SEGL, ROUGH per block: plate 0.34 / 2.9 / 19 / 1.7 (rougher, more chipped),
    slab 0.16 / 1.9 / 30 / 1.0. Plate halo comes from a plain rectangle and sits 12 mm behind the slab halo (coplanar
    halos gave streaks). Plate front edgek 0.5, carved floors (0.022,0.015,0.018) at full strength.
  - Gyro: rings are rounded bars 0.165 x 0.05 of the hoop's inner radius, radii 0.925/0.89/0.855, brass darker and
    more matte (roughness 0.66-0.85), rune glow 0.9. Core: sun-textured ball 0.165 R (emission 1.9), flame-fringe
    sprite behind it (0.40 R), plus a soft orange-brown halo card on the stone behind the rings (0.74 R, wm2_corehalo).
    Open: core centre could be whiter; plate still calmer than C4-2 (no pale rims on the frame panel); export.
- v6 (2026-12-10, round 4; wordmark2-full-v6-compare.png, -v6-plate-compare.png, -v6-gyro-compare.png). Four more
  Higgsfield close-ups (8 credits, about 71.7 left) in blender/views: close_jointFront.png, close_jointLow.png,
  close_plateFront.png, close_plateCorner.png (made from 4x crops of C4-2 plus the C4-2 upload as references).
  What they show: the plate stands ON the slab and is PROUD of it (in front of the slab front), with a chunky
  chiselled lower edge that bends in and out and overhangs the slab's top chamfer, throwing a dark shadow into the
  joint; the slab's pale chisel edge stays visible below it. So "same level" = resting on the slab, not coplanar fronts.
  Built: plate ZF +0.075, bottom ridge = slab top ridge minus 27 px (clear of the slab's 8 px chamfer), chamfer 15 px
  bottom / 13 px elsewhere, pillow frame 22 mm, chips 0.22 / jitter 3 / segments 22 / roughness 1.3; halos are additive
  (emission + transparent) so the plate's and the slab's add up. Core: emission 3.4 with paler sun texture.
  Open: joint shadow is thinner than in close_jointFront; plate frame lacks painted pale rims and its colour is
  more even than C4-2's; ring crossings intersect instead of weaving; export for the site.
- v7 (2026-12-10, after a PC crash; nothing lost, scripts and blend were saved). wordmark2-full-v7-compare.png,
  -v7-plate-compare.png, -v7-gyro-compare.png. Plate 115 mm proud of the slab, bottom ridge = slab top ridge minus
  32 px, bottom chamfer 17 px; slate() got overlo/overhi (pale highlight on gently up-facing slopes: plate front
  0.10-0.42, strength 0.55 = the painted rims of frame and letters) and aod/aomin (contact shadow: slab edge 0.26 / 0.12
  so the joint under the plate is dark and deep; plate front 0.05 / 0.35). Rings nested without intersecting: radii
  0.935 / 0.875 / 0.815. Plate glow light 15 W. Scratchpad files are session-only: the compare helpers live in
  wordmark/ (sbs_full.py, cmp_zoom.py, stats_vs_c42.py).
  Open: plate tone is a little yellower than C4-2's grey-brown; export for the site.
- v8 (2026-12-10, owner: "plate does not sit in front of the slab", white outlines under the plate runes wrong, slab
  back edge / glow looked like a second plane, slab colours). Plate front is FLUSH with the slab front again (ZF 0),
  bottom ridge = slab top ridge minus 20 px, chamfer 12 px: the close_joint* Higgsfield views over-stated the step, do
  not trust them for depth. Plate front has no "over" highlight any more (that made the rune outlines). The plate's
  own halo is deleted (d2_halo_plate): two halo meshes at different depths read as a plane behind the slab. Slab
  repainted: front (0.020,0.027,0.058), chisel edge (0.10,0.12,0.19) with blue-grey up-highlight, stone sun tinted
  cool (0.88,0.94,1.0); chisel faces that look down are moved to the dark side material with orange rim light
  (block_part.py), halo strength 0.105.
  Cause of the pale "second plane" band under the slab: the Bevel-node edge highlight (edge colour mix) fired on every small
  chisel facet of the side/underside. slate() edgek is now 0.10 for the side material and 0.45 for the chisel edge.
- v9 (2026-12-10). Two Higgsfield maps of C4-2 (4 credits, about 67.7 left), pixel-aligned with it, in blender/views:
  map_shading.png (grey clay render: form, light and shadow only) and map_normal.png (tangent-space normal map). USE
  THESE for structure questions before guessing. They show: plate front flush with the slab front; plate edge is a
  thin clean chamfer; the plate's bottom runs nearly straight along the slab top (y about 598) and dips once into the
  V between the G arc and the O arc (tip about 1530,647); letters have crisp chisel walls and flat floors.
  Built from that: plate bottom ridge is that simple line (no longer following every slab arc), chamfer 7 px bottom /
  9 px elsewhere, block_part.py SMOOTH_Y keeps the resting edge free of jitter and chips; plate cuts re-traced from
  4x crops (wedge above the H at 1543,346, two slashes in the H, notch at 1203,347, bite left of the E).
  Slab underside: orange rim light from behind and below (emission on down-facing faces, strongest at the back edge,
  slate() "under" x depth ramp), replacing the flat brown band.
  Long renders: a full frame at 110+ samples can exceed the MCP call limit; the script polls for the output file.
- v10 (2026-12-10). Side-view check against views/sheet2.png (right panel): our hoop floated at letter height and the
  ring cage 0.31 m out. Now the hoop RESTS on the slab (HY -0.022) and the cage centre is at -0.268, where 60-degree
  rings just touch the stone; closer is not possible without clipping the back arcs seen in the front view (camera
  wm2_camside renders this view; wordmark2-v10-gyro-side-compare.png). Plate: bottom chisel is a wide band (ridge
  19 px above the slab line, chamfer 21 px = about 58 mm deep), plate glow light 75 W at the plate centre, 0.85 m
  out, colour (1,0.80,0.46) = lighter, yellower middle. Renders: wordmark2-full-v10-compare.png, -v10-plate-compare.png.
  Open: the cage still stands further out than in the generated side view; plate rims/painting; export.
- v11 (2026-12-10). Plate-only painted-light map from Higgsfield (2 credits, about 65.7 left): views/map_plate_shading.png.
  It came back re-framed, so it is aligned to C4-2 by a bbox fit plus a small search (correlation 0.73 with C4-2's
  luminance on the plate) and saved as tex/plate_shade.png (box 910,310-1830,700 in C4-2 px, values x1.6). slate() got
  shade=(path, box, scale): the map multiplies the base colour through object coordinates (px = x/SM + CX), used on
  all three plate materials = bright centre, darker ends, dark floors, pale rims as painted. slate() also got
  downdark (down-facing faces to 0.10 on the plate edge) and the orange glow light is light-linked away from the
  plate, so the plate's bottom chisel is a shadow band. Plate glow 48 W.
  Owner asked whether textures/materials are final: NO. Ours are procedural + physically lit; C4-2 is hand-painted.
  Proposed next step: the same painted-map approach for slab and gold (Higgsfield de-lit colour + painted-light maps
  aligned to C4-2, projected through object coordinates), then bake everything to textures for the site export.
- v12 (2026-12-10): PAINTED PASS (owner agreed). wordmark/paint_pass.py projects C4-2 itself through the registered
  camera into a real UV map "paint" on every letter and stone mesh (numpy, via cam.data.view_frame, so lens shift is
  included) and mixes each material towards that painting as emission on viewer-facing faces: slab 0.8, slab edge
  0.75, plate 0.93, plate edge 0.85, gold face 0.7, bevel/lip 0.55, wall 0.4, sides 0.45. The gyro is NOT painted, and
  the slab paint is masked inside 1.1-1.24 x the O radius so C4-2's own gyro does not ghost behind ours. Geometry,
  depth, parallax and the gyro stay real 3D; colour, grain and painted light come from the picture. Build order now:
  build_wm2.py, build_atom.py, scene_wm2.py, paint_pass.py. Renders: wordmark2-full-v12-compare.png, -v12-34.png,
  -v12-plate-compare.png, -v12-slab-compare.png.
  Limits: the projection is from the front, so from a strong side angle side faces keep the procedural materials and
  areas hidden behind letters carry stretched paint; where our geometry differs from C4-2 (EDH letter shapes, plate
  outline) the paint and the relief do not line up exactly. For the site, bake "paint" + remaining shading to
  texture atlases on a decimated mesh.

## Next steps

1. Check the Blender connection (get_addon_status, get_scene_info).
2. ~~Model the gyroscope mark~~ Done 2026-12-10, see "Gyroscope" below.
3. Build the 3D wordmark from an open-licence display font reshaped toward C4-2 / D1-2: hammered gold faces, carved stone outline,
   gyroscope as the O, "EDH" on a stone tablet with a separate emissive map for the glow. Replace the image plane in hall.ts.
4. Then: tomb hall architecture, materials/lighting pass, real collection data, phone version.
