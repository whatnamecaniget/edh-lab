import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ChaosTextures } from "./chaos";
import { Bolt, circleTexture, GOLD, glowTexture, MANA, runesFor, strokeRune } from "./fx";
import { type RoomTextures, TABLET_KEYS, templeStone } from "./room";
import { Wordmark, type WordmarkAssets } from "./wordmark";

export interface Textures {
  slate: THREE.Texture;
  brass: THREE.Texture;
  wordmark: WordmarkAssets;
  glow: THREE.Texture;
  /** The same circle in the three parts that turn on the hall floor: runes, star, centre. */
  circleLayers: THREE.Texture[];
  /** Gyroscope model: frame, ring_outer > ring_mid > ring_inner > socket_0..4. */
  gyro: THREE.Object3D;
  /** Painted element sheets and discs for the chaos around the mark. */
  chaos: ChaosTextures;
  room: RoomTextures;
  clasp: ClaspAssets;
}

/**
 * The gold clasp on the pit's lip, made from one picture of it seen from above (edh-lab-art/hall-clasp): its gold
 * (dark in the cuts, bright on the raised work, a garnet in the boss), the fine relief its shape does not carry (none
 * on phones and tablets), how worn it is (red: shade in the cuts, green: roughness, blue: metal or the gem's glass),
 * and its shape (see claspShape).
 */
export interface ClaspAssets {
  map: THREE.Texture;
  relief: THREE.Texture | null;
  wear: THREE.Texture;
  shape: ArrayBuffer;
}

/** Seconds from the core breaking to the gems resting in their places. */
export const GEM_INTRO = 5.2;
/** After this long the entry curves have died away and only the resting sway is left. */
export const GEM_REST = 12;
const GEM_HELD = 0.95;
/** How far toward the viewer the gems are thrown, and how wide they swing while they wheel back in. */
const GEM_NEAR = 6.2;
const GEM_SWING = 5.4;
const GEM_TURNS = 3;

/**
 * A cut gem that carries its own light: each flat facet is shaded by how it faces the viewer and three small
 * lights that circle it, so facets flash one after another as the gem turns, whatever the hall lighting is.
 */
export function gemMaterial(body: THREE.Color, seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uBody: { value: body }, uTime: { value: 0 }, uSeed: { value: seed }, uHover: { value: 0 } },
    vertexShader:
      "varying vec3 vView; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = mv.xyz; gl_Position = projectionMatrix * mv; }",
    fragmentShader: /* glsl */ `
      uniform vec3 uBody; uniform float uTime, uSeed, uHover;
      varying vec3 vView;
      void main(){
        vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
        vec3 v = normalize(-vView);
        float facing = max(dot(n, v), 0.0);
        // deep colour at the rim, lit from inside toward the middle
        vec3 c = uBody * (0.16 + 0.5 * pow(facing, 1.6)) + uBody * 1.1 * pow(facing, 9.0);
        float flash = 0.0;
        for (int i = 0; i < 3; i++) {
          float a = uTime * (0.5 + float(i) * 0.23) + uSeed * 2.1 + float(i) * 2.094;
          vec3 l = normalize(vec3(cos(a) * 0.8, sin(a * 1.3) * 0.7 + 0.4, 0.75));
          flash += pow(max(dot(reflect(-l, n), v), 0.0), 26.0);
        }
        c += mix(uBody, vec3(1.0), 0.75) * flash * 1.5;
        c += uBody * pow(1.0 - facing, 2.5) * 0.7;
        gl_FragColor = vec4(c * (1.0 + uHover * 0.5), 1.0);
      }`,
  });
}

