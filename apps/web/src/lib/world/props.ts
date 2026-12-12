import * as THREE from "three";
import { STRIP_COVER, STRIP_GAIN, stripMaterial } from "./chaos";
import { MANA } from "./fx";
import { GEM_BODIES, gemMaterial, ORB_KEYS, starTexture, type Textures } from "./hall";
import { PILLAR_REPEAT } from "./room";

/**
 * What stands in the Pod and the Lab, made from what the hall is made of: its carved pillar stone, its cut gems and
 * the painted streams of the five elements.
 */

/** Up the pillar picture: the top of each stretch that holds one gold rune band, and how tall a stretch is. */
const BAND_TOPS = [0.8725, 0.6325, 0.3875];
const BAND_SPAN = 0.245;

/**
 * The side of a round drum in the pillars' carved stone (use it with `carvedStone`). The picture is laid in stretches
 * `unit` tall, one gold band across the middle of each, so a taller drum has more bands, never stretched ones.
 * `phase` (0 to 1) is how far into a stretch the foot starts: 0.5 puts a band at every whole `unit` above the foot.
 * The foot is at y = 0; the seam is at the back (-z).
 */
export function carvedDrum(o: {
  radius: number;
  radiusTop?: number;
  height: number;
  unit: number;
  phase?: number;
  plainFoot?: boolean;
  turn?: number;
  segments?: number;
  seed?: number;
}): THREE.BufferGeometry {
  const seg = o.segments ?? 24;
  const phase = o.phase ?? 0;
  const tile = o.unit / BAND_SPAN;
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  const s1 = o.height / o.unit + phase;
  let base = 0;
  for (let k = Math.floor(phase); k < s1 - 1e-6; k++) {
    const top = BAND_TOPS[(((k * 2 + (o.seed ?? 0)) % 3) + 3) % 3];
    for (const s of [Math.max(k, phase), Math.min(k + 1, s1)]) {
      const y = (s - phase) * o.unit;
      const r = o.radius + ((o.radiusTop ?? o.radius) - o.radius) * (y / o.height);
      // a foot that starts part-way up a stretch would begin on half a band: with `plainFoot` it is plain stone instead
      const plain = o.plainFoot && k === Math.floor(phase) && phase > k;
      const v = plain ? top - (0.06 * (1 - (s - k))) / (1 - (phase - k)) : top - BAND_SPAN * (1 - (s - k));
      for (let j = 0; j <= seg; j++) {
        const th = (j / seg) * Math.PI * 2 - Math.PI / 2;
        pos.push(Math.cos(th) * r, y, Math.sin(th) * r);
        nor.push(Math.cos(th), 0, Math.sin(th));
        // the picture runs to the right as seen from outside, so its runes are not mirrored
        uv.push(
          ((o.turn ?? 0) - ((j / seg) * Math.PI * 2 * o.radius) / tile) / PILLAR_REPEAT[0],
          v / PILLAR_REPEAT[1],
        );
      }
    }
    for (let j = 0; j < seg; j++) {
      const p = base + j,
        q = p + seg + 1;
      index.push(p, q, p + 1, p + 1, q, q + 1);
    }
    base += (seg + 1) * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return geo;
}

/** Up the pillar picture: where the gold of each rune band starts and ends, as measured on it. */
const BAND_GOLD = [
  [0.704, 0.798],
  [0.455, 0.547],
  [0.204, 0.297],
];
/** The plain fluted stone from the top band up, round the picture's edge, to the lowest one. */
export const CARVED_PLAIN: readonly [number, number] = [0.801, 1.201];
/** One of the three gold rune bands (0 to 2) with a lip of stone above and below it. */
export const carvedBand = (k: number, lip = 0.012): [number, number] => [
  BAND_GOLD[k][0] - lip,
  BAND_GOLD[k][1] + lip,
];

/**
 * The four upright sides of a box in the pillars' carved stone (use it with `carvedStone`), from `y0` up to `y1`,
 * showing the picture between the heights `v` at its true proportions. `turn` is the place along the picture (0 to 1)
 * at the middle of the front (+z); the picture runs on round the box and meets itself at the back left corner.
 */
export function carvedSides(o: {
  width: number;
  depth: number;
  y0: number;
  y1: number;
  v: readonly [number, number];
  turn?: number;
}): THREE.BufferGeometry {
  const w = o.width / 2,
    d = o.depth / 2;
  const tile = (o.y1 - o.y0) / (o.v[1] - o.v[0]);
  // each side: where it starts and ends as seen from outside, its normal, and how far round the box it starts
  const sides: [number, number, number, number, number, number, number][] = [
    [-w, d, w, d, 0, 1, -w],
    [w, d, w, -d, 1, 0, w],
    [w, -d, -w, -d, 0, -1, w + o.depth],
    [-w, -d, -w, d, -1, 0, -w - o.depth],
  ];
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  sides.forEach(([x0, z0, x1, z1, nx, nz, run], k) => {
    const u0 = ((o.turn ?? 0) + run / tile) / PILLAR_REPEAT[0];
    const u1 = u0 + Math.hypot(x1 - x0, z1 - z0) / tile / PILLAR_REPEAT[0];
    const v0 = o.v[0] / PILLAR_REPEAT[1],
      v1 = o.v[1] / PILLAR_REPEAT[1];
    pos.push(x0, o.y0, z0, x1, o.y0, z1, x1, o.y1, z1, x0, o.y1, z0);
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    for (let i = 0; i < 4; i++) nor.push(nx, 0, nz);
    index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return geo;
}

/** One of the hall's cut gems (0 to 4: W U B R G) with its glint and glow, hanging in the air. */
export class Jewel {
  readonly mesh: THREE.Mesh<THREE.IcosahedronGeometry, THREE.ShaderMaterial>;
  private readonly star: THREE.Sprite;
  private readonly glow: THREE.Sprite;
  private readonly y: number;
  constructor(
    tex: Textures,
    private readonly gem: number,
    private readonly radius: number,
    at: THREE.Vector3,
  ) {
    const col = MANA[ORB_KEYS[gem]];
    this.mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(radius, 1),
      gemMaterial(new THREE.Color(GEM_BODIES[gem]), gem + at.x),
    );
    this.mesh.position.copy(at);
    this.y = at.y;
    this.star = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: starTexture(),
        color: col
          .clone()
          .lerp(new THREE.Color(1, 1, 1), 0.6)
          .multiplyScalar(1.2),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex.glow,
        color: col.clone().multiplyScalar(0.6),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.star.renderOrder = this.glow.renderOrder = 12;
    this.mesh.add(this.star, this.glow);
  }
  /** It turns, bobs a little and glints, each in its own time. */
  update(dt: number, t: number): void {
    const i = this.gem + this.mesh.position.x;
    const k = this.radius / 0.32;
    this.mesh.rotation.y += dt * 0.6;
    this.mesh.rotation.x += dt * 0.23;
    this.mesh.position.y = this.y + Math.sin(t * 0.8 + i * 1.7) * 0.07;
    this.mesh.material.uniforms.uTime.value = t;
    this.star.scale.setScalar((0.9 + Math.sin(t * 2.1 + i * 2.3) * 0.25) * k);
    this.star.material.rotation = t * 0.15 + i;
    this.glow.scale.setScalar((1.1 + Math.sin(t * 3 + i) * 0.08) * k);
  }
}

/**
 * A painted stream of one element (0 to 4) laid along a path, thick at its first point and torn to wisps at its last,
 * turned once to face `eye`. It never moves; the paint flows inside it (give `uTime` the time and `uOpacity` its strength).
 */
export function paintedStream(
  tex: Textures,
  element: number,
  path: THREE.Vector3[],
  width: number,
  eye: THREE.Vector3,
  seed: number,
): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const n = path.length;
  const pos = new Float32Array(n * 6),
    uv = new Float32Array(n * 4);
  const index: number[] = [];
  const along = new THREE.Vector3(),
    side = new THREE.Vector3(),
    toEye = new THREE.Vector3();
  const flip = seed % 2 >= 1;
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1);
    along.subVectors(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]);
    side.crossVectors(along, toEye.subVectors(eye, path[i])).normalize();
    // it leaves its source narrow and swells
    const w = width * 0.5 * (0.55 + 0.45 * Math.min(1, k * 5));
    const p = path[i];
    pos.set(
      [
        p.x + side.x * w,
        p.y + side.y * w,
        p.z + side.z * w,
        p.x - side.x * w,
        p.y - side.y * w,
        p.z - side.z * w,
      ],
      i * 6,
    );
    uv.set([1 - k, flip ? 1 : 0, 1 - k, flip ? 0 : 1], i * 4);
    if (i < n - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  const mesh = new THREE.Mesh(
    geo,
    stripMaterial(tex.chaos.strips[element], STRIP_COVER[element], STRIP_GAIN[element], seed),
  );
  mesh.frustumCulled = false;
  return mesh;
}

/** A path from a to b, in `n` steps, that rises `lift` in the middle and swings `bow` out from the upright axis there. */
export function archPath(
  a: THREE.Vector3,
  b: THREE.Vector3,
  lift: number,
  bow: number,
  n: number,
): THREE.Vector3[] {
  const mid = a.clone().lerp(b, 0.5);
  const out = Math.hypot(mid.x, mid.z) || 1;
  mid.set(mid.x * (1 + (bow * 2) / out), mid.y + lift * 2, mid.z * (1 + (bow * 2) / out));
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  return curve.getPoints(n);
}
