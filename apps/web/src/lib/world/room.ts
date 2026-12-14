import * as THREE from "three";
import { GOLD, MANA, runesFor, strokeRune } from "./fx";
import type { Textures } from "./hall";
import { ORB_ANGLES, ORB_KEYS, PIT } from "./hall";

/** One word per floor line, read from the pillar in toward the circle. */
const SPOKE_WORDS = [
  "light",
  "order",
  "water",
  "mind",
  "shadow",
  "will",
  "fire",
  "heart",
  "growth",
  "life",
  "gold",
  "stone",
];

/**
 * The hall and its wings: an alchemists' sanctum of dark stone and aged gold, kept dim. It has almost no light of its own; what
 * shows is what the magic in the middle throws on it, so it changes as the elements turn, flares when the core
 * breaks, and takes the colour of the gem under the pointer. Pillars stand clear of the camera's line of sight.
 */
const BAYS = 12;
const PILLAR_R = 14;
const WALL_R = 18.5;
const WALL_H = 13;

/** The five carved tablets' files, in the order of the gems. */
export const TABLET_KEYS = ["W", "U", "B", "R", "G"] as const;

/** One carved tablet: its stone, the mask of its gold inlay (what lights up) and its relief (flat on phones). */
export interface TabletTextures {
  map: THREE.Texture;
  glow: THREE.Texture;
  normal: THREE.Texture;
}

export interface RoomTextures {
  pillar: THREE.Texture;
  pillarGlow: THREE.Texture;
  pillarNormal: THREE.Texture;
  /** Plain ashlar with one rune course, for the wall drum. */
  wall: THREE.Texture;
  /** Plain dark flagstones, for every floor. */
  floor: THREE.Texture;
  /** The flagstones' joints as a normal map, made from `floor` at start-up. */
  floorRelief: THREE.Texture;
  /** One white dot (see `blankTexture`). */
  blank: THREE.Texture;
  /** In the order of the gems: W U B R G. */
  tablets: TabletTextures[];
  /** Phones and tablets: the cheaper glow on the carved tablets. */
  lite: boolean;
}

/** Evens the five out by eye: the sun's rays and stars cover the most, and blue and purple are the darkest colours. */
const TABLET_WEIGHT = [0.85, 1.25, 1.2, 1, 0.9];
/** The mask levels between which stone ends and a cut channel begins (the masks carry a faint ghost of the carving). */
const TABLET_CUT: [number, number] = [0.22, 0.62];
/**
 * The colour each tablet's lines burn in (W U B R G): the gems' colours pushed further from white, since a thin
 * bright line is the first thing to bleach. White is a warm gold-white.
 */
const TABLET_COL: [number, number, number][] = [
  [1.0, 0.7, 0.3],
  [0.0, 0.16, 1.0],
  [0.38, 0.06, 1.0],
  [1.0, 0.12, 0.02],
  [0.04, 1.0, 0.16],
];
/** How much darker a dormant channel is than the stone round it. */
const TABLET_INLAY = 0.3;
/**
 * The gem (0 to 4, W U B R G) whose tablet stands in each bay that faces the viewer, left to right: R G W U B. Each
 * tablet is the one nearest behind its gem as the viewer sees them: green and blue hang beside the two inner bays,
 * white before the middle one, and red and purple, low and nearer the middle, take the outer bays on their own sides.
 */
const TABLET_IN_BAY: Record<number, number> = { 7: 3, 8: 4, 9: 0, 10: 1, 11: 2 };

