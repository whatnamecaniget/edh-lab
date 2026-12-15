# EDH Lab as a 3D world: research and recommendation

Status: research, 2026-12-09. Nothing built yet. Owner's brief: the whole site is an interactive 3D magic lab.
The opening scene is a magical nucleus that opens into orbiting cards. Collection, Commanders, Decks, Pod and Lab
are places in that world, not pages. Holo foils, particle effects, cinematic feel. References: Hearthstone trailer,
continuance.ai, kate.fm, arcmarumo.com, and a Hearthstone-style fan of cards, but with a calmer background.

## 1. What the reference sites are built with (checked in a headless Chrome)

| Site           | Stack found                                                                                                           | What to take from it                                                                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| continuance.ai | Next.js + three.js r181 (React Three Fiber). Draco-compressed .glb models, a baked 512 px HDRI, Lottie, one short mp4 | A "press space to enter" gate. Nothing heavy loads before you choose to go in, so first load stays fast. Then one camera move takes you into the scene |
| kate.fm        | Vite + three.js r171, several canvases, a "frost" Web Worker for the glass effect                                     | A loading line on black, then tactile glass. Heavy work runs in a worker. A small number of objects, each very polished                                |
| arcmarumo.com  | Next.js, one custom WebGL canvas (no three.js), CRT post effect                                                       | A tilted carousel with one centred item, browsed with arrow keys and opened with Enter. Keyboard first and accessible. Good fit for choosing a deck    |

None of them use anything exotic. Each is three.js (or raw WebGL) plus compressed assets plus careful timing.

## 2. Recommended stack

| Layer                   | Choice                                                                                                                                                                                                                     | Why                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3D in Svelte            | **Threlte 8** (`@threlte/core` 8.7, `@threlte/extras`), three.js **r187** pinned                                                                                                                                           | The app is SvelteKit with Svelte 5. Threlte is the Svelte version of React Three Fiber and needs three >= 0.172 and Svelte 5. Scenes become components, so they reuse our stores and Dexie data directly                                                                                                                                                                              |
| Renderer                | **WebGLRenderer (WebGL2) for v1**. WebGPU spike later                                                                                                                                                                      | The ready-made parts we want are WebGL-only: holospot holo materials, pmndrs postprocessing, troika text. WebGPURenderer can fall back to WebGL2, but TSL compute does not run on that fallback, and Firefox/Safari still have TSL issues. WebGL2 handles tens of thousands of instanced cards and particles. Write shaders as small modules so a later WebGPU/TSL port is mechanical |
| Animation               | **GSAP** (all plugins free since 2025) for camera paths and timelines. `@threlte/theatre` only if we want to keyframe the intro by hand                                                                                    | One timeline system for the intro, station-to-station flights and card spins                                                                                                                                                                                                                                                                                                          |
| Post effects            | pmndrs `postprocessing`: selective bloom, vignette, light chromatic aberration, noise                                                                                                                                      | Bloom only on things that glow (nucleus, sparks, mana), so the background stays dark                                                                                                                                                                                                                                                                                                  |
| Cards                   | One `InstancedMesh` (or `@three.ez/instanced-mesh` for BVH picking and culling) plus a texture atlas / DataArrayTexture of Scryfall **small** images. Load `normal`/`large` only for the focused card                      | Scryfall's image CDN sends `Access-Control-Allow-Origin: *` (checked), so real card images can be WebGL textures, unaltered. One draw call for the whole collection. One 4096 px atlas page holds about 560 small cards                                                                                                                                                               |
| Holo foil               | **holospot** (github.com/dmitrykurash/holospot, MIT, three r170+, WebGL only): diffraction foil, glitter, etched. Use it only on cards the collection marks `foil` (the store already records that)                        | It exists and the licence is clean. **simeydotme/pokemon-cards-css** is GPL-3.0: study it, don't copy it. It is also CSS, not WebGL                                                                                                                                                                                                                                                   |
| Dissolve / disintegrate | Noise-threshold dissolve with emissive edge plus a particle burst: Codrops "Dissolve effect with shaders and particles" (repo JatinChopra/emissive-dissolve-effect). Codrops "WebGPU Gommage" is the TSL version for later | Used when a search filters cards out, a card leaves a deck, or the optimiser drops a card                                                                                                                                                                                                                                                                                             |
| Text in 3D              | troika-three-text (Threlte `<Text>`) for short labels only                                                                                                                                                                 | Real reading (oracle text, stats, charts) stays in DOM panels over the canvas. See §4                                                                                                                                                                                                                                                                                                 |
| Models                  | Blender plus **blender-mcp** (`claude mcp add blender uvx blender-mcp`). Export glTF, compress with `gltf-transform` (Meshopt + KTX2)                                                                                      | For the nucleus rings, deck boxes, lab bench and pod table. Keep each scene well under 1-2 MB                                                                                                                                                                                                                                                                                         |
| Reference art           | **Higgsfield** web app with the owner's plan credits (brief in docs/higgsfield-brief.md) for moodboards, the lab backdrop plate and texture ideas. Not for card art                                                        | Card art is always the real Scryfall image                                                                                                                                                                                                                                                                                                                                            |
| Hard shader work        | Builders on Opus. **Fable** for the nucleus shader and the intro sequence, or as escalation                                                                                                                                | Matches the orchestrator's model table                                                                                                                                                                                                                                                                                                                                                |

