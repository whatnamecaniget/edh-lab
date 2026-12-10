# Wordmark build scripts (backup copy)

Copied on 2026-12-10 from `D:/Claude/edh-lab-art/blender/wordmark/` (that folder is not a git repo). These build the 3D
"EDH Playground" wordmark in Blender; see docs/immersive-handoff.md, section "Wordmark export handoff".

The scripts read and write absolute paths under `D:/Claude/edh-lab-art/`: copy them back there to run them.

Here: all build and generator scripts, the hand-made inputs (glyphs.json, slab_ridge_all.json, D_slab_ridge.json,
D_cracks.json, wordmark-type.svg) and small textures (tex/).

NOT here (too big for main; regenerate or keep the art folder safe):
- wordmark2.blend (72 MB), the scene itself. Rebuild: build_wm2.py, build_atom.py, scene_wm2.py, paint_pass.py.
- layers_<letter>.json, slab_all.json, plate_all.json: run contours_letter.py <letter>, slab_all.py, plate_all.py.
- C/C4-2.png (the reference picture), blender/views/*.png (generated references), matgen/ and assets2/ textures.