/** A four-pointed glint for the gems, painted once. */
let star: THREE.Texture | null = null;
export function starTexture(): THREE.Texture {
  if (star) return star;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.translate(128, 128);
  const glow = g.createRadialGradient(0, 0, 0, 0, 0, 60);
  glow.addColorStop(0, "rgba(255,255,255,0.9)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = glow;
  g.fillRect(-128, -128, 256, 256);
  for (const [len, wide, rot] of [
    [124, 5, 0],
    [124, 5, Math.PI / 2],
    [64, 3.5, Math.PI / 4],
    [64, 3.5, -Math.PI / 4],
  ]) {
    g.save();
    g.rotate(rot);
    const ray = g.createLinearGradient(-len, 0, len, 0);
    ray.addColorStop(0, "rgba(255,255,255,0)");
    ray.addColorStop(0.5, "rgba(255,255,255,1)");
    ray.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = ray;
    g.beginPath();
    g.moveTo(-len, 0);
    g.quadraticCurveTo(0, -wide, len, 0);
    g.quadraticCurveTo(0, wide, -len, 0);
    g.fill();
    g.restore();
  }
  star = new THREE.CanvasTexture(c);
  star.colorSpace = THREE.SRGBColorSpace;
  return star;
}

/** The deep body colours of the five cut gems, W U B R G. */
export const GEM_BODIES = [0xfff0d2, 0x1458ff, 0x6a1fd0, 0xff2206, 0x10c236];

export const ORB_KEYS = ["w", "u", "b", "r", "g"] as const;
/** Clockwise from the top, as on the colour pie. */
export const ORB_ANGLES = [90, 18, -54, -126, 162].map((d) => (d * Math.PI) / 180);

/**
 * The flagstones' relief as a normal map, read from their picture once at start-up: the joints are cut a little into
 * the slabs, so the moving lights find them. The picture itself is too dark and too even to show on a floor that is
 * nearly all sheen; this is what lets the joints be seen, quietly.
 */
export function flagstoneRelief(picture: THREE.Texture, size: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  g.drawImage(picture.image as CanvasImageSource, 0, 0, size, size);
  const data = g.getImageData(0, 0, size, size);
  const d = data.data;
  const level = new Float32Array(size * size);
  for (let i = 0; i < level.length; i++) {
    const lum = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
    // joints are below about 27 of 255, slabs 33 to 42; the fine cracks within a slab (28 and up) are left level
    const x = Math.max(0, Math.min(1, (lum - 19) / 8));
    level[i] = x * x * (3 - 2 * x);
  }
  // the slope of that height, wrapping at the edges as the picture does
  const steep = (FLOOR_BUMP * size) / 1024;
  for (let y = 0; y < size; y++) {
    const up = ((y + size - 1) % size) * size,
      down = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const left = (x + size - 1) % size,
        right = (x + 1) % size;
      const dx = (level[y * size + right] - level[y * size + left]) * steep;
      const dy = (level[down + x] - level[up + x]) * steep;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      d[i] = (-dx * inv * 0.5 + 0.5) * 255;
      d[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
      d[i + 2] = (inv * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  g.putImageData(data, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** One white dot: stands in where a material must have a picture (to share a program) but should not be changed by it. */
export function blankTexture(r: number, g: number, b: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** How deep the joints are cut: the slope given to a joint's edge in the relief. */
const FLOOR_BUMP = 1.5;
/** How many times the flagstone picture repeats across a floor. */
const FLOOR_REPEAT = 5;
/**
 * The flagstone picture is darker than the slate the floors' colours were chosen on (0.019 against 0.042 on average);
 * this brings a floor back to the level it had, so the hall is as dim as before and no brighter.
 */
const FLOOR_GAIN = 2.2;
/**
 * How light the hall's temple floor is (linear, against its picture). At 0.06 the hall's haze and the grade's blue
 * shadows were nearly all that showed of it (one flat blue tone); at this level its own stone reads through them,
 * the floor about 15 percent lighter on the screen than before. Run 15c (new painted stone): 0.25, so the slabs read.
 */
const TEMPLE_LEVEL = 0.25;
/**
 * The temple floor's own warmth: the hall's light and the grade's shadows are blue and purple; this brings it back to a
 * near-neutral warm grey (more green against the purple, Run 15c: B/R 1.0 to 1.05 on screen between pit and pillars).
 */
const TEMPLE_TINT = [1.07, 1.3, 0.88] as const;
/** Its metal share, roughness factor (over its picture's) and reflections: a dull sheen, so the blue rim light does not glaze it. */
const TEMPLE_SHEEN = 0.04;
const TEMPLE_ROUGH = 1.1;
const TEMPLE_ENV = 0.45;
/** How much darker than the floor the bed of a channel is: a cut that light does not reach. */
const PIT_BED = 0.5;
/** The slate of the pit's lip, at the floor's level of light. */
const LIP_STONE = 0x2c2b38;
/** How much of the circle's gold the lip's line gives off by itself. */
const LINE_GLOW = 0.2;
/** The same for the blocks a clasp's ends rest on. */
const FEET_GLOW = 0.02;
const FEET_ROUGH = 0.8;
/** How much darker than a clasp's tint its feet are: flat blocks at the full tint read as pale tan next to the clasp's dark metal. */
const FEET_SHADE = 0.4;
/** The feet's own gold: a touch greener than the clasp's, as they have no hue lock and the hall's light pinks them. */
const FEET_GOLD = 0xbcaa62;
/** How much of its own gold a clasp gives off: a trace, so the metal is lit by the hall and not by itself. */
const CLASP_GLOW = 0.02;
/**
 * The tint over a clasp's picture (Run 15c: a pale gold, the worn gold of the columns' knotwork lines), the warm colour it
 * gives off, how much rougher than its picture's own roughness it is, how deep its fine relief is cut, and how large
 * it is next to the picture's metre scale (a small fitting on the lip, not a plate across it).
 */
const CLASP_GOLD = 0xf2dcae;
const CLASP_WARM = 0x8a5a22;
const CLASP_ROUGH = 1.0;
const CLASP_RELIEF = 1.6;
const CLASP_SIZE = 0.5;
/**
 * How far a clasp's lit gold is held to its own hue (so a coloured light from a gem under the pointer cannot turn it
 * olive, and the picture's deep orange reads as worn gold), that hue, and how much its lit light is lifted to the
 * knotwork lines' lightness (they are lit and glow a little; a clasp only takes the hall's light, its shading kept).
 */
const CLASP_HUE_LOCK = 0.9;
const CLASP_HUE = 0xffe2a0;
const CLASP_LIFT = 1.6;

/**
 * The ritual pit in the middle of the hall, in metres from the floor's centre and down from its surface. The floor
 * steps down once to the tread that carries the circle's rune ring, and again to the pit's floor, where the
 * pentagram lies; a round slab stands in the middle, its top just under the level of the hall floor (so nothing new
 * reaches up to the mark), with the circle's centre on it and a band of symbols round its side. Carved channels, as
 * deep as the hall's rune lines need and no deeper, run from the rim to the foot of each pillar.
 */
export const PIT = {
  /** The circle is a little larger than on a flat floor, so its rune ring fills the tread made for it. */
  circle: 13.8,
  rim: 6.92,
  /** Inner edge of the rune ring's tread. */
  ring: 5.4,
  slab: 1.7,
  /** Heights of the tread, the pit's floor and the slab's top. */
  tread: -0.2,
  floor: -0.46,
  top: -0.04,
  /** The chiselled edge of a step. */
  bevel: 0.06,
  /** One channel per pillar: how deep, half its width at the floor's surface, its cut edge, where it ends. */
  channels: 12,
  channelDepth: 0.06,
  channelHalf: 0.44,
  channelBevel: 0.035,
  channelEnd: 12.7,
} as const;

type P3 = [number, number, number];

/** Flat four-cornered faces gathered into one shape; each keeps its own normals, so edges between faces stay sharp. */
class Faces {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  /** Corners in order round the face; it is turned to face along its first normal. */
  quad(p: [P3, P3, P3, P3], n: [P3, P3, P3, P3], uv: [number, number][]): void {
    const [a, b, , d] = p;
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const vx = d[0] - a[0],
      vy = d[1] - a[1],
      vz = d[2] - a[2];
    const facing =
      (uy * vz - uz * vy) * n[0][0] + (uz * vx - ux * vz) * n[0][1] + (ux * vy - uy * vx) * n[0][2];
    for (const i of facing >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
      this.pos.push(...p[i]);
      this.nor.push(...n[i]);
      this.uv.push(...uv[i]);
    }
  }
  /**
   * An outline (radius, height; listed from the outside in) turned round the upright axis, over the given arcs. Each
   * stretch of the outline is a band of its own: level ones take the floor's picture where they lie (`span` is the
   * floor's width), upright ones take it round.
   */
  turned(outline: [number, number][], segments: number, arcs: [number, number][], span: number): void {
    for (const [from, to] of arcs) {
      const n = Math.max(1, Math.round((segments * (to - from)) / (Math.PI * 2)));
      for (let k = 0; k < n; k++) {
        const t0 = from + ((to - from) * k) / n,
          t1 = from + ((to - from) * (k + 1)) / n;
        for (let i = 0; i + 1 < outline.length; i++) {
          const [r0, y0] = outline[i],
            [r1, y1] = outline[i + 1];
          const len = Math.hypot(r1 - r0, y1 - y0);
          const nr = (y1 - y0) / len,
            ny = -(r1 - r0) / len;
          const at = (r: number, y: number, t: number): P3 => [Math.cos(t) * r, y, Math.sin(t) * r];
          const p: [P3, P3, P3, P3] = [at(r0, y0, t0), at(r1, y1, t0), at(r1, y1, t1), at(r0, y0, t1)];
          const na: P3 = [Math.cos(t0) * nr, ny, Math.sin(t0) * nr],
            nb: P3 = [Math.cos(t1) * nr, ny, Math.sin(t1) * nr];
          const level = Math.abs(ny) > 0.5;
          const uv = p.map((q, j): [number, number] =>
            level
              ? [q[0] / span + 0.5, -q[2] / span + 0.5]
              : [((j === 0 || j === 1 ? t0 : t1) * Math.max(r0, r1)) / span, q[1] / span],
          );
          this.quad(p, [na, na, nb, nb], uv);
        }
      }
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}

/** The angle of each pillar's channel, and of its two edges where they leave the pit's rim. */
function channelAngles(): { mid: number; open: number }[] {
  const open = Math.asin(PIT.channelHalf / PIT.rim);
  return Array.from({ length: PIT.channels }, (_, i) => ({
    mid: ((i + 0.5) / PIT.channels) * Math.PI * 2,
    open,
  }));
}

/** The hall floor with the pit and the channels cut out of it; the flagstones lie as on a whole floor. */
function cutFloor(radius: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  const chans = channelAngles();
  const reach = Math.sqrt(PIT.rim ** 2 - PIT.channelHalf ** 2);
  let first = true;
  // the floor's shape is drawn lying down: its y is the hall's -z
  const to = (x: number, z: number) => {
    if (first) hole.moveTo(x, -z);
    else hole.lineTo(x, -z);
    first = false;
  };
  chans.forEach((c, i) => {
    const next = chans[(i + 1) % chans.length];
    const ux = Math.cos(c.mid),
      uz = Math.sin(c.mid);
    // out along one edge of the channel, across its end, back along the other
    for (const [r, s] of [
      [reach, -PIT.channelHalf],
      [PIT.channelEnd, -PIT.channelHalf],
      [PIT.channelEnd, PIT.channelHalf],
      [reach, PIT.channelHalf],
    ])
      to(ux * r - uz * s, uz * r + ux * s);
    // round the rim to the next channel
    const a0 = c.mid + c.open,
      a1 = next.mid - next.open + (i + 1 === chans.length ? Math.PI * 2 : 0);
    for (let k = 1; k < 8; k++) {
      const a = a0 + ((a1 - a0) * k) / 8;
      to(Math.cos(a) * PIT.rim, Math.sin(a) * PIT.rim);
    }
  });
  hole.closePath();
  shape.holes.push(hole);
  const geo = new THREE.ShapeGeometry(shape, 96);
  const pos = geo.getAttribute("position"),
    uv = geo.getAttribute("uv");
  for (let i = 0; i < pos.count; i++)
    uv.setXY(i, pos.getX(i) / radius / 2 + 0.5, pos.getY(i) / radius / 2 + 0.5);
  return geo;
}

/**
 * The stone lip round the pit and the gold clasps on it, in metres. The lip stands a hand above the floor: a low outer
 * step, then a top that carries a carved braid, a gold line along its inner edge, and a cut face down into the pit.
 * It is open at each channel, and there a gold clasp bridges the channel: the runes pass under it into the pit.
 */
const LIP = {
  outer: 7.62,
  /** The low outer step, and the top. */
  step: 0.06,
  top: 0.11,
  /** The carved braid lies between these; the gold line from \`inner\` out to \`line\`. */
  braidOut: 7.4,
  braidIn: 7.1,
  line: 7.07,
  inner: 7.0,
  /** One repeat of the braid, along the lip. */
  braidUnit: 0.6,
  /** Half the gap the lip leaves at a channel; a clasp's feet close its ends there. */
  claspHalf: 0.66,
  /** The middle of a clasp's bar, which lies along the lip. Nothing of a clasp stands higher than 0.27. */
  claspAt: 7.26,
} as const;

/**
 * The pit's shapes: its stone (lip, steps, slab, the channels' cut edges), the beds of the channels, the carved top
 * of the lip, and the gold line on the lip with the feet of the clasps.
 */
function pitStone(
  segments: number,
  span: number,
): Record<"stone" | "beds" | "braid" | "line" | "feet", THREE.BufferGeometry> {
  const stone = new Faces(),
    beds = new Faces(),
    braid = new Faces(),
    line = new Faces(),
    feet = new Faces();
  const chans = channelAngles();
  const { rim, ring, slab, tread, floor, top, bevel, channelDepth: deep, channelBevel: cut } = PIT;
  const between = (gap: number): [number, number][] =>
    chans.map((c, i) => {
      const next = chans[(i + 1) % chans.length];
      return [c.mid + gap, next.mid - gap + (i + 1 === chans.length ? Math.PI * 2 : 0)];
    });
  // the lip stops at the feet of each clasp
  const lipArcs = between(Math.asin((LIP.claspHalf - 0.08) / LIP.braidIn));
  stone.turned(
    [
      [LIP.outer, 0],
      [LIP.outer - 0.06, LIP.step],
      [LIP.braidOut + 0.04, LIP.step],
      [LIP.braidOut, LIP.top],
    ],
    segments,
    lipArcs,
    span,
  );
  stone.turned(
    [
      [LIP.braidIn, LIP.top],
      [LIP.line, LIP.top],
    ],
    segments,
    lipArcs,
    span,
  );
  // the lip's cut face, down to the floor's level at the pit's edge
  stone.turned(
    [
      [LIP.inner, LIP.top],
      [rim - cut, 0],
    ],
    segments,
    lipArcs,
    span,
  );
  // the last of the edge, left open where a channel runs into the pit
  stone.turned(
    [
      [rim - cut, 0],
      [rim - cut, -deep],
    ],
    segments,
    between(chans[0].open),
    span,
  );
  stone.turned(
    [
      [rim - cut, -deep],
      [rim - cut, tread],
      [ring, tread],
      [ring - bevel, tread - bevel],
      [ring - bevel, floor],
      [slab, floor],
      [slab, top - bevel],
      [slab - bevel, top],
      [0, top],
    ],
    segments,
    [[0, Math.PI * 2]],
    span,
  );
  const up: P3 = [0, 1, 0];
  // the lip's carved top and its gold line: the braid's picture runs along the lip, one repeat every braidUnit
  for (const [from, to] of lipArcs) {
    const n = Math.max(1, Math.round((segments * (to - from)) / (Math.PI * 2)));
    const mid = (LIP.braidIn + LIP.braidOut) / 2;
    for (let k = 0; k < n; k++) {
      const t0 = from + ((to - from) * k) / n,
        t1 = from + ((to - from) * (k + 1)) / n;
      const at = (r: number, t: number): P3 => [Math.cos(t) * r, LIP.top, Math.sin(t) * r];
      const u0 = (t0 * mid) / LIP.braidUnit,
        u1 = (t1 * mid) / LIP.braidUnit;
      braid.quad(
        [at(LIP.braidOut, t0), at(LIP.braidIn, t0), at(LIP.braidIn, t1), at(LIP.braidOut, t1)],
        [up, up, up, up],
        [
          [u0, 1],
          [u0, 0],
          [u1, 0],
          [u1, 1],
        ],
      );
      line.quad(
        [at(LIP.line, t0), at(LIP.inner, t0), at(LIP.inner, t1), at(LIP.line, t1)],
        [up, up, up, up],
        [
          [0.5, 0.5],
          [0.5, 0.5],
          [0.5, 0.5],
          [0.5, 0.5],
        ],
      );
    }
  }
  const half = PIT.channelHalf - cut;
  const from = Math.sqrt(rim ** 2 - PIT.channelHalf ** 2) - 0.08;
  for (const c of chans) {
    const ux = Math.cos(c.mid),
      uz = Math.sin(c.mid);
    // a place by how far out along the channel, how far to its side, how high
    const at = (r: number, s: number, y: number): P3 => [ux * r - uz * s, y, uz * r + ux * s];
    const flat = (p: P3[]) => p.map((q): [number, number] => [q[0] / span + 0.5, -q[2] / span + 0.5]);
    const bed: [P3, P3, P3, P3] = [
      at(from, -half, -deep),
      at(PIT.channelEnd, -half, -deep),
      at(PIT.channelEnd, half, -deep),
      at(from, half, -deep),
    ];
    beds.quad(bed, [up, up, up, up], flat(bed));
    for (const side of [-1, 1]) {
      const inward: P3 = [uz * side, 0, -ux * side];
      const wall: [P3, P3, P3, P3] = [
        at(from, side * half, -deep),
        at(PIT.channelEnd, side * half, -deep),
        at(PIT.channelEnd, side * half, -cut),
        at(from, side * half, -cut),
      ];
      stone.quad(
        wall,
        [inward, inward, inward, inward],
        [
          [from / span, -deep / span],
          [PIT.channelEnd / span, -deep / span],
          [PIT.channelEnd / span, -cut / span],
          [from / span, -cut / span],
        ],
      );
      const lean: P3 = [inward[0] * Math.SQRT1_2, Math.SQRT1_2, inward[2] * Math.SQRT1_2];
      const edge: [P3, P3, P3, P3] = [
        at(from, side * half, -cut),
        at(PIT.channelEnd, side * half, -cut),
        at(PIT.channelEnd, side * PIT.channelHalf, 0),
        at(from, side * PIT.channelHalf, 0),
      ];
      stone.quad(edge, [lean, lean, lean, lean], flat(edge));
    }

    // a clasp's feet: plain gold blocks beside the channel that close the lip's ends, low under the lip's step and
    // higher under its top; the clasp lies across them and the runes pass between them into the pit
    const dir = (r: number, s: number): P3 => [ux * r - uz * s, 0, uz * r + ux * s];
    const plain: [number, number][] = [
      [0.5, 0.5],
      [0.5, 0.5],
      [0.5, 0.5],
      [0.5, 0.5],
    ];
    const block = (r0: number, r1: number, s0: number, s1: number, y0: number, y1: number) => {
      const corners: [number, number, P3][] = [
        [r0, s0, dir(0, -1)],
        [r1, s0, dir(1, 0)],
        [r1, s1, dir(0, 1)],
        [r0, s1, dir(-1, 0)],
      ];
      corners.forEach(([ra, sa, n], i) => {
        const [rb, sb] = corners[(i + 1) % 4];
        feet.quad([at(ra, sa, y0), at(rb, sb, y0), at(rb, sb, y1), at(ra, sa, y1)], [n, n, n, n], plain);
      });
      feet.quad([at(r0, s0, y1), at(r1, s0, y1), at(r1, s1, y1), at(r0, s1, y1)], [up, up, up, up], plain);
    };
    for (const side of [-1, 1]) {
      const s0 = side * PIT.channelHalf,
        s1 = side * (LIP.claspHalf - 0.04);
      block(rim - cut + 0.045, LIP.outer - 0.04, Math.min(s0, s1), Math.max(s0, s1), 0, LIP.step - 0.01);
      block(
        LIP.inner + 0.04,
        LIP.braidOut - 0.04,
        Math.min(s0, s1),
        Math.max(s0, s1),
        LIP.step - 0.01,
        LIP.top - 0.01,
      );
    }
  }
  return {
    stone: stone.build(),
    beds: beds.build(),
    braid: braid.build(),
    line: line.build(),
    feet: feet.build(),
  };
}

/** The lip's own height at a radius, and beyond its edges the gentle fall a clasp's ends take, inwards over the pit and outwards into the channel. */
function lipHeight(r: number): number {
  const edge = PIT.rim - PIT.channelBevel;
  if (r < edge) return Math.max(-0.15, (r - edge) * 0.5);
  if (r < LIP.inner) return (LIP.top * (r - edge)) / (LIP.inner - edge);
  if (r < LIP.braidOut) return LIP.top;
  if (r < LIP.braidOut + 0.04) return LIP.top - ((LIP.top - LIP.step) * (r - LIP.braidOut)) / 0.04;
  if (r < LIP.outer - 0.06) return LIP.step;
  if (r < LIP.outer) return (LIP.step * (LIP.outer - r)) / 0.06;
  return -Math.min(0.05, (r - LIP.outer) * 0.2);
}

/**
 * One clasp, sculpted: a plate cut to the clasp's outline, its boss, scroll ends and frame raised in the shape
 * itself (the knotwork is finer than the shape and comes from the relief picture). The file gives each corner as
 * how far along the lip, how far out from the middle of the bar, and how high above what it lies on; here the bar
 * is bent to the lip's curve and the whole laid over the lip's edges, as cast metal that was made for the place.
 * It stands where the channel at angle 0 meets the lip.
 * File: corner count and index count (uint32), then per corner five int16 (along and out in 0.1 mm, height in
 * 0.01 mm, the picture's u and v in 1/32767), then the indices (uint16). Made by edh-lab-art/visual-runs/run14/build-clasp.py.
 */
function claspShape(data: ArrayBuffer): THREE.BufferGeometry {
  const [count, indices] = new Uint32Array(data, 0, 2);
  const corner = new Int16Array(data, 8, count * 5);
  const index = new Uint16Array(data.slice(8 + count * 10, 8 + count * 10 + indices * 2));
  const pos = new Float32Array(count * 3),
    uv = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const along = corner[i * 5] * 1e-4 * CLASP_SIZE,
      r = LIP.claspAt + corner[i * 5 + 1] * 1e-4 * CLASP_SIZE,
      high = corner[i * 5 + 2] * 1e-5 * CLASP_SIZE;
    // what the plate lies on, eased over a hand's width so it bends over the lip's edges
    let under = 0;
    for (let k = -3; k <= 3; k++) under += lipHeight(r + k * 0.02);
    const a = along / LIP.claspAt;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = under / 7 + 0.006 + high;
    pos[i * 3 + 2] = Math.sin(a) * r;
    uv[i * 2] = corner[i * 5 + 3] / 32767;
    uv[i * 2 + 1] = corner[i * 5 + 4] / 32767;
  }
  // the file's faces are listed as the picture is seen from below: turned, they face up
  for (let i = 0; i < index.length; i += 3) {
    const b = index[i + 1];
    index[i + 1] = index[i + 2];
    index[i + 2] = b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeVertexNormals();
  return g;
}

/** A relief as a normal map: the brighter the picture, the higher. \`wrap\`: the picture repeats left to right. */
function reliefNormals(height: HTMLCanvasElement, steep: number, wrap: boolean): THREE.CanvasTexture {
  const w = height.width,
    hh = height.height;
  const src = (height.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, w, hh).data;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = hh;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const out = g.createImageData(w, hh);
  const d = out.data;
  const level = (x: number, y: number) => {
    const xx = wrap ? (x + w) % w : Math.max(0, Math.min(w - 1, x));
    return src[(Math.max(0, Math.min(hh - 1, y)) * w + xx) * 4] / 255;
  };
  for (let y = 0; y < hh; y++)
    for (let x = 0; x < w; x++) {
      const dx = (level(x + 1, y) - level(x - 1, y)) * steep,
        dy = (level(x, y + 1) - level(x, y - 1)) * steep;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      d[i] = (-dx * inv * 0.5 + 0.5) * 255;
      d[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
      d[i + 2] = (inv * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/**
 * A two-strand braid drawn as a relief (white high, black low) from x0 to x1 about the line y: \`turns\` crossings,
 * each strand passing over and then under the other, as plaited cord does.
 */
function drawBraid(
  g: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  y: number,
  swing: number,
  turns: number,
  width: number,
): void {
  const pitch = (x1 - x0) / turns;
  const strand = (k: number, from: number, to: number, casing: boolean) => {
    g.beginPath();
    for (let i = 0; i <= 24; i++) {
      const x = from + ((to - from) * i) / 24;
      const yy = y + Math.sin(((x - x0) / pitch) * Math.PI + k * Math.PI) * swing;
      if (i === 0) g.moveTo(x, yy);
      else g.lineTo(x, yy);
    }
    g.lineWidth = casing ? width * 1.9 : width;
    g.strokeStyle = casing ? "#000" : "#fff";
    g.stroke();
  };
  g.lineCap = "butt";
  g.lineJoin = "round";
  for (const k of [0, 1]) strand(k, x0, x1, false);
  // at each crossing one strand is laid over the other, turn about
  for (let n = 0; n <= turns; n++) {
    const x = x0 + n * pitch;
    const a = Math.max(x0, x - pitch * 0.3),
      b = Math.min(x1, x + pitch * 0.3);
    strand(n % 2, a, b, true);
    strand(n % 2, Math.max(x0, a - 2), Math.min(x1, b + 2), false);
  }
}

/** The lip's carved braid as a relief map, one repeat. */
function braidRelief(size: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size / 2;
  const g = c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const H = c.height;
  g.fillStyle = "#000";
  g.fillRect(0, 0, size, H);
  g.filter = `blur(${size / 128}px)`;
  // drawn three times side by side, so the soft edges meet across the repeat
  for (const shift of [-size, 0, size]) {
    drawBraid(g, shift, shift + size, H / 2, H * 0.2, 2, H * 0.16);
    g.strokeStyle = "#fff";
    g.lineWidth = H * 0.06;
    for (const y of [H * 0.08, H * 0.92]) {
      g.beginPath();
      g.moveTo(shift, y);
      g.lineTo(shift + size, y);
      g.stroke();
    }
  }
  return reliefNormals(c, size / 64, true);
}

/**
 * One part of the circle laid on the pit: level rings (inner radius, outer radius, height), all in one shape that
 * turns about the middle as the flat circle does. The picture lies on them as it does on the flat floor.
 */
function circleOnPit(
  rings: [number, number, number][],
  size: number,
  segments: number,
): THREE.BufferGeometry {
  const pos: number[] = [],
    uv: number[] = [];
  for (const [r0, r1, y] of rings)
    for (let k = 0; k < segments; k++) {
      const t0 = (k / segments) * Math.PI * 2,
        t1 = ((k + 1) / segments) * Math.PI * 2;
      const c: [number, number][] = [
        [Math.cos(t0) * r0, Math.sin(t0) * r0],
        [Math.cos(t0) * r1, Math.sin(t0) * r1],
        [Math.cos(t1) * r1, Math.sin(t1) * r1],
        [Math.cos(t1) * r0, Math.sin(t1) * r0],
      ];
      // lying down as the flat circle's plane does: the height is along the plane's own z
      for (const i of [0, 1, 2, 0, 2, 3]) {
        pos.push(c[i][0], c[i][1], y);
        uv.push(c[i][0] / size + 0.5, c[i][1] / size + 0.5);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** The words on the slab's side: one for each element, each closed by a sign of its own. */
const SLAB_WORDS = ["light", "water", "shadow", "fire", "growth"];

/**
 * The band of symbols inlaid round the slab's side, for half the way round (it is laid twice): Elder Futhark words
 * and, after each, a plain geometric sign (ringed dot, triangle, diamond, crossed ring, hourglass), between two thin
 * lines. White on transparent.
 */
function slabBandTexture(width: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = width / 16;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const H = c.height;
  const glyphs: number[] = [];
  SLAB_WORDS.forEach((word, i) => {
    glyphs.push(...runesFor(word), -2 - i);
  });
  const step = width / glyphs.length;
  const s = H * 0.25;
  const sign = (kind: number) => {
    g.beginPath();
    if (kind === 0 || kind === 3) {
      g.arc(0, 0, s, 0, Math.PI * 2);
      if (kind === 0) {
        g.moveTo(s * 0.12, 0);
        g.arc(0, 0, s * 0.12, 0, Math.PI * 2);
      } else {
        g.moveTo(-s, 0);
        g.lineTo(s, 0);
        g.moveTo(0, -s);
        g.lineTo(0, s);
      }
    } else if (kind === 1) {
      g.moveTo(0, -s);
      g.lineTo(s, s * 0.85);
      g.lineTo(-s, s * 0.85);
      g.closePath();
    } else if (kind === 2) {
      g.moveTo(0, -s * 1.1);
      g.lineTo(s * 0.8, 0);
      g.lineTo(0, s * 1.1);
      g.lineTo(-s * 0.8, 0);
      g.closePath();
    } else {
      g.moveTo(-s * 0.8, -s);
      g.lineTo(s * 0.8, -s);
      g.lineTo(-s * 0.8, s);
      g.lineTo(s * 0.8, s);
      g.closePath();
    }
    g.stroke();
  };
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const [blur, lw, alpha] of [
    [H / 16, 3, 0.5],
    [0, 1, 1],
  ]) {
    g.filter = blur ? `blur(${blur}px)` : "none";
    g.strokeStyle = `rgba(255,255,255,${alpha})`;
    g.lineWidth = (H / 64) * lw;
    for (const y of [H * 0.1, H * 0.9]) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(width, y);
      g.stroke();
    }
    g.lineWidth = (H / 26) * lw;
    glyphs.forEach((glyph, k) => {
      g.save();
      g.translate((k + 0.5) * step, H / 2);
      if (glyph < -1) sign(-2 - glyph);
      else strokeRune(g, glyph, H * 0.26, H * 0.5);
      g.restore();
    });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  t.anisotropy = 8;
  return t;
}

/**
 * A chamber's floor with its circle. With `pit` the circle lies in the hall's ritual pit (see `PIT`) and the floor
 * is cut for it and for the channels of the rune lines; without, the floor is whole and the circle lies flat on it,
 * as in the wings. Whatever it is given, the pictures it made are in `userData.pictures`, to be sent to the card
 * before anything is shown.
 */
export function floorWithCircle(tex: Textures, radius = 26, circleSize = 13, pit = false): THREE.Group {
  const g = new THREE.Group();
  const lite = tex.room.lite;
  // plain dark flagstones, one picture shared by every floor; a slab is about 1.3 m
  const flags = tex.room.floor;
  flags.wrapS = flags.wrapT = THREE.RepeatWrapping;
  flags.repeat.set(FLOOR_REPEAT, FLOOR_REPEAT);
  const relief = tex.room.floorRelief;
  relief.repeat.copy(flags.repeat);
  // the same kinds of picture as the pillars' carved stone (colour, relief, glow), so the wings' floors and the pit
  // are drawn by the program the pillars already have and start-up builds none for them; the glow picture is blank
  const stone = new THREE.MeshStandardMaterial({
    map: flags,
    normalMap: relief,
    emissiveMap: tex.room.blank,
    emissive: 0x000000,
    color: 0x3a3742,
    roughness: 0.92,
    metalness: 0.05,
  });
  stone.color.multiplyScalar(FLOOR_GAIN);
  const pictures: THREE.Texture[] = [];
  // the hall's own floor round the pit: worn flagstones laid in courses round it, a dark border band along the wall,
  // setts round each pillar's plinth, the shade where stone meets stone (build-floor.py); one picture across the disc
  let ground = stone;
  if (pit) {
    const t = tex.room.temple.floor;
    ground = templeStone(t, TEMPLE_LEVEL, TEMPLE_SHEEN);
    ground.color.setRGB(
      TEMPLE_LEVEL * TEMPLE_TINT[0],
      TEMPLE_LEVEL * TEMPLE_TINT[1],
      TEMPLE_LEVEL * TEMPLE_TINT[2],
    );
    ground.roughness = TEMPLE_ROUGH;
    ground.envMapIntensity = TEMPLE_ENV;
    pictures.push(t.map, t.orm);
    if (t.normal) pictures.push(t.normal);
  }
  const floor = new THREE.Mesh(pit ? cutFloor(radius) : new THREE.CircleGeometry(radius, 96), ground);
  floor.rotation.x = -Math.PI / 2;
  floor.name = "floor";
  g.userData.stone = stone;
  g.add(floor);
  const segments = lite ? 48 : 96;
  if (pit) {
    // the pit is cut from the floor's own stone: the flagstones carry on down its steps and over the slab, and
    // whatever tones the floor tones the pit; a channel's bed is the same stone in shade (see polishFloor)
    const shapes = pitStone(segments, radius * 2);
    const bed = stone.clone();
    const steps = new THREE.Mesh(shapes.stone, stone);
    steps.name = "pit";
    const beds = new THREE.Mesh(shapes.beds, bed);
    beds.name = "pit-beds";
    // the lip's top: plain slate with a braid carved in it (every material here has a colour, a relief and a glow
    // picture, as the floor does, so all are drawn by the program the floor already has)
    const slate = tex.slate.clone();
    slate.wrapS = slate.wrapT = THREE.RepeatWrapping;
    slate.needsUpdate = true;
    const braid = braidRelief(lite ? 128 : 256);
    const carved = new THREE.MeshStandardMaterial({
      map: slate,
      normalMap: braid,
      normalScale: new THREE.Vector2(1.6, 1.6),
      emissiveMap: tex.room.blank,
      emissive: 0x000000,
      color: LIP_STONE,
      roughness: 0.6,
      metalness: 0.15,
    });
    const lip = new THREE.Mesh(shapes.braid, carved);
    lip.name = "pit-lip";
    // the gold fittings keep the circle's gold whatever gem is under the pointer
    const level = blankTexture(128, 128, 255);
    const gold = (map: THREE.Texture, normalMap: THREE.Texture, emissiveMap: THREE.Texture, glow: number) =>
      new THREE.MeshStandardMaterial({
        map,
        normalMap,
        emissiveMap,
        color: 0xa8853f,
        metalness: 1,
        roughness: 0.45,
        emissive: GOLD.clone().multiplyScalar(0.95),
        emissiveIntensity: glow,
      });
    const line = new THREE.Mesh(shapes.line, gold(tex.room.blank, level, tex.room.blank, LINE_GLOW));
    line.name = "pit-line";
    // the clasps' feet are aged gold too, with only a little of their own light (the lip's line keeps the circle's)
    const foot = new THREE.Mesh(shapes.feet, gold(tex.room.blank, level, tex.room.blank, FEET_GLOW));
    const footMat = foot.material as THREE.MeshStandardMaterial;
    footMat.color.set(FEET_GOLD).multiplyScalar(FEET_SHADE);
    footMat.roughness = FEET_ROUGH;
    foot.name = "pit-feet";
    // the clasps: one sculpted shape drawn twelve times, where each channel meets the lip. Real metal: it shows the
    // hall and its lights, darker in the cuts and brighter on the worn edges, with a garnet of dark glass in the boss
    const { map, relief, wear, shape } = tex.clasp;
    const metal = new THREE.MeshStandardMaterial({
      map,
      emissiveMap: map,
      aoMap: wear,
      roughnessMap: wear,
      metalnessMap: wear,
      color: CLASP_GOLD,
      metalness: 1,
      roughness: CLASP_ROUGH,
      emissive: CLASP_WARM,
      emissiveIntensity: CLASP_GLOW,
    });
    // the hall's coloured lights (a gem under the pointer) shade the metal but must not turn it: its lit colour keeps its
    // brightness and goes back toward gold, the garnet (not metal) excepted. Built with the material, at start-up
    const hue = new THREE.Color(CLASP_HUE);
    const tone = `vec3(${hue.r.toFixed(4)}, ${hue.g.toFixed(4)}, ${hue.b.toFixed(4)})`;
    metal.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `{
          const vec3 w = vec3(0.2126, 0.7152, 0.0722);
          vec3 gold = ${tone};
          outgoingLight = mix(outgoingLight, gold * (dot(outgoingLight, w) / dot(gold, w)) * ${CLASP_LIFT.toFixed(2)}, ${CLASP_HUE_LOCK.toFixed(2)} * metalnessFactor);
        }
        #include <opaque_fragment>`,
      );
    };
    metal.customProgramCacheKey = () => "clasp-gold";
    if (relief) {
      metal.normalMap = relief;
      metal.normalScale.set(CLASP_RELIEF, CLASP_RELIEF);
    }
    const chans = channelAngles();
    const clasps = new THREE.InstancedMesh(claspShape(shape), metal, chans.length);
    const place = new THREE.Matrix4();
    chans.forEach((c, i) => {
      clasps.setMatrixAt(i, place.makeRotationY(-c.mid));
    });
    clasps.instanceMatrix.needsUpdate = true;
    clasps.computeBoundingSphere();
    clasps.name = "pit-clasps";
    g.userData.clasp = metal;
    pictures.push(slate, braid, level, map, wear);
    if (relief) pictures.push(relief);
    g.add(steps, beds, lip, clasps, line, foot);
  }
  const { ring, slab, tread, top, bevel } = PIT;
  // which rings of the pit each part of the circle lies on: the rune ring on its tread, the pentagram and the
  // centre across the pit's floor and the whole top of the slab
  const inside: [number, number, number][] = [
    [slab, ring - bevel, PIT.floor],
    [0, slab - bevel, top],
  ];
  const lies: [number, number, number][][] = [[[ring, PIT.rim - PIT.channelBevel, tread]], inside, inside];
  tex.circleLayers.forEach((map, i) => {
    const circle = new THREE.Mesh(
      pit ? circleOnPit(lies[i], circleSize, segments) : new THREE.PlaneGeometry(circleSize, circleSize),
      new THREE.MeshBasicMaterial({
        map,
        color: GOLD.clone().multiplyScalar(0.95),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    circle.rotation.x = -Math.PI / 2;
    circle.position.y = 0.02 + i * 0.001;
    circle.name = `circle-${i}`;
    g.add(circle);
  });
  if (pit) {
    // the symbols round the slab's side: the circle's gold, lit with it and travelling with its rune ring (see turnCircles)
    const symbols = slabBandTexture(lite ? 1024 : 2048);
    pictures.push(symbols);
    const height = top - bevel - PIT.floor - 0.04;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(slab + 0.008, slab + 0.008, height, segments, 1, true),
      new THREE.MeshBasicMaterial({
        map: symbols,
        color: GOLD.clone().multiplyScalar(0.95),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    band.position.y = PIT.floor + 0.02 + height / 2;
    band.name = "slab-band";
    g.add(band);
    const outer = g.getObjectByName("circle-0") as THREE.Mesh;
    outer.userData.band = band;
    // and the clasps breathe with it, faintly (see turnCircles)
    outer.userData.clasp = g.userData.clasp;
  }
  g.userData.pictures = pictures;
  return g;
}

/**
 * Worn, polished stone: coloured lights slide across it. The sheen on plain stone is the colour of the light (the
 * hall's blue rim light); `sheen` (0 to 1) gives it the stone's own colour instead, and `own` lets the stone show a little of
 * that colour whatever the light, for a floor with a tone of its own (the light everywhere is blue, so tint alone does not show).
 */
export function polishFloor(floor: THREE.Group, color = 0x2c2b38, sheen = 0.15, own = 0): void {
  // the flagstones of the wings' floors and of the hall's pit (the hall's own floor round it has its own stone)
  const slab = floor.userData.stone as THREE.MeshStandardMaterial;
  slab.color.set(color).multiplyScalar(FLOOR_GAIN);
  slab.roughness = 0.6;
  slab.metalness = sheen;
  if (own > 0) {
    slab.emissive.set(color);
    slab.emissiveIntensity = own;
  }
  // the beds of the hall's channels: the same stone, in shade
  const beds = floor.getObjectByName("pit-beds") as THREE.Mesh | undefined;
  if (beds) {
    const bed = beds.material as THREE.MeshStandardMaterial;
    bed.copy(slab);
    bed.color.multiplyScalar(PIT_BED);
  }
}

/** The three parts of a floor circle, outermost first. */
export function circleLayers(floor: THREE.Group): THREE.Mesh[] {
  return [0, 1, 2].map((i) => floor.getObjectByName(`circle-${i}`) as THREE.Mesh);
}

/** Radians per second: outer runes, pentagram, centre. */
const CIRCLE_SPEEDS = [0.05, -0.085, -0.15];
/** The rune ring turns one way, everything inside it the other; `boost` (the entry surge) speeds and brightens all of them. */
export function turnCircles(circles: THREE.Mesh[], dt: number, t: number, boost = 0): void {
  circles.forEach((c, i) => {
    c.rotation.z += dt * CIRCLE_SPEEDS[i] * (1 + boost * 8);
    const opacity = 0.5 + Math.sin(t * 1.2) * 0.08 + boost;
    (c.material as THREE.MeshBasicMaterial).opacity = opacity;
    // the symbols round the hall's slab are lit with the circle and travel with its rune ring: the same way round
    // (counterclockwise from above) at the same rate, the band's turn about the upright being the ring's own
    const band = c.userData.band as THREE.Mesh | undefined;
    if (band) {
      (band.material as THREE.MeshBasicMaterial).opacity = opacity;
      band.rotation.y = c.rotation.z;
    }
    // the clasps on the hall's lip keep their own gold and only breathe with the circle
    const clasp = c.userData.clasp as THREE.MeshStandardMaterial | undefined;
    if (clasp) clasp.emissiveIntensity = CLASP_GLOW * Math.min(2, 1 + Math.sin(t * 1.2) * 0.12 + boost);
  });
}

/** The gyroscope mark (modelled in Blender: edh-lab-art/blender/gyroscope.blend) around a blazing core. */
export class Gyro {
  readonly group = new THREE.Group();
  /** Gimbal pivots, outer to inner; each one's pins sit on the axis it turns about. */
  readonly rings: THREE.Object3D[] = [];
  readonly core: THREE.Mesh;
  readonly halo: THREE.Sprite;
  readonly light: THREE.PointLight;
  spin = 1;
  /** Frame and rings together; sways gently so the mount never looks frozen. */
  private readonly model: THREE.Object3D;
  constructor(tex: Textures, scale = 1) {
    const model = tex.gyro.clone(true);
    this.model = model;
    this.group.add(model);
    for (const name of ["ring_outer", "ring_mid", "ring_inner"]) {
      const ring = model.getObjectByName(name);
      if (!ring) throw new Error(`gyroscope.glb has no ${name}`);
      this.rings.push(ring);
    }
    this.core = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 32, 16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.55, 1.1) }),
    );
    this.group.add(this.core);
    this.halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex.glow,
        color: new THREE.Color(0.9, 0.65, 0.4),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.halo.scale.setScalar(1.5);
    this.group.add(this.halo);
    this.light = new THREE.PointLight(0xffc88a, 7, 14, 1.6);
    this.group.add(this.light);
    this.group.scale.setScalar(scale);
  }
  update(dt: number, t: number): void {
    const [a, b, c] = this.rings;
    a.rotation.y += dt * 0.35 * this.spin;
    b.rotation.x += dt * 0.55 * this.spin;
    c.rotation.y += dt * 0.8 * this.spin;
    this.model.rotation.y = Math.sin(t * 0.31) * 0.14;
    this.model.rotation.x = Math.sin(t * 0.23 + 1.3) * 0.05;
    this.model.rotation.z = Math.sin(t * 0.19 + 2.1) * 0.03;
    const pulse = 1 + Math.sin(t * 2.3) * 0.06 + Math.sin(t * 7.1) * 0.02;
    this.halo.scale.setScalar(1.5 * pulse);
  }
}

/** The mark: gyroscope, five orbs in a pentagon in front of it, energy along the edges and into the core, the wordmark below. */
export class Mark {
  readonly group = new THREE.Group();
  readonly gyro: Gyro;
  readonly orbs: THREE.Mesh[] = [];
  readonly orbGlows: THREE.Sprite[] = [];
  private readonly orbStars: THREE.Sprite[] = [];
  /**
   * Seconds since the big core broke (see pose and ringSpin). Infinity: at rest.
   */
  introT = Number.POSITIVE_INFINITY;
  /** Half-width and half-height the gems may reach when thrown at the viewer: just inside the screen edges. */
  readonly reach = new THREE.Vector2(5.4, 3.3);
  readonly orbLights: THREE.PointLight[] = [];
  readonly orbHome: THREE.Vector3[] = [];
  readonly edges: Bolt[] = [];
  readonly spokes: Bolt[] = [];
  readonly wordmark: Wordmark;
  appear = 0;
  orbOut = 0;
  energy = 0;
  hovered = -1;
  private readonly hoverAmt = [0, 0, 0, 0, 0];
  constructor(tex: Textures) {
    this.gyro = new Gyro(tex);
    this.group.add(this.gyro.group);
    const stars = starTexture();
    ORB_KEYS.forEach((k, i) => {
      const col = MANA[k];
      // a round cut gem: flat facets that catch the light as it turns, lit from inside
      const mat = gemMaterial(new THREE.Color(GEM_BODIES[i]), i);
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), mat);
      const star = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: stars,
          color: col
            .clone()
            .lerp(new THREE.Color(1, 1, 1), 0.6)
            .multiplyScalar(1.3),
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          transparent: true,
        }),
      );
      star.renderOrder = 12;
      orb.add(star);
      this.orbStars.push(star);
      orb.userData.index = i;
      const a = ORB_ANGLES[i];
      const home = new THREE.Vector3(Math.cos(a) * 2.45, Math.sin(a) * 2.45, 1.15);
      this.orbHome.push(home);
      this.group.add(orb);
      this.orbs.push(orb);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tex.glow,
          color: col.clone().multiplyScalar(0.7),
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          transparent: true,
        }),
      );
      glow.scale.setScalar(1.2);
      glow.renderOrder = 12;
      orb.add(glow);
      this.orbGlows.push(glow);
      const light = new THREE.PointLight(col, 4, 5, 2);
      orb.add(light);
      this.orbLights.push(light);
      const e = new Bolt(col.clone().lerp(MANA[ORB_KEYS[(i + 1) % 5]], 0.5), 1.6, 26, 2.5);
      this.edges.push(e);
      this.group.add(e.line);
      const s = new Bolt(col, 1.6, 20, 3);
      this.spokes.push(s);
      this.group.add(s.line);
    });
    this.wordmark = new Wordmark(tex.wordmark, new THREE.Vector3(0, 3.3 + 4.25, 1.2));
    this.group.position.set(0, 3.3, 0);
  }
  orbWorld(i: number, out = new THREE.Vector3()): THREE.Vector3 {
    return this.orbs[i].getWorldPosition(out);
  }
  /**
   * Where gem i is, relative to the mark. Entry: thrown straight out; caught and straining; then it gives in and
   * spirals inward in one movement, fast at first, slowing as it nears its place, running a little past it and
   * swaying back. At rest it never quite stops: a small slow sway round its place.
   */
  private pose(i: number, t: number, out: THREE.Vector3): THREE.Vector3 {
    const T = this.introT;
    const home = this.orbHome[i];
    const rest = Math.hypot(home.x, home.y);
    // the small sway that never stops
    let turn = Math.sin(t * 0.42 + i * 1.9) * 0.03;
    let r = rest + Math.sin(t * 0.33 + i * 2.7) * 0.045;
    let z = home.z;
    // thrown: straight out and at the viewer, as far as the screen edge in its own direction
    const a0 = ORB_ANGLES[i];
    const edge = 1 / Math.hypot(Math.cos(a0) / this.reach.x, Math.sin(a0) / this.reach.y);
    if (T < GEM_HELD) {
      turn = 0;
      let k: number;
      if (T < 0.32) k = 1 - (1 - T / 0.32) ** 3;
      else {
        // caught by something unseen: it strains outward and trembles where it stopped
        const u = (T - 0.32) / (GEM_HELD - 0.32);
        k = 1 + Math.sin(T * 75 + i) * 0.012 * (1 - u * 0.4) + Math.sin(u * Math.PI) * 0.035;
      }
      r = edge * k;
      z = 0.25 + (GEM_NEAR - 0.25) * Math.min(1, k);
    } else if (Number.isFinite(T)) {
      const u = T - GEM_HELD;
      // spin and pull are one curve: both start from rest, peak at once, and die away together.
      // It stays near the viewer a little longer than it stays wide, so the wheel sweeps past the screen edges.
      const left = Math.exp(-((u / 1.0) ** 1.45));
      const pulled = Math.exp(-((u / 0.95) ** 1.5));
      const near = Math.exp(-((u / 1.15) ** 1.6));
      // past its place, then swaying back
      const s = Math.max(0, u - 2.1);
      const sway = Math.sin(s * 1.9) * Math.exp(-s / 1.7);
      turn = turn * (1 - left) - GEM_TURNS * Math.PI * 2 * (1 - left) - 0.34 * sway;
      // from the edge where it was held, out onto the wide swing, then in
      const wide = edge + (GEM_SWING - edge) * Math.min(1, u / 0.35);
      r =
        r +
        (wide - rest) * pulled -
        0.4 * Math.sin(Math.min(1, u / 2.6) * Math.PI) * (1 - pulled) +
        0.12 * sway;
      z = home.z + (GEM_NEAR - home.z) * near;
    }
    const a = ORB_ANGLES[i] + turn;
    return out.set(Math.cos(a) * r, Math.sin(a) * r, z);
  }
  /**
   * The rings drive the entry: racing after the break, braked hard to a stop (which is what catches the gems),
   * thrown into reverse (which pulls the gems in), then easing down to their usual slow turn.
   */
  private ringSpin(): number {
    const T = this.introT;
    if (!Number.isFinite(T)) return -1;
    if (T < 0.3) return 16;
    if (T < GEM_HELD - 0.15) return 16 * (1 - (T - 0.3) / (GEM_HELD - 0.45)) ** 2;
    if (T < GEM_HELD) return 0;
    const u = T - GEM_HELD;
    const rev = Math.min(1, u / 0.35);
    return -(1 + 15 * Math.exp(-((u / 1.3) ** 1.45))) * rev * rev * (3 - 2 * rev);
  }
  update(dt: number, t: number): void {
    this.gyro.spin = this.ringSpin();
    this.gyro.update(dt, t);
    const s = Math.max(0.0001, this.appear);
    this.gyro.group.scale.setScalar(s);
    const core = new THREE.Vector3();
    for (let i = 0; i < 5; i++) {
      this.hoverAmt[i] += ((this.hovered === i ? 1 : 0) - this.hoverAmt[i]) * Math.min(1, dt * 8);
      const h = this.hoverAmt[i];
      const o = this.orbs[i];
      this.pose(i, t, o.position);
      o.position.z += h * 0.35;
      o.scale.setScalar(Math.max(0.0001, this.orbOut) * (1 + h * 0.35));
      o.rotation.y += dt * 0.6;
      o.rotation.x += dt * 0.23;
      const gem = (o.material as THREE.ShaderMaterial).uniforms;
      gem.uTime.value = t;
      gem.uHover.value = h;
      this.orbStars[i].scale.setScalar(0.9 + h * 0.5 + Math.sin(t * 2.1 + i * 2.3) * 0.25);
      (this.orbStars[i].material as THREE.SpriteMaterial).rotation = t * 0.15 + i;
      this.orbGlows[i].scale.setScalar(1.1 + h * 0.6 + Math.sin(t * 3 + i) * 0.08);
      this.orbLights[i].intensity = (4 + h * 8) * this.orbOut;
    }
    for (let i = 0; i < 5; i++) {
      const a = this.orbs[i].position;
      const b = this.orbs[(i + 1) % 5].position;
      if (Math.random() < 0.5) this.edges[i].update(a, b, 0.22);
      this.edges[i].opacity = this.energy * (0.55 + Math.random() * 0.2);
      if (Math.random() < 0.5) this.spokes[i].update(a, core, 0.3);
      this.spokes[i].opacity = this.energy * (0.5 + this.hoverAmt[i] * 0.5) * (0.6 + Math.random() * 0.4);
    }
  }
}

export function loadTex(url: string, srgb = true): Promise<THREE.Texture> {
  return new Promise((res, rej) =>
    new THREE.TextureLoader().load(
      url,
      (t) => {
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        res(t);
      },
      undefined,
      rej,
    ),
  );
}

/** Loads a Draco-compressed .glb exported from Blender. */
export async function loadModel(url: string, base: string): Promise<THREE.Object3D> {
  const draco = new DRACOLoader().setDecoderPath(`${base}/proto/draco/`);
  const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(url);
  draco.dispose();
  return gltf.scene;
}

async function loadWordmark(base: string): Promise<WordmarkAssets> {
  const dir = `${base}/proto`;
  const map = async (name: string, srgb = true, gltfUv = true) => {
    const t = await loadTex(`${dir}/wm-${name}.webp`, srgb);
    // glTF UVs start at the top; the glow planes use three's own UVs
    t.flipY = !gltfUv;
    return t;
  };
  const [model, meta, letters, lettersNormal, stone, stoneNormal, gyro, coreGlow, coreHalo, halo] =
    await Promise.all([
      loadModel(`${dir}/wordmark.glb`, base),
      fetch(`${dir}/wordmark.json`).then((r) => r.json() as Promise<WordmarkAssets["meta"]>),
      map("letters"),
      map("letters-n", false),
      map("stone"),
      map("stone-n", false),
      map("gyro"),
      map("coreglow", true, false),
      map("corehalo", true, false),
      map("halo", true, false),
    ]);
  const [carve, carveSoft] = await Promise.all([
    loadTex(`${dir}/wm-carve.webp`, false),
    loadTex(`${dir}/wm-carve-soft.webp`, false),
  ]);
  return {
    model,
    meta,
    maps: { letters, lettersNormal, stone, stoneNormal, gyro, coreGlow, coreHalo, halo, carve, carveSoft },
  };
}

/** `lite`: the gyroscope copy with a quarter of the triangles, for phones and tablets. */
export async function loadTextures(base: string, lite = false): Promise<Textures> {
  const [[slate, brass], gyro, wordmark] = await Promise.all([
    Promise.all(["slate", "brass"].map((n) => loadTex(`${base}/proto/${n}.jpg`))),
    loadModel(`${base}/proto/${lite ? "gyroscope-lite" : "gyroscope"}.glb`, base),
    loadWordmark(base),
  ]);
  gyro.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.name === "socket") m.emissiveIntensity = 5;
  });
  const glow = glowTexture();
  const kinds = ["light", "water", "shadow", "fire", "growth"];
  const fx = await Promise.all(
    [...kinds, "dust", "core", ...kinds.map((k) => `strip-${k}`)].map((n) =>
      loadTex(`${base}/proto/fx-${n}.webp`),
    ),
  );
  const chaos: ChaosTextures = {
    elements: fx.slice(0, 5),
    dust: fx[5],
    core: fx[6],
    strips: fx.slice(7, 12),
    glow,
  };
  // phones and tablets take the tablets at half size and without their relief maps (a flat one stands in, so the
  // tablets are drawn by the pillars' program there too); the masks of the lines that light are thin, so a desktop
  // takes them at full size, and they are kept as one channel (a quarter of the memory)
  const small = lite ? "-s" : "";
  const flat = lite ? blankTexture(128, 128, 255) : null;
  const [pillar, pillarGlow, pillarNormal, col, colGlow, colNormal, rope, ropeNormal, wall, floor, tablets] =
    await Promise.all([
      loadTex(`${base}/proto/hall-pillar.webp`),
      loadTex(`${base}/proto/hall-pillar-glow.webp`),
      loadTex(`${base}/proto/hall-pillar-n.webp`, false),
      // the columns' sheet: half size and no relief on phones and tablets, as for the carved tablets
      loadTex(`${base}/proto/hall-col${small}.webp`),
      loadTex(`${base}/proto/hall-col-glow${small}.webp`),
      flat ?? loadTex(`${base}/proto/hall-col-n.webp`, false),
      loadTex(`${base}/proto/hall-rope.webp`),
      flat ?? loadTex(`${base}/proto/hall-rope-n.webp`, false),
      loadTex(`${base}/proto/hall-wall.webp`),
      loadTex(`${base}/proto/hall-floor.webp`),
      Promise.all(
        TABLET_KEYS.map(async (k) => {
          const [map, glow, normal] = await Promise.all([
            loadTex(`${base}/proto/hall-tablet-${k}${small}.webp`),
            loadTex(`${base}/proto/hall-tablet-${k}-glow${small}.webp`, false).then((t) => {
              t.format = THREE.RedFormat;
              return t;
            }),
            flat ?? loadTex(`${base}/proto/hall-tablet-${k}-n.webp`, false),
          ]);
          return { map, glow, normal };
        }),
      ),
    ]);
  // the clasp: half-size pictures, a coarser shape and no relief picture on phones and tablets
  const [claspMap, claspWear, claspRelief, claspData] = await Promise.all([
    loadTex(`${base}/proto/hall-clasp${small}.webp`),
    loadTex(`${base}/proto/hall-clasp-orm${small}.webp`, false),
    lite ? null : loadTex(`${base}/proto/hall-clasp-n.webp`, false),
    fetch(`${base}/proto/hall-clasp${small}.bin`).then((r) => r.arrayBuffer()),
  ]);
  // the hall's temple floor and the atlas of its plinths and base course (made by visual-runs/run15/build-*.py)
  const [floorMap, floorOrm, floorNormal, baseMap, baseOrm, baseNormal] = await Promise.all([
    loadTex(`${base}/proto/hall-floor2${small}.webp`),
    loadTex(`${base}/proto/hall-floor2-orm${small}.webp`, false),
    lite ? null : loadTex(`${base}/proto/hall-floor2-n.webp`, false),
    loadTex(`${base}/proto/hall-base${small}.webp`),
    loadTex(`${base}/proto/hall-base-orm${small}.webp`, false),
    lite ? null : loadTex(`${base}/proto/hall-base-n.webp`, false),
  ]);
  const room: RoomTextures = {
    pillar,
    pillarGlow,
    pillarNormal,
    col,
    colGlow,
    colNormal,
    rope,
    ropeNormal,
    wall,
    floor,
    floorRelief: flagstoneRelief(floor, lite ? 512 : 1024),
    blank: blankTexture(255, 255, 255),
    temple: {
      floor: { map: floorMap, orm: floorOrm, normal: floorNormal },
      base: { map: baseMap, orm: baseOrm, normal: baseNormal },
    },
    tablets,
    lite,
  };
  return {
    slate,
    brass,
    wordmark,
    chaos,
    room,
    glow,
    circleLayers: (["runes", "star", "core"] as const).map((l) => circleTexture(2048, 3, l)),
    gyro,
    clasp: { map: claspMap, relief: claspRelief, wear: claspWear, shape: claspData },
  };
}