Rejected: React Three Fiber (wrong framework, we are Svelte), Babylon.js (heavier, and the holo, post and Threlte tools are three-based), Spline (hard to drive from data, big runtime), pure WebGPU now (loses holospot and pmndrs, and the WebGL2 fallback can't run compute).

## 3. Architecture: one stage, the routes become camera stations

- **One persistent `<Canvas>` in `+layout.svelte`**, behind everything. It never unmounts, so moving between tabs is a camera flight, not a page load.
- **SvelteKit routes stay** (`/collection`, `/commanders`, `/decks`, `/pod`, `/lab/...`). Each route tells the stage which station to fly to, and mounts its DOM layer (stat panel, filters, buttons). Deep links, Back button and PWA keep working.
- **DOM layer on top, 3D layer underneath.** Every action stays a real, focusable button or input. This keeps axe and a11y >= 95, gives screen readers and keyboards a full path, and keeps text sharp.
- **Load in stages to keep Lighthouse perf >= 90.** First paint is the DOM layer plus a CSS-only nucleus poster. three.js, Threlte and the scene load in a dynamic import after first paint, or behind an "Enter the lab" gate like continuance.ai's "press space". That gate also counts as the user gesture that allows ambient sound. Card atlases stream in a worker (`createImageBitmap`), the same pattern as our data worker.
- **Quality tiers**, detected at start: _full_ (desktop GPU: bloom, holo, 20k+ particles), _lite_ (phones: no bloom, fewer particles, small atlas only), _flat_ (`prefers-reduced-motion`, no WebGL2, or the user turns 3D off). Flat is today's UI with a lab skin. It is the fallback and the reference for e2e tests.
- **Engine stays untouched.** `packages/core`, the data worker, Dexie and the simulators don't change. The 3D world is only a new view on the same stores.

## 4. The stations (first proposal, to iterate on)

Art direction from the owner's fan-of-cards image: keep the composition (fanned arc, the chosen card bigger in the
middle, a backlight behind the cards, sparks drifting). Make the world itself quiet: dark indigo and charcoal,
light coming mostly from the cards, the nucleus and the mana colours, with a vignette and shallow depth of field.
The cards are the only saturated thing on screen.

