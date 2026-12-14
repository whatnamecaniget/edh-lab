import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ease, GOLD, MANA, runesFor, strokeRune } from "./fx";
import type { Textures } from "./hall";
import { loadTex, ORB_ANGLES, ORB_KEYS, PIT } from "./hall";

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

/**
 * Worn stone made for one place (edh-lab-art/visual-runs/run15): its colour, its shade and roughness (red: shade where
 * stone meets stone, green: roughness), and its relief (none on phones and tablets).
 */
export interface StoneSet {
  map: THREE.Texture;
  orm: THREE.Texture;
  normal: THREE.Texture | null;
}

export interface RoomTextures {
  pillar: THREE.Texture;
  pillarGlow: THREE.Texture;
  pillarNormal: THREE.Texture;
  /** The columns' sheet (see COL_ROWS), its gold lines as a mask in their own colour, and its relief (flat on phones). */
  col: THREE.Texture;
  colGlow: THREE.Texture;
  colNormal: THREE.Texture;
  /** The gold mouldings' rope: its strands (light) and grooves (dark), and its relief (flat on phones). */
  rope: THREE.Texture;
  ropeNormal: THREE.Texture;
  /** Plain ashlar with one rune course, for the wall drum. */
  wall: THREE.Texture;
  /** Plain dark flagstones, for every floor. */
  floor: THREE.Texture;
  /** The flagstones' joints as a normal map, made from `floor` at start-up. */
  floorRelief: THREE.Texture;
  /** One white dot (see `blankTexture`). */
  blank: THREE.Texture;
  /** The hall's temple floor (courses round the pit) and the atlas of its plinths and the wall's base course. */
  temple: { floor: StoneSet; base: StoneSet };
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
/** The mask levels between which the burning wire of a hovered tablet begins: the channel without its soft edges. */
const TABLET_WIRE: [number, number] = [0.55, 0.9];
/** Texels the wire is thinned by on every side (W U B R G): green's channels are half as wide again as the others'. */
const TABLET_THIN = [0, 0, 0, 0, 2.5];
/**
 * The gem (0 to 4, W U B R G) whose tablet stands in each bay that faces the viewer, left to right: R G W U B. Each
 * tablet is the one nearest behind its gem as the viewer sees them: green and blue hang beside the two inner bays,
 * white before the middle one, and red and purple, low and nearer the middle, take the outer bays on their own sides.
 */
const TABLET_IN_BAY: Record<number, number> = { 7: 3, 8: 4, 9: 0, 10: 1, 11: 2 };
/** Where each bay stands round the wall (radians, bay 9 at the back): twelve even bays, as in the wings. */
const EVEN_BAYS: readonly number[] = Array.from({ length: BAYS }, (_, i) => (i / BAYS) * Math.PI * 2);
/**
 * The hall's wall: the five tablet bays (7 to 11) form an apse at the back, set closer together than the colonnade
 * before them (the inner pair 25.9 degrees from the middle bay, the outer pair 50.3), and the seven bays behind the
 * viewer share what is left of the round (32.4 degrees each). The twelve pillars stay on their even ring: seen from
 * the hall's viewpoint the wall is further off than the pillars, so with even bays each pillar stood before the
 * tablet beside it; with these angles each pillar stands before the pier between two tablets and every tablet's
 * medallion shows in the gap between two pillars.
 */
const HALL_BAYS: readonly number[] = (() => {
  const deg = Math.PI / 180;
  const apse = [-50.3, -25.9, 0, 25.9, 50.3].map((d) => (270 + d) * deg);
  const rest = (360 - 2 * 50.3) / (BAYS - 4);
  return Array.from({ length: BAYS }, (_, i) => (i >= 7 ? apse[i - 7] : (270 + 50.3 + rest * (i + 1)) * deg));
})();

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
 * the energy's way (the runes, up the central channel, round the ring, over the arch and down the sides, into the
 * motif) says when it lights. Three layers: a low gold breath at rest filling the channels, the hovered gem's burn
 * as a thin wire in them, the break's flare. The dormant channels' dark inlay is the picture's own.
 */