/** Faint lines of runes running from the floor circle out to each pillar. White on transparent. */
function spokesTexture(size = 2048): THREE.CanvasTexture {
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
    for (let i = 0; i < BAYS; i++) {
      g.save();
      g.rotate(((i + 0.5) / BAYS) * Math.PI * 2);
      // two rails with runes between them, from just outside the circle to the pillar's foot
      for (const off of [-0.021, 0.021]) {
        g.lineWidth = 2 * lw;
        g.beginPath();
        g.moveTo(0.47 * R, off * R);
        g.lineTo(0.93 * R, off * R);
        g.stroke();
      }
      g.lineWidth = 2.5 * lw;
      g.beginPath();
      g.arc(0.955 * R, 0, 0.022 * R, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    g.restore();
  };
  draw(10, 3, 0.5);
  draw(0, 1, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A long strip of rune words, repeating end to end; it is slid along each floor line toward the circle. */
function runeStripTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 64;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const runes = runesFor(SPOKE_WORDS.join(" "));
  const step = c.width / runes.length;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const [blur, lw, alpha] of [
    [5, 3, 0.5],
    [0, 1, 1],
  ]) {
    g.filter = blur ? `blur(${blur}px)` : "none";
    g.strokeStyle = `rgba(255,255,255,${alpha})`;
    g.lineWidth = 3 * lw;
    runes.forEach((rune, k) => {
      g.save();
      g.translate((k + 0.5) * step, 32);
      g.rotate(-Math.PI / 2);
      strokeRune(g, rune, 26, Math.min(40, step * 0.7));
      g.restore();
    });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

const PLAIN_VERT =
  "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const FLOW_VERT =
  "attribute float aPhase; varying vec2 vUv; varying float vPhase; void main(){ vUv = uv; vPhase = aPhase; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const FLOW_FRAG = /* glsl */ `
        uniform sampler2D uMap; uniform float uTime, uOpacity, uRepeat; uniform vec3 uColor;
        varying vec2 vUv; varying float vPhase;
        void main(){
          // uv.x runs from the circle (0) out to the pillar (1); sliding the picture outward in uv moves the runes inward
          float a = texture2D(uMap, vec2((vUv.x + uTime * 0.045) * uRepeat + vPhase, vUv.y)).a;
          float ends = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
          float wave = 0.55 + 0.45 * sin((vUv.x + uTime * 0.16) * 9.0 + vPhase * 20.0);
          gl_FragColor = vec4(uColor * a * ends * wave * uOpacity, 1.0);
        }`;
/**
 * How a tablet's cut channels give off light (it stands in for the standard emissive step). The mask marks only the
 * thin channels (rune glyphs, arch line, ring and medallion line-work); light is added inside them and a few texels
 * beside them and nowhere else, so the stone, its relief and its gold are the same lit or not. Where a point lies on
 * the energy's way (rune band, up the border, along the arch, into the medallion) says when it lights. Three layers:
 * a low gold breath at rest, the hovered gem's burn, the break's flare. Dormant channels are a darker inlay.
 */
const TABLET_PARS = /* glsl */ `
        uniform sampler2D uTabGlow;
        uniform vec3 uTabCol;
        uniform vec4 uTabA; // rest, burn, how far the burn has climbed, time
        uniform vec4 uTabB; // flare, its heat (1 white gold, 0 the gem's colour), how far it has torn, phase
        uniform vec2 uTabCut;
        // x: the cut channel itself; y: the light it throws a few texels onto the carving beside it
        vec2 tabMask;
        float tabHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float tabNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(tabHash(i), tabHash(i + vec2(1.0, 0.0)), f.x), mix(tabHash(i + vec2(0.0, 1.0)), tabHash(i + vec2(1.0, 1.0)), f.x), f.y); }
        vec2 tabletMask(vec2 uv){
          #ifdef TABLET_LITE
          float line = smoothstep(uTabCut.x, uTabCut.y, texture2D(uTabGlow, uv, 0.5).r);
          return vec2(line, line);
          #else
          float line = smoothstep(uTabCut.x, uTabCut.y, texture2D(uTabGlow, uv).r);
          // the same picture two and three and a half steps down its mip chain: the lines, spread and softened
          float near = texture2D(uTabGlow, uv, 2.0).r, far = texture2D(uTabGlow, uv, 3.5).r;
          return vec2(line, smoothstep(uTabCut.x * 0.55, 1.0, 0.6 * near + 0.7 * far));
          #endif
        }
        vec3 tabletGlow(vec2 uv){
          float line = tabMask.x, halo = tabMask.y;
          float x = uv.x, y = 1.0 - uv.y, t = uTabA.w, ph = uTabB.w;
          // the tablets share one construction: arch centre, medallion centre and rune band are the same on all five
          vec2 pa = vec2(x - 0.5, (y - 0.3225) * 1.5);
          vec2 pm = vec2(x - 0.5, (y - 0.4226) * 1.5);
          float rm = length(pm);
          float med = 1.0 - smoothstep(0.29, 0.325, rm);
          float motif = 1.0 - smoothstep(0.15, 0.22, rm);
          float band = smoothstep(0.9, 0.912, y);
          // s, 0 to 1: the middle of the rune band, out to its ends, up both borders, over the arch, into the medallion
          float rune = floor(abs(x - 0.5) * 2.0 * 9.0) / 9.0;
          float s = y < 0.3225
            ? 0.66 + 0.18 * (1.0 - atan(abs(pa.x), max(-pa.y, 0.0001)) / 1.5708)
            : mix(0.66, 0.3, clamp((y - 0.3225) / 0.58, 0.0, 1.0));
          s = mix(s, 0.28 * rune, band);
          s = mix(s, 0.84 + 0.16 * (1.0 - clamp(rm / 0.31, 0.0, 1.0)), med);

          // at rest: runes lighting one after another along the band, slow pulses climbing, the medallion breathing
          float cell = floor(x * 18.0);
          float turn = pow(max(0.0, sin(t * 0.8 - cell * 0.5 + ph)), 4.0);
          float climb = 0.5 + 0.5 * sin(s * 18.0 - t * 0.7 + ph);
          float shape = mix(0.5 + 0.5 * climb, 0.3 + 1.4 * turn, band);
          shape = mix(shape, (0.85 + 0.6 * motif) * (0.8 + 0.2 * sin(t * 0.5 + ph)), med);
          vec3 c = vec3(1.0, 0.72, 0.35) * (uTabA.x * shape * (line + TAB_SPILL_REST * halo));

          // the gem's burn: a front sweeps the way with a hot head, and what it has passed keeps running
          float front = uTabA.z;
          float lit = 1.0 - smoothstep(front - 0.1, front, s);
          // the medallion's own motif is the hottest part
          float hot = 1.0 + med * (0.15 + 0.5 * motif * (0.85 + 0.15 * sin(t * 1.9 + ph)));
          #ifdef TABLET_LITE
          float run = 1.0, head = 0.0;
          #else
          float run = 0.74 + 0.26 * sin(s * 46.0 - t * 4.2 + tabNoise(uv * 9.0) * 4.0);
          run *= mix(1.0, 0.75 + 0.5 * pow(max(0.0, sin(t * 2.6 - cell * 0.7)), 2.0), band);
          float hd = (s - front) / 0.06;
          float head = exp(-hd * hd) * step(0.001, front);
          #endif
          float burn = uTabA.y * (lit * run * hot + head * 1.2);
          // a thin hot core down the middle of each channel; the rest of the line and its spill keep the gem's colour
          float core = line * line * (0.12 + 0.3 * head);
          vec3 fire = (mix(uTabCol, vec3(1.0, 0.95, 0.86), core) * line + uTabCol * (TAB_SPILL * halo)) * burn;

          // the break: light tears along every line, hot for an instant, and cools through the gem's colour
          float torn = 1.0 - smoothstep(uTabB.z - 0.12, uTabB.z, s);
          #ifdef TABLET_LITE
          float tear = 1.0;
          #else
          float tear = 0.45 + 1.1 * tabNoise(vec2(s * 34.0 - t * 7.0, x * 7.0 + ph));
          #endif
          fire += mix(uTabCol, vec3(1.0, 0.84, 0.55), uTabB.y * (0.35 + 0.65 * line)) * (uTabB.x * (line + TAB_SPILL * halo) * torn * tear * (1.0 + 0.4 * motif));
          // held under a ceiling, hue kept, so the glow gathered round the lines stays the gem's colour and not white
          float top = max(fire.r, max(fire.g, fire.b));
          float cap = TAB_CEIL + 0.25 * uTabB.x;
          fire *= cap * (1.0 - exp(-top / cap)) / max(top, 0.0001);
          return c + fire;
        }`;
const BANK_FRAG = /* glsl */ `
          uniform float uTime, uSeed, uOpacity; uniform vec3 uColor; varying vec2 vUv;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
          float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * noise(p); p = p * 2.03 + 11.0; a *= 0.5; } return s; }
          void main(){
            vec2 p = vUv * vec2(3.2, 2.0) + uSeed;
            // two layers sliding past each other, so the mist rolls instead of scrolling
            float n = fbm(p + vec2(uTime * 0.035, uTime * 0.012)) * fbm(p * 1.7 - vec2(uTime * 0.022, 0.0) + 5.0);
            float d = smoothstep(0.08, 0.42, n);
            vec2 e = vUv * 2.0 - 1.0;
            float edge = (1.0 - smoothstep(0.3, 0.96, abs(e.x))) * (1.0 - smoothstep(0.2, 0.96, abs(e.y)));
            gl_FragColor = vec4(uColor * d * edge * uOpacity, 1.0);
          }`;
const MOTE_VERT = /* glsl */ `
          attribute vec3 aData;
          uniform float uTime, uHalfH;
          varying float vBig, vTw, vSpin, vEmber; varying vec3 vCol;
          void main(){
            float s = aData.x;
            vec3 p = position;
            // slow rise and drift, wrapping at the top
            // a good share are embers: amber, rising faster, glowing steadily with a flicker
            float ember = step(5.5, aData.z);
            vEmber = ember;
            p.y = mod(p.y + uTime * (0.05 + s * 0.09) * (1.0 + ember * 4.0), 11.5) + 0.2;
            p.x += ember * sin(uTime * 0.9 + s * 60.0) * 0.25;
            p.x += sin(uTime * 0.21 + s * 40.0) * 0.5;
            p.z += cos(uTime * 0.17 + s * 31.0) * 0.5;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float px = 0.2 * aData.y * projectionMatrix[1][1] * uHalfH / -mv.z;
            gl_PointSize = clamp(px * (1.0 - 0.4 * ember), 6.0, 120.0);
            vBig = step(3.0, aData.y);
            // mostly a faint mote; now and then it turns to the light and flares, slowly
            float tw = sin(uTime * (0.35 + s * 0.9) + s * 90.0);
            vTw = pow(max(tw, 0.0), 6.0);
            vSpin = s * 6.2832 + uTime * (s - 0.5) * 0.6;
            vec3 gold = vec3(1.0, 0.8, 0.5);
            float k = aData.z;
            vCol = k < 0.5 ? vec3(1.0, 0.96, 0.86) : k < 1.5 ? vec3(0.45, 0.7, 1.0) : k < 2.5 ? vec3(0.75, 0.45, 1.0) : k < 3.5 ? vec3(1.0, 0.5, 0.25) : k < 4.5 ? vec3(0.5, 1.0, 0.55) : gold;
            vCol = mix(gold, vCol, 0.45);
            vCol = mix(vCol, vec3(1.0, 0.46, 0.12) * (0.7 + 0.5 * sin(uTime * (5.0 + s * 9.0) + s * 70.0)), ember);
            // fade near the far walls and right at the eye
            vCol *= smoothstep(1.2, 4.0, -mv.z) * (1.0 - smoothstep(22.0, 34.0, -mv.z));
          }`;
const MOTE_FRAG = /* glsl */ `
          uniform float uLit;
          varying float vBig, vTw, vSpin, vEmber; varying vec3 vCol;
          void main(){
            vec2 p = gl_PointCoord * 2.0 - 1.0;
            float c = cos(vSpin), s = sin(vSpin);
            p = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
            float r = length(p);
            // a soft mote of dust, always there but faint
            float mote = exp(-r * r * 14.0) * 0.22;
            // when it catches the light: a small hot heart, a soft halo, and a long thin four-pointed star
            float heart = exp(-r * r * 90.0);
            float halo = exp(-r * r * 5.0) * 0.18;
            float star = exp(-abs(p.x) * 34.0) * exp(-abs(p.y) * 3.2) + exp(-abs(p.y) * 34.0) * exp(-abs(p.x) * 3.2);
            vec2 q = vec2(p.x + p.y, p.x - p.y) * 0.7071;
            float star2 = (exp(-abs(q.x) * 40.0) * exp(-abs(q.y) * 6.0) + exp(-abs(q.y) * 40.0) * exp(-abs(q.x) * 6.0)) * 0.45;
            float lit = mote + vTw * (heart * 1.3 + halo + (star + star2) * 0.9);
            lit = mix(lit, exp(-r * r * 46.0) * 1.5 + exp(-r * r * 6.0) * 0.3, vEmber);
            // the few close ones are only a wide soft out-of-focus disc
            float disc = smoothstep(1.0, 0.2, r) * (0.035 + 0.05 * vTw);
            float a = mix(lit, disc, vBig) * smoothstep(1.0, 0.8, r);
            gl_FragColor = vec4(vCol * a * (0.3 + 0.7 * uLit), 1.0);
          }`;

/**
 * What a chamber is built from: stone, shapes and the two floor pictures. Made once and shared by the hall and the
 * five wings, so a second chamber brings no new picture, shape or shader with it.
 */
interface Kit {
  stone: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  dome: THREE.MeshStandardMaterial;
  geo: Record<
    | "wall"
    | "shaft"
    | "base"
    | "plinth"
    | "capital"
    | "band"
    | "pier"
    | "arch"
    | "archLine"
    | "jamb"
    | "emblem"
    | "tablet"
    | "cornice"
    | "corniceLine"
    | "dome"
    | "rib"
    | "lines"
    | "flow"
    | "bank",
    THREE.BufferGeometry
  >;
  archR: number;
  archY: number;
  span: number;
  spokes: THREE.CanvasTexture;
  runeStrip: THREE.CanvasTexture;
  flowRepeat: number;
}
const kits = new WeakMap<Textures, Kit>();

function kitFor(tex: Textures): Kit {
  const made = kits.get(tex);
  if (made) return made;
  const slate = (rx: number, ry: number) => {
    const t = tex.slate.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    return t;
  };
  for (const p of [tex.room.pillar, tex.room.pillarGlow, tex.room.pillarNormal]) {
    p.wrapS = p.wrapT = THREE.RepeatWrapping;
    p.repeat.set(PILLAR_REPEAT[0], PILLAR_REPEAT[1]);
  }
  const ashlar = tex.room.wall;
  ashlar.wrapS = ashlar.wrapT = THREE.RepeatWrapping;
  ashlar.repeat.set(10, 1);
  ashlar.offset.set(0.03, -0.06);
  const half = Math.PI / BAYS;
  // one arch per bay, spanning from pillar to pillar on the wall line, with a gold line along its edge
  const span = 2 * WALL_R * Math.sin(half) * 0.74;
  const archR = span / 2;
  const archY = WALL_H - 2.4 - archR;
  const archShape = new THREE.Shape();
  archShape.moveTo(-span / 2 - 0.75, 0);
  archShape.lineTo(-span / 2 - 0.75, WALL_H);
  archShape.lineTo(span / 2 + 0.75, WALL_H);
  archShape.lineTo(span / 2 + 0.75, 0);
  archShape.lineTo(span / 2, 0);
  archShape.lineTo(span / 2, archY);
  archShape.absarc(0, archY, archR, 0, Math.PI, false);
  archShape.lineTo(-span / 2, 0);
  archShape.lineTo(-span / 2 - 0.75, 0);

  // between each pair of rails, runes travel from the pillar in to the circle
  const R = PILLAR_R * 1.05;
  const len = 0.44 * R;
  const pos: number[] = [],
    uv: number[] = [],
    phase: number[] = [],
    index: number[] = [];
  for (let i = 0; i < BAYS; i++) {
    const a = ((i + 0.5) / BAYS) * Math.PI * 2;
    const cx = Math.cos(a),
      cz = Math.sin(a);
    const r0 = 0.48 * R,
      r1 = r0 + len,
      w = 0.25;
    // corners: inner-left, inner-right, outer-left, outer-right
    for (const [r, s, u, v] of [
      [r0, -w, 0, 0],
      [r0, w, 0, 1],
      [r1, -w, 1, 0],
      [r1, w, 1, 1],
    ]) {
      pos.push(cx * r - cz * s, 0.021, cz * r + cx * s);
      uv.push(u, v);
      phase.push(i * 0.137);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  }
  const flow = new THREE.BufferGeometry();
  flow.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  flow.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  flow.setAttribute("aPhase", new THREE.Float32BufferAttribute(phase, 1));
  flow.setIndex(index);

  const kit: Kit = {
    stone: new THREE.MeshStandardMaterial({ map: slate(2, 2), color: 0x44413f, roughness: 0.88 }),
    stoneDark: new THREE.MeshStandardMaterial({ map: slate(2, 2), color: 0x282625, roughness: 0.92 }),
    // ashlar blocks about 1.6 m long; the picture goes once up the wall, so its rune course is one course, level
    // with the springing of the arches, and ten times round, so no two bays show the same blocks
    wall: new THREE.MeshStandardMaterial({
      map: ashlar,
      color: 0x879cb5,
      roughness: 0.9,
      side: THREE.BackSide,
    }),
    dome: new THREE.MeshStandardMaterial({
      map: slate(10, 4),
      color: 0x191822,
      roughness: 0.95,
      side: THREE.BackSide,
    }),
    geo: {
      wall: new THREE.CylinderGeometry(WALL_R + 2.2, WALL_R + 2.2, WALL_H, 72, 1, true),
      shaft: new THREE.CylinderGeometry(1.0, 1.12, WALL_H - 2.6, 28, 1, true),
      base: new THREE.CylinderGeometry(1.25, 1.55, 1.0, 28),
      plinth: new THREE.BoxGeometry(3.3, 0.5, 3.3),
      capital: new THREE.CylinderGeometry(1.6, 1.05, 1.1, 28),
      band: new THREE.TorusGeometry(1.2, 0.09, 10, 40),
      pier: new THREE.BoxGeometry(1.5, WALL_H, 1.3),
      arch: new THREE.ExtrudeGeometry(archShape, { depth: 1.1, bevelEnabled: false, curveSegments: 28 }),
      archLine: new THREE.TorusGeometry(archR - 0.05, 0.07, 8, 48, Math.PI),
      jamb: new THREE.BoxGeometry(0.12, archY, 0.12),
      emblem: new THREE.PlaneGeometry(archR * 1.5, archR * 1.5),
      // a 2:3 slab that fills the arch opening, a hand wider so its edge is behind the arch stone
      tablet: new THREE.PlaneGeometry(span + 0.1, (span + 0.1) * 1.5),
      cornice: new THREE.TorusGeometry(PILLAR_R, 0.75, 10, 96),
      corniceLine: new THREE.TorusGeometry(PILLAR_R - 0.72, 0.07, 8, 128),
      dome: new THREE.SphereGeometry(WALL_R + 2.2, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2),
      rib: new THREE.TorusGeometry(WALL_R + 1.9, 0.22, 8, 40, Math.PI / 2),
      lines: new THREE.PlaneGeometry(PILLAR_R * 2.1, PILLAR_R * 2.1),
      flow,
      bank: new THREE.PlaneGeometry(1, 1),
    },
    archR,
    archY,
    span,
    spokes: spokesTexture(),
    runeStrip: runeStripTexture(),
    flowRepeat: len / 0.55 / 32,
  };
  kits.set(tex, kit);
  return kit;
}

/** How many times the carved pillar picture repeats round and up a shape's own 0 to 1. */
export const PILLAR_REPEAT = [2, 2.4] as const;

/** The chamber's plain stone, light and dark, for what stands in it. */
export function chamberStone(tex: Textures): {
  stone: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
} {
  const kit = kitFor(tex);
  return { stone: kit.stone, stoneDark: kit.stoneDark };
}

/** Aged gold: dull and dark until light falls on it (the owner found the first version far too vivid). */
export function agedGold(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x8f7442,
    metalness: 1,
    roughness: 0.52,
    emissive: 0x8a5a22,
    emissiveIntensity: 0,
  });
}

/** The pillars' carved stone with its gold rune bands; the bands glow by `emissiveIntensity`. */
export function carvedStone(tex: Textures): THREE.MeshStandardMaterial {
  kitFor(tex);
  return new THREE.MeshStandardMaterial({
    map: tex.room.pillar,
    color: 0xa8a4a0,
    normalMap: tex.room.pillarNormal,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.62,
    metalness: 0.15,
    emissive: 0xffffff,
    emissiveMap: tex.room.pillarGlow,
    emissiveIntensity: 0,
  });
}

/** What drives one tablet's glow; only these change after start-up. */
interface TabletGlow {
  uTabGlow: { value: THREE.Texture };
  uTabCol: { value: THREE.Color };
  /** rest, burn, how far the burn has climbed (0 to 1.3), time */
  uTabA: { value: THREE.Vector4 };
  /** flare, its heat, how far it has torn (0 to 1.3), phase */
  uTabB: { value: THREE.Vector4 };
  uTabCut: { value: THREE.Vector2 };
}

/**
 * A carved tablet: lit only by the chamber's own lights (so it takes the elements' colours), its relief from the
 * normal map; its gold inlay glows by `tabletGlow` (see TABLET_PARS). The stone is cooled and darkened to sit with the
 * pillars. All five share one program; `lite` leaves the noise and the travelling head out of it.
 */
function carvedTablet(
  t: TabletTextures,
  gem: number,
  lite: boolean,
): { mat: THREE.MeshStandardMaterial; glow: TabletGlow } {
  const mat = new THREE.MeshStandardMaterial({
    map: t.map,
    color: 0x9ca4ae,
    normalMap: t.normal,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughness: 0.6,
    metalness: 0.15,
  });
  const glow: TabletGlow = {
    uTabGlow: { value: t.glow },
    uTabCol: { value: new THREE.Color(...TABLET_COL[gem]) },
    uTabA: { value: new THREE.Vector4(0, 0, 0, 0) },
    uTabB: { value: new THREE.Vector4(0, 0, 0, gem * 1.9) },
    uTabCut: { value: new THREE.Vector2(...TABLET_CUT) },
  };
  mat.defines = {
    ...mat.defines,
    TAB_SPILL: lite ? "0.5" : "0.9",
    TAB_SPILL_REST: lite ? "0.2" : "0.35",
    TAB_CEIL: "1.3",
    TAB_INLAY: TABLET_INLAY.toFixed(2),
    ...(lite ? { TABLET_LITE: "" } : {}),
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, glow);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>${TABLET_PARS}`)
      // a dormant channel is a darker inlay in the stone; nothing else of the stone's own colour is touched
      .replace(
        "#include <map_fragment>",
        "#include <map_fragment>\n tabMask = tabletMask(vMapUv); diffuseColor.rgb *= 1.0 - TAB_INLAY * tabMask.x;",
      )
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = tabletGlow(vMapUv);");
  };
  mat.customProgramCacheKey = () => "carved-tablet";
  return { mat, glow };
}