1. **Entrance: the hall and the mark.** (Owner direction, 2026-12-09.) The lab is not literal: it is an ancient
   tomb, a round carved-stone chamber with a glowing alchemy circle on the floor. Instead of vials and benches,
   the elements swirl around the room as chaotic magic particles: deconstructed matter that reads as geode crystal,
   molten metal, water, moss and stone, or obsidian, never as literal objects or big single pieces (owner,
   2026-12-10). On entry (space) the camera moves into the hall and closes up on the circle.
   In its centre floats **the mark**: an artifact like a gyroscope sphere (nested gimbal rings, polished brass and
   steel, spinning on different axes; reference `edh-lab-art/ref/gyroscope.jpg`) with an energy core. In front of
   it five crystal orbs levitate and spin, forming a pentagon in colour-pie order (W top, then U, B, R, G
   clockwise), connected to each other and to the core by arcs of energy. Below it, bevelled 3D gold title
   lettering with dark enamel reads **"EDH Playground"**. We use our own display font, extruded in three.js, not
   a game's lettering. The mark then opens up: rings spread, cards orbit out, and the five tab sigils appear.
   _Not a modified Magic logo_ (Wizards' Fan Content Policy allows its logos only unaltered).
2. **Collection: the archive vortex.** Every owned card floats in a slow galaxy, grouped by colour identity into
   five nebulae, a multicolour core and a colourless ring. Filters reshape the galaxy. Cards that don't match
   dissolve into dust and reform when the filter clears. Sort becomes position (price = height, CMC = radius).
   Click a card: it flies to the camera, spins, enlarges to readable size with holo if it's foil, and a DOM side
   panel shows stats, prices and roles as text and icons. Escape sends it back.
3. **Commanders: the summoning arc.** The ranked commanders on an arc that bends toward the viewer (B4-3): the side
   cards angle away into the dark, and the selected one sits in the middle, much nearer the camera and larger, backlit in its colour identity. Arrow keys turn the arc, Enter picks.
   The breakdown appears in the side panel.
4. **Decks: the deck vault.** Saved decks as floating ornate decks on a tilted curved carousel (the arcmarumo idea,
   look of A6-4 / B3-3), the selected one lit, nearer and larger, each showing its commander's art. Enter opens the box: the 99 fan out into a mana-curve "city" (stacks of cards by
   CMC). Building a deck shows cards flying from the archive into the box. Upgrades show bought cards arriving
   with a price tag and cut cards dissolving.
5. **Lab: the alchemy bench.** Goldfish runs as cards dealt onto a table turn by turn (replay), with the
   kill-turn distribution as a glowing projection above it. Optimiser variants are a row of vials whose fill is
   the win rate. Forge matchups show their verdict as light from each vial. Charts stay Observable Plot, shown on
   a DOM panel or as a texture.
6. **Pod: the round table.** Four seats, each deck a pillar of light in its colours, matchup edges as beams whose
   brightness is the win share. The shared table (T-141..T-143) later puts other players' seats here.

### Reference art picked (in D:\Claude\edh-lab-art, outside the repo)

| Use                  | Image                                                            | Note                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hall                 | E3-1 (final, no more images)                                     | built in real 3D: hundreds of instanced pieces (orbs, crystals, tiny gyroscopes, rune stones, keys, shards) drifting and rotating on a slow curl-noise flow, tangled with fire, vine, water and smoke particles and tied together by flickering energy arcs. The floor circle is gold, not blue                                                                                                                                                           |
| Entrance mark        | C1-3, with the carved, cracked circle texture of B2-1 / C1-2     | rings from B2-2, floats above a glowing circle, energy runs along the pentagon and into sockets in the rings, orbs in W U B R G order clockwise from the top                                                                                                                                                                                                                                                                                              |
| Wordmark             | C4-2 (rest state) and D1-2 (lit state; owner prefers it to E1-2) |
| Commanders arc       | C7-2                                                             | glowing outline on the selected card; the fan arcs downward like a hand of cards (D4 failed to show it; the 3D layout does it); the selected card tilts toward the mouse                                                                                                                                                                                                                                                                                  |
| Deck vault           | C6-2 look, but floating                                          | the boxes float on a carousel arc with no shelf (D3 failed to drop the shelf; the 3D layout does it)                                                                                                                                                                                                                                                                                                                                                      |
| Collection vortex    | B5-1                                                             | a spiral of cards in rings, which echoes the mark's rings                                                                                                                                                                                                                                                                                                                                                                                                 |
| Dissolve             | A8-2                                                             | ember edge eating the card                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Tab sigils           | A9-4                                                             | engraved brass coins                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Lab (simulations)    | F1-2                                                             | floating standing stones around the circle; each simulated game is a spark that burns out; results rise as columns of light (a glowing bar chart)                                                                                                                                                                                                                                                                                                         |
| Card close-up + info | G1-1 layout, G1-2 mana gems                                      | the card floats large with a magic outline and foil sheen; no framed panel: the right third falls into soft shadow and the info floats on it (gold serif title, faceted mana gems with the mana-font symbol inside, small engraved icons with stat lines, EUR price); the buttons are two large floating carved stone tablets with glowing gold words. Real content is Magic data (mana cost, type, roles, price), not the placeholder stats in the image |
| Textures             | F4-1 hammered gold, F4-2 slate, F4-3 brass, F4-4 obsidian        | for Blender materials; check tiling before use                                                                                                                                                                                                                                                                                                                                                                                                            |
| Pod table            | F2-2                                                             | carved round table, four seats, a pillar of light per deck in its colours, energy arcs clash over the table (brighter = stronger matchup), card shards orbit each pillar                                                                                                                                                                                                                                                                                  |

