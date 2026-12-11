import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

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
  [[0.2, 0, 0.2, 1], [0.2, 0.5, 0.8, 0.8], [0.2, 0.75, 0.7, 1]], // f
  [[0.2, 0, 0.2, 1, 0.8, 0.6, 0.8, 0]], // u
  [[0.2, 0, 0.2, 1], [0.2, 0.75, 0.75, 0.5, 0.2, 0.25]], // th
  [[0.2, 0, 0.2, 1, 0.8, 0.7], [0.2, 0.7, 0.8, 0.4]], // a
  [[0.2, 0, 0.2, 1, 0.75, 0.75, 0.2, 0.5, 0.8, 0]], // r
  [[0.75, 0.85, 0.25, 0.5, 0.75, 0.15]], // k
  [[0.15, 0, 0.85, 1], [0.15, 1, 0.85, 0]], // g
  [[0.2, 0, 0.2, 1, 0.75, 0.75, 0.2, 0.5]], // w
  [[0.2, 0, 0.2, 1], [0.8, 0, 0.8, 1], [0.2, 0.65, 0.8, 0.35]], // h
  [[0.5, 0, 0.5, 1], [0.2, 0.65, 0.8, 0.35]], // n
  [[0.5, 0, 0.5, 1]], // i
  [[0.55, 0.95, 0.25, 0.65, 0.55, 0.4], [0.45, 0.6, 0.75, 0.35, 0.45, 0.05]], // j
  [[0.2, 0.25, 0.5, 0, 0.5, 1, 0.8, 0.75]], // ei
  [[0.8, 1, 0.5, 0.8, 0.2, 1, 0.2, 0, 0.5, 0.2, 0.8, 0]], // p
  [[0.5, 0, 0.5, 1], [0.15, 1, 0.5, 0.55, 0.85, 1]], // z
  [[0.75, 1, 0.25, 0.7, 0.75, 0.35, 0.25, 0]], // s
  [[0.5, 0, 0.5, 1], [0.15, 0.65, 0.5, 1, 0.85, 0.65]], // t
  [[0.2, 0, 0.2, 1, 0.75, 0.75, 0.2, 0.5, 0.75, 0.25, 0.2, 0]], // b
  [[0.2, 0, 0.2, 1, 0.5, 0.7, 0.8, 1, 0.8, 0]], // e
  [[0.2, 0, 0.2, 1, 0.8, 0.55], [0.8, 0, 0.8, 1, 0.2, 0.55]], // m
  [[0.3, 0, 0.3, 1, 0.75, 0.65]], // l
  [[0.5, 0.9, 0.8, 0.5, 0.5, 0.1, 0.2, 0.5, 0.5, 0.9]], // ng
  [[0.15, 0, 0.15, 1, 0.85, 0, 0.85, 1, 0.15, 0]], // d
  [[0.2, 0, 0.8, 0.6, 0.5, 1, 0.2, 0.6, 0.8, 0]], // o
];
const LETTER: Record<string, number> = { F: 0, U: 1, V: 1, A: 3, R: 4, K: 5, C: 5, Q: 5, G: 6, W: 7, H: 8, N: 9, I: 10, J: 11, Y: 11, P: 13, Z: 14, S: 15, X: 15, T: 16, B: 17, E: 18, M: 19, L: 20, D: 22, O: 23, "#": 2, "&": 21 };

/** Rune numbers for a phrase; -1 marks a gap between words (drawn as two dots). TH and NG have runes of their own. */
export function runesFor(text: string): number[] {
  const out: number[] = [];
  for (const word of text.toUpperCase().split(" ")) {
    if (out.length) out.push(-1);
    for (const ch of word.replace(/TH/g, "#").replace(/NG/g, "&")) if (ch in LETTER) out.push(LETTER[ch]);
  }
  return out;
}