/** A bank of dust: [x, y, z, width, height, colour index, strength, turn about the upright axis (optional)]. */
type Bank = number[];

/**
 * One round chamber of the sanctum: pillars, arched bays, dome, the rune lines on its floor, dust and sparkles.
 * The hall (Room) and the five sections (Wing) are both built from these parts and lit by the same rules.
 */
class Chamber {
  readonly group = new THREE.Group();
  /** 0 to 1: how awake the gold and rune lines are. */
  energy = 0;
  /** Set above 0 for a flare of the gold and runes; dies away by itself. */
  flash = 0;
  protected readonly kit: Kit;
  protected readonly gold: THREE.MeshStandardMaterial[] = [];
  /** The emblems in the bays. */
  protected readonly glows: THREE.MeshBasicMaterial[] = [];
  /** The carved tablets in the bays, each with its gem (0 to 4) and how bright its inlay mask is. */
  protected readonly tablets: {
    mat: THREE.MeshStandardMaterial;
    glow: TabletGlow;
    gem: number;
    weight: number;
  }[] = [];
  protected floorLines!: THREE.MeshBasicMaterial;
  protected pillarMat!: THREE.MeshStandardMaterial;
  /** The runes travelling along the floor lines. */
  protected runeFlow!: THREE.ShaderMaterial;
  /** What the gold, the emblems and the carved lines of the pillars lean toward. */
  protected readonly lean = new THREE.Color(1, 1, 1);
  private readonly warm = new THREE.Color();
  protected readonly fog: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];
  protected motes!: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(protected readonly tex: Textures) {
    this.kit = kitFor(tex);
  }

  /** A wide soft glow hanging in the air; unseen until it is given an opacity. */
  protected haze(x: number, y: number, z: number, w: number, h: number): THREE.Sprite {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.tex.glow,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0,
        fog: false,
      }),
    );
    sprite.position.set(x, y, z);
    sprite.scale.set(w, h, 1);
    sprite.renderOrder = -2;
    this.group.add(sprite);
    return sprite;
  }

  /**
   * Rolling banks of dust. Every bank must stand wholly above the floor and clear of all stone and of whatever the
   * chamber holds: where one cuts through something it shows as a hard line (the owner saw them as glitches).
   */
  protected addBanks(banks: Bank[], palette: THREE.Color[]): void {
    banks.forEach(([x, y, z, w, h, ci, strength, turn = 0], i) => {
      const m = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uSeed: { value: i * 7.3 },
          uColor: { value: palette[ci].clone() },
          uOpacity: { value: 0 },
        },
        vertexShader: PLAIN_VERT,
        fragmentShader: BANK_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
      const mesh = new THREE.Mesh(this.kit.geo.bank, m);
      mesh.position.set(x, y, z);
      mesh.rotation.y = turn;
      mesh.scale.set(w, h, 1);
      mesh.renderOrder = z > 0 ? 13 : -1.5;
      mesh.userData = { ci, strength, own: palette[ci].clone() };
      this.fog.push(mesh);
      this.group.add(mesh);
    });
  }

  /**
   * Sparkles: fine dust that catches the light, a few large soft ones close to the eye, each twinkling in its own
   * time; `embers` of them are rising amber embers. `kind` picks the colour of one that is not (0 to 4 the five
   * elements, 5 gold) from a number between 0 and 1. Where `clear` says so (by place on the floor) there are none.
   */
  protected addMotes(
    n: number,
    rnd: () => number,
    embers: number,
    kind: (r: number) => number,
    clear?: (x: number, z: number) => boolean,
  ): void {
    const pos = new Float32Array(n * 3),
      data = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      let a = rnd() * Math.PI * 2,
        r = 1.5 + Math.sqrt(rnd()) * 15;
      // none where the chamber wants clear air
      while (clear?.(Math.cos(a) * r, Math.sin(a) * r)) {
        a = rnd() * Math.PI * 2;
        r = 1.5 + Math.sqrt(rnd()) * 15;
      }
      pos.set([Math.cos(a) * r, 0.3 + rnd() ** 1.3 * 11, Math.sin(a) * r], i * 3);
      data.set(
        [rnd(), rnd() < 0.1 ? 3.2 + rnd() * 2 : 0.8 + rnd() ** 2 * 1.4, rnd() < embers ? 6 : kind(rnd())],
        i * 3,
      );
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aData", new THREE.BufferAttribute(data, 3));
    const motes = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uHalfH: { value: 450 }, uLit: { value: 0 } },
        vertexShader: MOTE_VERT,
        fragmentShader: MOTE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    motes.frustumCulled = false;
    const buf = new THREE.Vector2();
    motes.onBeforeRender = (renderer) => {
      const target = renderer.getRenderTarget();
      motes.material.uniforms.uHalfH.value =
        (target ? target.height : renderer.getDrawingBufferSize(buf).y) / 2;
    };
    this.motes = motes;
    this.group.add(motes);
  }

  /** Wall drum, twelve banded pillars, an arched bay behind each gap with a rune emblem in it, cornice and dome. */
  protected addStone(opts: {
    ribs: boolean;
    emblem: (bay: number) => boolean;
    /** The gem (0 to 4) whose tablet stands in this bay, or -1 for none. */
    tablet?: (bay: number) => number;
  }): void {
    const g = this.group;
    const { kit, tex } = this;
    const k = kit.geo;
    const { stone, stoneDark, archR, archY, span } = kit;
    const trim = agedGold();
    trim.userData.strength = 0.06;
    this.gold.push(trim);

    // wall drum, and behind each bay a deeper niche so the arches have real depth
    const wall = new THREE.Mesh(k.wall, kit.wall);
    wall.position.y = WALL_H / 2;
    g.add(wall);

    this.pillarMat = carvedStone(tex);
    const emblemMat = (i: number) => {
      const m = new THREE.MeshBasicMaterial({
        map: tex.circleLayers[i % 3 === 0 ? 0 : 1],
        color: GOLD.clone(),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.glows.push(m);
      return m;
    };

    for (let i = 0; i < BAYS; i++) {
      // pillars sit on the half-steps, so the camera looks between two of them
      const a = ((i + 0.5) / BAYS) * Math.PI * 2;
      const px = Math.cos(a) * PILLAR_R,
        pz = Math.sin(a) * PILLAR_R;
      const col = new THREE.Group();
      col.position.set(px, 0, pz);
      col.rotation.y = -a;
      const s = new THREE.Mesh(k.shaft, this.pillarMat);
      s.position.y = 1.5 + (WALL_H - 2.6) / 2;
      const b = new THREE.Mesh(k.base, stone);
      b.position.y = 1.0;
      const pl = new THREE.Mesh(k.plinth, stoneDark);
      pl.position.y = 0.25;
      const cap = new THREE.Mesh(k.capital, stone);
      cap.position.y = WALL_H - 0.55;
      col.add(s, b, pl, cap);
      for (const y of [1.55, WALL_H - 1.15]) {
        const t = new THREE.Mesh(k.band, trim);
        t.rotation.x = Math.PI / 2;
        t.position.y = y;
        col.add(t);
      }
      g.add(col);

      // the bay behind the gap to the next pillar
      const ba = (i / BAYS) * Math.PI * 2;
      const bay = new THREE.Group();
      bay.position.set(Math.cos(ba) * WALL_R, 0, Math.sin(ba) * WALL_R);
      bay.rotation.y = Math.PI / 2 - ba + Math.PI;
      const arch = new THREE.Mesh(k.arch, stone);
      arch.position.z = -0.55;
      bay.add(arch);
      const line = new THREE.Mesh(k.archLine, trim);
      line.position.set(0, archY, 0.6);
      bay.add(line);
      for (const sx of [-1, 1]) {
        const j = new THREE.Mesh(k.jamb, trim);
        j.position.set(sx * (archR - 0.05), archY / 2, 0.6);
        bay.add(j);
        const pr = new THREE.Mesh(k.pier, stoneDark);
        pr.position.set(sx * (span / 2 + 1.4), WALL_H / 2, 0.2);
        bay.add(pr);
      }
      const gem = opts.tablet?.(i) ?? -1;
      if (gem >= 0) {
        // set against the back of the arch stone, so the arch's own depth is the niche it stands in
        const { mat, glow } = carvedTablet(tex.room.tablets[gem], gem, tex.room.lite);
        this.tablets.push({ mat, glow, gem, weight: TABLET_WEIGHT[gem] });
        const slab = new THREE.Mesh(k.tablet, mat);
        slab.position.set(0, archY + archR + 0.08 - ((span + 0.1) * 1.5) / 2, -0.57);
        // always drawn, so its pictures and program are ready before the gate whatever the first view shows
        slab.frustumCulled = false;
        bay.add(slab);
      } else if (opts.emblem(i)) {
        const em = new THREE.Mesh(k.emblem, emblemMat(i));
        em.position.set(0, archY - archR * 0.15, -1.9);
        bay.add(em);
      }
      g.add(bay);
    }

    // cornice ring and a ribbed dome, mostly in shadow
    const cornice = new THREE.Mesh(k.cornice, stoneDark);
    cornice.rotation.x = Math.PI / 2;
    cornice.position.y = WALL_H + 0.3;
    g.add(cornice);
    const corniceLine = new THREE.Mesh(k.corniceLine, trim);
    corniceLine.rotation.x = Math.PI / 2;
    corniceLine.position.y = WALL_H + 0.1;
    g.add(corniceLine);
    const dome = new THREE.Mesh(k.dome, kit.dome);
    dome.scale.y = 0.55;
    dome.position.y = WALL_H;
    g.add(dome);
    if (opts.ribs)
      for (let i = 0; i < BAYS; i++) {
        const r = new THREE.Mesh(k.rib, stoneDark);
        r.scale.y = 0.55;
        r.position.y = WALL_H;
        r.rotation.y = ((i + 0.5) / BAYS) * Math.PI * 2;
        g.add(r);
      }
  }

  /**
   * Rune lines on the floor, from the circle to each pillar, and the runes that travel along them. `drop` lowers them
   * into channels cut that deep in the floor (the hall's; a wing's floor is whole).
   */
  protected addFloorRunes(drop = 0): void {
    const { kit } = this;
    this.floorLines = new THREE.MeshBasicMaterial({
      map: kit.spokes,
      color: GOLD.clone(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lines = new THREE.Mesh(kit.geo.lines, this.floorLines);
    lines.rotation.x = -Math.PI / 2;
    lines.position.y = 0.018 - drop;
    this.group.add(lines);

    // between each pair of rails, runes travel from the pillar in to the circle, with a slow wave of light on them
    this.runeFlow = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: kit.runeStrip },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uColor: { value: GOLD.clone().multiplyScalar(0.95) },
        uRepeat: { value: kit.flowRepeat },
      },
      vertexShader: FLOW_VERT,
      fragmentShader: FLOW_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.runeFlow.side = THREE.DoubleSide;
    const flow = new THREE.Mesh(kit.geo.flow, this.runeFlow);
    flow.position.y = -drop;
    this.group.add(flow);
  }

  /** Gold, carved pillar lines, emblems and floor runes, by how much light the chamber's magic gives (`lit`). */
  protected lightStone(lit: number, t: number): void {
    this.warm.set(0x8a5a22).multiply(this.lean);
    for (const m of this.gold) {
      m.emissive.copy(this.warm);
      m.emissiveIntensity = lit * (m.userData.strength as number);
    }
    this.pillarMat.emissive.copy(this.lean);
    this.pillarMat.emissiveIntensity = lit * 0.22;
    this.runeFlow.uniforms.uTime.value = t;
    this.runeFlow.uniforms.uOpacity.value = Math.min(1.6, lit * 1.1);
    // each emblem breathes at its own pace
    this.glows.forEach((m, i) => {
      m.opacity = Math.min(1, lit * 0.34 * (0.6 + 0.4 * Math.sin(t * 0.5 + i * 1.9)));
      m.color.copy(GOLD).multiply(this.lean);
    });
    // the floor lines and their runes are part of the floor circle: always its gold, and steadier
    this.floorLines.opacity = Math.min(1, lit * 0.5);
    this.floorLines.color.copy(GOLD).multiplyScalar(0.95);
  }

  /** The dust is in the chamber before anything happens (plain warm grey); its magic only colours it. */
  protected stirBanks(t: number, on: number, lead?: number[]): void {
    for (const f of this.fog) {
      const u = f.userData as { ci: number; strength: number; own: THREE.Color };
      f.material.uniforms.uTime.value = t;
      (f.material.uniforms.uColor.value as THREE.Color).copy(DUST).lerp(u.own, Math.min(1, this.energy));
      f.material.uniforms.uOpacity.value = 0.15 * (0.55 + 0.45 * on) * u.strength * (lead ? lead[u.ci] : 1);
    }
  }

  protected stirMotes(t: number, lit: number): void {
    this.motes.material.uniforms.uTime.value = t;
    this.motes.material.uniforms.uLit.value = 0.45 + 0.55 * Math.min(1, lit);
  }
}

/**
 * The hall. It has almost no light of its own; what shows is what the magic in the middle throws on it, so it changes
 * as the elements turn, flares when the core breaks, and takes the colour of the gem under the pointer.
 */
export class Room extends Chamber {
  /** Colour of the gem under the pointer; the gold in the hall leans toward it. */
  tint: THREE.Color | null = null;
  /** Index of the gem under the pointer, or -1: its haze swells, the others thin. */
  hover = -1;
  private readonly hazes: { sprite: THREE.Sprite; base: THREE.Color; k: number }[] = [];
  private rays!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly mist: THREE.Sprite[] = [];
  private readonly fogLead = [1, 1, 1, 1, 1, 1];
  /** Per tablet, -1 to 1: stepped back for another gem, at rest, or lit by its own gem under the pointer. */
  private readonly tabletLead = [0, 0, 0, 0, 0];
  /** Per tablet, 0 to 1.3: how far its gem's burn has climbed from the rune band toward the medallion. */
  private readonly tabletSurge = [0, 0, 0, 0, 0];
  /** Seconds since the core broke (the tablets' flare runs on its own clock, longer than `flash`). */
  private flareT = Number.POSITIVE_INFINITY;
  private flashSeen = 0;

  constructor(tex: Textures, density = 1) {
    super(tex);
    this.buildAir(tex, density);
    this.addStone({ ribs: true, emblem: () => true, tablet: (bay) => TABLET_IN_BAY[bay] ?? -1 });
    this.addFloorRunes(PIT.channelDepth);
  }

  /** The air of the hall: coloured haze where each element's light hangs, shafts from the core, floor mist, and drifting sparkles. */
  private buildAir(tex: Textures, density: number) {
    const centre = new THREE.Vector3(0, 3.3, 0);
    ORB_KEYS.forEach((k, i) => {
      const a = ORB_ANGLES[i] - 0.65;
      const sprite = this.haze(
        centre.x + Math.cos(a) * 7.5,
        Math.max(4.9, centre.y + Math.sin(a) * 5.5),
        -6.5,
        15,
        9.4,
      );
      this.hazes.push({ sprite, base: MANA[k].clone(), k: 0.5 });
    });
    this.hazes.push({ sprite: this.haze(0, 4.3, -4, 18, 8.2), base: new THREE.Color(1, 0.72, 0.4), k: 0.55 });

    // shafts of light from the core: soft streaks that turn very slowly behind the mark
    const c = document.createElement("canvas");
    c.width = c.height = 1024;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    g.translate(512, 512);
    let seed = 11;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    g.filter = "blur(6px)";
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2,
        w = 0.01 + rnd() * 0.05,
        len = 300 + rnd() * 210;
      const grad = g.createRadialGradient(0, 0, 40, 0, 0, len);
      grad.addColorStop(0, `rgba(255,255,255,${0.1 + rnd() * 0.22})`);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, len, a - w, a + w);
      g.closePath();
      g.fill();
    }
    // the shafts stop short of the floor: the plane they are on passes through it
    g.filter = "none";
    g.globalCompositeOperation = "destination-in";
    const keep = g.createLinearGradient(0, 30, 0, 122);
    keep.addColorStop(0, "rgba(0,0,0,1)");
    keep.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = keep;
    g.fillRect(-512, -512, 1024, 1024);
    const rayTex = new THREE.CanvasTexture(c);
    rayTex.colorSpace = THREE.SRGBColorSpace;
    this.rays = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 26),
      new THREE.MeshBasicMaterial({
        map: rayTex,
        color: new THREE.Color(1, 0.82, 0.55),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    this.rays.position.set(0, 3.3, -3.2);
    this.rays.renderOrder = -1;
    this.group.add(this.rays);

    // [x, y, z, width, height, colour index (5: warm gold), strength]
    const banks: number[][] = [
      // every bank stands wholly above the floor and clear of the pillars: where one cut through stone it showed
      // as a hard line (the owner saw them as glitches)
      // amounts follow hall-ref/hall-3: a low warm dust haze over the floor and round the pillar feet, very little
      // higher up (the owner found the first version "way too much")
      [-7, 5.6, -7.5, 18, 11, 4, 0.22],
      [7, 5.6, -7.5, 18, 11, 1, 0.22],
      [0, 8.2, -11.8, 26, 9, 0, 0.12],
      [-5.5, 2.5, -5.4, 15, 4.8, 3, 0.8],
      [5.5, 2.5, -5.4, 15, 4.8, 2, 0.8],
      [0, 6.2, -6.6, 18, 12, 5, 0.12],
      [-6.5, 1.75, 5.6, 11, 3.3, 3, 0.42],
      [6.5, 1.75, 5.6, 11, 3.3, 1, 0.42],
      [0, 1.45, 7.2, 14, 2.7, 5, 0.34],
    ];
    const fogCols = [...ORB_KEYS.map((k) => MANA[k]), new THREE.Color(1, 0.74, 0.42)];
    this.addBanks(banks.slice(0, density < 1 ? 6 : 9), fogCols);

    for (let i = 0; i < 7; i++) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tex.glow,
          color: 0x6a6478,
          depthWrite: false,
          transparent: true,
          opacity: 0.05,
          fog: false,
        }),
      );
      s.userData = { a: (i / 7) * Math.PI * 2, r: 5 + rnd() * 7, sp: 0.02 + rnd() * 0.03 };
      s.scale.set(13, 3.2, 1);
      s.renderOrder = -1;
      this.mist.push(s);
      this.group.add(s);
    }

    // a good share of the sparkles are embers; the rest take any of the five colours or gold
    this.addMotes(Math.round(250 * density), rnd, 0.45, (r) => Math.floor(r * 6));
  }

  private air(dt: number, t: number, lit: number) {
    const on = Math.min(1.4, lit);
    this.hazes.forEach((h, i) => {
      const lead = this.hover < 0 || i > 4 ? 1 : this.hover === i ? 2.2 : 0.45;
      h.k += (lead - h.k) * Math.min(1, dt * 3);
      const m = h.sprite.material;
      m.color.copy(h.base);
      m.opacity = 0.06 * on * h.k * (0.85 + 0.15 * Math.sin(t * 0.4 + i * 1.3));
    });
    this.rays.material.opacity = 0.2 * on * (0.8 + 0.2 * Math.sin(t * 0.53));
    for (let i = 0; i < 6; i++) {
      const lead = this.hover < 0 || i > 4 ? 1 : this.hover === i ? 1.6 : 0.45;
      this.fogLead[i] += (lead - this.fogLead[i]) * Math.min(1, dt * 3);
    }
    this.stirBanks(t, on, this.fogLead);
    for (const s of this.mist) {
      const u = s.userData as { a: number; r: number; sp: number };
      const a = u.a + t * u.sp;
      s.position.set(
        Math.cos(a) * u.r * 0.8,
        1.85 + Math.sin(t * 0.2 + u.a) * 0.12,
        Math.sin(a) * u.r * 0.6 - 1,
      );
      s.material.opacity = 0.045 + 0.015 * on;
    }
    this.stirMotes(t, lit);
  }

  /** The pictures of the wall, floor and tablets go to the card now, so none is first sent during the entry. */
  prewarm(renderer: THREE.WebGLRenderer): void {
    const { wall, floor, floorRelief, tablets } = this.tex.room;
    for (const t of [wall, floor, floorRelief, ...tablets.flatMap((s) => [s.map, s.glow, s.normal])])
      renderer.initTexture(t);
  }

  /**
   * The tablets' carved gold, in the floor circle's language. At rest a low gold breath with the mark's energy: runes
   * light one after another along the foot, slow pulses climb the border, the medallion breathes. The tablet of the
   * gem under the pointer burns in that gem's colour: the burn climbs from the rune band up the border and over the
   * arch into the medallion and stays, and drains back the same way when the pointer leaves; the others step back.
   * At the core break all five flare: white gold tears along every line, then cools through the gem's colour.
   */
  private lightTablets(dt: number, t: number, lit: number) {
    this.flareT += dt;
    const f = this.flareT;
    const flare = f < 3.2 ? TABLET_FLARE * Math.min(1, f / 0.08) * Math.exp(-Math.max(0, f - 0.08) * 1.7) : 0;
    // hot for an instant only: the gem's colour is already showing through by a quarter of a second
    const heat = 0.75 * (1 - smooth(Math.min(1, Math.max(0, (f - 0.05) / 0.4))));
    for (const tab of this.tablets) {
      const want = this.hover < 0 ? 0 : this.hover === tab.gem ? 1 : -1;
      const k = this.tabletLead[tab.gem];
      // a steady ramp, smoothed at both ends below: about 0.3 s up, 0.45 s down
      const next = k + Math.max(-dt * 2.2, Math.min(dt * 3.4, want - k));
      this.tabletLead[tab.gem] = next;
      const on = smooth(Math.max(0, next));
      const back = smooth(Math.max(0, -next));
      // a fast sweep: under 0.4 s from the first rune to the medallion's heart, and half a second back down
      const surge = Math.max(0, Math.min(1.3, this.tabletSurge[tab.gem] + (want > 0 ? dt * 3 : -dt * 2.6)));
      this.tabletSurge[tab.gem] = surge;
      const a = tab.glow.uTabA.value;
      a.set(
        lit * tab.weight * TABLET_REST * (1 - 0.5 * back) * (1 - 0.7 * on),
        Math.min(1, lit) * tab.weight * TABLET_LIT * on,
        surge,
        t,
      );
      const b = tab.glow.uTabB.value;
      // finite always: the shader's smoothstep edges must never be infinite (undefined, NaN on some GPUs)
      b.set(flare * tab.weight, heat, Math.min(f / 0.24, 1.3), b.w);
    }
  }

  update(dt: number, t: number): void {
    // `flash` is set from outside when the core breaks: its jump starts the tablets' flare
    if (this.flash > this.flashSeen + 0.3) this.flareT = 0;
    this.flash *= Math.exp(-dt * 2.2);
    this.flashSeen = this.flash;
    this.lean.lerp(this.tint ?? WHITE, Math.min(1, dt * 4));
    const breath = 0.85 + 0.15 * Math.sin(t * 0.7);
    const lit = this.energy * breath + this.flash * 1.1;
    this.air(dt, t, lit);
    this.lightStone(lit, t);
    this.lightTablets(dt, t, this.energy * breath);
  }
}

