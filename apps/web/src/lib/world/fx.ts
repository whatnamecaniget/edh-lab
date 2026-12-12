import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { type CategoryIcon, ICON_H, ICON_STROKE, ICON_W } from "./categoryicons";

export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** W U B R G as glowing light colours. */
export const MANA = {
  w: new THREE.Color(1.0, 0.95, 0.82),
  u: new THREE.Color(0.25, 0.55, 1.0),
  b: new THREE.Color(0.55, 0.3, 0.85),
  r: new THREE.Color(1.0, 0.25, 0.12),
  g: new THREE.Color(0.25, 0.9, 0.35),
} as const;
export const GOLD = new THREE.Color(1.0, 0.72, 0.35);

export function glowTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.25, "rgba(255,255,255,0.45)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Elder Futhark, each rune as strokes in a unit box (x right, y up). The same alphabet as the gyroscope's rings. */
const RUNES: number[][][] = [
  [
    [0.2, 0, 0.2, 1],
    [0.2, 0.5, 0.8, 0.8],
    [0.2, 0.75, 0.7, 1],
  ], // f
  [[0.2, 0, 0.2, 1, 0.8, 0.6, 0.8, 0]], // u
  [
    [0.2, 0, 0.2, 1],
    [0.2, 0.75, 0.75, 0.5, 0.2, 0.25],
  ], // th
  [
    [0.2, 0, 0.2, 1, 0.8, 0.7],
    [0.2, 0.7, 0.8, 0.4],
  ], // a
  [[0.2, 0, 0.2, 1, 0.75, 0.75, 0.2, 0.5, 0.8, 0]], // r
  [[0.75, 0.85, 0.25, 0.5, 0.75, 0.15]], // k
  [
    [0.15, 0, 0.85, 1],
    [0.15, 1, 0.85, 0],
  ], // g
  [[0.2, 0, 0.2, 1, 0.75, 0.75, 0.2, 0.5]], // w
  [
    [0.2, 0, 0.2, 1],
    [0.8, 0, 0.8, 1],
    [0.2, 0.65, 0.8, 0.35],
  ], // h
  [
    [0.5, 0, 0.5, 1],
    [0.2, 0.65, 0.8, 0.35],
  ], // n
  [[0.5, 0, 0.5, 1]], // i
  [
    [0.55, 0.95, 0.25, 0.65, 0.55, 0.4],
    [0.45, 0.6, 0.75, 0.35, 0.45, 0.05],
  ], // j
  [[0.2, 0.25, 0.5, 0, 0.5, 1, 0.8, 0.75]], // ei
  [[0.8, 1, 0.5, 0.8, 0.2, 1, 0.2, 0, 0.5, 0.2, 0.8, 0]], // p
  [
    [0.5, 0, 0.5, 1],
    [0.15, 1, 0.5, 0.55, 0.85, 1],
  ], // z
  [[0.75, 1, 0.25, 0.7, 0.75, 0.35, 0.25, 0]], // s
  [
    [0.5, 0, 0.5, 1],
    [0.15, 0.65, 0.5, 1, 0.85, 0.65],
  ], // t
  [[0.2, 0, 0.2, 1, 0.75, 0.75, 0.2, 0.5, 0.75, 0.25, 0.2, 0]], // b
  [[0.2, 0, 0.2, 1, 0.5, 0.7, 0.8, 1, 0.8, 0]], // e
  [
    [0.2, 0, 0.2, 1, 0.8, 0.55],
    [0.8, 0, 0.8, 1, 0.2, 0.55],
  ], // m
  [[0.3, 0, 0.3, 1, 0.75, 0.65]], // l
  [[0.5, 0.9, 0.8, 0.5, 0.5, 0.1, 0.2, 0.5, 0.5, 0.9]], // ng
  [[0.15, 0, 0.15, 1, 0.85, 0, 0.85, 1, 0.15, 0]], // d
  [[0.2, 0, 0.8, 0.6, 0.5, 1, 0.2, 0.6, 0.8, 0]], // o
];
const LETTER: Record<string, number> = {
  F: 0,
  U: 1,
  V: 1,
  A: 3,
  R: 4,
  K: 5,
  C: 5,
  Q: 5,
  G: 6,
  W: 7,
  H: 8,
  N: 9,
  I: 10,
  J: 11,
  Y: 11,
  P: 13,
  Z: 14,
  S: 15,
  X: 15,
  T: 16,
  B: 17,
  E: 18,
  M: 19,
  L: 20,
  D: 22,
  O: 23,
  "#": 2,
  "&": 21,
};

/** Rune numbers for a phrase; -1 marks a gap between words (drawn as two dots). TH and NG have runes of their own. */
export function runesFor(text: string): number[] {
  const out: number[] = [];
  for (const word of text.toUpperCase().split(" ")) {
    if (out.length) out.push(-1);
    for (const ch of word.replace(/TH/g, "#").replace(/NG/g, "&")) if (ch in LETTER) out.push(LETTER[ch]);
  }
  return out;
}