const TABLET_PARS = /* glsl */ `
        uniform sampler2D uTabGlow;
        uniform vec3 uTabCol;
        uniform vec4 uTabA; // rest, burn, how far the burn has climbed, time
        uniform vec4 uTabB; // flare, its heat (1 white gold, 0 the gem's colour), how far it has torn, phase
        uniform vec2 uTabCut;
        uniform vec3 uTabWire;
        // x: the cut channel itself; y: the light it throws a few texels onto the carving beside it; z: the mask as read
        vec3 tabMask;
        float tabHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float tabNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(tabHash(i), tabHash(i + vec2(1.0, 0.0)), f.x), mix(tabHash(i + vec2(0.0, 1.0)), tabHash(i + vec2(1.0, 1.0)), f.x), f.y); }
        vec3 tabletMask(vec2 uv){
          #ifdef TABLET_LITE
          float raw = texture2D(uTabGlow, uv, 0.5).r;
          float line = smoothstep(uTabCut.x, uTabCut.y, raw);
          return vec3(line, line, raw);
          #else
          float raw = texture2D(uTabGlow, uv).r;
          float line = smoothstep(uTabCut.x, uTabCut.y, raw);
          // the same picture two and three and a half steps down its mip chain: the lines, spread and softened
          float near = texture2D(uTabGlow, uv, 2.0).r, far = texture2D(uTabGlow, uv, 3.5).r;
          return vec3(line, smoothstep(uTabCut.x * 0.55, 1.0, 0.6 * near + 0.7 * far), raw);
          #endif
        }
        #ifndef TABLET_LITE
        // The burning wire in a channel: the channel cut at a higher level, so its soft edges stay dark, and where a
        // tablet's channels are wider than the others' (uTabWire.z, in texels) the least of the mask that far to
        // every side, which narrows them by as much.
        float tabPair(vec2 uv, vec2 d){ return min(texture2D(uTabGlow, uv + d).r, texture2D(uTabGlow, uv - d).r); }
        float tabWire(vec2 uv, float raw){
          float w = raw;
          if (uTabWire.z > 0.0) {
            vec2 d = uTabWire.z / vec2(textureSize(uTabGlow, 0));
            vec2 e = d * 0.7071;
            w = min(w, min(tabPair(uv, vec2(d.x, 0.0)), tabPair(uv, vec2(0.0, d.y))));
            w = min(w, min(tabPair(uv, e), tabPair(uv, vec2(e.x, -e.y))));
          }
          return smoothstep(uTabWire.x, uTabWire.y, w);
        }
        #endif
        vec3 tabletGlow(vec2 uv){
          float line = tabMask.x, halo = tabMask.y;
          float x = uv.x, y = 1.0 - uv.y, t = uTabA.w, ph = uTabB.w;
          // the tablets share one construction: arch centre, medallion centre and rune band are the same on all five
          // (foot line at y 0.9, side lines 0.372 either side of the middle, the arch springs at 0.328 and is as wide,
          // the ring is 0.3 wide round 0.4226, where the bar crosses; the runes lie below 0.93)
          float ax = abs(x - 0.5);
          vec2 pa = vec2(ax, (y - 0.328) * 1.5);
          vec2 pm = vec2(x - 0.5, (y - 0.4226) * 1.5);
          float rm = length(pm);
          float med = 1.0 - smoothstep(0.315, 0.345, rm);
          float motif = 1.0 - smoothstep(0.2, 0.275, rm);
          float band = smoothstep(0.918, 0.93, y);
          // s, 0 to 1, the circuit as the energy runs it: the runes from both ends in to the middle (0 to 0.15), up
          // the central channel to the ring (to 0.36), round the ring (to 0.5) and out along the bar, on up to the
          // crown of the arch (0.56), over the arch and down the sides (to 0.8), and last through the motif to its
          // heart (0.8 to 1). The foot line and the sides also fill from the foot, whichever way gets there first.
          float up = clamp((0.9 - y) / 0.572, 0.0, 1.0);
          float fromFoot = 0.16 + 0.1 * (ax / 0.372) + 0.75 * up;
          float overArch = y < 0.328 ? 0.56 + 0.14 * atan(pa.x, max(-pa.y, 0.0001)) / 1.5708 : 0.7 + 0.1 * (1.0 - up);
          float s = min(fromFoot, overArch);
          float bar = 1.0 - smoothstep(0.012, 0.026, abs(y - 0.4226));
          s = mix(s, 0.43 + 0.08 * clamp((ax - 0.3) / 0.072, 0.0, 1.0), bar);
          float sMid = y > 0.4226
            ? 0.16 + 0.2 * clamp((0.9 - y) / 0.2774, 0.0, 1.0)
            : 0.5 + 0.06 * clamp((0.2226 - y) / 0.1426, 0.0, 1.0);
          s = mix(s, sMid, 1.0 - smoothstep(0.02, 0.04, ax));
          float sRing = 0.43 - 0.07 * pm.y / max(rm, 0.0001);
          s = mix(s, mix(sRing, 0.8 + 0.2 * (1.0 - rm / 0.275), motif), med);
          float rune = floor(min(ax / 0.375, 0.999) * 9.0) / 9.0;
          s = mix(s, 0.15 * (1.0 - rune), band);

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
          // the frame's channels (arch, sides, ring, bar, the central one) carry the burn as a thin wire down their
          // middle; the motif's own lines and the runes are fine already and light whole
          #ifdef TABLET_LITE
          float wire = line;
          #else
          float fine = max(band, 1.0 - smoothstep(0.265, 0.285, rm));
          float wire = line;
          // only a tablet that burns or flares pays for it (a branch on uniforms, so the texture reads keep their derivatives)
          if (uTabA.y > 0.001 || uTabB.x > 0.001) wire = mix(tabWire(uv, tabMask.z), line, fine);
          #endif
          // the wire's heart is a little hotter; the rest of it and its spill keep the gem's colour
          float core = wire * wire * (0.04 + 0.3 * head);
          vec3 fire = (mix(uTabCol, vec3(1.0, 0.95, 0.86), core) * wire + uTabCol * (TAB_SPILL * halo)) * burn;

          // the break: light tears along every line, hot for an instant, and cools through the gem's colour
          float torn = 1.0 - smoothstep(uTabB.z - 0.12, uTabB.z, s);
          #ifdef TABLET_LITE
          float tear = 1.0;
          #else
          float tear = 0.45 + 1.1 * tabNoise(vec2(s * 34.0 - t * 7.0, x * 7.0 + ph));
          #endif
          fire += mix(uTabCol, vec3(1.0, 0.84, 0.55), uTabB.y * (0.35 + 0.65 * line)) * (uTabB.x * (wire + TAB_SPILL_FLARE * halo) * torn * tear * (1.0 + 0.4 * motif));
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
    | "column"
    | "columnGold"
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
  for (const p of [tex.room.col, tex.room.colGlow, tex.room.colNormal, tex.room.rope, tex.room.ropeNormal]) {
    p.wrapS = THREE.RepeatWrapping;
    p.needsUpdate = true;
  }
  const column = columnGeometry(tex.room.lite);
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
      column: column.stone,
      columnGold: column.gold,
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

/**
 * Where each strip lies on the columns' sheet (hall-col.webp), as v from its lower edge to its upper one. The sheet is
 * the E2 pictures stacked: the shaft (flutes over knotwork panels), its rune band, the capital's frieze, the base's
 * rune band, a carved collar and plain stone. Every strip repeats left to right. Printed by make_column_tex.py.
 */
const COL_ROWS = {
  shaft: [0.41016, 0.99609],
  runes: [0.37109, 0.40234],
  frieze: [0.19824, 0.36328],
  base: [0.11621, 0.19043],
  collar: [0.07715, 0.1084],
  plain: [0.02246, 0.06934],
} as const;
type Row = readonly [number, number];
/** The rope picture, whole: across a gold moulding. */
const ROPE: Row = [0, 1];
/**
 * How strongly the columns' gold lines and runes glow with the chamber's magic (the hall at rest is 1). They are thin,
 * so the glow climbs faster than the magic does: quiet at rest, a clear flare when the core breaks.
 */
const COL_GLOW = 1.0;
/** The same for their gold rope mouldings. */
const ROPE_GLOW = 0.14;

/** Gathers turned profiles, flat faces and swept bands into one shape, each with its place on a picture. */
class Carver {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];

  constructor(private readonly seg: number) {}

  /**
   * A profile turned about the upright axis. `pts` are [radius, height] in the order the picture's v runs (bottom
   * up); the picture goes `tiles` times round, read from outside, starting `shift` of a tile along. Smooth along the
   * profile: give each straight stretch its own call for a crisp edge.
   */
  turn(pts: [number, number][], row: Row, tiles: number, shift = 0): this {
    const n = pts.length,
      first = this.pos.length / 3,
      w = this.seg + 1;
    const run = [0];
    for (let k = 1; k < n; k++)
      run.push(run[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    for (let k = 0; k < n; k++) {
      const a = pts[Math.max(0, k - 1)],
        b = pts[Math.min(n - 1, k + 1)];
      const dr = b[0] - a[0],
        dy = b[1] - a[1],
        l = Math.hypot(dr, dy) || 1;
      const v = row[0] + (row[1] - row[0]) * (run[k] / run[n - 1]);
      for (let j = 0; j <= this.seg; j++) {
        const f = (j / this.seg) * Math.PI * 2,
          c = Math.cos(f),
          s = Math.sin(f);
        this.pos.push(pts[k][0] * c, pts[k][1], pts[k][0] * s);
        this.nor.push((dy / l) * c, -dr / l, (dy / l) * s);
        // seen from outside the angle runs right to left, so the picture is laid against it
        this.uv.push(shift + (1 - j / this.seg) * tiles, v);
      }
    }
    for (let k = 0; k < n - 1; k++)
      for (let j = 0; j < this.seg; j++) {
        const a = first + k * w + j,
          b = a + w;
        this.idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    return this;
  }

  /** A flat face on plain stone: its corners in order, counterclockwise as seen from outside. */
  face(c: THREE.Vector3[], u = 1): this {
    const first = this.pos.length / 3;
    const nrm = new THREE.Vector3()
      .subVectors(c[1], c[0])
      .cross(new THREE.Vector3().subVectors(c[3], c[0]))
      .normalize();
    const [v0, v1] = COL_ROWS.plain;
    c.forEach((p, i) => {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(nrm.x, nrm.y, nrm.z);
      this.uv.push(i === 1 || i === 2 ? u : 0, i < 2 ? v0 : v1);
    });
    this.idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
    return this;
  }

  /** A square slab about the upright axis, `half` its width, from `y0` up to `y1`: four sides, top and underside. */
  slab(half: number, y0: number, y1: number): this {
    const p = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    for (let k = 0; k < 4; k++) {
      const ox = Math.round(Math.cos((k * Math.PI) / 2)),
        oz = Math.round(Math.sin((k * Math.PI) / 2));
      // to the right of someone facing this side from outside
      const rx = oz * half,
        rz = -ox * half;
      const cx = ox * half,
        cz = oz * half;
      this.face(
        [p(cx - rx, y0, cz - rz), p(cx + rx, y0, cz + rz), p(cx + rx, y1, cz + rz), p(cx - rx, y1, cz - rz)],
        half * 1.4,
      );
    }
    this.face([p(-half, y1, half), p(half, y1, half), p(half, y1, -half), p(-half, y1, -half)], half * 1.4);
    return this.face(
      [p(-half, y0, -half), p(half, y0, -half), p(half, y0, half), p(-half, y0, half)],
      half * 1.4,
    );
  }

  /**
   * A flat band swept along `path`: `across` is the way its width lies, `halfW(s)` half that width at s (0 to 1
   * along the path), `halfT` half its thickness. Plain stone.
   */
  band(
    path: THREE.Vector3[],
    across: THREE.Vector3,
    halfW: (s: number) => number,
    halfT: number,
    sides: number,
  ): this {
    const first = this.pos.length / 3,
      n = path.length,
      w = sides + 1;
    const [v0, v1] = COL_ROWS.plain;
    const t = new THREE.Vector3(),
      up = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      t.subVectors(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]).normalize();
      up.crossVectors(t, across).normalize();
      const hw = halfW(i / (n - 1));
      for (let k = 0; k <= sides; k++) {
        const b = (k / sides) * Math.PI * 2,
          c = Math.cos(b),
          s = Math.sin(b);
        this.pos.push(
          path[i].x + across.x * c * hw + up.x * s * halfT,
          path[i].y + across.y * c * hw + up.y * s * halfT,
          path[i].z + across.z * c * hw + up.z * s * halfT,
        );
        const nx = (across.x * c) / hw + (up.x * s) / halfT,
          ny = (across.y * c) / hw + (up.y * s) / halfT,
          nz = (across.z * c) / hw + (up.z * s) / halfT,
          l = Math.hypot(nx, ny, nz);
        this.nor.push(nx / l, ny / l, nz / l);
        this.uv.push((i / (n - 1)) * 2, v0 + (v1 - v0) * (k / sides));
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < sides; k++) {
        const a = first + i * w + k,
          b = a + w;
        this.idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    return this;
  }

  get triangles(): number {
    return this.idx.length / 3;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

/** Points on a circle about [r, y] in a profile, from angle a0 to a1 (0 is straight out, a quarter turn is up). */
function profileArc(
  r: number,
  y: number,
  rad: number,
  a0: number,
  a1: number,
  n: number,
): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([r + rad * Math.cos(a), y + rad * Math.sin(a)]);
  }
  return pts;
}

/**
 * One column after the owner's pick (hall-ref2/pillars-E2-hybrid): a stepped round base with a rune drum between two
 * gold ropes, a hollow, a round and a carved collar; a dark shaft with long flutes above and a few large knotwork
 * panels in its lower third; a rune band between two gold ropes; and a capital with a leaf frieze, four corner scrolls
 * and a two-step abacus under the cornice. Stone and gold are two shapes, each drawn once for all twelve columns of a
 * chamber. It stands on the floor at its own middle, its knotwork panel facing -x (the chamber's middle), within the
 * old column's outline (widest 1.64 at the foot, shaft 1.12 to 1.0).
 */
function columnGeometry(lite: boolean): { stone: THREE.BufferGeometry; gold: THREE.BufferGeometry } {
  const seg = lite ? 20 : 32;
  const R = COL_ROWS;
  const s = new Carver(seg),
    g = new Carver(seg);
  const q = Math.PI / 2;
  /** A gold rope: a little more than the outer half of a round moulding, so its edges are buried in the stone. */
  const rope = (r: number, y: number, t: number) =>
    g.turn(profileArc(r, y, t, -1.9, 1.9, lite ? 3 : 4), ROPE, Math.round((2 * Math.PI * r) / 0.3));

  // base: plinth step, rune drum, hollow, round, carved collar
  s.turn(line(1.64, 0, 1.64, 0.3), R.plain, 8);
  s.turn(line(1.64, 0.3, 1.57, 0.36), R.plain, 8);
  s.turn(line(1.57, 0.36, 1.46, 0.36), R.plain, 8);
  s.turn(line(1.5, 0.36, 1.5, 1.14), R.base, 2, 0.25);
  s.turn(line(1.5, 1.14, 1.4, 1.14), R.plain, 8);
  s.turn(hollow(1.25, 1.4, 1.14, 1.36, lite ? 3 : 5), R.plain, 8);
  s.turn(profileArc(1.25, 1.47, 0.11, -q, q, lite ? 4 : 6), R.plain, 8);
  s.turn(line(1.25, 1.58, 1.2, 1.58), R.plain, 8);
  s.turn(line(1.2, 1.58, 1.2, 1.86), R.collar, 4);
  s.turn(line(1.2, 1.86, 1.12, 1.9), R.plain, 8);
  rope(1.5, 0.41, 0.05);
  rope(1.5, 1.09, 0.05);
  rope(1.165, 1.9, 0.045);

  // shaft: one picture round it, a knotwork panel toward the chamber's middle; then its rune band
  s.turn(line(1.12, 1.9, 1.0, 10.0), R.shaft, 1, 0.25);
  s.turn(line(1.02, 10.0, 1.02, 10.44), R.runes, 1);
  s.turn(line(1.0, 10.44, 1.0, 10.58), R.plain, 6);
  rope(1.03, 10.0, 0.04);
  rope(1.03, 10.44, 0.04);

  // capital: a bell that flares, wearing the frieze; a rope, a quarter round, and the abacus in two steps
  const bell: [number, number][] = [];
  const rings = lite ? 4 : 7;
  for (let i = 0; i <= rings; i++) bell.push([1.0 + 0.3 * (i / rings) ** 2.2, 10.58 + 1.38 * (i / rings)]);
  s.turn(bell, R.frieze, 2);
  rope(1.32, 11.99, 0.045);
  const round: [number, number][] = [];
  for (let i = 0; i <= 4; i++)
    round.push([1.24 + 0.12 * Math.sin((i / 4) * q), 11.99 + 0.23 * (1 - Math.cos((i / 4) * q))]);
  s.turn(round, R.plain, 8);
  s.slab(1.38, 12.22, 12.38);
  s.slab(1.5, 12.38, 12.72);

  // a scroll under each corner of the abacus: a band that runs out from the bell and winds in on itself
  const steps = lite ? 18 : 28;
  for (let k = 0; k < 4; k++) {
    const f = q / 2 + k * q;
    const out = new THREE.Vector3(Math.cos(f), 0, Math.sin(f));
    const across = new THREE.Vector3(-Math.sin(f), 0, Math.cos(f));
    const eye = out.clone().multiplyScalar(1.55).setY(11.9);
    const path = [0.5, 0.25].map((d) =>
      eye
        .clone()
        .addScaledVector(out, -d)
        .setY(11.9 + 0.27),
    );
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        a = q - t * 1.6 * Math.PI * 2,
        rad = 0.27 * (1 - 0.8 * t);
      path.push(
        eye
          .clone()
          .addScaledVector(out, Math.cos(a) * rad)
          .setY(11.9 + Math.sin(a) * rad),
      );
    }
    s.band(path, across, (t) => 0.17 - 0.05 * t, 0.045, 6);
  }
  return { stone: s.geometry(), gold: g.geometry() };
}

/** A straight stretch of a profile, from [r0, y0] to [r1, y1]. */
const line = (r0: number, y0: number, r1: number, y1: number): [number, number][] => [
  [r0, y0],
  [r1, y1],
];

/** A hollow moulding's profile: from [r1, y0] in and round up to [r0, y1]. */
function hollow(r0: number, r1: number, y0: number, y1: number, n: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((i / n) * Math.PI) / 2;
    pts.push([r0 + (r1 - r0) * (1 - Math.sin(a)), y0 + (y1 - y0) * (1 - Math.cos(a))]);
  }
  return pts;
}

/** How many times the carved pillar picture repeats round and up a shape's own 0 to 1. */
export const PILLAR_REPEAT = [2, 2.4] as const;

/**
 * The temple's worn stone (the hall floor, the plinths, the wall's base course): its own picture, shade and roughness,
 * a little of the colour of the light in its sheen. The floor and the plinths share one program.
 */
export function templeStone(set: StoneSet, level: number, sheen: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    map: set.map,
    aoMap: set.orm,
    roughnessMap: set.orm,
    roughness: 1,
    metalness: sheen,
  });
  // a touch warm: the hall's light is blue, and the stone should read as near-neutral grey under it
  m.color.setRGB(level * 1.08, level, level * 0.88);
  if (set.normal) {
    m.normalMap = set.normal;
    m.normalScale.set(1.4, 1.4);
  }
  return m;
}

/**
 * The plinth under each pillar: a square stepped block set into the floor (its foot below the floor, so a channel
 * ends against it), its top level with the foot of the column. (offset out from its middle, height), foot first.
 * The hall floor's picture leaves room for it and its setts (build-floor.py: PL_HALF, PAVE_HALF).
 */
const PLINTH_PROFILE: [number, number][] = [
  [1.95, -0.07],
  [1.95, 0.1],
  [1.9, 0.14],
  [1.84, 0.14],
  [1.84, 0.27],
  [1.78, 0.32],
];
const PLINTH_TOP = 0.32;
/** How light the plinths' and base course's stone is (linear), against their picture: near the columns' stone. */
const SEAT_LEVEL = 0.32;
/** The wall's base course: (offset out from the wall's face, height), foot first. */
const BASE_PROFILE: [number, number][] = [
  [0.11, 0],
  [0.11, 0.22],
  [0.07, 0.26],
  [0.07, 0.31],
  [0, 0.38],
];

/** Flat four-cornered faces with their own normals and uvs, gathered into one shape. */
class Quads {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  add(p: THREE.Vector3[], n: THREE.Vector3, uv: [number, number][]): void {
    const facing = new THREE.Vector3()
      .subVectors(p[1], p[0])
      .cross(new THREE.Vector3().subVectors(p[3], p[0]))
      .dot(n);
    for (const i of facing >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
      this.pos.push(p[i].x, p[i].y, p[i].z);
      this.nor.push(n.x, n.y, n.z);
      this.uv.push(uv[i][0], uv[i][1]);
    }
  }
  /**
   * A profile drawn along a straight run of wall: from `start` along `dir` for `len`, its offsets out along `out`.
   * The atlas strip (rows from its top) takes v up the profile; u is metres along the run over `uSpan`, from `u0`.
   */
  run(
    profile: [number, number][],
    start: THREE.Vector3,
    dir: THREE.Vector3,
    out: THREE.Vector3,
    len: number,
    row: number,
    uSpan: number,
    u0: number,
    taper = false,
  ): void {
    const total = profile.reduce(
      (s, p, i) => (i ? s + Math.hypot(p[0] - profile[i - 1][0], p[1] - profile[i - 1][1]) : 0),
      0,
    );
    const vFoot = 1 - (row + 128) / 1024;
    let arc = 0;
    for (let i = 0; i + 1 < profile.length; i++) {
      const [o0, y0] = profile[i],
        [o1, y1] = profile[i + 1];
      const seg = Math.hypot(o1 - o0, y1 - y0);
      const v0 = vFoot + (arc / total) * (128 / 1024),
        v1 = vFoot + ((arc + seg) / total) * (128 / 1024);
      arc += seg;
      const n = out
        .clone()
        .multiplyScalar((y1 - y0) / seg)
        .add(new THREE.Vector3(0, -(o1 - o0) / seg, 0));
      // `taper`: a square block's side, mitred at its corners (its ends move out with the offset); else a straight run
      const p = (o: number, y: number, s: number) =>
        start.clone().addScaledVector(dir, s).addScaledVector(out, o).setY(y);
      const ends = taper
        ? [p(o0, y0, -o0), p(o0, y0, o0), p(o1, y1, o1), p(o1, y1, -o1)]
        : [p(o0, y0, 0), p(o0, y0, len), p(o1, y1, len), p(o1, y1, 0)];
      const us = taper
        ? [(len / 2 - o0) / uSpan, (len / 2 + o0) / uSpan, (len / 2 + o1) / uSpan, (len / 2 - o1) / uSpan]
        : [u0, u0 + len / uSpan, u0 + len / uSpan, u0];
      this.add(ends, n, [
        [us[0], v0],
        [us[1], v0],
        [us[2], v1],
        [us[3], v1],
      ]);
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * What seats the hall's stone in its floor, as one shape drawn once: a plinth under each pillar, and a moulded base
 * course where the piers and the arches' legs meet the floor and round the foot of the wall drum. Nothing of it
 * stands in front of a tablet. Its uvs are in the atlas of build-base.py.
 */
function seatGeometry(bays: readonly number[], span: number, entrance = false): THREE.BufferGeometry {
  const q = new Quads();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < BAYS; i++) {
    const a = ((i + 0.5) / BAYS) * Math.PI * 2;
    const radial = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const across = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    const mid = radial.clone().multiplyScalar(PILLAR_R);
    const sides: [THREE.Vector3, THREE.Vector3][] = [
      [radial, across],
      [across, radial.clone().negate()],
      [radial.clone().negate(), across.clone().negate()],
      [across.clone().negate(), radial],
    ];
    sides.forEach(([out, along], k) => {
      // each side its own strip of the atlas, turned round from pillar to pillar
      q.run(PLINTH_PROFILE, mid, along, out, 3.9, ((i + k) % 4) * 128, 3.9, 0, true);
    });
    // the top, round the column's foot; the atlas' corner square, planar
    const h = PLINTH_PROFILE[PLINTH_PROFILE.length - 1][0];
    const corner = (s: number, t: number) =>
      mid.clone().addScaledVector(radial, s).addScaledVector(across, t).setY(PLINTH_TOP);
    const tuv = (s: number, t: number): [number, number] => [
      (0.25 * (s + 1.95)) / 3.9,
      (0.25 * (t + 1.95)) / 3.9,
    ];
    q.add([corner(-h, -h), corner(h, -h), corner(h, h), corner(-h, h)], up, [
      tuv(-h, -h),
      tuv(h, -h),
      tuv(h, h),
      tuv(-h, h),
    ]);
  }
  // the base course: each bay's piers and the legs of its arch (in the bay's own frame, +z toward the middle)
  const half = span / 2;
  const o = BASE_PROFILE[0][0];
  bays.forEach((ba, i) => {
    const origin = new THREE.Vector3(Math.cos(ba) * WALL_R, 0, Math.sin(ba) * WALL_R);
    const X = new THREE.Vector3(-Math.sin(ba), 0, Math.cos(ba));
    const Z = new THREE.Vector3(-Math.cos(ba), 0, -Math.sin(ba));
    const at = (x: number, z: number) => origin.clone().addScaledVector(X, x).addScaledVector(Z, z);
    const row = 512 + (i % 2) * 128;
    let u = ((i * 0.37) % 1) * 0.4;
    const run = (x: number, z: number, dir: THREE.Vector3, out: THREE.Vector3, len: number) => {
      q.run(BASE_PROFILE, at(x, z), dir, out, len, row, 4, u);
      u = (u + len / 4 + 0.13) % 0.45;
    };
    for (const sx of [-1, 1]) {
      const to = bays[(i + sx + BAYS) % BAYS] - ba;
      const pitch = Math.abs(Math.atan2(Math.sin(to), Math.cos(to)));
      const edge = (half + 1.4) * (Math.tan(pitch / 2) / Math.tan(Math.PI / BAYS));
      const hw = (1.5 * (edge - half)) / 1.4 / 2;
      const c = sx * edge;
      // the pier: its face toward the hall and its two sides
      run(c - hw - o, 0.85, X, Z, 2 * hw + 2 * o);
      run(c - hw, -0.45, Z, X.clone().negate(), 1.3 + o);
      run(c + hw, -0.45, Z, X, 1.3 + o);
      // the arch's leg: its face toward the hall, and its side in the opening (stopping at the tablet)
      const inner = sx * half;
      const outer = sx * (half + 0.75);
      run(Math.min(inner - sx * o, outer), 0.55, X, Z, Math.abs(outer - inner) + o);
      run(inner, -0.55, Z, X.clone().multiplyScalar(-sx), 1.1 + o);
    }
  });
  // round the foot of the drum behind the arches
  const R = WALL_R + 2.2;
  const segs = 72;
  for (let k = 0; k < segs; k++) {
    const a0 = (k / segs) * Math.PI * 2,
      a1 = ((k + 1) / segs) * Math.PI * 2;
    const p0 = new THREE.Vector3(Math.cos(a0) * R, 0, Math.sin(a0) * R);
    const p1 = new THREE.Vector3(Math.cos(a1) * R, 0, Math.sin(a1) * R);
    const dir = p1.clone().sub(p0);
    const len = dir.length();
    dir.normalize();
    const am = (a0 + a1) / 2;
    // none in the portal: the drum is cut through there, and the vestibule has a base course of its own
    if (entrance && Math.sin(am) > 0 && Math.abs(Math.cos(am) * R) < ENTRANCE.vHalf + 0.5) continue;
    q.run(
      BASE_PROFILE,
      p0,
      dir,
      new THREE.Vector3(-Math.cos(am), 0, -Math.sin(am)),
      len,
      512 + (k % 2) * 128,
      4,
      (k * 0.29) % 0.5,
    );
  }
  if (entrance) porchSeat(q);
  return q.build();
}

/**
 * The entrance's share of the seat (see ENTRANCE): a plinth under each of its pillars, the steps down from the
 * vestibule's floor into the hall with their nosings cut back, and the base course along the vestibule's walls.
 */
function porchSeat(q: Quads): void {
  const E = ENTRANCE;
  const s = E.pillarS;
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const up = V(0, 1, 0);
  const profile = PLINTH_PROFILE.map(([o, y]) => [o * s, E.floor + y * s] as [number, number]);
  const h = PLINTH_PROFILE[PLINTH_PROFILE.length - 1][0];
  for (const sx of [-1, 1]) {
    const mid = V(sx * E.pillarX, 0, E.pillarZ);
    const radial = V(1, 0, 0),
      across = V(0, 0, 1);
    const sides: [THREE.Vector3, THREE.Vector3][] = [
      [radial, across],
      [across, radial.clone().negate()],
      [radial.clone().negate(), across.clone().negate()],
      [across.clone().negate(), radial],
    ];
    sides.forEach(([out, along], k) => {
      q.run(profile, mid, along, out, 3.9 * s, ((k + (sx > 0 ? 1 : 2)) % 4) * 128, 3.9 * s, 0, true);
    });
    const corner = (a: number, b: number) =>
      mid
        .clone()
        .addScaledVector(radial, a * s)
        .addScaledVector(across, b * s)
        .setY(E.floor + PLINTH_TOP * s);
    const tuv = (a: number, b: number): [number, number] => [
      (0.25 * (a + 1.95)) / 3.9,
      (0.25 * (b + 1.95)) / 3.9,
    ];
    q.add([corner(-h, -h), corner(h, -h), corner(h, h), corner(-h, h)], up, [
      tuv(-h, -h),
      tuv(h, -h),
      tuv(h, h),
      tuv(-h, h),
    ]);
  }
  // the steps, lowest first: riser, a chamfered nosing, tread
  const cut = 0.04;
  for (let k = 1; k <= E.steps; k++) {
    const y0 = (E.floor * (k - 1)) / E.steps,
      y1 = (E.floor * k) / E.steps;
    const z = E.zIn + 0.05 + (k - 1) * E.tread;
    const profile: [number, number][] = [
      [0, y0 - 0.02],
      [0, y1 - cut],
      [-cut, y1],
      [-E.tread, y1],
    ];
    q.run(profile, V(-E.half, 0, z), V(1, 0, 0), V(0, 0, -1), 2 * E.half, ((k + 1) % 4) * 128, 3.9, k * 0.23);
  }
  // the base course along the vestibule's walls and across the portal's face either side of the rings
  const base = BASE_PROFILE.map(([o, y]) => [o, E.floor - 0.02 + y] as [number, number]);
  const outer = E.half + E.orders * E.orderW + RING_BEVEL;
  for (const sx of [-1, 1]) {
    q.run(
      base,
      V(sx * E.vHalf, 0, E.zOut),
      V(0, 0, 1),
      V(-sx, 0, 0),
      E.zBack - E.zOut,
      512 + 128 * (sx > 0 ? 1 : 0),
      4,
      0.07,
    );
    q.run(
      base,
      V(sx * E.vHalf, 0, E.zOut),
      V(-sx, 0, 0),
      V(0, 0, 1),
      E.vHalf - outer,
      640 - 128 * (sx > 0 ? 1 : 0),
      4,
      0.31,
    );
  }
}

/**
 * The entrance (the owner's pick, hall-ref3/gate-G1-portal). The gate looks from a short stone vestibule through a thick
 * round-arched portal cut through the wall drum in the bay on the +z side (bay 3, at 90 degrees once the apse is
 * spaced): one rotunda, with a porch built against its wall, so the hall seen through the portal is the room the camera
 * then walks into. Metres; the hall floor is 0, +z runs out toward the vestibule.
 */
export const ENTRANCE = {
  bay: 3,
  /** The opening: half its width, and the height its round arch springs from. */
  half: 2.4,
  /** (Run 20: raised from 3.75 so the doors' picture, kept in its own proportions, fills the opening.) */
  spring: 4.27,
  /** The portal's wall: from just behind the hall's own arch in this bay out to its face in the vestibule. */
  zIn: 19.1,
  zOut: 21.7,
  /** The arch rings round the opening, innermost deepest: how many, how wide each is, how far each steps back. */
  orders: 3,
  orderW: 0.26,
  orderStep: 0.17,
  /** The vestibule: half its width, where it ends, the height its vault springs from, its floor. */
  vHalf: 6.2,
  zBack: 35,
  vSpring: 7.4,
  floor: 0.6,
  /** Four steps of 0.15 down into the hall: how deep each tread is. */
  steps: 4,
  tread: 0.3,
  /** The two pillars flanking the portal (the hall's own column, smaller): across, along, and their size. */
  pillarX: 4.25,
  pillarZ: 23.2,
  pillarS: 0.46,
} as const;

/** The bevelled edge of the arch rings and the portal's opening: how far it rounds over. */
const RING_BEVEL = 0.06;
/** How large the ashlar picture is on the vestibule's walls (metres): courses about 0.7 m, a block about 1.4 m. */
const PORCH_ASHLAR = 5.6;
/** Where its course of runes runs, metres above the vestibule's floor. */
const PORCH_RUNES = 2.6;
/** The flagstone picture's size on the vestibule floor (metres): slabs about 1.3 m, as on every floor. */
const PORCH_FLAGS = 10.4;
/**
 * The vestibule's stone, by colour over its picture: its walls near-neutral (their picture, porch-wall, is graded
 * darker than the hall's own; the hall's 0x879cb5 cools a warmer one), the deep reveal in shade, the arch rings
 * dressed stone lighter than the walls (the hall's arches are 0x44413f). The old picture's walls keep the old colour.
 */
const PORCH_WALL = 0x9aa2ac;
const PORCH_WALL_OLD = 0x9aaec6;
const PORCH_REVEAL = 0x5c6878;
const PORCH_DRESSED = 0x7a756e;
/** The innermost ring's colour: the dressed stone warmed and lightened by the hall's light coming through. */
const PORCH_RING_LIT = 0xb09474;
/**
 * With the doors (Run 20b): lighter stone grading so the gate reads like door-D1-closed (the hall stays as dim): the
 * reveal and the rings near-neutral and lighter, each with its own fill share (linear, times albedo; see PORCH_LIGHT),
 * the floor's colour countering the hall's violet sky light (it read 4 to 5 levels bluer than red).
 */
const DOORS_REVEAL = 0x8a8580;
const DOORS_DRESSED = 0xa39c93;
const DOORS_RING_LIT = 0xc9ab88;
const DOORS_STONE_FILL = new THREE.Color(0.78, 0.75, 0.7);
const DOORS_FLOOR_FILL = new THREE.Color(0.45, 0.42, 0.38);
const DOORS_FLOOR_TINT: [number, number, number] = [1.08, 1, 0.9];
/** How much of its picture's contrast each keeps, and its grade (against the post's cool shadows: +13 percent blue). */
const DOORS_STONE_LOOK = { contrast: 0.32, grade: [1.03, 1, 0.97] as [number, number, number] };
const DOORS_FLOOR_LOOK = { contrast: 1, grade: [1.2, 1, 0.74] as [number, number, number] };
/** The seam's leak at rest: the beam's strength through the hairline (see PORCH_LIGHT). */
const PORCH_LEAK = 4;
/** Open: the beam's strength, the gap's glow on what is near it, and the lit runes' light before the doors. */
const PORCH_BEAM = 4.5;
const PORCH_GLOW = 0.9;
const PORCH_RUNES_LIGHT = 0.35;
/** Where the seam's line samples the veil's picture (low in the middle, see hazeTexture) and that texel's value. */
const SEAM_V = 0.12;
const SEAM_TEXEL = 0.51;
/** How light the vestibule's flagstones are (linear, against their picture): near the hall's temple floor. */
const PORCH_FLOOR = 0.55;
/** The same against the porch's own floor picture (porch-floor.webp: flags-A laid over the floor, shade baked in). */
const PORCH_FLAGS_LEVEL = 0.46;

/** An arched opening's outline: up one side from `yb`, over the round arch of radius `r` springing at `spring`, down the other. */
function archOutline(path: THREE.Path, r: number, yb: number, spring: number, segs: number): void {
  path.moveTo(-r, yb);
  path.lineTo(-r, spring);
  for (let i = 1; i <= segs; i++) {
    const a = Math.PI - (i / segs) * Math.PI;
    path.lineTo(Math.cos(a) * r, spring + Math.sin(a) * r);
  }
  path.lineTo(r, yb);
}

/** Uvs in metres for an extruded wall: its faces by x and y; a jamb by depth and height, a soffit by x and depth. */
const metreUV = {
  generateTopUV(_g: THREE.ExtrudeGeometry, v: number[], a: number, b: number, c: number): THREE.Vector2[] {
    return [a, b, c].map((i) => new THREE.Vector2(v[i * 3], v[i * 3 + 1]));
  },
  generateSideWallUV(
    _g: THREE.ExtrudeGeometry,
    v: number[],
    a: number,
    b: number,
    c: number,
    d: number,
  ): THREE.Vector2[] {
    const upright = Math.abs(v[b * 3 + 1] - v[a * 3 + 1]) > Math.abs(v[b * 3] - v[a * 3]);
    return [a, b, c, d].map((i) =>
      upright ? new THREE.Vector2(v[i * 3 + 2], v[i * 3 + 1]) : new THREE.Vector2(v[i * 3], v[i * 3 + 2]),
    );
  },
};

/** One extruded piece of the portal, from `z0` to `z1`, without its material groups (so pieces merge). */
function extrude(
  shape: THREE.Shape,
  z0: number,
  z1: number,
  opts: THREE.ExtrudeGeometryOptions,
): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { ...opts, depth: z1 - z0 });
  g.translate(0, 0, z0);
  g.clearGroups();
  return g;
}

/**
 * The entrance's stone, as four shapes: the ashlar (the portal's wall with its deep reveal, the vestibule's side and
 * back walls), the dressed stone (the stepped arch rings, the pillars' imposts, a rib across the vault), the aged gold
 * line along the arch, and the vault.
 */
function entranceGeometry(lite: boolean): {
  reveal: THREE.BufferGeometry;
  ashlar: THREE.BufferGeometry;
  /** The arch rings, innermost first. */
  rings: THREE.BufferGeometry[];
  dressed: THREE.BufferGeometry;
  gold: THREE.BufferGeometry;
  vault: THREE.BufferGeometry;
} {
  const E = ENTRANCE;
  const segs = lite ? 18 : 36;
  const top = E.vSpring + E.vHalf + 0.4;
  const zMouth = E.zOut - (E.orders + 1) * E.orderStep;
  const outer = E.half + E.orders * E.orderW;
  const block = (hole: number, z0: number, z1: number) => {
    const s = new THREE.Shape();
    s.moveTo(-E.vHalf - 0.3, -0.2);
    s.lineTo(E.vHalf + 0.3, -0.2);
    s.lineTo(E.vHalf + 0.3, top);
    s.lineTo(-E.vHalf - 0.3, top);
    s.lineTo(-E.vHalf - 0.3, -0.2);
    const h = new THREE.Path();
    archOutline(h, hole, -0.1, E.spring, segs);
    h.lineTo(-hole, -0.1);
    s.holes.push(h);
    return extrude(s, z0, z1, { bevelEnabled: false, UVGenerator: metreUV });
  };
  // the deep reveal through the drum, and the wall's face round the outermost ring
  const reveal = block(E.half, E.zIn, zMouth);
  const ashlar: THREE.BufferGeometry[] = [block(outer, zMouth, E.zOut)];
  // the vestibule's side walls and its back wall, their faces inward, uvs in metres
  const q = new Quads();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const sx of [-1, 1]) {
    const x = sx * E.vHalf;
    const p = [
      V(x, E.floor - 0.1, E.zOut - 0.05),
      V(x, E.floor - 0.1, E.zBack),
      V(x, E.vSpring, E.zBack),
      V(x, E.vSpring, E.zOut - 0.05),
    ];
    q.add(
      p,
      V(-sx, 0, 0),
      p.map((c) => [c.z, c.y] as [number, number]),
    );
  }
  const back = [
    V(-E.vHalf, E.floor - 0.1, E.zBack),
    V(E.vHalf, E.floor - 0.1, E.zBack),
    V(E.vHalf, top, E.zBack),
    V(-E.vHalf, top, E.zBack),
  ];
  q.add(
    back,
    V(0, 0, -1),
    back.map((c) => [c.x, c.y] as [number, number]),
  );
  ashlar.push(q.build());

  // the arch rings: each a band round the opening, its edges rounded over, each further out standing further forward
  const dressed: THREE.BufferGeometry[] = [];
  const rings: THREE.BufferGeometry[] = [];
  for (let k = 1; k <= E.orders; k++) {
    const r0 = E.half + (k - 1) * E.orderW,
      r1 = r0 + E.orderW;
    const s = new THREE.Shape();
    archOutline(s, r1, E.floor - 0.06, E.spring, segs);
    s.lineTo(r0, E.floor - 0.06);
    s.lineTo(r0, E.spring);
    for (let i = 1; i <= segs; i++) {
      const a = (i / segs) * Math.PI;
      s.lineTo(Math.cos(a) * r0, E.spring + Math.sin(a) * r0);
    }
    s.lineTo(-r0, E.floor - 0.06);
    s.lineTo(-r1, E.floor - 0.06);
    const face = E.zOut - (E.orders - k + 1) * E.orderStep;
    rings.push(
      extrude(s, zMouth, face - RING_BEVEL, {
        bevelEnabled: true,
        bevelThickness: RING_BEVEL,
        bevelSize: RING_BEVEL,
        bevelSegments: lite ? 1 : 3,
        UVGenerator: metreUV,
      }),
    );
  }
  // over each pillar an impost to the side wall, and a plain rib across the vault between the two
  const capTop = E.floor + (PLINTH_TOP + 12.72) * E.pillarS;
  for (const sx of [-1, 1]) {
    const x0 = E.pillarX - 0.95 * E.pillarS * 1.6,
      x1 = E.vHalf + 0.05;
    const box = new THREE.BoxGeometry(x1 - x0, E.vSpring - capTop + 0.02, 1.5 * E.pillarS * 2.2);
    box.translate((sx * (x0 + x1)) / 2, (capTop + E.vSpring) / 2, E.pillarZ);
    const uv = box.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0), uv.getY(i) * 0.9);
    dressed.push(box.toNonIndexed());
  }
  const rib = new THREE.Shape();
  archOutline(rib, E.vHalf + 0.05, E.vSpring - 0.01, E.vSpring, segs);
  rib.lineTo(E.vHalf - 0.45, E.vSpring - 0.01);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI;
    rib.lineTo(Math.cos(a) * (E.vHalf - 0.45), E.vSpring + Math.sin(a) * (E.vHalf - 0.45));
  }
  rib.lineTo(-E.vHalf - 0.05, E.vSpring - 0.01);
  dressed.push(
    extrude(rib, E.pillarZ - 0.7, E.pillarZ + 0.7, {
      bevelEnabled: true,
      bevelThickness: RING_BEVEL,
      bevelSize: RING_BEVEL,
      bevelSegments: lite ? 1 : 2,
      UVGenerator: metreUV,
    }),
  );

  // a thin line of aged gold in the step between the second ring and the outermost
  const rg = E.half + 2 * E.orderW - RING_BEVEL - 0.03;
  const zg = E.zOut - 2 * E.orderStep + 0.035;
  const pts: THREE.Vector3[] = [];
  const yb = E.floor + 0.02;
  for (let i = 0; i <= 4; i++) pts.push(V(-rg, yb + ((E.spring - yb) * i) / 4, zg));
  for (let i = 1; i < segs * 2; i++) {
    const a = Math.PI - (i / (segs * 2)) * Math.PI;
    pts.push(V(Math.cos(a) * rg, E.spring + Math.sin(a) * rg, zg));
  }
  for (let i = 0; i <= 4; i++) pts.push(V(rg, E.spring - ((E.spring - yb) * i) / 4, zg));
  const gold = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), lite ? 90 : 180, 0.03, 6, false);

  // the vault: half a cylinder along the vestibule, seen from inside
  const vault = new THREE.CylinderGeometry(
    E.vHalf,
    E.vHalf,
    E.zBack - E.zOut + 0.2,
    lite ? 16 : 28,
    1,
    true,
    -Math.PI / 2,
    Math.PI,
  );
  vault.rotateX(-Math.PI / 2);
  vault.translate(0, E.vSpring, (E.zOut + E.zBack) / 2);

  return {
    reveal,
    rings,
    ashlar: mergeGeometries(ashlar.map((g) => (g.index ? g.toNonIndexed() : g))) as THREE.BufferGeometry,
    dressed: mergeGeometries(dressed.map((g) => (g.index ? g.toNonIndexed() : g))) as THREE.BufferGeometry,
    gold,
    vault,
  };
}

/**
 * The vestibule's floor: flagstones from the top of the steps out to its back wall. `whole`: one picture over all of it
 * (porch-floor.webp, the steps' edge at its top); else the shared flagstones in metres.
 */
function porchFloorGeometry(whole: boolean): THREE.BufferGeometry {
  const E = ENTRANCE;
  const z0 = E.zIn + 0.05 + E.steps * E.tread;
  const g = new THREE.PlaneGeometry(2 * E.vHalf, E.zBack - z0);
  g.rotateX(-Math.PI / 2);
  g.translate(0, E.floor, (z0 + E.zBack) / 2);
  const uv = g.getAttribute("uv");
  const pos = g.getAttribute("position");
  for (let i = 0; i < uv.count; i++)
    if (whole) uv.setXY(i, (pos.getX(i) + E.vHalf) / (2 * E.vHalf), 1 - (pos.getZ(i) - z0) / (E.zBack - z0));
    else uv.setXY(i, pos.getX(i) / PORCH_FLAGS, -pos.getZ(i) / PORCH_FLAGS);
  return g;
}

/**
 * The enchanted doors (Run 20; the owner's pick, hall-ref4/door-D1-closed, opening as in door-D3-opening): two stone
 * leaves filling the portal, set back in its reveal on the landing above the steps, each wearing its half of the
 * picture hall-doors/door-flat; the raised disc in the middle (rune ring, star, two gems) is cut by the seam, each
 * half a child of its leaf so it can be pushed in. On entry the disc goes in, the runes light from it out along the
 * channels, round the arched border and last through the disc's ring, and the leaves slide apart into the wall's
 * thickness (sliding clears the arch's soffit and the hall's pillars at every moment; a swing would cut the soffit).
 * Metres, as ENTRANCE; x across (the seam at 0), y up from the hall's floor.
 */
export const DOOR = {
  /** Half the doors' width: a hand inside the opening; the seam's gap is twice gap. */
  half: 2.355,
  gap: 0.008,
  /** The leaves' thickness and where their face stands (z): 0.15 m back from the mouth of the reveal. */
  depth: 0.5,
  face: 20.87,
  /** The disc: its middle's height and radius, how far it stands proud at rest and how far it is pushed in. */
  discY: 3.434,
  discR: 0.897,
  proud: 0.04,
  push: 0.2,
  /** How far each leaf slides into the wall when open: its seam edge goes just past the jamb. */
  slide: 2.41,
} as const;

/** The doors' picture (door-flat.png's own pixels): its seam, the doors' foot, its scale in pixels per metre. */
const DOOR_PX = { w: 1792, h: 2400, seam: 896.5, foot: 2290, perM: 376.8 } as const;
/** The bevel round each leaf's and the disc's edges: the moulding. */
const DOOR_BEVEL = 0.035;

/** Where a point of the doors (x across, y up) falls in their picture. */
function doorUV(x: number, y: number): THREE.Vector2 {
  const P = DOOR_PX;
  return new THREE.Vector2((P.seam + x * P.perM) / P.w, 1 - (P.foot - (y - ENTRANCE.floor) * P.perM) / P.h);
}

/** Faces wear the doors' picture where they are; sides are dressed stone in metres (see metreUV). */
const doorUVs = {
  generateTopUV(_g: THREE.ExtrudeGeometry, v: number[], a: number, b: number, c: number): THREE.Vector2[] {
    return [a, b, c].map((i) => doorUV(v[i * 3], v[i * 3 + 1]));
  },
  generateSideWallUV: metreUV.generateSideWallUV,
};

/**
 * One leaf (side 1 the right, -1 the left) in door coordinates, its face at z 0 and its back at -depth: its outline
 * (seam, foot, jamb, arch) with a half-round well at the seam for its half of the disc; the well's floor; the disc's
 * half. Groups: 0 the picture (faces), 1 stone (edges and mouldings).
 */
function doorGeometry(
  side: 1 | -1,
  lite: boolean,
): {
  leaf: THREE.BufferGeometry;
  well: THREE.BufferGeometry;
  disc: THREE.BufferGeometry;
} {
  const D = DOOR;
  const b = DOOR_BEVEL;
  const segs = lite ? 20 : 40;
  const yc = ENTRANCE.spring;
  const y0 = ENTRANCE.floor + 0.01;
  const g = D.gap + b;
  const ra = D.half - b;
  const rw = D.discR + 0.02 + b;
  const s = side;
  const shape = new THREE.Shape();
  shape.moveTo(s * g, y0 + b);
  shape.lineTo(s * ra, y0 + b);
  shape.lineTo(s * ra, yc);
  for (let i = 1; i <= segs; i++) {
    const a = (i / segs) * (Math.PI / 2 - Math.asin(g / ra));
    shape.lineTo(s * Math.cos(a) * ra, yc + Math.sin(a) * ra);
  }
  // down the seam to the well, round the well, on down to the foot
  const wa = Math.asin(g / rw);
  shape.lineTo(s * g, D.discY + Math.cos(wa) * rw);
  for (let i = 1; i < segs; i++) {
    const a = wa + (i / segs) * (Math.PI - 2 * wa);
    shape.lineTo(s * Math.sin(a) * rw, D.discY + Math.cos(a) * rw);
  }
  shape.lineTo(s * g, D.discY - Math.cos(wa) * rw);
  shape.lineTo(s * g, y0 + b);
  const extruded = (sh: THREE.Shape, depth: number, bevel: boolean) => {
    const geo = new THREE.ExtrudeGeometry(sh, {
      depth: bevel ? depth - 2 * b : depth,
      bevelEnabled: bevel,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: lite ? 1 : 3,
      curveSegments: segs,
      UVGenerator: doorUVs,
    });
    geo.computeBoundingBox();
    geo.translate(0, 0, -(geo.boundingBox as THREE.Box3).max.z);
    return geo;
  };
  const leaf = extruded(shape, D.depth, true);
  // the well's floor, 0.3 m in: never seen but round the pushed disc's rim
  const floor = new THREE.Shape();
  floor.moveTo(0, D.discY - rw);
  floor.absarc(0, D.discY, rw, -Math.PI / 2, Math.PI / 2, s < 0);
  floor.lineTo(0, D.discY - rw);
  const well = extruded(floor, D.depth - 0.3, false);
  well.translate(0, 0, -0.3);
  // the disc's half: its rim rounded over, its face the picture's
  const rd = D.discR - b;
  const half = new THREE.Shape();
  const da = Math.asin(g / rd);
  half.moveTo(s * g, D.discY - Math.cos(da) * rd);
  for (let i = 1; i <= segs; i++) {
    const a = Math.PI - da - (i / segs) * (Math.PI - 2 * da);
    half.lineTo(s * Math.sin(a) * rd, D.discY + Math.cos(a) * rd);
  }
  half.lineTo(s * g, D.discY - Math.cos(da) * rd);
  const disc = extruded(half, 0.24, true);
  return { leaf, well, disc };
}

/**
 * How the doors' runes take light (it stands in for the standard emissive step; the tablets' language: the mask marks
 * the cut channels only, light is added in them and a few texels beside them). Where a point lies on the energy's
 * way says when it lights (seconds after the press): the disc's heart first (0.2 s), out along the rune channels,
 * up round the arched border and down both sides to the foot, and last through the disc's ring (to 1.5 s); runes
 * light one after another, a hot thin core passing through each, and what is lit keeps running with slow pulses.
 * At rest a faint breath, a little more in the disc (the press-me), the seam's leak hugging its edges, and a soft
 * key from the front so the carving reads (no light of its own: the hall has none to give it).
 */
const DOOR_PARS = /* glsl */ `
        uniform sampler2D uDoorGlow;
        uniform vec4 uDoorA; // rest breath, seconds since the press (-1 before), time, the disc under the pointer
        uniform vec4 uDoorB; // blaze (1 while it opens, less later), seam leak, the key's strength, the gap's light on the edges
        uniform vec4 uDoorC; // the disc pushed in (0 to 1), the gems' flash, the heart's pulse
        float doorArrive(float X, float Y, out float path){
          vec2 d = vec2(X, Y - DOOR_DISC_Y);
          float r = length(d);
          float ax = abs(X);
          // along the arched border: arc length from the crown down one side, and how far in from the edge
          float edge, sb;
          if (Y > DOOR_SPRING) {
            vec2 q = vec2(ax, Y - DOOR_SPRING);
            edge = DOOR_HALF - length(q);
            sb = DOOR_HALF * atan(q.x, q.y);
          } else {
            edge = DOOR_HALF - ax;
            sb = DOOR_HALF * 1.5708 + DOOR_SPRING - Y;
          }
          // the foot's strip of runes carries on from the foot of each side in toward the seam
          float foot = Y - DOOR_FLOOR;
          if (foot < 0.42 && ax < DOOR_HALF - 0.3) { edge = foot; sb = DOOR_HALF * 1.5708 + DOOR_SPRING - DOOR_FLOOR + (DOOR_HALF - ax); }
          float meet = DOOR_HALF * 1.5708 + DOOR_SPRING - DOOR_DISC_Y;
          float T;
          if (r < 0.56) { T = 0.2 + r * 0.3; path = r; }
          else if (r < DOOR_DISC_R) {
            // the ring, last: from the foot of the disc round both ways to its crown, rune by rune
            float a = abs(atan(d.x, -d.y)) / 3.14159;
            a = (floor(a * 12.0) + 0.5) / 12.0;
            T = 1.05 + 0.42 * a; path = 3.0 + a * 4.0;
          } else if (edge < 0.3) {
            float cell = (floor(sb / 0.17) + 0.5) * 0.17;
            T = 0.55 + abs(cell - meet) / 5.5; path = 6.0 + sb;
          } else {
            float cell = (floor((r - DOOR_DISC_R) / 0.15) + 0.5) * 0.15;
            T = 0.32 + cell / 2.2; path = 1.0 + r;
          }
          return T;
        }
        vec3 doorGlow(vec2 uv, vec3 albedo, vec3 nrm){
          float X = (uv.x * DOOR_PX_W - DOOR_PX_SEAM) / DOOR_PX_M;
          float Y = DOOR_FLOOR + (DOOR_PX_FOOT - (1.0 - uv.y) * DOOR_PX_H) / DOOR_PX_M;
          float t = uDoorA.z, ig = uDoorA.y;
          float path;
          float T = doorArrive(X, Y, path);
          float raw = texture2D(uDoorGlow, uv).r;
          vec2 dd = vec2(X, Y - DOOR_DISC_Y);
          float rr = length(dd);
          // the disc's own runes are drawn large: they keep their cut
          float outer = smoothstep(0.5, 0.62, rr);
          // the glyphs a little bolder than their cut (a blurred sample, raised), so a lit rune reads as its shape
          // and not as a dot where the picture is drawn smaller than it was painted
          #ifdef DOOR_LITE
          float bold = texture2D(uDoorGlow, uv, 1.0).r;
          float m = max(raw, bold * mix(1.0, 1.7, outer));
          float line = smoothstep(0.08, 0.42, m);
          float halo = line * 0.5;
          #else
          float bold = texture2D(uDoorGlow, uv, 1.3).r;
          float m = max(raw, bold * mix(1.0, 1.9, outer));
          float line = smoothstep(0.08, 0.42, m);
          float near = texture2D(uDoorGlow, uv, 2.6).r, far = texture2D(uDoorGlow, uv, 4.2).r;
          float halo = smoothstep(0.02, 0.7, 0.8 * near + 0.7 * far);
          #endif
          float wire = smoothstep(0.42, 0.85, max(raw, bold * mix(1.0, 1.25, outer)));
          float disc = 1.0 - smoothstep(DOOR_DISC_R - 0.06, DOOR_DISC_R, rr);
          // at rest: a low breath through the runes, the disc a little more (and more again under the pointer)
          float breath = uDoorA.x * (0.35 + 0.25 * sin(t * 0.9 - path * 1.7));
          breath += uDoorA.x * disc * (0.9 + 0.55 * sin(t * 1.6) + 1.6 * uDoorA.w);
          // lit: the front passes with a hot head, then the runes keep running
          float since = ig - T;
          float lit = smoothstep(0.0, 0.12, since) * step(0.0, ig);
          // squared by hand: pow() of a negative base is undefined in GLSL (NaN on some GPUs), and since is negative
          // until the front arrives
          float hx = (since - 0.05) / 0.07;
          float head = exp(-hx * hx) * step(0.0, ig);
          float run = 0.72 + 0.28 * sin(path * 9.0 - t * 5.0);
          float on = lit * uDoorB.x * run;
          vec3 gold = vec3(1.0, 0.68, 0.3);
          vec3 c = gold * ((line + 0.25 * halo) * (breath + 1.45 * on) + line * head * 1.4);
          c += vec3(1.0, 0.86, 0.62) * wire * (head * 2.0 + on * 0.45);
          // the lit runes light the carving round them
          c += albedo * gold * halo * (on * 1.4 + breath * 0.6);
          // the disc's heart (star and inner ring) lights first and all at once: a pulse that blooms, its gold inlay
          // and its stone with it, before the front leaves along the channels
          float heart = 1.0 - smoothstep(0.5, 0.62, rr);
          float inlay = smoothstep(0.02, 0.1, albedo.r - albedo.b);
          float hp = uDoorC.z;
          c += vec3(1.0, 0.84, 0.58) * heart * hp * (line * 4.0 + halo * 1.4 + inlay * 2.6 + 0.35) ;
          c += albedo * gold * heart * hp * 2.2 * (1.0 - smoothstep(0.0, 0.62, rr));
          // pushed in: a ring of light opens round the disc (the well's lip and the disc's rim), the gems flash
          float l1 = (rr - DOOR_DISC_R - 0.075) / 0.03, l2 = (rr - DOOR_DISC_R + 0.03) / 0.025;
          float lip = exp(-l1 * l1) + 0.8 * exp(-l2 * l2);
          c += vec3(1.0, 0.66, 0.3) * lip * uDoorC.x * (0.08 + albedo * 1.4);
          vec2 gl = dd - vec2(-DOOR_GEM_X, DOOR_GEM_Y), gr = dd - vec2(DOOR_GEM_X, DOOR_GEM_Y);
          c += vec3(0.45, 1.0, 0.55) * exp(-dot(gl, gl) / 0.0035) * uDoorC.y;
          c += vec3(1.0, 0.42, 0.72) * exp(-dot(gr, gr) / 0.0035) * uDoorC.y;
          // the seam's leak: a hairline of hall light just at the leaves' edges (the gap shows the light itself)
          float ax = abs(X);
          c += vec3(1.0, 0.66, 0.32) * uDoorB.y * (exp(-(ax - DOOR_EDGE) / 0.006) * 0.35 + exp(-ax / 0.12) * 0.03) * (1.0 - 0.25 * smoothstep(1.0, 5.5, Y));
          // parting: the light pouring through the gap catches the leaves' inner edges
          c += vec3(1.0, 0.76, 0.46) * uDoorB.w * (albedo * 3.0 + 0.04) * (exp(-(ax - DOOR_EDGE) / 0.05) + 0.25 * exp(-(ax - DOOR_EDGE) / 0.35));
          // a soft key from the front and above, so the carving reads in a porch with no light of its own
          vec3 key = normalize(vec3(-0.3, 0.55, 0.78));
          c += albedo * uDoorB.z * (0.3 + 0.7 * max(dot(nrm, key), 0.0)) * (0.8 + 0.2 * smoothstep(0.6, 6.0, Y));
          return c;
        }`;

/**
 * The doors' stone, their relief and their runes; one program for both leaves and both halves of the disc. Phones and
 * tablets: half-size pictures, no relief, no halo samples.
 */
function doorStone(t: DoorTextures, lite: boolean): { mat: THREE.MeshStandardMaterial; glow: DoorGlow } {
  const mat = new THREE.MeshStandardMaterial({
    map: t.map,
    normalMap: t.normal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    color: new THREE.Color(DOOR_TONE[0], DOOR_TONE[1], DOOR_TONE[2]),
    roughness: 0.72,
    metalness: 0.12,
  });
  const glow: DoorGlow = {
    uDoorGlow: { value: t.glow },
    uDoorA: { value: new THREE.Vector4(DOOR_REST, -1, 0, 0) },
    uDoorB: { value: new THREE.Vector4(1, DOOR_LEAK, DOOR_KEY, 0) },
    uDoorC: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  const f = (n: number) => n.toFixed(4);
  mat.defines = {
    ...mat.defines,
    DOOR_PX_W: f(DOOR_PX.w),
    DOOR_PX_H: f(DOOR_PX.h),
    DOOR_PX_SEAM: f(DOOR_PX.seam),
    DOOR_PX_FOOT: f(DOOR_PX.foot),
    DOOR_PX_M: f(DOOR_PX.perM),
    DOOR_FLOOR: f(ENTRANCE.floor),
    DOOR_SPRING: f(ENTRANCE.spring),
    DOOR_HALF: f(DOOR.half),
    DOOR_DISC_Y: f(DOOR.discY),
    DOOR_DISC_R: f(DOOR.discR),
    DOOR_EDGE: f(DOOR.gap + DOOR_BEVEL),
    DOOR_GEM_X: f(0.375),
    DOOR_GEM_Y: f(3.32 - DOOR.discY),
    ...(lite ? { DOOR_LITE: "" } : {}),
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, glow);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>${DOOR_PARS}`)
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n totalEmissiveRadiance += doorGlow(vMapUv, diffuseColor.rgb, normal);",
      );
  };
  mat.customProgramCacheKey = () => "door-runes";
  return { mat, glow };
}

