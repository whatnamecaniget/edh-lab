# Tools for the immersive draft (t/T-158-proto)

Scripts used to check the 3D draft without a person watching. Run from any directory; the dev server must answer on
http://localhost:5199 (see docs/immersive-handoff.md, "Where things are").

## shoot.cjs: screenshots and checks in real Chrome

`node ops/immersive-tools/shoot.cjs <output dir> '<jobs JSON>'`

Each job: `{name, w, h, q, wait, touch, dpr, actions}`. `q` is the query string (`auto=1` skips the gate,
`station=1..5` opens a section). `actions` run in order: `{wait: ms}`, `{shot: "name"}`, `{key: "Space"}`,
`{move: [x, y]}`, `{click: [x, y]}`, `{tap: [x, y]}`, `{clickSel: "css"}`, `{eval: "js", as: "label"}`.
It prints JSON: per job, console errors (`errs`), elements off the screen (`over`), and the HUD phase.
Waits that work: 11 s for the hall with `auto=1` is too short now; use 19 s for the settled hall, 24 s for a section.

Page hooks: `window.__hud()` (phase, station, label positions), `window.__world()` (the World object).

## Frame times through the entry

Record with an `eval` action before pressing Space, read back after 11.5 s:

```js
// before
(() => {
  window.__dt = [];
  let last = performance.now();
  const f = () => {
    const n = performance.now();
    window.__dt.push([Math.round(n - window.__t0), Math.round((n - last) * 10) / 10]);
    last = n;
    if (n - window.__t0 < 11000) requestAnimationFrame(f);
  };
  window.__t0 = performance.now();
  requestAnimationFrame(f);
  return 1;
})()(
  // after
  () => {
    const d = window.__dt;
    const s = [...d.map((x) => x[1])].sort((a, b) => a - b);
    return { median: s[s.length >> 1], worst: s[s.length - 1], slow: d.filter((x) => x[1] > 25) };
  },
)();
```

Healthy on the owner's desktop: median about 4 ms, one frame near 50 ms at the key press, nothing else over 25 ms.

## crop.py: zoom into a screenshot

`python -I ops/immersive-tools/crop.py <in.png> <out.png> x0,y0,x1,y1 <scale>`
(system Python: C:/Users/kamil/AppData/Local/Python/bin/python3.exe)

## sound-envelope.py: where a recording is loud

`python -I ops/immersive-tools/sound-envelope.py <file.mp3> ...` prints length, onset, peak time and a loudness
strip per 0.1 s. Use it before placing a sound cue; needs ffmpeg on PATH.