/** Adds lines (each x, y, x, y, ...) to the current path, every point scaled and then shifted; `shut` closes each. */
function trace(
  g: CanvasRenderingContext2D,
  lines: readonly (readonly number[])[],
  sx: number,
  sy: number,
  ox: number,
  oy: number,
  shut = false,
): void {
  for (const s of lines) {
    for (let i = 0; i < s.length; i += 2) {
      const x = ox + s[i] * sx,
        y = oy + s[i + 1] * sy;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    if (shut) g.closePath();
  }
}

/** Stroke one rune (or the word divider) centred on the origin of the current transform, top toward -y. */
export function strokeRune(g: CanvasRenderingContext2D, rune: number, width: number, height: number): void {
  g.beginPath();
  if (rune < 0) {
    for (const y of [-0.22, 0.22]) {
      g.moveTo(0, y * height);
      g.lineTo(0.001, y * height);
    }
  } else trace(g, RUNES[rune], width, -height, -width / 2, height / 2);
  g.stroke();
}

/**
 * Stroke a category's icon, `height` tall, centred on the origin of the current transform, in the current stroke
 * colour: squared ends and sharp corners, as carved. Sets the line width, caps, joins and the fill colour.
 */
export function strokeIcon(g: CanvasRenderingContext2D, icon: CategoryIcon, height: number): void {
  const s = height / ICON_H;
  const ox = (-ICON_W / 2) * s,
    oy = -height / 2;
  g.lineWidth = ICON_STROKE * s;
  g.lineCap = "butt";
  g.lineJoin = "miter";
  g.beginPath();
  trace(g, icon.lines, s, s, ox, oy);
  trace(g, icon.closed ?? [], s, s, ox, oy, true);
  g.stroke();
  if (!icon.solid) return;
  g.fillStyle = g.strokeStyle;
  g.beginPath();
  trace(g, icon.solid, s, s, ox, oy, true);
  g.fill();
}

/** The parts of the floor circle that turn separately: the outer rune ring, the pentagram, the centre. */
export type CircleLayer = "runes" | "star" | "core";

/** A procedural alchemy circle: rings, a ring of runes, a pentagram, small circles. White on transparent. */
export function circleTexture(size: number, seed: number, layer: CircleLayer): THREE.CanvasTexture {
  const rnd = mulberry32(seed);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const R = size / 2;
  const draw = (blur: number, lw: number, alpha: number) => {
    g.save();
    g.translate(R, R);
    g.filter = blur ? `blur(${blur}px)` : "none";
    g.strokeStyle = `rgba(255,255,255,${alpha})`;
    g.lineCap = "round";
    const has = (l: CircleLayer) => layer === l;
    const ring = (r: number, w: number) => {
      g.lineWidth = w * lw;
      g.beginPath();
      g.arc(0, 0, r * R, 0, Math.PI * 2);
      g.stroke();
    };
    if (has("runes")) {
      ring(0.97, 5);
      ring(0.93, 2.5);
      ring(0.79, 4);
    }
    if (has("star")) ring(0.76, 2);
    if (has("core")) {
      ring(0.44, 3);
      ring(0.41, 1.5);
      ring(0.16, 3);
    }
    // real runes between 0.80 and 0.92: the five colours, then the name, as on the gyroscope's rings
    const words = runesFor("white blue black red green commander edh playground the five are one");
    g.lineWidth = 3.2 * lw;
    g.lineJoin = "round";
    for (let i = 0; has("runes") && i < words.length; i++) {
      g.save();
      g.rotate((i / words.length) * Math.PI * 2);
      g.translate(0, -0.855 * R);
      strokeRune(g, words[i], 0.03 * R, 0.062 * R);
      g.restore();
    }
    // pentagram + pentagon; their small circles stay inside the 0.76 ring, clear of the turning runes
    const pts: [number, number][] = [];
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
      pts.push([Math.cos(a) * 0.685 * R, Math.sin(a) * 0.685 * R]);
    }
    if (has("star")) {
      g.lineWidth = 3.5 * lw;
      g.beginPath();
      for (let i = 0; i <= 5; i++) {
        const p = pts[(i * 2) % 5];
        if (i === 0) g.moveTo(p[0], p[1]);
        else g.lineTo(p[0], p[1]);
      }
      g.stroke();
      g.lineWidth = 2 * lw;
      g.beginPath();
      for (let i = 0; i <= 5; i++) {
        const p = pts[i % 5];
        if (i === 0) g.moveTo(p[0], p[1]);
        else g.lineTo(p[0], p[1]);
      }
      g.stroke();
      for (const p of pts) {
        g.lineWidth = 2.5 * lw;
        g.beginPath();
        g.arc(p[0], p[1], 0.075 * R, 0, Math.PI * 2);
        g.stroke();
        g.beginPath();
        g.arc(p[0], p[1], 0.05 * R, 0, Math.PI * 2);
        g.stroke();
      }
    }
    // spokes
    g.lineWidth = 1.5 * lw;
    for (let i = 0; has("core") && i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + rnd() * 0.01;
      g.beginPath();
      g.moveTo(Math.cos(a) * 0.16 * R, Math.sin(a) * 0.16 * R);
      g.lineTo(Math.cos(a) * 0.41 * R, Math.sin(a) * 0.41 * R);
      g.stroke();
    }
    g.restore();
  };
  draw(14, 3, 0.55);
  draw(0, 1, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const lineMats = new Set<LineMaterial>();
export function setLineResolution(w: number, h: number): void {
  for (const m of lineMats) m.resolution.set(w, h);
}
/** Frees the fat lines under `root` and stops tracking their materials. */
export function releaseLines(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof Line2)) return;
    lineMats.delete(o.material);
    o.geometry.dispose();
    o.material.dispose();
  });
}