interface DoorGlow {
  uDoorGlow: { value: THREE.Texture };
  uDoorA: { value: THREE.Vector4 };
  uDoorB: { value: THREE.Vector4 };
  uDoorC: { value: THREE.Vector4 };
}

/** The disc's face, for the gate's pointer, and where the pointer's ray meets it (reused every frame). */
const DISC_PLANE = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(DOOR.face + DOOR.proud));
const discHit = new THREE.Vector3();

/** The doors' rest breath, their seam's leak and the soft key on their stone. */
const DOOR_REST = 0.12;
const DOOR_LEAK = 1;
const DOOR_KEY = 0.3;
/** The doors' stone over their picture (linear; Run 20b: lighter, near door-D1-closed's level, the hall as dim). */
const DOOR_TONE: [number, number, number] = [0.98, 0.95, 0.9];

/** The doors' pictures and the porch's new stone (visual-runs/run20/build-doors.py). */
export interface DoorTextures {
  map: THREE.Texture;
  normal: THREE.Texture | null;
  glow: THREE.Texture;
  wall: THREE.Texture;
  floor: StoneSet;
}

/** Loaded beside the hall's pictures; null if any fails (the portal then stands open, as before Run 20). */
export async function loadDoorTextures(base: string, lite: boolean): Promise<DoorTextures | null> {
  const s = lite ? "-s" : "";
  try {
    const [map, normal, glow, wall, floor, orm, floorN] = await Promise.all([
      loadTex(`${base}/proto/door${s}.webp`),
      lite ? null : loadTex(`${base}/proto/door-n.webp`, false),
      loadTex(`${base}/proto/door-glow${s}.webp`, false).then((t) => {
        t.format = THREE.RedFormat;
        return t;
      }),
      loadTex(`${base}/proto/porch-wall${s}.webp`),
      loadTex(`${base}/proto/porch-floor${s}.webp`),
      loadTex(`${base}/proto/porch-floor-orm.webp`, false),
      lite ? null : loadTex(`${base}/proto/porch-floor-n.webp`, false),
    ]);
    for (const t of [map, glow, ...(normal ? [normal] : [])]) t.anisotropy = 8;
    return { map, normal, glow, wall, floor: { map: floor, orm, normal: floorN } };
  } catch (e) {
    console.warn("doors left out", e);
    return null;
  }
}

