# Immersive 3D lab: handoff (2026-12-10)

Start here in a new session. Plan and art direction: docs/immersive-3d.md. Higgsfield brief: docs/higgsfield-brief.md.

## Where things are

- Draft (throwaway prototype, not for main as is): branch `t/T-158-proto`, worktree `D:/Claude/edh-lab-proto`.
  Code: `apps/web/src/lib/world/` (world.ts engine and intro, hall.ts mark/chaos/wordmark, stations.ts five areas,
  cards.ts card shaders and atlas, fx.ts particles/lightning, sound.ts procedural sound) and `apps/web/src/routes/world/+page.svelte` (HUD).
  Assets: `apps/web/static/proto/` (560 top-ranked cards as a stand-in collection, wordmark images, textures).
- Run it: `cd D:/Claude/edh-lab-proto/apps/web && pnpm exec vite dev --port 5199`, open http://localhost:5199/world/
  (`?auto=1` skips the gate, `?station=1..5` jumps to an area, `?nav=line|glass|ring|dock|hud`).
- Screenshots for checking: Playwright with `channel: 'chrome'` and `--use-angle=d3d11` renders WebGL on the real GPU;
  `window.__hud()` gives orb/label screen positions.
- Reference art: `D:/Claude/edh-lab-art/` (outside the repo), picks in its PICKS.md; references H1-1 (card panel) and H2-2 (nav).

## Decided by the owner

- Gate: press space (tap/click/Enter also work). Wordmark "EDH Playground" sits at the top, above the mark, lights up on entry then dims.
- World is fantasy (ancient tomb, alchemy circle, gyroscope mark, five orbs W U B R G); interface is modern (sans-serif, thin lines, dark glass, gold accent). No stone tablets or ornate frames in UI.
- Navigation = the five orbs, "Line" style labels (no boxes, soft darkened area behind each label, one gold hover colour, description wipes in under the name). The nav-style switcher at bottom-left is draft-only; remove it.
- Hall chaos was reduced; keep it calm behind the mark. Avoid heavy drop shadows.
- Collection: Vortex / Wall / Curve views, filters (fits colours, types, mana value, price, sort), cards close to the camera, hover lifts a card toward you.
- Sound on every action plus ambience; ElevenLabs free plan is fine (non-commercial, credit elevenlabs.io).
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
- Still to do: the frame blooms into a bright hoop (lighting pass: bloom, fog, environment); a lighter copy for phones.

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
- Owner review 2026-12-10 (fix FIRST, before surfaces): (1) feet of A, Y, R do not sit on one baseline (A right
  foot was snapped to the old trace at y~930 vs left foot 953; R's three foot bottoms placed independently; Y foot
  curves too rough). Add constraints: per letter, fit all foot-bottom edges as one shared line (the arch baseline) and
  all top edges as one cap line, then intersect. Re-check every letter's bottom and top at 2x zoom. (2) Slab outline is
  still a simplified mask trace and looks wonky: construct it like the letters (hand-placed facet corners, each facet
  measured against the stone-to-background edge with luminance, straight lines fitted, corners by intersection).
  (3) Tablet lacks C4-2's chips, notches and cracks along the frame and edges: read them from a zoomed grid of the
  tablet and model them as real geometry (notch cuts in frame and body, crack grooves).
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

## Next steps

1. Check the Blender connection (get_addon_status, get_scene_info).
2. ~~Model the gyroscope mark~~ Done 2026-12-10, see "Gyroscope" below.
3. Build the 3D wordmark from an open-licence display font reshaped toward C4-2 / D1-2: hammered gold faces, carved stone outline,
   gyroscope as the O, "EDH" on a stone tablet with a separate emissive map for the glow. Replace the image plane in hall.ts.
4. Then: tomb hall architecture, materials/lighting pass, real collection data, phone version.