## 5. Plan

- **S0 spike (1 builder, opus/high, about 2 sessions).** Persistent Threlte canvas in the layout. A rough nucleus
  with an enter gate. Collection vortex with 2,000 real cards from the `data` branch fixtures. Click to inspect
  with a DOM panel. holospot on foils. Dissolve on filter. Measure fps on a mid phone and on desktop, plus
  Lighthouse and axe on /collection. **Gate:** 60 fps desktop, >= 30 fps mid phone, perf >= 90, a11y >= 95,
  flat mode passes today's e2e.
- **S1 art direction.** Higgsfield moodboard (lab backdrop, nucleus, palette) for the owner to pick from.
  Blender (blender-mcp) nucleus rings and a deck box. One-page style sheet: palette, glow rules, motion timing.
- **S2..S6 one station per phase**, in order Collection, Commanders, Decks, Lab, Pod. Each ships behind the
  quality tiers with flat mode intact.
- **Quality bar changes needed in CLAUDE.md:** screenshots of a WebGL scene need fixed animation time (a
  `?still=<seconds>` param) so CI screenshots are deterministic. Visual review gets a "spectacle" score next to
  the current ones. Lighthouse runs on the default (gated) entry.

## 6. Sound

Every action gets a sound, and each station has its own ambience. The rules:

- **Muted until the user enters.** Browsers block audio before a click, and the enter gate (§3) is that click. A
  sound toggle and a volume slider live in the corner. The choice is saved. Sound has its own setting, separate
  from reduced motion.
- **Engine:** Howler.js (about 10 kB gzip). One audio sprite per station (Opus in WebM, AAC fallback for old
  Safari) so a station loads its sounds in one small file. Spatial panning follows the 3D position (a card flying
  left is heard on the left).
- **Ambience in layers:** a base lab drone, made live with Web Audio (oscillators plus filtered noise, so no file
  and no loop seam), plus one recorded bed per station (archive: paper rustle and wind; bench: bubbling glass;
  pod: crowd murmur). Layers crossfade during camera flights. Ambience ducks under action sounds.
- **Sound map (first draft):** enter (F1), hover a card (soft tick), select (whoosh F2 + flip F3), filter out
  (dissolve F5, rate-limited so a big filter plays one sound, not 400), deck opens (latch + shuffle), card added
  (thud + chime), card cut (F5), simulation running (bubbling loop), finished (F4), error (low muted thud).
- **Sources, all free for use in the site:**
  - Kenney audio packs (kenney.nl): Interface Sounds, Sci-fi Sounds, Impact Sounds, RPG Audio. CC0, no credit needed.
  - Freesound.org, filtered to CC0 only.
  - Sonniss GDC bundle (gdc.sonniss.com): royalty-free, no attribution, but no re-uploading of raw files. Check
    the licence version at download, and commit only mixed sprites, never raw files.
  - ElevenLabs Sound Effects, free plan: fine here because EDH Lab is non-commercial. The free plan asks for a
    credit to elevenlabs.io, so add a credits line in the footer/about. Good for custom one-off sounds at no cost.
  - Higgsfield Audio for up to six signature sounds (docs/higgsfield-brief.md, batch F).
- **Size budget:** about 300 kB of audio per station, loaded only when you go there. The ambience drone costs 0 kB.

## 7. Open questions for the owner

1. ~~Enter gate?~~ Decided 2026-12-09: **press space to enter.** Tap or click on the prompt and Enter also work, because phones have no space bar and keyboard users expect Enter.
2. Phones: full 3D (lite tier), or flat UI with 3D accents only?
3. Higgsfield: done by hand in the web app with plan credits (docs/higgsfield-brief.md), no API key needed.