/**
 * The light that comes through the doors (Run 20b), worked into the porch stone's own shading rather than laid over it:
 * the hall's glow (the core, a far source of radius PL_SRC_R) seen through the gap between the leaves falls on what
 * stands before them as a wedge that widens with the gap and with distance, its edges as soft as the source is wide
 * seen from there; it lights the stone by its albedo and its facing (chamfers and joints that face the doors catch more
 * than the flat), with a faint sheen where the stone is polished. The open gap also glows on what is near it (the
 * reveal, the leaves' edges), and the lit runes on what stands before the doors. Shut, the same beam through the
 * seam's hairline is the leak along the floor. Each piece of stone also takes a graded share of fill light, so the
 * porch reads as in the doors' references without a light of its own. All by uniforms.
 */
const PORCH_LIGHT = /* glsl */ `
        varying vec3 vPorchW;
        uniform vec4 uPorchA; // the gap's half-width (m), the beam's strength, the open gap's glow, the runes' light
        uniform vec3 uPorchFill; // this stone's fill: colour times strength
        vec3 porchLight(vec3 albedo, vec3 nV, float rough){
          vec3 p = vPorchW;
          vec3 c = albedo * uPorchFill;
          if (p.z < PL_Z0) return c;
          float w = uPorchA.x;
          vec3 V = normalize(vViewPosition);
          vec3 warm = vec3(1.0, 0.76, 0.46);
          // the beam: where the ray from this point to the hall's glow crosses the doors' plane, against the gap; it
          // comes in low, so flat flags take a little and the edges and chamfers that face the doors take more
          float zs = max(p.z - PL_SRC_Z, PL_GAP_Z - PL_SRC_Z + 0.01);
          float dz = max(p.z - PL_GAP_Z, 0.0);
          float u0 = p.x * (PL_GAP_Z - PL_SRC_Z) / zs;
          float pen = PL_SRC_R * dz / zs + 0.015;
          float vis = clamp((min(w, u0 + pen) - max(-w, u0 - pen)) / (2.0 * pen), 0.0, 1.0);
          vec3 L = normalize((viewMatrix * vec4(normalize(vec3(-p.x, PL_SRC_Y - p.y, PL_SRC_Z - p.z)), 0.0)).xyz);
          float ndl = max(dot(nV, L), 0.0);
          float beam = uPorchA.y * vis * exp(-dz * PL_FALL) * (0.06 + 0.94 * smoothstep(PL_Z0, PL_Z0 + 1.8, p.z));
          vec3 H = normalize(L + V);
          float gloss = clamp(1.0 - rough, 0.0, 1.0);
          float sheen = pow(max(dot(nV, H), 0.0), 16.0 + 60.0 * gloss) * (0.004 + 0.06 * gloss) * ndl;
          c += warm * beam * (albedo * (0.1 + 2.6 * ndl) + sheen);
          // the open gap's glow on what is near it: from the nearest point of the opening
          vec3 d = vec3(clamp(p.x, -w, w), clamp(p.y, PL_FLOOR + 0.1, 5.6), PL_GAP_Z - 0.25) - p;
          float ndg = max(dot(nV, normalize((viewMatrix * vec4(d, 0.0)).xyz)), 0.0);
          c += warm * albedo * uPorchA.z * min(w, 1.2) * (0.1 + 1.6 * ndg) / (1.0 + dot(d, d) * 0.6);
          // the lit runes' light on what stands before the doors
          if (p.z > PL_FACE + 0.02) {
            vec3 r = vec3(clamp(p.x, -2.2, 2.2), clamp(p.y, PL_FLOOR + 0.15, 6.0), PL_FACE) - p;
            float ndr = max(dot(nV, normalize((viewMatrix * vec4(r, 0.0)).xyz)), 0.0);
            c += vec3(1.0, 0.66, 0.32) * albedo * uPorchA.w * (0.1 + ndr) / (1.0 + dot(r, r) * 0.9);
          }
          return c;
        }`;