/** How one wing differs from the others: the tone its gem gives it. Everything else is the same chamber. */
export interface WingTone {
  /** Its gem, 0 to 4 as in ORB_KEYS: the colour the dust, the emblems and the carved lines lean toward. */
  gem: number;
  /** How far they lean (0 the hall's plain gold, 1 the gem's own colour). */
  lean: number;
  /** How awake the gold, runes and dust are; the hall at rest is 1. */
  energy: number;
  /** How far its colour is softened toward warm gold before it is used on dust and stone (the raw green and red glare). */
  soften: number;
  /** Share of the sparkles that are rising embers, and how many sparkles there are. */
  embers: number;
  motes: number;
  /** The glow hanging behind what the wing holds, and the dust in the bays, against the usual amount. */
  haze: number;
  dust: number;
  /** Its floor's stone: the hall's polished slab in the gem's tone (it colours the sheen too). */
  floor: number;
}

/** In the order of the gems: Collection, Commanders, Decks, Pod, Lab. */
export const WING_TONES: WingTone[] = [
  // the vault: warm candle gold, a little brighter than the rest, so 560 cards read against it
  {
    gem: 0,
    lean: 0.7,
    soften: 0.3,
    energy: 0.8,
    embers: 0.34,
    motes: 170,
    haze: 1.1,
    dust: 1.1,
    floor: 0x7a5f3a,
  },
  // the gallery: cold blue air, almost no fire in it
  {
    gem: 1,
    lean: 0.9,
    soften: 0.05,
    energy: 0.7,
    embers: 0.08,
    motes: 150,
    haze: 1.7,
    dust: 1,
    floor: 0x35497a,
  },
  // the crypt: the darkest, violet in the bays, hardly an ember
  {
    gem: 2,
    lean: 0.95,
    soften: 0,
    energy: 0.5,
    embers: 0.16,
    motes: 110,
    haze: 2.0,
    dust: 1.35,
    floor: 0x57386c,
  },
  // the arena: embers everywhere, red in the dust
  {
    gem: 3,
    lean: 0.7,
    soften: 0.25,
    energy: 0.75,
    embers: 0.62,
    motes: 210,
    haze: 1.1,
    dust: 1,
    floor: 0x80452c,
  },
  // the workshop: green-gold haze, a steady drift of sparks
  {
    gem: 4,
    lean: 0.55,
    soften: 0.45,
    energy: 0.65,
    embers: 0.36,
    motes: 170,
    haze: 0.75,
    dust: 0.9,
    floor: 0x47603a,
  },
];

