# Higgsfield brief: reference art and signature sounds

Budget: owner has 260 credits. This plan uses about 65 credits for the must-haves and about 120 with the optional
video and sound, which leaves more than half. Credit costs below were collected from Higgsfield's pricing page and
guides in early December 2026. **The Generate button shows the real cost: check it before every batch.**

What the art is for: reference and texture plates for the 3D lab. It is never card art (cards are always the real
Scryfall images). Don't name Magic: The Gathering, Hearthstone or any real game in prompts, and keep text and
logos out of the images.

## How to do it (web app, no API needed)

1. Go to higgsfield.ai and sign in. Open **Image** (top bar).
2. Pick the model named in the batch (model dropdown next to the prompt box). Set the aspect ratio and the
   resolution, and set the number of images per prompt.
3. Paste the prompt. Each prompt already ends with the shared style line below. Check the credit number on the
   Generate button, then generate.
4. Download what you like (download icon on each image) into `D:\Claude\edh-lab-art\<batch letter>\`, keeping
   Higgsfield's file names. This folder is outside the repo on purpose: Claude picks, compresses and commits only
   the few that get used.
5. For batch B, open a batch A image you liked and use it as the reference image (drag it into the prompt box or
   use "use as reference"), then paste the B prompt.
6. Video (batch E): open **Video**, pick Kling 4.0, 5 s, 720p, sound off, start frame = the B keyframe named.
7. Sound (batch F): open **Audio**. Check the cost on the button first. If one sound costs more than 4 credits,
   skip batch F and make those sounds on the ElevenLabs free plan instead (EDH Lab is non-commercial; credit elevenlabs.io in the footer).

Shared style line (already in each prompt):
`dark arcane laboratory, deep indigo and charcoal, low-key lighting, warm gold rim light, drifting embers, volumetric haze, cinematic, high detail, no text, no logos, no watermark`

## A. Moodboard: Soul 2.0, 16:9, 4 images per prompt (about 0.12 each, about 5 credits total)

A1 Hall. `a vast circular alchemist laboratory seen from the entrance, brass instruments, floating glass orbs, stone floor with an engraved circle, distant glowing core in the centre, dark arcane laboratory, ...style line`
A2 Nucleus. `a magical atomic nucleus: five glowing discs in white, blue, black-violet, red and green orbiting a blinding white-gold core, arcs of lightning jumping between them, sparks, dark arcane laboratory, ...`
A3 Card vortex. `thousands of blank playing cards floating in a slow spiral galaxy around a glowing core, grouped into five coloured nebulae, dark arcane laboratory, ...`
A4 Bench. `an alchemy workbench with a row of glass vials filled with glowing liquid at different levels, holographic charts projected above them, dark arcane laboratory, ...`
A5 Table. `a round stone table with four seats, each seat lit by a tall pillar of coloured light, beams of light connecting the pillars, dark arcane laboratory, ...`
A6 Deck vault. `ornate deck boxes standing on a slowly turning tilted carousel, one box in the centre lit and larger, the rest falling into shadow, dark arcane laboratory, ...`
A7 Card fan. `five ornate fantasy playing cards fanned in an arc, the middle card larger and backlit by a warm gold glow, sparks drifting, background calm and very dark, dark arcane laboratory, ...`
A8 Dissolve. `a playing card disintegrating from one corner into glowing embers and ash, the edge burning gold, dark arcane laboratory, ...`
A9 Sigils. `five circular engraved brass sigils on black, each a different simple glyph (a book, a crown, a box, a round table, a flask), soft gold glow, flat front view, ...style line`
A10 Palette. `colour study swatches for a dark magical laboratory: charcoal, deep indigo, ink violet, aged brass, ember gold, five muted mana accents, ...style line`

## B. Keyframes: Nano Banana Pro, 2K, 16:9 (2 credits each, 15 images = about 30 credits)

Pick the best image from A1, A2, A3, A6 and A7. For each, run its prompt again with that image as the reference,
3 images each. Add: `refined, consistent lighting, sharp focus on the subject, more negative space, calmer background`.

## C. Backdrop plates: Nano Banana Pro, 4K, 21:9 (4 credits each, 4 images = about 16 credits)

C1 `empty dark alchemist laboratory backdrop, very low contrast, no subject in the centre, soft haze, faint brass shapes in the far distance, ...style line`
Run twice. Then run once each for: `...with a faint ring of floating dust` and `...seen from above, looking down at an engraved floor circle`.

## D. Textures: Seedream 5.0 Lite, 1:1, 2K (1 credit each, about 12 credits)

Add `seamless tileable texture, flat even lighting, top-down` to each:
dark slate stone · brushed aged brass · engraved rune circle on pure black · worn parchment · dark leather with gold tooling ·
star dust noise on black · cracked obsidian · frosted glass · copper patina · carved wood · smoke wisps on black · ember sparks on black.

## E. Motion reference (optional): Kling 4.0, 5 s, 720p, sound off (about 12.5 credits each, 2 clips = about 25)

E1 start frame = B nucleus: `the five discs spin faster, split apart and open like a flower, the camera pushes through the bright core`.
E2 start frame = B card fan: `the cards fan out one by one from a deck, the centre card rises and turns to face the camera`.
These are timing references for the real-time intro, not footage for the site.

## F. Signature sounds (optional): Audio tab, cap 30 credits

Only the sounds that define the site. Everything else comes from free packs.
F1 `deep magical hum swelling into a bright crystalline burst, 4 seconds` (nucleus opens)
F2 `soft airy whoosh of a single card flying past, 0.6 seconds`
F3 `card flip with a faint shimmering chime, 0.5 seconds`
F4 `glass vial bubbling then a bright ding, 2 seconds` (simulation finished)
F5 `paper burning into embers with a crackle, 1.5 seconds` (card dissolves)
F6 `low steady laboratory ambience, distant machinery, soft wind, 30 seconds, loopable`