/**
 * The porch stone's picture calmed toward its own local average (its bright veins read as noise once the stone is lit
 * like the references'), and the porch's own grade (the finished colour, before the post's cool shadow grade).
 */
const PORCH_FLATTEN = /* glsl */ `
        #ifdef USE_MAP
        diffuseColor.rgb = mix(diffuse * texture2D(map, vMapUv, 5.0).rgb, diffuseColor.rgb, PL_CONTRAST);
        #endif`;

/** The porch light's state, shared by every piece of porch stone (see PORCH_LIGHT). */
interface PorchLight {
  uPorchA: { value: THREE.Vector4 };
}

/**
 * Puts the porch light into a standard material (one program per set of maps: the floor's, the dressed stone's).
 * `fill` is this stone's own share of fill light (linear, times its albedo).
 */
function porchLit(
  mat: THREE.MeshStandardMaterial,
  light: PorchLight,
  fill: THREE.Color,
  key: string,
  look: { contrast: number; grade: [number, number, number] },
): void {
  const f = (n: number) => n.toFixed(4);
  mat.defines = {
    ...mat.defines,
    PL_Z0: f(ENTRANCE.zIn + 0.05 + ENTRANCE.steps * ENTRANCE.tread - 0.05),
    PL_GAP_Z: f(DOOR.face),
    PL_FACE: f(DOOR.face),
    PL_FLOOR: f(ENTRANCE.floor),
    PL_SRC_R: f(1.3),
    PL_SRC_Y: f(3.6),
    PL_SRC_Z: f(8),
    PL_FALL: f(0.075),
    PL_CONTRAST: f(look.contrast),
    PL_GRADE: `vec3(${look.grade.map(f).join(", ")})`,
  };
  const uniforms = { ...light, uPorchFill: { value: fill } };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n varying vec3 vPorchW;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\n vPorchW = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>${PORCH_LIGHT}`)
      .replace("#include <map_fragment>", `#include <map_fragment>${PORCH_FLATTEN}`)
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n totalEmissiveRadiance += porchLight(diffuseColor.rgb, normal, roughnessFactor);",
      )
      .replace("#include <opaque_fragment>", "outgoingLight *= PL_GRADE;\n#include <opaque_fragment>");
  };
  mat.customProgramCacheKey = () => key;
}