/** A bank of dust hanging in the bay at this angle, behind the pillars and in front of the arch. */
const inBay = (deg: number, ci: number, strength: number): Bank => {
  const a = (deg * Math.PI) / 180;
  return [
    Math.cos(a) * 16.2,
    3.6,
    Math.sin(a) * 16.2,
    12.5,
    5.6,
    ci,
    strength,
    Math.atan2(-Math.cos(a), -Math.sin(a)),
  ];
};
// Colour index: 0 the wing's gem, 1 warm gold leaning to it. Nothing a wing holds reaches behind z = -6.8 (the Lab's stones stand
// furthest back), so its dust starts at -7.9: low over the floor between the middle and the far pillars, in the three
// bays that face the viewer, and a little high up. Each is clear of pillars, plinths, piers and arches by 0.3 or more.
const WING_BANKS: Bank[] = [
  inBay(270, 0, 0.8),
  [-7.6, 3.3, -7.9, 15.5, 5.2, 1, 0.45],
  [7.6, 3.3, -7.9, 15.5, 5.2, 1, 0.45],
  inBay(240, 0, 0.7),
  inBay(300, 0, 0.7),
  [0, 8.2, -11.8, 26, 9, 0, 0.12],
];

/**
 * A section's chamber: the same stone, gold, floor runes, dust and sparkles as the hall, with no magic in the middle
 * to light it. Its gem has taken it over instead, as a gem under the pointer takes over the hall.
 */