/** Stroke one rune (or the word divider) centred on the origin of the current transform, top toward -y. */
export function strokeRune(g: CanvasRenderingContext2D, rune: number, width: number, height: number): void {
  g.beginPath();
  if (rune < 0) {
    for (const y of [-0.22, 0.22]) {
      g.moveTo(0, y * height);
      g.lineTo(0.001, y * height);
    }
  } else {
    for (const s of RUNES[rune]) {
      for (let i = 0; i < s.length; i += 2) {
        const x = (s[i] - 0.5) * width, y = (0.5 - s[i + 1]) * height;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
    }
  }
  g.stroke();
}

/** The parts of the floor circle that turn separately: the outer rune ring, the pentagram, the centre. */
export type CircleLayer = "runes" | "star" | "core";

/** A procedural alchemy circle: rings, a ring of runes, a pentagram, small circles. White on transparent. */
export function circleTexture(size = 2048, seed = 3, layer?: CircleLayer): THREE.CanvasTexture {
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
    const has = (l: CircleLayer) => !layer || layer === l;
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
    this.mat = new LineMaterial({ linewidth: width, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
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
    let o1 = 0, o2 = 0;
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

/** Soft additive point sprites on the GPU. mode "stream": helical streams around a centre; "ember": rising embers. */
export function makeParticles(opts: {
  count: number;
  colors: THREE.Color[];
  mode: "stream" | "ember" | "smoke";
  size: number;
  seed?: number;
  area?: THREE.Vector3;
}): THREE.Points & { material: THREE.ShaderMaterial } {
  const rnd = mulberry32(opts.seed ?? 5);
  const n = opts.count;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  const col = new Float32Array(n * 3);
  const stream = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    seed[i] = rnd();
    const c = opts.colors[Math.floor(rnd() * opts.colors.length)];
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
    stream[i] = Math.floor(rnd() * 9);
    const area = opts.area ?? new THREE.Vector3(30, 14, 30);
    pos[i * 3] = (rnd() - 0.5) * area.x;
    pos[i * 3 + 1] = rnd() * area.y;
    pos[i * 3 + 2] = (rnd() - 0.5) * area.z;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aStream", new THREE.BufferAttribute(stream, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSize: { value: opts.size },
      uPR: { value: Math.min(window.devicePixelRatio, 1.75) },
      uCenter: { value: new THREE.Vector3() },
      uSpread: { value: 1 },
      uSwirl: { value: 1 },
      uOpacity: { value: 1 },
      uHeight: { value: opts.area?.y ?? 14 },
    },
    defines: { MODE: opts.mode === "stream" ? 0 : opts.mode === "ember" ? 1 : 2 },
    vertexShader: /* glsl */ `
      attribute float aSeed; attribute vec3 aColor; attribute float aStream;
      uniform float uTime, uSize, uPR, uSpread, uSwirl, uHeight; uniform vec3 uCenter;
      varying vec3 vColor; varying float vAlpha;
      mat3 rot(vec3 ax, float a){ float s=sin(a), c=cos(a), oc=1.0-c;
        return mat3(oc*ax.x*ax.x+c, oc*ax.x*ax.y+ax.z*s, oc*ax.z*ax.x-ax.y*s,
                    oc*ax.x*ax.y-ax.z*s, oc*ax.y*ax.y+c, oc*ax.y*ax.z+ax.x*s,
                    oc*ax.z*ax.x+ax.y*s, oc*ax.y*ax.z-ax.x*s, oc*ax.z*ax.z+c); }
      void main(){
        float s = aSeed; vec3 p; float a = 1.0;
        #if MODE == 0
          float u = fract(s*7.13 + uTime*(0.04 + fract(s*3.7)*0.07)*uSwirl);
          float ang = u*6.2831*2.0 + aStream*0.7;
          float r = (0.6 + fract(s*13.1)*1.0 + sin(u*12.0 + s*40.0)*0.15) * uSpread;
          p = vec3(cos(ang)*r, sin(u*6.2831*3.0 + s*10.0)*0.35*uSpread, sin(ang)*r);
          p = rot(normalize(vec3(cos(aStream*1.7), 0.6, sin(aStream*2.3))), aStream*0.8) * p;
          p += uCenter;
          a = 0.35 + 0.65*sin(u*3.14159);
        #elif MODE == 1
          p = position;
          float h = mod(position.y + uTime*(0.25 + s*0.5), uHeight);
          p.y = h;
          p.x += sin(uTime*0.4 + s*30.0)*0.6;
          p.z += cos(uTime*0.3 + s*20.0)*0.6;
          p += uCenter;
          a = smoothstep(0.0, 1.0, h) * (1.0 - smoothstep(uHeight*0.6, uHeight, h));
        #else
          float u = fract(s*5.3 + uTime*0.02*uSwirl);
          float ang = u*6.2831 + aStream;
          float r = (0.9 + fract(s*9.1)*1.2) * uSpread;
          p = vec3(cos(ang)*r, (fract(s*3.3)-0.5)*1.4*uSpread, sin(ang)*r);
          p = rot(normalize(vec3(sin(aStream), 1.0, cos(aStream))), aStream) * p + uCenter;
          a = sin(u*3.14159);
        #endif
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(uSize * uPR * (0.5 + fract(s*91.0)) * (9.0 / -mv.z), 14.0 * uPR);
        vColor = aColor; vAlpha = a;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; varying vec3 vColor; varying float vAlpha;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        #if MODE == 2
          gl_FragColor = vec4(vColor, a*a*vAlpha*uOpacity*0.55);
        #else
          gl_FragColor = vec4(vColor * a * vAlpha * uOpacity, 1.0);
        #endif
      }`,
    transparent: true,
    depthWrite: false,
    blending: opts.mode === "smoke" ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, mat) as THREE.Points & { material: THREE.ShaderMaterial };
  pts.frustumCulled = false;
  return pts;
}

export const ease = {
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t: number) => 1 - (1 - t) ** 3,
  in: (t: number) => t * t * t,
  outBack: (t: number) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
};

/** Tiny timeline: tween(dur, fn(eased t), easing) and wait. */
export class Tweens {
  private list: { t0: number; dur: number; fn: (k: number) => void; ease: (t: number) => number; done: () => void }[] = [];
  now = 0;
  tween(dur: number, fn: (k: number) => void, e: (t: number) => number = ease.inOut, delay = 0): Promise<void> {
    return new Promise((done) => this.list.push({ t0: this.now + delay, dur, fn, ease: e, done }));
  }
  wait(s: number): Promise<void> {
    return this.tween(s, () => {}, (t) => t);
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
