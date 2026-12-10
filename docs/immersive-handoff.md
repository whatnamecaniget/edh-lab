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

## Next steps

1. Check the Blender connection (get_addon_status, get_scene_info).
2. ~~Model the gyroscope mark~~ Done 2026-12-10, see "Gyroscope" below.
3. Build the 3D wordmark from an open-licence display font reshaped toward C4-2 / D1-2: hammered gold faces, carved stone outline,
   gyroscope as the O, "EDH" on a stone tablet with a separate emissive map for the glow. Replace the image plane in hall.ts.
4. Then: tomb hall architecture, materials/lighting pass, real collection data, phone version.