/**
 * The hall's light in the doorway (Run 20b; door-D3-opening): a warm veil filling the opening, seen only where the
 * leaves have parted (it stands behind them, its outline the opening's own, so the leaves and the arch cut it):
 * brightest low (the floor's glow) and round the core's place, softer to the sides, faint vertical shafts, fading
 * toward the opening's edges so no line shows at the soffit. x -2.4 to 2.4, y from the floor up 6.4 m.
 */
function hazeTexture(): THREE.CanvasTexture {
  const W = 128,
    H = 170;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const img = g.createImageData(W, H);
  const E = ENTRANCE;
  const top = E.floor + 6.4;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const x = ((i + 0.5) / W) * 2 * E.half - E.half;
      const y = top - ((j + 0.5) / H) * 6.4;
      const h = y - E.floor;
      const side = 0.35 + 0.65 * Math.exp(-(x * x) / (2 * 1.1 * 1.1));
      const low = 0.45 + 0.75 * Math.exp(-h / 0.8);
      // shafts fanning out from the core's place, each its own width and strength
      const cy = y - 3.45;
      const rc = Math.hypot(x, cy);
      const a = Math.atan2(x, cy);
      const rays = 0.72 + 0.28 * Math.sin(a * 7.0 + Math.sin(a * 3.0) * 1.7) * Math.sin(a * 4.3 + 1.1);
      const shafts = 1 + (rays - 0.72) * Math.min(1, rc / 0.8);
      // round the core's place a glow, thinner over the core itself so the core stays the brightest thing
      const core = 0.35 * Math.exp(-(((rc - 0.95) / 0.6) ** 2)) - 0.2 * Math.exp(-((rc / 0.6) ** 2));
      const edge = y < E.spring ? E.half - Math.abs(x) : E.half - Math.hypot(x, y - E.spring);
      const fade = 0.15 + 0.85 * Math.min(1, Math.max(0, (edge - 0.04) / 0.3));
      const v = Math.max(0, Math.min(1, (side * low * shafts * 0.85 + core) * fade * 0.8));
      const k = (j * W + i) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = Math.round(255 * v ** (1 / 2.2));
      img.data[k + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Where the entrance's two pillars stand: on their plinths, their knotwork panel toward the gate. */
function porchColumns(): THREE.Matrix4[] {
  const E = ENTRANCE;
  const place = new THREE.Object3D();
  return [-1, 1].map((sx) => {
    place.position.set(sx * E.pillarX, E.floor + PLINTH_TOP * E.pillarS, E.pillarZ);
    place.rotation.y = Math.PI / 2;
    place.scale.setScalar(E.pillarS);
    place.updateMatrix();
    return place.matrix.clone();
  });
}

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

/**
 * The columns' carved stone (the E2 sheet). Its gold lines and runes are metal where the sheet's gold mask says so,
 * so they catch the light as the rope mouldings do, and they glow by `emissiveIntensity`.
 */
function columnStone(tex: Textures): THREE.MeshStandardMaterial {
  kitFor(tex);
  const mat = new THREE.MeshStandardMaterial({
    map: tex.room.col,
    color: 0xa8a4a0,
    normalMap: tex.room.colNormal,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughness: 0.66,
    metalness: 0.12,
    emissive: 0xffffff,
    emissiveMap: tex.room.colGlow,
    emissiveIntensity: 0,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\n float colGold = smoothstep(0.01, 0.09, texture2D(emissiveMap, vEmissiveMapUv).r);\n roughnessFactor = mix(roughnessFactor, 0.46, colGold);",
      )
      .replace(
        "#include <metalnessmap_fragment>",
        "#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, 1.0, colGold);",
      );
  };
  mat.customProgramCacheKey = () => "column-stone";
  return mat;
}

/** The columns' gold mouldings: the chamber's aged gold wound as a rope, with real relief. Its strands glow, its grooves stay dark. */
function ropeGold(tex: Textures): THREE.MeshStandardMaterial {
  kitFor(tex);
  const mat = agedGold();
  mat.color.set(0x9c7e47);
  mat.map = tex.room.rope;
  mat.emissiveMap = tex.room.rope;
  mat.normalMap = tex.room.ropeNormal;
  mat.normalScale.set(1.6, 1.6);
  return mat;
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
  /** the mask levels between which the burning wire begins, and how many texels it is thinned by on every side */
  uTabWire: { value: THREE.Vector3 };
  /** How much of the hall's fog lies over it, 0 to 1 (less while its gem is under the pointer). */
  uTabFog: { value: number };
}

/**
 * The hall's fog as the tablets take it: they leave the scene's fog out and fade by their own share of the same
 * FogExp2 (colour, density), so a hovered tablet can come out of the fog with no program built after start-up.
 * World copies the scene's fog in (Room.matchFog).
 */
const TABLET_FOG = {
  uTabFogCol: { value: new THREE.Color(0x07060c) },
  uTabFogDensity: { value: 0.02 },
};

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
    // its own fog, below
    fog: false,
  });
  const glow: TabletGlow = {
    uTabGlow: { value: t.glow },
    uTabCol: { value: new THREE.Color(...TABLET_COL[gem]) },
    uTabA: { value: new THREE.Vector4(0, 0, 0, 0) },
    uTabB: { value: new THREE.Vector4(0, 0, 0, gem * 1.9) },
    uTabCut: { value: new THREE.Vector2(...TABLET_CUT) },
    uTabWire: { value: new THREE.Vector3(...TABLET_WIRE, TABLET_THIN[gem]) },
    uTabFog: { value: TABLET_FOG_REST },
  };
  mat.defines = {
    ...mat.defines,
    TAB_SPILL: lite ? "0.3" : "0.4",
    TAB_SPILL_FLARE: lite ? "0.5" : "0.9",
    TAB_SPILL_REST: lite ? "0.2" : "0.35",
    TAB_CEIL: "1.1",
    ...(lite ? { TABLET_LITE: "" } : {}),
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, glow, TABLET_FOG);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>${TABLET_PARS}
        uniform vec3 uTabFogCol; uniform float uTabFogDensity, uTabFog;`,
      )
      // the scene's FogExp2 over the finished colour, by the tablet's own share (vViewPosition.z: the depth fog uses)
      .replace(
        "#include <fog_fragment>",
        `float tabFogD = uTabFogDensity * vViewPosition.z;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uTabFogCol, (1.0 - exp(-tabFogD * tabFogD)) * uTabFog);`,
      )
      // the stone's own colour is not touched: the dormant channels are dark inlay in the picture itself
      .replace("#include <map_fragment>", "#include <map_fragment>\n tabMask = tabletMask(vMapUv);")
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
  /** Each gem's carved tablet (by gem, 0 to 4), for the rack focus; empty in a chamber without tablets. */
  readonly slabs: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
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
    /** Where each bay stands round the wall (radians); twelve even bays if left out. */
    bays?: readonly number[];
    /** The hall's: each pillar on a plinth, the wall on a base course (see seatGeometry). */
    seat?: boolean;
    /** The hall's: the portal and vestibule on the +z side (see ENTRANCE); its pillars are this chamber's columns. */
    entrance?: boolean;
  }): void {
    const g = this.group;
    const { kit, tex } = this;
    const k = kit.geo;
    const { stone, stoneDark, archR, archY, span } = kit;
    const bays = opts.bays ?? EVEN_BAYS;
    const trim = agedGold();
    trim.userData.strength = 0.06;
    this.gold.push(trim);

    // wall drum, and behind each bay a deeper niche so the arches have real depth
    const wall = new THREE.Mesh(k.wall, kit.wall);
    wall.position.y = WALL_H / 2;
    g.add(wall);

    // the twelve columns: one shape of stone and one of gold rope, each drawn once for all of them
    this.pillarMat = columnStone(tex);
    const rope = ropeGold(tex);
    rope.userData.strength = ROPE_GLOW;
    this.gold.push(rope);
    // the entrance's pillars are two more of the same columns, smaller, drawn with the rest
    const porch = opts.entrance ? porchColumns() : [];
    const columns = new THREE.InstancedMesh(k.column, this.pillarMat, BAYS + porch.length);
    const ropes = new THREE.InstancedMesh(k.columnGold, rope, BAYS + porch.length);
    porch.forEach((m, j) => {
      columns.setMatrixAt(BAYS + j, m);
      ropes.setMatrixAt(BAYS + j, m);
    });
    const place = new THREE.Object3D();
    g.add(columns, ropes);
    if (opts.seat) {
      // the plinths and the base course: one shape, drawn by the floor's program
      const seat = new THREE.Mesh(
        seatGeometry(bays, span, opts.entrance),
        templeStone(tex.room.temple.base, SEAT_LEVEL, 0.1),
      );
      seat.name = "seat";
      g.add(seat);
    }
    const lift = opts.seat ? PLINTH_TOP : 0;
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
      // turned so its own +x points out to the wall: the knotwork panel faces the middle, the picture's join the wall
      place.position.set(px, lift, pz);
      place.rotation.y = -a;
      place.updateMatrix();
      columns.setMatrixAt(i, place.matrix);
      ropes.setMatrixAt(i, place.matrix);

      // the bay behind the gap to the next pillar
      const ba = bays[i];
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
        // the pier stands where this bay's wall meets its neighbour's, and is as wide as the stone between the two
        // arches allows (1.5 between even bays)
        const to = bays[(i + sx + BAYS) % BAYS] - ba;
        const pitch = Math.abs(Math.atan2(Math.sin(to), Math.cos(to)));
        const edge = (span / 2 + 1.4) * (Math.tan(pitch / 2) / Math.tan(Math.PI / BAYS));
        const pr = new THREE.Mesh(k.pier, stoneDark);
        pr.scale.x = (edge - span / 2) / 1.4;
        pr.position.set(sx * edge, WALL_H / 2, 0.2);
        bay.add(pr);
      }
      const gem = opts.tablet?.(i) ?? -1;
      if (gem >= 0) {
        // set against the back of the arch stone, so the arch's own depth is the niche it stands in
        const { mat, glow } = carvedTablet(tex.room.tablets[gem], gem, tex.room.lite);
        this.tablets.push({ mat, glow, gem, weight: TABLET_WEIGHT[gem] });
        const slab = new THREE.Mesh(k.tablet, mat);
        // its box is read for the rack focus (never otherwise made: the slab is always drawn)
        if (!k.tablet.boundingBox) k.tablet.computeBoundingBox();
        this.slabs[gem] = slab;
        slab.position.set(0, archY + archR + 0.08 - ((span + 0.1) * 1.5) / 2, -0.57);
        // always drawn, so its pictures and program are ready before the gate whatever the first view shows
        slab.frustumCulled = false;
        bay.add(slab);
      } else if (opts.emblem(i) && !(opts.entrance && i === ENTRANCE.bay)) {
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
    this.pillarMat.emissiveIntensity = lit * (0.6 + 0.6 * lit) * COL_GLOW;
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
  /** Per tablet, 0 to 1.3: how far its gem's burn has run from the rune band toward the motif's heart. */
  private readonly tabletSurge = [0, 0, 0, 0, 0];
  /**
   * Per tablet, 0 to 1, eased: how far it has come into focus for its gem under the pointer (about 0.3 s in, 0.45 s
   * out, with its burn). The depth of field (World.aimFinish) and the tablet's own fog follow it.
   */
  readonly tabletFocus = [0, 0, 0, 0, 0];
  /** Seconds since the core broke (the tablets' flare runs on its own clock, longer than `flash`). */
  private flareT = Number.POSITIVE_INFINITY;
  private flashSeen = 0;
  /** The entrance's own copies of the wall, slab and stone pictures (each at its own scale), for prewarm. */
  private readonly porchPictures: THREE.Texture[] = [];
  /** The enchanted doors (see DOOR), or null when their pictures did not load (the portal stands open). */
  private doors: {
    leaves: THREE.Group[];
    discs: THREE.Mesh[];
    glow: DoorGlow;
    seam: THREE.MeshBasicMaterial;
    haze: THREE.MeshBasicMaterial;
    dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  } | null = null;
  /** The light through the doors on the porch's stone (see PORCH_LIGHT). */
  private readonly porchLight: PorchLight = {
    uPorchA: { value: new THREE.Vector4(DOOR.gap, PORCH_LEAK, 0, 0) },
  };
  /** Seconds since the doors were told to open (Room.openDoors), or -1 while they are shut. */
  private doorT = -1;
  /** The disc under the pointer at the gate: it breathes brighter. */
  doorHover = false;
  private doorHoverK = 0;

  constructor(tex: Textures, density = 1, doors: DoorTextures | null = null) {
    super(tex);
    this.buildAir(tex, density);
    this.addStone({
      ribs: true,
      emblem: () => true,
      tablet: (bay) => TABLET_IN_BAY[bay] ?? -1,
      bays: HALL_BAYS,
      seat: true,
      entrance: true,
    });
    this.addFloorRunes(PIT.channelDepth);
    this.buildEntrance(tex, doors);
  }

  /** Whether a ray (the gate's pointer) meets the doors' disc, seam and all (false without doors). */
  discUnder(ray: THREE.Ray): boolean {
    if (!this.doors) return false;
    const at = ray.intersectPlane(DISC_PLANE, discHit);
    return !!at && Math.hypot(at.x, at.y - DOOR.discY) < DOOR.discR;
  }

  /**
   * The entry's first act (World.enter, at the press; its timing is fixed there): the disc goes in (to 0.35 s), the
   * runes light from it (0.2 to 1.5 s), the leaves slide apart into the wall (1.0 to 2.3 s, eased) and stay open.
   */
  openDoors(): void {
    if (this.doorT < 0) this.doorT = 0;
  }

  /**
   * The portal and the vestibule (see ENTRANCE). Its stone is drawn by programs the hall already has: the wall's
   * ashlar and the arches' stone at their own scale, the wings' flagstones, the vault's dark stone, the trim's gold;
   * its plinths and steps are part of the hall's seat and its pillars two more of the hall's columns. Behind the
   * camera once inside, so it is culled from then on.
   */
  private buildEntrance(tex: Textures, doorTex: DoorTextures | null) {
    const lite = tex.room.lite;
    const geo = entranceGeometry(lite);
    const g = new THREE.Group();
    g.name = "entrance";
    const scaled = (t: THREE.Texture, size: number) => {
      const c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(1 / size, 1 / size);
      this.porchPictures.push(c);
      return c;
    };
    // the porch's own ashlar with its moulded rune course (the hall's wall picture without the doors), smaller, its
    // course of runes at about the height of a door's lintel
    const ashlarMap = scaled(doorTex?.wall ?? tex.room.wall, PORCH_ASHLAR);
    ashlarMap.offset.set(0.13, 0.502 - (ENTRANCE.floor + PORCH_RUNES) / PORCH_ASHLAR);
    const ashlar = new THREE.MeshStandardMaterial({
      map: ashlarMap,
      color: doorTex ? PORCH_WALL : PORCH_WALL_OLD,
      roughness: 0.9,
    });
    // the reveal in shade: the hall's rim light rakes one side of it only
    const reveal = new THREE.MeshStandardMaterial({
      map: ashlarMap,
      color: doorTex ? DOORS_REVEAL : PORCH_REVEAL,
      roughness: 0.9,
    });
    // the arches' stone, for the rings, imposts and rib
    const dressedMap = scaled(tex.slate, 3.2);
    const dressed = new THREE.MeshStandardMaterial({
      map: dressedMap,
      color: doorTex ? DOORS_DRESSED : PORCH_DRESSED,
      roughness: 0.8,
    });
    // the rings step back toward the hall, and the inner ones take more of its warm light
    const rings = geo.rings.map((ring, k) => {
      const m = dressed.clone();
      m.color
        .set(doorTex ? DOORS_DRESSED : PORCH_DRESSED)
        .lerp(
          new THREE.Color(doorTex ? DOORS_RING_LIT : PORCH_RING_LIT),
          1 - k / Math.max(1, geo.rings.length - 1),
        );
      return new THREE.Mesh(ring, m);
    });
    // with the doors, the dressed stone and the floor take the light that comes through them (one program each)
    if (doorTex)
      for (const m of [reveal, dressed, ...rings.map((r) => r.material)])
        porchLit(m, this.porchLight, DOORS_STONE_FILL, "porch-stone", DOORS_STONE_LOOK);
    // the trim's aged gold, its colour fixed (no hover tint), a trace of its own warmth
    const gold = agedGold();
    gold.emissiveIntensity = 0.05;
    // the floor: the hall's flagstones (flags-A) laid over it with their shade toward the walls baked in, drawn by
    // the temple floor's program; rough, and the room's reflection kept low, so it never reads milky. Without the
    // doors' pictures, the flagstones every floor has, as before
    let floor: THREE.MeshStandardMaterial;
    if (doorTex) {
      floor = templeStone(doorTex.floor, PORCH_FLAGS_LEVEL, 0);
      const [r, gr, b] = DOORS_FLOOR_TINT;
      floor.color.setRGB(PORCH_FLAGS_LEVEL * r, PORCH_FLAGS_LEVEL * gr, PORCH_FLAGS_LEVEL * b);
      porchLit(floor, this.porchLight, DOORS_FLOOR_FILL, "porch-floor", DOORS_FLOOR_LOOK);
      this.porchPictures.push(doorTex.floor.map, doorTex.floor.orm);
      if (doorTex.floor.normal) this.porchPictures.push(doorTex.floor.normal);
    } else {
      floor = new THREE.MeshStandardMaterial({
        map: scaled(tex.room.floor, 1),
        normalMap: scaled(tex.room.floorRelief, 1),
        emissiveMap: tex.room.blank,
        emissive: 0x000000,
        roughness: 0.9,
        metalness: 0.05,
      });
      floor.color.setRGB(PORCH_FLOOR * 1.08, PORCH_FLOOR, PORCH_FLOOR * 0.9);
    }
    g.add(
      new THREE.Mesh(geo.reveal, reveal),
      new THREE.Mesh(geo.ashlar, ashlar),
      new THREE.Mesh(geo.dressed, dressed),
      ...rings,
      new THREE.Mesh(geo.gold, gold),
      new THREE.Mesh(geo.vault, this.kit.dome),
      new THREE.Mesh(porchFloorGeometry(!!doorTex), floor),
    );
    if (doorTex) this.buildDoors(g, doorTex, dressed, lite);
    this.group.add(g);
  }

  /** The doors, their disc, the light at their seam and foot, and the dust in the porch (see DOOR). */
  private buildDoors(g: THREE.Group, t: DoorTextures, edge: THREE.MeshStandardMaterial, lite: boolean): void {
    const D = DOOR;
    const { mat, glow } = doorStone(t, lite);
    this.porchPictures.push(t.map, t.glow, ...(t.normal ? [t.normal] : []));
    const leaves: THREE.Group[] = [];
    const discs: THREE.Mesh[] = [];
    for (const side of [-1, 1] as const) {
      const geo = doorGeometry(side, lite);
      const leaf = new THREE.Group();
      leaf.name = side < 0 ? "door-left" : "door-right";
      leaf.position.z = D.face;
      leaf.add(new THREE.Mesh(geo.leaf, [mat, edge]), new THREE.Mesh(geo.well, edge));
      const disc = new THREE.Mesh(geo.disc, [mat, edge]);
      disc.position.z = D.proud;
      leaf.add(disc);
      leaves.push(leaf);
      discs.push(disc);
      g.add(leaf);
    }
    // the hall's light in the doorway, behind the leaves' faces (inside the disc's well where that is), so only the
    // gap between them shows it: shut, a hairline at the seam; parting, the veil that fills the gap (see hazeTexture)
    const E = ENTRANCE;
    const back = D.face - D.depth + 0.02;
    // (the seam's line samples one bright texel of the veil's picture, so both are drawn by one program)
    const hazeMap = hazeTexture();
    this.porchPictures.push(hazeMap);
    const seamMat = new THREE.MeshBasicMaterial({
      map: hazeMap,
      color: new THREE.Color(1.5, 0.88, 0.36).multiplyScalar(1 / SEAM_TEXEL),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const seamGeo = new THREE.PlaneGeometry(0.03, E.spring + D.half - E.floor - 0.05);
    const suv = seamGeo.getAttribute("uv");
    for (let i = 0; i < suv.count; i++) suv.setXY(i, 0.5, SEAM_V);
    const seam = new THREE.Mesh(seamGeo, seamMat);
    seam.position.set(0, (E.floor + E.spring + D.half - 0.05) / 2, back + 0.01);
    const opening = new THREE.Shape();
    archOutline(opening, E.half, E.floor, E.spring, lite ? 24 : 48);
    const hazeGeo = new THREE.ShapeGeometry(opening, 1);
    const huv = hazeGeo.getAttribute("uv");
    const hp = hazeGeo.getAttribute("position");
    for (let i = 0; i < huv.count; i++)
      huv.setXY(i, (hp.getX(i) + E.half) / (2 * E.half), (hp.getY(i) - E.floor) / 6.4);
    const hazeMat = new THREE.MeshBasicMaterial({
      map: hazeMap,
      color: new THREE.Color(1.7, 1.02, 0.4),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haze = new THREE.Mesh(hazeGeo, hazeMat);
    haze.position.z = back;
    g.add(seam, haze);
    // dust in the beam: the hall's own sparkles (one program), few and gold; shown only once the doors part
    const n = lite ? 10 : 18;
    const pos = new Float32Array(n * 3),
      data = new Float32Array(n * 3);
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < n; i++) {
      pos.set([(rnd() - 0.5) * 1.6, 0.8 + rnd() * 4.4, D.face + 0.4 + rnd() * 2.6], i * 3);
      data.set([rnd(), 0.6 + rnd() ** 2 * 1.1, 5], i * 3);
    }
    const dgeo = new THREE.BufferGeometry();
    dgeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    dgeo.setAttribute("aData", new THREE.BufferAttribute(data, 3));
    const dust = new THREE.Points(dgeo, this.motes.material.clone());
    dust.frustumCulled = false;
    // its own point scale (the hall motes' hook would set theirs, leaving this clone's at its first value)
    const buf = new THREE.Vector2();
    dust.onBeforeRender = (renderer) => {
      const target = renderer.getRenderTarget();
      dust.material.uniforms.uHalfH.value =
        (target ? target.height : renderer.getDrawingBufferSize(buf).y) / 2;
    };
    dust.visible = false;
    g.add(dust);
    this.doors = { leaves, discs, glow, seam: seamMat, haze: hazeMat, dust };
  }

  /** The doors' state at the time since the press (see openDoors); all by uniforms, places and opacities. */
  private stirDoors(dt: number, t: number): void {
    const d = this.doors;
    if (!d) return;
    if (this.doorT >= 0) this.doorT += dt;
    const s = this.doorT;
    this.doorHoverK += ((this.doorHover && s < 0 ? 1 : 0) - this.doorHoverK) * Math.min(1, dt * 6);
    const push = s < 0 ? 0 : smooth(Math.min(1, s / 0.35));
    const open = s < 1 ? 0 : ease.inOut(Math.min(1, (s - 1) / 1.3));
    for (const disc of d.discs) disc.position.z = DOOR.proud - DOOR.push * push;
    d.leaves[0].position.x = -DOOR.slide * open;
    d.leaves[1].position.x = DOOR.slide * open;
    // blazing while it opens, then calmer, still running
    const blaze = s < 2.6 ? 1 : 0.45 + 0.55 * Math.exp(-(s - 2.6) * 1.4);
    // the gap's light: up as the leaves part, gone as the camera reaches the doorway (by 2.15 s; World.enter's dolly)
    const rise = smooth(Math.min(1, open * 6));
    const pour = rise * (1 - smooth(Math.min(1, Math.max(0, (s - 1.9) / 0.35))));
    // the veil in the gap thins as the camera nears the doorway (World.enter's dolly), so the hall shows through
    const veil = rise * (1 - smooth(Math.min(1, Math.max(0, (s - 1.45) / 0.45))));
    // and the beam on the floor eases as the camera comes into it (it would light the floor at its feet flat)
    const beam = rise * (1 - smooth(Math.min(1, Math.max(0, (s - 1.6) / 0.45))));
    const gap = DOOR.gap + DOOR.slide * open;
    d.glow.uDoorA.value.set(DOOR_REST * (s < 0 ? 1 : Math.max(0, 1 - s / 0.4)), s, t, this.doorHoverK);
    d.glow.uDoorB.value.set(blaze, DOOR_LEAK * (1 - smooth(Math.min(1, open * 8))), DOOR_KEY, 1.4 * pour);
    // the disc's cues: in (held while lit), the gems' flash at the click, the heart's pulse as the front starts (0.2 s)
    const flash = s < 0 ? 0 : Math.exp(-(((s - 0.12) / 0.12) ** 2)) * 2.5 + 0.12 * push * blaze;
    const heart =
      s < 0 ? 0 : Math.exp(-(((s - 0.3) / 0.14) ** 2)) * 0.8 + 0.08 * smooth(Math.min(1, s / 0.3)) * blaze;
    d.glow.uDoorC.value.set(push * (0.7 + 0.3 * blaze), flash, heart, 0);
    // the seam's hairline at rest (brighter as the runes light), giving way to the veil in the gap as it opens
    const ignite = s < 0 ? 0 : smooth(Math.min(1, s / 1.4));
    d.seam.opacity = (0.55 + 0.45 * ignite) * (1 - smooth(Math.min(1, open * 40)));
    d.haze.opacity = 0.6 * veil;
    // the porch's stone: the beam through the gap (the leak while shut), the gap's glow, the runes' light
    const runes = s < 0 ? 0 : smooth(Math.min(1, Math.max(0, (s - 0.2) / 1.0))) * blaze;
    this.porchLight.uPorchA.value.set(
      gap,
      PORCH_LEAK * (0.7 + 0.3 * ignite) * (1 - smooth(Math.min(1, open * 10))) + PORCH_BEAM * beam,
      PORCH_GLOW * pour,
      PORCH_RUNES_LIGHT * (0.1 + 0.9 * runes) + 0.02 * Math.sin(t * 0.9),
    );
    d.dust.visible = open > 0.12;
    d.dust.material.uniforms.uTime.value = t;
    d.dust.material.uniforms.uLit.value = pour;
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

  /** The tablets fade by the scene's own fog (they leave it out to set their share themselves). */
  matchFog(fog: THREE.FogExp2): void {
    TABLET_FOG.uTabFogCol.value.copy(fog.color);
    TABLET_FOG.uTabFogDensity.value = fog.density;
  }

  /** The pictures of the wall, floor and tablets go to the card now, so none is first sent during the entry. */
  prewarm(renderer: THREE.WebGLRenderer): void {
    const { wall, floor, floorRelief, tablets, col, colGlow, colNormal, rope, ropeNormal, temple } =
      this.tex.room;
    for (const t of [
      wall,
      floor,
      floorRelief,
      temple.base.map,
      temple.base.orm,
      ...(temple.base.normal ? [temple.base.normal] : []),
      col,
      colGlow,
      colNormal,
      rope,
      ropeNormal,
      ...tablets.flatMap((s) => [s.map, s.glow, s.normal]),
      ...this.porchPictures,
    ])
      renderer.initTexture(t);
  }

  /**
   * The tablets' carved gold, in the floor circle's language. At rest a low gold breath with the mark's energy: runes
   * light one after another along the foot, slow pulses climb the border, the medallion breathes. The tablet of the
   * gem under the pointer burns in that gem's colour: the burn runs from the rune band up the central channel, round
   * the ring, over the arch and into the motif and stays, and drains back the same way when the pointer leaves; the
   * others step back.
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
      this.tabletFocus[tab.gem] = on;
      tab.glow.uTabFog.value = TABLET_FOG_REST + (TABLET_FOG_HOVER - TABLET_FOG_REST) * on;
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
    this.stirDoors(dt, t);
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
/**
 * How much of the hall's fog lies over a tablet at rest and while its gem is under the pointer (the scene's own fog
 * is 1): at rest a little clearer than the stone round it, still far away; hovered it comes out of the fog.
 */
const TABLET_FOG_REST = 1;
const TABLET_FOG_HOVER = 0.3;
const smooth = (x: number) => x * x * (3 - 2 * x);
const DUST = new THREE.Color(0.5, 0.42, 0.36);
