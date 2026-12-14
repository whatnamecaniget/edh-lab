# The entry sequence rebuild (the main scene): brief for the next orchestrating session

Written 2026-12-14 at the end of a very long orchestrating session. Owner's words are quoted. This replaces the earlier "streams like reference 4" work (Runs 16, 18, 18b) as the plan for the break-to-rest sequence.

## What the owner said (2026-12-14, in order)
- The animated trails are "low fps" and "only loosely connected to the orbs; it doesn't feel like magic is actually forming around the orbs, like in the ref pictures".
- A new bug: "the animated trails carry a mask in near proximity around them that unblurs the depth-of-field blur on objects behind them."
- "You still use the old animated particles during the sequence animation. The whole sequence should follow what we established, so better trail, better particles, close to the reference."
- THE SEQUENCE: the orbs shoot out (reference exists: chaos-ref/2-break.png), they STRUGGLE and get PULLED BACK, creating the orb rotation; the animated trails spread out of the screen as the orbs are pulled closer and settle; once contained it should look like the CONTAINED WHEEL 11 (chaos-ref/11-contained-wheel.png), or similar: "you can explore this state by generating".
- THE STONE / VORTEX: as it blows and settles it is "vivid, dense and bright as in ref number 4" (chaos-ref/4-settled-elements.png), but as it is contained it should "clear up a bit like on the contained wheel 11".
- "We need to get this sequence down in high framerate and great quality, it is the main scene."
- Earlier, the same day: the streams must extend off screen toward the camera (ref 4); the rest of the scene (tablets etc.) is separate.

## Storyboard (proposed; the owner has not yet approved it)
Timing is relative to the break (today it lands 2.8 s after the key press; the approved choreography keeps that moment).
A. BREAK (0 to about 0.8 s): white-gold burst at the core (the sealed core is behind the new doors in Run 20: the doors are open by then); the five gems are THROWN OUT to a wide pentagon near the screen edges, each trailing a thick painted stream of its element and lightning: chaos-ref/2-break.png is the target frame. Debris (rock, earth, gold shards) blasts out.
B. STRUGGLE (about 0.8 to 2.0 s): the gems strain at the end of tethers; the streams are stretched taut, whipping and spreading across the screen toward the camera and beyond the edges, vivid, dense, bright (ref 4's richness); the centre is a dense bright vortex with lightning joining the gems.
C. PULLED BACK (about 2.0 to 3.5 s): the gems spiral inward on curved paths and form the rotating wheel; the long streams curl around the wheel and contract; the vortex starts to clear.
D. CONTAINED (from about 3.5 s, the resting state): chaos-ref/11-contained-wheel.png: gems on a pentagon round the mark, each with a SHORT thick stream wrapping the ring toward the next gem, a clear turning vortex of rock, earth and gold in the ring, thin lightning between the gems, the mark and gems clearly in front. Each gem should have its own small element storm tightly around it (rays and halo for light, coiling water, smoke tendrils, flame tongues, vines and leaves): "magic actually forming around the orbs". Hover and the rest of the hall as built.
The long off-screen streams of ref 4 therefore belong to phases B and C, not to the resting state (open question for the owner: confirm that the resting state is ref 11, not ref 4; today's Run 18b rest state is ref 4-like).

## Assets that exist (edh-lab-art)
- chaos-ref/ 1 to 11 (the original references; 2 = the break, 4 = settled elements, 11 = contained wheel; 7 to 10 other contained explorations).
- streams-v2/: five streams extracted from ref 4 on black (stream-X.png, crop-X.png) and their 5 s Kling loops (stream-X.mp4, 1284x716, 24 fps); streams-video/ the older thin ones; visual-runs/run18b/.
- chaos-ref2/: S1-struggle.png, S2-pulled-back.png (these two CAME BACK AS COPIES OF REF 4: not useful as struggle frames); a contained-alt exploration (C12) FAILED (exit 3), not made.
- Credits left on the Higgsfield account: about 49.69 (kling_o3_flf 6.25 per 5 s clip, nano_banana_pro 2 per 2k image, fps_boost exists as a model: check its price).

## Technical findings that matter
- The streams today (chaos.ts, class Sweep): five bent ribbons textured by 24 fps VP9 clips (VideoTexture), anchored to the gems' screen positions, plus an invisible depth-only twin so the depth of field sees them (Run 18b). The owner's 'mask around the trails that unblurs DoF' is probably that twin or the DoF pass's 'bright' / 'over' terms (post.ts: far * (1 - over) * (1 - bright) * (1 - rack): a bright halo of the streams may count as 'bright' and un-blur whatever is near or behind it). Fix in the DoF pass: take 'bright' from the stream's own pixels only, not a blurred halo; or give the streams no depth twin and exempt them by a stencil-like marker.
- 'Low fps': the clips play at 24 fps and the VideoTexture updates at the clip rate, so the streams visibly step while everything else runs at 60+. Options: interpolate the clips to 48 or 60 fps offline (ffmpeg minterpolate, or the Higgsfield fps_boost model), or advect/blend frames on the GPU, or drop the clips for the dynamic phases and build the trails as GPU ribbons that follow each gem's real motion history (a comet tail with painted strip texture and flow noise), reserving clips for the contained look.
- The old particles (chaos.ts KINDS: motes, beads, blots, sparks, leaves, plant pieces, earth crumbs, rock lumps, metal slivers; the painted disc pieces from fx-*.webp sheets; the entry trails during the wheel-in) are what the entry still uses; they must be redone to match the references (painterly pieces, element-specific, attached to the gems/streams), not just reduced.
- The gem flight (shooting out, struggle, pull back, orbit) is driven in world.ts enter() and chaos.ts (Chaos.swirl, squeeze, shockwave, circleBoost, Mark.pose/ringSpin: approved timings). The break time (2.8 s after the key press) and the 4.2 s dolly were kept through Runs 17 and 20; if the sequence needs longer, the owner decides.
- DEV SERVER CAVEAT: the Vite dev server reloads the page when any file is saved: all frame-time measurements must use a production build (vite preview) or happen while nobody saves.
- Fable usage limit resets 06:00 Europe/Warsaw; Opus 5.5 builders were used as the fallback (owner's choice).

## Proposed plan
1. Owner approves the storyboard and the resting state (ref 11), and picks whether the streams in B and C are painted ribbons following the gems (preferred: dynamic, attached, 60 fps) or video billboards.
2. Generate the missing references (Higgsfield, about 8 to 12 credits): the STRUGGLE frame (gems far out, tethered streams taut) and the contained wheel exploration with per-gem storms, by editing ref 2 / ref 11 rather than ref 4 (ref 4 dominates the model's output: describe the gem positions explicitly, or edit a screenshot with gems repositioned).
3. Build (Opus builders, reviewers on Opus): (a) the DoF mask bug; (b) gem flight and tether physics with trail histories; (c) GPU painted ribbons per element (flow shader, 60 fps) + per-gem storms (sprite flipbooks or short clips) + element-specific debris; (d) the vortex density curve (vivid, dense, bright at the break, clearing to ref 11); (e) the contained state per ref 11; (f) performance pass: p95 under 8 ms at 1920 on a production build, cold-run long frames, lite path.
4. Review each against the references with side-by-side pictures at 1920x1080 and frame sequences at 0.5 s steps.