/** A flickering lightning bolt between two points (fat line, additive, HDR colour so it blooms). */
export class Bolt {
  readonly line: Line2;
  private readonly geo = new LineGeometry();
  readonly mat: LineMaterial;
  private readonly n: number;
  private readonly arr: Float32Array;
  /** What the line shader reads: start and end of each segment, rewritten in place (a new buffer for every frame would pile up on the GPU). */
  private readonly pairs: THREE.InterleavedBuffer;
  private readonly rnd = mulberry32(Math.floor(Math.random() * 1e9));
  constructor(color: THREE.Color, width = 2, n = 22, boost = 3) {
    this.n = n;
    this.arr = new Float32Array(n * 3);
    this.geo.setPositions(this.arr);
    this.pairs = (this.geo.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;
    this.mat = new LineMaterial({
      linewidth: width,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mat.color = color.clone().multiplyScalar(boost);
    lineMats.add(this.mat);
    this.line = new Line2(this.geo, this.mat);
    this.line.frustumCulled = false;
  }
  update(a: THREE.Vector3, b: THREE.Vector3, amp: number): void {
    const d = new THREE.Vector3().subVectors(b, a);
    const len = d.length() || 1;
    const dir = d.clone().divideScalar(len);
    const p1 = new THREE.Vector3(0, 1, 0).cross(dir);
    if (p1.lengthSq() < 1e-4) p1.set(1, 0, 0).cross(dir);
    p1.normalize();
    const p2 = new THREE.Vector3().crossVectors(dir, p1);
    let o1 = 0,
      o2 = 0;
    for (let i = 0; i < this.n; i++) {
      const u = i / (this.n - 1);
      o1 = o1 * 0.55 + (this.rnd() - 0.5) * amp;
      o2 = o2 * 0.55 + (this.rnd() - 0.5) * amp;
      const env = Math.sin(Math.PI * u);
      this.arr[i * 3] = a.x + d.x * u + (p1.x * o1 + p2.x * o2) * env * len * 0.25;
      this.arr[i * 3 + 1] = a.y + d.y * u + (p1.y * o1 + p2.y * o2) * env * len * 0.25;
      this.arr[i * 3 + 2] = a.z + d.z * u + (p1.z * o1 + p2.z * o2) * env * len * 0.25;
    }
    // the same pairs LineGeometry.setPositions would make: point i to point i + 1
    const pairs = this.pairs.array as Float32Array;
    const arr = this.arr;
    for (let i = 0; i < (this.n - 1) * 3; i += 3) {
      const j = 2 * i;
      pairs[j] = arr[i];
      pairs[j + 1] = arr[i + 1];
      pairs[j + 2] = arr[i + 2];
      pairs[j + 3] = arr[i + 3];
      pairs[j + 4] = arr[i + 4];
      pairs[j + 5] = arr[i + 5];
    }
    this.pairs.needsUpdate = true;
    this.geo.computeBoundingBox();
    this.geo.computeBoundingSphere();
  }
  set opacity(v: number) {
    this.mat.opacity = v;
    this.line.visible = v > 0.01;
  }
}

export const ease = {
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t: number) => 1 - (1 - t) ** 3,
  in: (t: number) => t * t * t,
  outBack: (t: number) => {
    const c1 = 1.70158,
      c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
};

/** Tiny timeline: tween(dur, fn(eased t), easing) and wait. */
export class Tweens {
  private list: {
    t0: number;
    dur: number;
    fn: (k: number) => void;
    ease: (t: number) => number;
    done: () => void;
  }[] = [];
  now = 0;
  tween(
    dur: number,
    fn: (k: number) => void,
    e: (t: number) => number = ease.inOut,
    delay = 0,
  ): Promise<void> {
    return new Promise((done) => this.list.push({ t0: this.now + delay, dur, fn, ease: e, done }));
  }
  wait(s: number): Promise<void> {
    return this.tween(
      s,
      () => {},
      (t) => t,
    );
  }
  update(now: number): void {
    this.now = now;
    const keep: typeof this.list = [];
    for (const tw of this.list) {
      if (now < tw.t0) {
        keep.push(tw);
        continue;
      }
      const k = Math.min(1, (now - tw.t0) / tw.dur);
      tw.fn(tw.ease(k));
      if (k < 1) keep.push(tw);
      else tw.done();
    }
    this.list = keep;
  }
}