export class Wing extends Chamber {
  private readonly glow: THREE.Sprite;
  private readonly palette: THREE.Color[];

  constructor(
    tex: Textures,
    private readonly tone: WingTone,
    density = 1,
  ) {
    super(tex);
    const warm = new THREE.Color(1, 0.74, 0.42);
    const own = MANA[ORB_KEYS[tone.gem]].clone().lerp(warm, tone.soften);
    this.energy = tone.energy;
    this.lean.lerp(own, tone.lean);
    // the low dust is the hall's warm dust, leaning to the gem as far as the stone does
    this.palette = [own, warm.clone().lerp(own, tone.lean * 0.6)];
    // behind whatever the wing holds, and well short of the far pillars
    this.glow = this.haze(0, 5.0, -9.3, 15, 8.6);
    this.glow.material.color.copy(own);
    this.addBanks(
      WING_BANKS.slice(0, density < 1 ? 3 : 6).map((b) => b.map((v, i) => (i === 6 ? v * tone.dust : v))),
      this.palette,
    );
    let seed = 101 + tone.gem * 37;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    // most sparkles that are not embers take the gem's colour, the rest gold; none drift between the viewer and what
    // the wing holds (cards are there to be read), only behind it and out at the sides
    this.addMotes(
      Math.round(tone.motes * density),
      rnd,
      tone.embers,
      (r) => (r < 0.6 ? tone.gem : 5),
      (x, z) => z > -3.5 && Math.abs(x) < 10,
    );
    // the bay the viewer comes in through keeps no emblem: the eye would pass through it
    this.addStone({ ribs: density >= 1, emblem: (bay) => bay !== 3 });
    this.addFloorRunes();
    this.update(0, 0);
  }

  /** The viewer has just come through the gem: the wing flares and settles. */
  arrive(): void {
    this.flash = 0.6;
  }

  update(dt: number, t: number): void {
    this.flash *= Math.exp(-dt * 1.3);
    const breath = 0.88 + 0.12 * Math.sin(t * 0.6 + this.tone.gem * 1.7);
    const lit = this.energy * breath + this.flash;
    const on = Math.min(1.4, lit);
    this.glow.material.opacity =
      0.06 * on * this.tone.haze * (0.85 + 0.15 * Math.sin(t * 0.4 + this.tone.gem));
    this.stirBanks(t, on);
    this.stirMotes(t, lit);
    this.lightStone(lit, t);
  }
}
const WHITE = new THREE.Color(1, 1, 1);
/**
 * How strongly a tablet's carved gold glows at rest, when its gem is under the pointer, and at the peak of the core
 * break (the hall at rest is 1; the glow gathers above about 0.9, so rest stays under it and the other two go over).
 */
const TABLET_REST = 0.5;
const TABLET_LIT = 1.7;
const TABLET_FLARE = 3;
const smooth = (x: number) => x * x * (3 - 2 * x);
const DUST = new THREE.Color(0.5, 0.42, 0.36);
