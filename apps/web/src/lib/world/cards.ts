import * as THREE from "three";
import { mulberry32, runesFor, strokeRune } from "./fx";

export interface ProtoCard {
  n: string;
  mc: string;
  t: string;
  ci: string;
  e: number | null;
  r: number;
  x: string;
  img: string;
}
export interface ProtoData {
  cards: ProtoCard[];
  commanders: ProtoCard[];
}

export const CARD_W = 1;
export const CARD_H = 1.396;
const CARD_R = 0.045;
/** Thicker than card stock to scale (0.005), so the edge can be seen. */
export const CARD_T = 0.022;
export const small = (img: string) => img.replace("/normal/", "/small/");
export const large = (img: string) => img.replace("/normal/", "/large/");

const SHAPE = /* glsl */ `
  // paper burning: deep orange for most of the burnt band, hot only on its very lip
  vec3 emberColour(float k){ return mix(vec3(1.25, 0.2, 0.006), vec3(3.4, 1.25, 0.16), k * k * k); }
  float cardSdf(vec2 uv, float r){
    vec2 p = (uv - 0.5) * vec2(1.0, 1.396);
    vec2 q = abs(p) - (vec2(0.5, 0.698) - r);
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y); }
  float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a*noise(p); p *= 2.03; a *= 0.5; } return v; }
`;

/** The matrices three's ACES tone mapping uses (row by row), inverted so that a card can undo it. */
const ACES_IN = new THREE.Matrix3()
  .set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777)
  .invert();
const ACES_OUT = new THREE.Matrix3()
  .set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602)
  .invert();

/** Values every card shader shares; the world sets them. */
export const cardShared = {
  uExposure: { value: 1.05 },
  /** 1 while the glow is gathered: a card gives none off itself, so its text never washes out. */
  uGlowPass: { value: 0 },
  uAcesIn: { value: ACES_IN },
  uAcesOut: { value: ACES_OUT },
};

/** The finished frame is tone mapped (OutputPass): the reverse of it, so a picture keeps its own colours. Needs uExposure, uAcesIn and uAcesOut. */
const UNTONE = /* glsl */ `
  vec3 untone(vec3 y){
    vec3 z = clamp(uAcesOut * min(y, vec3(0.97)), 0.0, 0.999);
    vec3 a = 0.983729 * z - 1.0, b = 0.432951 * z - 0.0245786, c = 0.238081 * z + 0.000090537;
    vec3 v = (-b - sqrt(b * b - 4.0 * a * c)) / (2.0 * a);
    return max(uAcesIn * v, 0.0) * 0.6 / uExposure;
  }
`;

/** How a card takes the light. Everything is worked out in the colours the screen shows, then un-tone-mapped. */
const SURFACE = /* glsl */ `
  uniform float uExposure, uGlowPass; uniform mat3 uAcesIn, uAcesOut; uniform sampler2D uBack;
  varying vec3 vPos, vNormal; varying float vFace;
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  ${UNTONE}
  vec3 spectrum(float h){ return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.67, 0.33))); }
  /** art: the picture on this face. uv: 0 to 1 across the card (on the edge: round it, and across it). */
  vec3 surface(vec3 art, vec2 uv, float foil){
    vec3 N = normalize(vNormal);
    vec3 R = reflect(normalize(vPos), N);
    // where on the sweep this point catches the light: the uv terms stand for the slight bow of a real card, which keeps
    // a highlight to a band across it, and the reflection moves that band as the card tilts
    float s = 1.7 * R.x + 0.8 * R.y;
    if (vFace < 1.5) s += (uv.x - 0.5) * 1.05 + (uv.y - 0.5) * 0.45;
    // two soft strip lights off to the sides
    float a = (s - 0.9) / 0.19, b = (s + 0.62) / 0.24;
    float sheen = exp(-a * a) + 0.65 * exp(-b * b);
    if (vFace > 1.5) {
      // the cut edge: two layers of paper round a dark core, lit from above
      float core = 1.0 - smoothstep(0.1, 0.24, abs(uv.y - 0.5));
      vec3 stock = mix(vec3(0.34, 0.3, 0.24), vec3(0.035, 0.03, 0.05), core);
      if (foil > 0.0) stock *= 0.55 + spectrum(uv.x * 6.0 + s) * 0.9;
      float lit = 0.3 + 0.7 * max(dot(N, vec3(-0.39, 0.69, 0.61)), 0.0);
      return min(stock * (lit + sheen), vec3(0.9));
    }
    // the rules box: both the foil and the sheen hold back there, so the text reads at every tilt
    float rules = vFace < 0.5 ? smoothstep(0.42, 0.37, uv.y) * smoothstep(0.05, 0.1, uv.y) : 0.0;
    vec3 col = art;
    if (foil > 0.0 && vFace < 0.5) {
      float l = dot(art, LUMA);
      float tone = sqrt(l);
      // the colour follows the picture's own light and dark, and walks as the card tilts
      float phase = uv.x * 0.7 + uv.y * 0.45 + tone * 1.1 + R.x * 1.9 + R.y * 1.4;
      vec3 spec = spectrum(phase);
      float wave = 0.5 + 0.5 * cos(6.28318 * (uv.x * 0.6 - uv.y * 0.38 + tone * 0.22 + R.x * 1.6 - R.y * 1.1));
      float band = wave * wave * wave;
      // most on the lit parts of the art; pale paper, and the name and type bars where they usually sit, take far less,
      // so they do not turn into a pastel wash
      float bars = smoothstep(0.37, 0.385, uv.y) * smoothstep(0.455, 0.44, uv.y) + smoothstep(0.875, 0.89, uv.y) * smoothstep(0.962, 0.948, uv.y);
      float pale = smoothstep(0.25, 0.65, l);
      float take = smoothstep(0.012, 0.22, l) * (1.0 - 0.6 * pale) * (0.14 + 0.86 * band) * (1.0 - 0.7 * rules) * (1.0 - 0.75 * bars) * foil;
      // tinted at the same brightness: black ink stays black
      vec3 tint = 0.12 + spec;
      tint /= dot(tint, LUMA);
      col = mix(art, min(art * tint, vec3(1.0)), take * 0.9);
      // light the foil gives back, only where the picture is bright
      col += (1.0 - col) * spec * band * tone * tone * tone * 0.34 * (1.0 - 0.85 * rules) * (1.0 - 0.85 * bars) * (1.0 - 0.7 * pale) * foil;
      sheen *= 0.55 + tone * 0.9;
    }
    float gloss = (0.095 + 0.07 * foil) * (1.0 - 0.6 * rules);
    return col + (1.0 - col) * clamp(sheen * gloss, 0.0, 0.4);
  }
`;

const CARD_VERTEX = /* glsl */ `
  attribute float aFace;
  varying vec2 vUv; varying vec3 vPos, vNormal; varying float vFace;
  void main(){
    vUv = uv; vFace = aFace;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vPos = mv.xyz;
    vNormal = normalMatrix * normal;
    gl_Position = projectionMatrix * mv;
  }`;

/**
 * A card as a thin solid: rounded front and back and the cut edge between them. `corner` is the number of steps in each
 * rounded corner. aFace: 0 front, 1 back, 2 edge.
 */
function cardGeometry(corner: number): THREE.BufferGeometry {
  const ring: [number, number, number, number][] = [];
  const hw = CARD_W / 2 - CARD_R,
    hh = CARD_H / 2 - CARD_R;
  const centres: [number, number][] = [
    [hw, hh],
    [-hw, hh],
    [-hw, -hh],
    [hw, -hh],
  ];
  centres.forEach(([cx, cy], q) => {
    for (let i = 0; i <= corner; i++) {
      const a = (q + i / corner) * (Math.PI / 2);
      ring.push([cx + Math.cos(a) * CARD_R, cy + Math.sin(a) * CARD_R, Math.cos(a), Math.sin(a)]);
    }
  });
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    face: number[] = [],
    index: number[] = [];
  const push = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    f: number,
  ) => {
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    uv.push(u, v);
    face.push(f);
    return face.length - 1;
  };
  const n = ring.length;
  for (const side of [1, -1]) {
    const f = side > 0 ? 0 : 1;
    const z = (side * CARD_T) / 2;
    // the back is mirrored, so that it reads the right way from behind
    const centre = push(0, 0, z, 0, 0, side, 0.5, 0.5, f);
    for (const [x, y] of ring) push(x, y, z, 0, 0, side, 0.5 + (side * x) / CARD_W, 0.5 + y / CARD_H, f);
    for (let i = 0; i < n; i++) {
      const a = centre + 1 + i,
        b = centre + 1 + ((i + 1) % n);
      if (side > 0) index.push(centre, a, b);
      else index.push(centre, b, a);
    }
  }
  const first = face.length;
  for (let i = 0; i <= n; i++) {
    const [x, y, nx, ny] = ring[i % n];
    push(x, y, CARD_T / 2, nx, ny, 0, i / n, 1, 2);
    push(x, y, -CARD_T / 2, nx, ny, 0, i / n, 0, 2);
  }
  for (let i = 0; i < n; i++) {
    const a = first + i * 2;
    index.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("aFace", new THREE.Float32BufferAttribute(face, 1));
  geo.setIndex(index);
  return geo;
}

/** The Magic card back, as Scryfall serves it. Their picture is shown as it is; it is not kept in this repository. */
const BACK_URL = "https://backs.scryfall.io/large/0/a/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg";
let backTex: THREE.Texture | null = null;

/** Fetched before anything is built, so no card ever changes its back. */
export async function loadBack(): Promise<void> {
  const late = new Promise<null>((res) => setTimeout(res, 2000, null));
  const got = await Promise.race([loadTexture(BACK_URL).catch(() => null), late]);
  if (got) backTex = got;
}

export function backTexture(): THREE.Texture {
  backTex ??= paintedBack();
  return backTex;
}

/** Our own card back, for when the real one cannot be had: dark leather, gold frame, a ring of runes and the five colours. */
function paintedBack(): THREE.CanvasTexture {
  const W = 512,
    H = 715;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const ground = g.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, H * 0.62);
  ground.addColorStop(0, "#2a2138");
  ground.addColorStop(1, "#0b0912");
  g.fillStyle = ground;
  g.fillRect(0, 0, W, H);
  const rnd = mulberry32(21);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = rnd() < 0.5 ? "rgba(255,230,190,0.035)" : "rgba(0,0,0,0.16)";
    g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 3);
  }
  const gold = g.createLinearGradient(0, 0, W, H);
  for (const [k, c] of [
    [0, "#8a6430"],
    [0.3, "#f1cf86"],
    [0.5, "#9c7238"],
    [0.72, "#e8c478"],
    [1, "#7c5828"],
  ] as [number, string][])
    gold.addColorStop(k, c);
  g.strokeStyle = g.fillStyle = gold;
  g.lineCap = g.lineJoin = "round";
  const frame = (inset: number, width: number, r: number) => {
    g.lineWidth = width;
    g.beginPath();
    g.roundRect(inset, inset, W - inset * 2, H - inset * 2, r);
    g.stroke();
  };
  frame(22, 7, 18);
  frame(36, 2, 12);
  const diamond = (x: number, y: number, rx: number, ry: number) => {
    g.beginPath();
    g.moveTo(x, y - ry);
    g.lineTo(x + rx, y);
    g.lineTo(x, y + ry);
    g.lineTo(x - rx, y);
    g.closePath();
  };
  for (const [x, y] of [
    [58, 58],
    [W - 58, 58],
    [58, H - 58],
    [W - 58, H - 58],
  ]) {
    diamond(x, y, 12, 12);
    g.fill();
  }
  g.save();
  g.translate(W / 2, H / 2);
  const ring = (r: number, width: number) => {
    g.lineWidth = width;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
  };
  ring(196, 4);
  ring(188, 1.5);
  ring(150, 2.5);
  const runes = runesFor("white blue black red green").slice(0, 30);
  g.lineWidth = 2.6;
  runes.forEach((r, i) => {
    g.save();
    g.rotate((i / runes.length) * Math.PI * 2);
    g.translate(0, -169);
    strokeRune(g, r, 13, 22);
    g.restore();
  });
  const point = (i: number, r: number): [number, number] => {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i <= 5; i++) {
    const [x, y] = point(i * 2, 112);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
  ring(54, 2);
  g.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.ellipse(0, 0, 46, 17, (i / 3) * Math.PI, 0, Math.PI * 2);
    g.stroke();
  }
  // five cut stones, one for each colour, at the points of the star
  ["#efe6c8", "#3d82e0", "#8d5cc4", "#e0503a", "#3fae62"].forEach((colour, i) => {
    const [x, y] = point(i, 112);
    g.fillStyle = "#120e1c";
    diamond(x, y, 23, 27);
    g.fill();
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = colour;
    diamond(x, y, 15, 19);
    g.fill();
    g.fillStyle = "rgba(255,255,255,0.38)";
    g.beginPath();
    g.moveTo(x, y - 19);
    g.lineTo(x - 15, y);
    g.lineTo(x, y - 3);
    g.closePath();
    g.fill();
    g.fillStyle = "rgba(0,0,0,0.3)";
    g.beginPath();
    g.moveTo(x, y + 19);
    g.lineTo(x + 15, y);
    g.lineTo(x, y + 3);
    g.closePath();
    g.fill();
  });
  g.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** The front of a card alone, a hair above it: what another finish is laid on. */
export function cardFaceGeometry(): THREE.BufferGeometry {
  const geo = cardGeometry(8);
  // the front's triangles come first: a fan with one triangle for each step round the outline
  geo.setIndex(Array.from(geo.index?.array ?? []).slice(0, 4 * 9 * 3));
  geo.translate(0, 0, 0.0008);
  return geo;
}

/**
 * A face-down stack of cards lying flat: the card's own rounded outline, `thick` high, `scale` of a card's size.
 * Material groups: the top (the back of the top card), the underside, the cut edges.
 */
export function stackGeometry(scale: number, thick: number): THREE.BufferGeometry {
  const corner = 6;
  const geo = cardGeometry(corner);
  const face = 4 * (corner + 1) * 3;
  geo.addGroup(0, face, 0);
  geo.addGroup(face, face, 1);
  geo.addGroup(face * 2, face * 2, 2);
  geo.scale(scale, scale, thick / CARD_T);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** One card with its own texture. uRect is the part of uMap holding the picture: all of it, or one cell of the atlas. */
export function cardMaterial(map: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
      uHas: { value: map ? 1 : 0 },
      uHolo: { value: 0 },
      uDiss: { value: 0 },
      uBright: { value: 1 },
      uBack: { value: backTexture() },
      ...cardShared,
    },
    vertexShader: CARD_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform vec4 uRect; uniform float uHas, uHolo, uDiss, uBright; varying vec2 vUv;
      ${SHAPE}
      ${SURFACE}
      void main(){
        vec3 glow = vec3(0.0);
        if (uDiss > 0.0) {
          float n = fbm(vUv * 5.0 + 3.1);
          if (n < uDiss) discard;
          float k = smoothstep(uDiss + 0.06, uDiss, n);
          glow = emberColour(k) * step(0.001, k);
        }
        if (uGlowPass > 0.5) { gl_FragColor = vec4(glow, 1.0); return; }
        // a little sharper than the nearest mip level, so small type holds up
        vec3 art = vFace > 0.5 || uHas < 0.5 ? texture2D(uBack, vUv).rgb : texture2D(uMap, uRect.xy + vUv * uRect.zw, -0.6).rgb;
        gl_FragColor = vec4(untone(surface(art, vUv, uHolo) * uBright) + glow, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * The soft darkening a card throws on whatever is behind it. `spread` is how far it reaches past the card's own size.
 * It only darkens, so overlapping shadows need no sorting.
 */
function shadowGeometry(spread: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(CARD_W + spread * 2, CARD_H + spread * 2);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const at = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) at.set([p.getX(i), p.getY(i)], i * 2);
  geo.setAttribute("aAt", new THREE.BufferAttribute(at, 2));
  return geo;
}

function shadowMaterial(spread: number, strength: number, instanced: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uSpread: { value: spread }, uStrength: { value: strength }, uGlowPass: cardShared.uGlowPass },
    defines: instanced ? { SWARM: "" } : {},
    vertexShader: /* glsl */ `
      attribute vec2 aAt; uniform float uGlowPass; varying vec2 vAt; varying float vFade;
      #ifdef SWARM
        attribute float aDiss;
      #endif
      void main(){
        vAt = aAt; vFade = 1.0;
        mat4 m = modelViewMatrix;
        #ifdef SWARM
          m = m * instanceMatrix;
          vFade = 1.0 - smoothstep(0.0, 0.5, aDiss);
        #endif
        float size = length(m[0].xyz);
        vec4 mv = m * vec4(position, 1.0);
        // the light comes from above: the shadow falls a little lower, and behind the card
        mv.xyz += vec3(0.025, -0.07, -0.05) * size;
        // a shadow gives no light: left out while the glow is gathered
        gl_Position = vFade > 0.0 && uGlowPass < 0.5 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uSpread, uStrength; varying vec2 vAt; varying float vFade;
      void main(){
        vec2 q = abs(vAt) - (vec2(0.5, 0.698) - 0.08);
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.08;
        float a = 1.0 - smoothstep(-0.05, uSpread, d);
        gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * uStrength * vFade);
      }`,
    transparent: true,
    depthWrite: false,
  });
}

/** The shadow of a single card: add it as a child of the card. */
export function cardShadow(spread = 0.16, strength = 0.6): THREE.Mesh {
  const m = new THREE.Mesh(shadowGeometry(spread), shadowMaterial(spread, strength, false));
  // drawn before the glows, which add their light over it
  m.renderOrder = -1;
  m.raycast = () => {};
  return m;
}

/** A glowing magic outline drawn on a plane slightly bigger than the card. */
export function outlineMesh(
  color = new THREE.Color(1.0, 0.7, 0.3),
): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: color }, uAmt: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uAmt; uniform vec3 uColor; varying vec2 vUv;
      ${SHAPE}
      void main(){
        vec2 uv = (vUv - 0.5) * 1.3 + 0.5;
        float d = cardSdf(uv, 0.05);
        float flick = 0.65 + 0.35 * fbm(vec2(atan(uv.y - 0.5, uv.x - 0.5) * 3.0, uTime * 1.5));
        // gone before the plane's own edge, or the plane shows as a faint box
        float g = (exp(-abs(d) * 90.0) * 1.7 + exp(-max(d, 0.0) * 22.0) * 0.4 * step(0.0, d)) * (1.0 - smoothstep(0.05, 0.14, d));
        gl_FragColor = vec4(uColor * g * flick * uAmt * 0.9, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(CARD_W * 1.3, CARD_H * 1.3), mat);
}

const loader = new THREE.TextureLoader();
loader.setCrossOrigin("anonymous");
export function loadTexture(url: string): Promise<THREE.Texture> {
  return new Promise((res, rej) =>
    loader.load(
      url,
      (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        res(t);
      },
      undefined,
      rej,
    ),
  );
}

const cardGeo = () => (singleGeo ??= cardGeometry(8));
let singleGeo: THREE.BufferGeometry | null = null;

export function cardMesh(img: string | null): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(cardGeo(), cardMaterial(null));
  if (img)
    loadTexture(img)
      .then((t) => {
        mesh.material.uniforms.uMap.value = t;
        mesh.material.uniforms.uHas.value = 1;
      })
      .catch(() => {
        // no picture: the card keeps its back
      });
  return mesh;
}

/**
 * A card held up, with its shadow and outline: drawn once during the warm-up, so their programs are not built at the
 * first click. Kept, unseen, so the programs are never released.
 */
let warmed: THREE.Object3D | null = null;
export function warmCard(): THREE.Object3D {
  if (warmed) return warmed;
  const card = cardMesh(null);
  card.add(cardShadow(), outlineMesh());
  card.traverse((o) => {
    o.frustumCulled = false;
  });
  warmed = card;
  return card;
}

/** Sharper images for the cards looked at closely, a few kept at a time. */
const closeUps = new Map<string, Promise<THREE.Texture>>();
export function closeUp(url: string): Promise<THREE.Texture> {
  let t = closeUps.get(url);
  if (t) closeUps.delete(url);
  else {
    t = loadTexture(url);
    t.catch(() => closeUps.delete(url));
  }
  closeUps.set(url, t);
  if (closeUps.size > 24) {
    const [oldest, gone] = closeUps.entries().next().value as [string, Promise<THREE.Texture>];
    closeUps.delete(oldest);
    // frees the picture; should it still be on a card, three uploads it again
    gone.then((tex) => tex.dispose()).catch(() => {});
  }
  return t;
}

/** The pool's small pictures on one sheet (28 x 20 cells of Scryfall small images): the Collection and an open deck both draw from it. */
export class CardAtlas {
  static COLS = 28;
  static ROWS = 20;
  static CW = 146;
  static CH = 204;
  readonly tex: THREE.CanvasTexture;
  readonly count: number;
  /** 1 for each card of the pool whose picture has arrived. */
  readonly loaded: Float32Array;
  /** Goes up with every picture that arrives. */
  version = 0;
  private readonly ctx: CanvasRenderingContext2D;
  private dirty = false;
  private lastUpload = 0;

  constructor(cards: ProtoCard[]) {
    this.count = Math.min(cards.length, CardAtlas.COLS * CardAtlas.ROWS);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 4096;
    this.ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    this.ctx.fillStyle = "#000";
    this.ctx.fillRect(0, 0, 4096, 4096);
    this.tex = new THREE.CanvasTexture(canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    this.loaded = new Float32Array(this.count);
    this.load(cards);
  }

  private load(cards: ProtoCard[]) {
    let next = 0;
    const worker = async () => {
      while (next < this.count) {
        const i = next++;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = small(cards[i].img);
        try {
          await img.decode();
          const x = (i % CardAtlas.COLS) * CardAtlas.CW;
          const y = Math.floor(i / CardAtlas.COLS) * CardAtlas.CH;
          this.ctx.drawImage(img, x, y, CardAtlas.CW, CardAtlas.CH);
          this.loaded[i] = 1;
          this.version++;
          this.dirty = true;
        } catch {
          /* leave the card back */
        }
      }
    };
    for (let k = 0; k < 10; k++) worker();
  }

  /** Sends the sheet to the graphics card again when pictures have arrived, at most every 0.35 s. */
  update(now: number): void {
    if (this.dirty && Math.abs(now - this.lastUpload) > 0.35) {
      this.tex.needsUpdate = true;
      this.dirty = false;
      this.lastUpload = now;
    }
  }

  /** The size of one cell, as a share of the sheet. */
  cell(): THREE.Vector2 {
    return new THREE.Vector2(CardAtlas.CW / 4096, CardAtlas.CH / 4096);
  }

  /** The part of the sheet that holds card i of the pool. */
  rect(i: number): THREE.Vector4 {
    const w = CardAtlas.CW / 4096,
      h = CardAtlas.CH / 4096;
    return new THREE.Vector4((i % CardAtlas.COLS) * w, 1 - (Math.floor(i / CardAtlas.COLS) + 1) * h, w, h);
  }
}

const atlases = new WeakMap<ProtoCard[], CardAtlas>();
/** The one sheet of a pool: made (and its pictures fetched) the first time it is asked for. */
export function poolAtlas(cards: ProtoCard[]): CardAtlas {
  let atlas = atlases.get(cards);
  if (!atlas) {
    atlas = new CardAtlas(cards);
    atlases.set(cards, atlas);
  }
  return atlas;
}

/**
 * The shader of many cards in one draw call. With `deck` each card can also be held back in the shade (aDim), for
 * the open deck; without it this is the Collection's, unchanged.
 */
function swarmMaterial(atlas: CardAtlas, deck: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: atlas.tex },
      uCell: { value: atlas.cell() },
      uDetail: { value: backTexture() },
      uDetailId: { value: -1 },
      uBack: { value: backTexture() },
      // how far the middle of the cards is from the eye
      uMiddle: { value: 10 },
      // how hot the burning edges are: less when many cards burn at once, so the screen never whites out
      uHeat: { value: 1 },
      // the cards further back than the middle sink into the dark: from where, down to what, and by where
      uFade: { value: new THREE.Vector3(0.7, 0.55, 4.5) },
      ...cardShared,
    },
    defines: deck ? { DECK: "" } : {},
    vertexShader: /* glsl */ `
        attribute vec2 aCell; attribute float aSeed, aDiss, aHover, aLoaded, aFoil, aFace;
        uniform float uDetailId;
        varying vec2 vUv, vCell; varying vec3 vPos, vNormal; varying float vFace, vSeed, vDiss, vHover, vLoaded, vFoil, vDetail;
        #ifdef DECK
          attribute float aDim; varying float vDim;
        #endif
        void main(){
          vUv = uv; vCell = aCell; vSeed = aSeed; vDiss = aDiss; vHover = aHover; vLoaded = aLoaded; vFace = aFace; vFoil = aFoil;
          #ifdef DECK
            vDim = aDim;
          #endif
          vDetail = abs(float(gl_InstanceID) - uDetailId) < 0.5 ? 1.0 : 0.0;
          mat4 m = modelViewMatrix * instanceMatrix;
          vec4 mv = m * vec4(position, 1.0);
          vPos = mv.xyz;
          vNormal = mat3(m) * normal;
          // a card filtered away is not drawn at all
          gl_Position = aDiss < 0.999 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
    fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas, uDetail; uniform vec2 uCell; uniform float uMiddle, uHeat; uniform vec3 uFade;
        varying vec2 vUv, vCell; varying float vSeed, vDiss, vHover, vLoaded, vFoil, vDetail;
        #ifdef DECK
          varying float vDim;
        #endif
        ${SHAPE}
        ${SURFACE}
        void main(){
          vec3 glow = vec3(0.0);
          float burn = 0.0;
          if (vDiss > 0.001) {
            float n = fbm(vUv * 5.0 + vSeed * 17.0);
            if (n < vDiss) discard;
            burn = smoothstep(vDiss + 0.06, vDiss, n);
          }
          if (vFace < 1.5) glow += vec3(1.2, 0.8, 0.35) * smoothstep(-0.03, 0.0, cardSdf(vUv, 0.045)) * vHover * 1.5;
          vec3 ember = emberColour(burn) * uHeat;
          float charred = smoothstep(0.0, 0.25, burn);
          if (uGlowPass > 0.5) { gl_FragColor = vec4(mix(glow, ember, charred), 1.0); return; }
          // inset half a texel, so the cell next door never bleeds in
          vec2 at = clamp(vUv, vec2(0.004), vec2(0.996));
          vec2 uv = vec2((vCell.x + at.x) * uCell.x, 1.0 - (vCell.y + 1.0 - at.y) * uCell.y);
          vec3 small = texture2D(uAtlas, uv, -0.15).rgb;
          vec3 near = texture2D(uDetail, vUv, -0.35).rgb;
          vec3 art = vFace > 0.5 || vLoaded < 0.5 ? texture2D(uBack, vUv).rgb : vDetail > 0.5 ? near : small;
          // true to the image when it faces the viewer; turned away it falls into shade
          float shade = mix(0.5, 1.0, smoothstep(0.55, 0.97, abs(dot(normalize(vNormal), normalize(vPos)))));
          // the paper edge is held down here: at this size a lit one reads as a pale, grainy rim
          shade = vFace > 1.5 ? mix(0.3, 0.8, vHover) : mix(shade, 1.0, vHover);
          // and the ones far back sit a little deeper in the dark
          shade *= mix(1.0, mix(uFade.y, 1.0, vHover), smoothstep(uFade.x, uFade.z, length(vPos) - uMiddle));
          #ifdef DECK
            shade *= 1.0 - vDim;
          #endif
          gl_FragColor = vec4(mix(untone(surface(art, vUv, vFoil) * shade) + glow, ember, charred), 1.0);
          #include <colorspace_fragment>
        }`,
  });
}

/** All collection cards in one draw call, from the pool's sheet of pictures. */
export class CardSwarm {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** The cards' shadows: the same places as the cards, drawn after them. */
  readonly shadow: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly aFoil: THREE.InstancedBufferAttribute;
  readonly count: number;
  readonly diss: Float32Array;
  readonly dissTarget: Float32Array;
  readonly hover: Float32Array;
  private readonly aDiss: THREE.InstancedBufferAttribute;
  private readonly aHover: THREE.InstancedBufferAttribute;
  private readonly aLoaded: THREE.InstancedBufferAttribute;
  private readonly atlas: CardAtlas;
  private seen = -1;

  constructor(cards: ProtoCard[], lite = false) {
    this.atlas = poolAtlas(cards);
    this.count = this.atlas.count;
    const geo = cardGeometry(lite ? 2 : 4);
    const cell = new Float32Array(this.count * 2);
    const seed = new Float32Array(this.count);
    const rnd = mulberry32(9);
    for (let i = 0; i < this.count; i++) {
      cell[i * 2] = i % CardAtlas.COLS;
      cell[i * 2 + 1] = Math.floor(i / CardAtlas.COLS);
      seed[i] = rnd();
    }
    this.diss = new Float32Array(this.count);
    this.dissTarget = new Float32Array(this.count);
    this.hover = new Float32Array(this.count);
    this.aFoil = new THREE.InstancedBufferAttribute(new Float32Array(this.count), 1);
    geo.setAttribute("aFoil", this.aFoil);
    this.aDiss = new THREE.InstancedBufferAttribute(this.diss, 1);
    this.aHover = new THREE.InstancedBufferAttribute(this.hover, 1);
    geo.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 2));
    geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 1));
    geo.setAttribute("aDiss", this.aDiss);
    geo.setAttribute("aHover", this.aHover);
    // the sheet's own list: its cards are the pool's, in the pool's order
    this.aLoaded = new THREE.InstancedBufferAttribute(this.atlas.loaded, 1);
    geo.setAttribute("aLoaded", this.aLoaded);
    this.mesh = new THREE.InstancedMesh(geo, swarmMaterial(this.atlas, false), this.count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // the cards move every frame, and three computes an instanced mesh's bounds only once: give it a fixed sphere
    // wide enough for every view, or only the cards near the middle can be hovered and clicked
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
    const spread = lite ? 0.09 : 0.14;
    const shadowGeo = shadowGeometry(spread);
    shadowGeo.setAttribute("aDiss", this.aDiss);
    this.shadow = new THREE.InstancedMesh(shadowGeo, shadowMaterial(spread, 0.55, true), this.count);
    this.shadow.instanceMatrix = this.mesh.instanceMatrix;
    this.shadow.frustumCulled = false;
    this.shadow.renderOrder = -1;
    this.mesh.add(this.shadow);
  }

  /**
   * The distance from the eye to the middle of the cards, how strong their shadows are in this view, and how the cards
   * behind the middle darken: from `from` behind it, down to `floor` of their brightness at `to` behind it.
   */
  setView(middle: number, shadow: number, from = 0.7, floor = 0.55, to = 4.5): void {
    this.mesh.material.uniforms.uMiddle.value = middle;
    this.shadow.material.uniforms.uStrength.value = shadow;
    (this.mesh.material.uniforms.uFade.value as THREE.Vector3).set(from, floor, to);
  }

  setFoil(foil: boolean[]): void {
    for (let i = 0; i < this.count; i++) this.aFoil.array[i] = foil[i] ? 1 : 0;
    this.aFoil.needsUpdate = true;
  }

  /** The atlas and the part of it that holds card i: something to show before a sharper image has arrived. */
  thumb(i: number): { map: THREE.Texture; rect: THREE.Vector4 } {
    return { map: this.atlas.tex, rect: this.atlas.rect(i) };
  }

  /** Show card i from its own, sharper image (one card at a time: the one under the pointer). */
  setDetail(i: number, tex: THREE.Texture): void {
    this.mesh.material.uniforms.uDetail.value = tex;
    this.mesh.material.uniforms.uDetailId.value = i;
  }

  update(now: number, dt: number): void {
    this.atlas.update(now);
    if (this.seen !== this.atlas.version) {
      this.seen = this.atlas.version;
      this.aLoaded.needsUpdate = true;
    }
    let changed = 0;
    for (let i = 0; i < this.count; i++) {
      const tgt = this.dissTarget[i];
      const cur = this.diss[i];
      if (cur !== tgt) {
        const step = dt * 0.9;
        this.diss[i] = tgt > cur ? Math.min(tgt, cur + step) : Math.max(tgt, cur - step);
        changed++;
      }
    }
    if (changed) {
      this.aDiss.needsUpdate = true;
      this.mesh.material.uniforms.uHeat.value = 1 - 0.35 * THREE.MathUtils.smoothstep(changed, 10, 250);
    }
    this.aHover.needsUpdate = true;
  }
}

/**
 * Up to `room` of the pool's cards in one draw call: the cards of an open deck. Their pictures are copied from the
 * pool's sheet (nothing is fetched twice) onto a small sheet of their own, which costs a fraction of the big one to
 * send to the graphics card (still some 40 ms: `assign` belongs at a click, not in the middle of a movement). `assign` says which cards of the pool they are. Every card can glow at its edge
 * (`hover`) and be held back in the shade (`dim`).
 */
export class CardSheet {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** The cards' shadows (none on phones and tablets). */
  readonly shadow: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null;
  readonly hover: Float32Array;
  readonly dim: Float32Array;
  private pool: number[] = [];
  private readonly loaded: Float32Array;
  private readonly aHover: THREE.InstancedBufferAttribute;
  private readonly aDim: THREE.InstancedBufferAttribute;
  private readonly aLoaded: THREE.InstancedBufferAttribute;
  private readonly tex: THREE.CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly cols: number;
  /** A cell of this sheet, in pixels. */
  private readonly cw: number;
  private readonly ch: number;
  private seen = -1;
  private lastCopy = 0;

  constructor(
    private readonly atlas: CardAtlas,
    room: number,
    lite = false,
  ) {
    // phones and tablets show the cards smaller: their sheet is smaller too
    const k = lite ? 0.75 : 1;
    this.cw = Math.round(CardAtlas.CW * k);
    this.ch = Math.round(CardAtlas.CH * k);
    this.cols = Math.min(10, room);
    const rows = Math.ceil(room / this.cols);
    const canvas = document.createElement("canvas");
    canvas.width = this.cols * this.cw;
    canvas.height = rows * this.ch;
    this.ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    this.ctx.fillStyle = "#000";
    this.ctx.fillRect(0, 0, canvas.width, canvas.height);
    this.tex = new THREE.CanvasTexture(canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    const geo = cardGeometry(lite ? 2 : 4);
    const cell = new Float32Array(room * 2);
    const seed = new Float32Array(room);
    for (let i = 0; i < room; i++) {
      cell[i * 2] = i % this.cols;
      cell[i * 2 + 1] = Math.floor(i / this.cols);
      seed[i] = (i * 0.618) % 1;
    }
    this.hover = new Float32Array(room);
    this.dim = new Float32Array(room);
    this.loaded = new Float32Array(room);
    this.aHover = new THREE.InstancedBufferAttribute(this.hover, 1);
    this.aDim = new THREE.InstancedBufferAttribute(this.dim, 1);
    this.aLoaded = new THREE.InstancedBufferAttribute(this.loaded, 1);
    const aDiss = new THREE.InstancedBufferAttribute(new Float32Array(room), 1);
    geo.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 2));
    geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 1));
    geo.setAttribute("aFoil", new THREE.InstancedBufferAttribute(new Float32Array(room), 1));
    geo.setAttribute("aDiss", aDiss);
    geo.setAttribute("aHover", this.aHover);
    geo.setAttribute("aDim", this.aDim);
    geo.setAttribute("aLoaded", this.aLoaded);
    const mat = swarmMaterial(atlas, true);
    mat.uniforms.uAtlas.value = this.tex;
    mat.uniforms.uCell.value = new THREE.Vector2(1 / this.cols, 1 / rows);
    // no card of a deck sinks into the dark for being far back
    (mat.uniforms.uFade.value as THREE.Vector3).set(1e4, 1, 2e4);
    this.mesh = new THREE.InstancedMesh(geo, mat, room);
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
    if (lite) this.shadow = null;
    else {
      const shadowGeo = shadowGeometry(0.14);
      shadowGeo.setAttribute("aDiss", aDiss);
      this.shadow = new THREE.InstancedMesh(shadowGeo, shadowMaterial(0.14, 0.5, true), room);
      this.shadow.count = 0;
      this.shadow.instanceMatrix = this.mesh.instanceMatrix;
      this.shadow.frustumCulled = false;
      this.shadow.renderOrder = -1;
      this.shadow.raycast = () => {};
      this.mesh.add(this.shadow);
    }
  }

  get count(): number {
    return this.pool.length;
  }

  /** Copies onto this sheet the pictures that have arrived in the pool's since the last time. */
  private copy(): boolean {
    let any = false;
    const from = this.atlas.tex.image as HTMLCanvasElement;
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (this.loaded[i] || !this.atlas.loaded[p]) continue;
      this.ctx.drawImage(
        from,
        (p % CardAtlas.COLS) * CardAtlas.CW,
        Math.floor(p / CardAtlas.COLS) * CardAtlas.CH,
        CardAtlas.CW,
        CardAtlas.CH,
        (i % this.cols) * this.cw,
        Math.floor(i / this.cols) * this.ch,
        this.cw,
        this.ch,
      );
      this.loaded[i] = 1;
      any = true;
    }
    this.seen = this.atlas.version;
    if (any) {
      this.tex.needsUpdate = true;
      this.aLoaded.needsUpdate = true;
    }
    return any;
  }

  /** Which cards of the pool these are now, in order. */
  assign(pool: number[]): void {
    this.pool = pool.slice(0, this.hover.length);
    this.hover.fill(0);
    this.dim.fill(0);
    this.loaded.fill(0);
    this.aLoaded.needsUpdate = true;
    this.mesh.count = this.pool.length;
    if (this.shadow) this.shadow.count = this.pool.length;
    this.mesh.material.uniforms.uDetailId.value = -1;
    this.copy();
  }

  /** This sheet and the part of it that holds card i: something to show before a sharper image has arrived. */
  thumb(i: number): { map: THREE.Texture; rect: THREE.Vector4 } {
    const w = 1 / this.cols,
      h = this.ch / (this.tex.image as HTMLCanvasElement).height;
    return {
      map: this.tex,
      rect: new THREE.Vector4((i % this.cols) * w, 1 - (Math.floor(i / this.cols) + 1) * h, w, h),
    };
  }

  /** Show card i from its own, sharper image (one card at a time); -1 for none. */
  setDetail(i: number, tex: THREE.Texture | null): void {
    if (tex) this.mesh.material.uniforms.uDetail.value = tex;
    this.mesh.material.uniforms.uDetailId.value = i;
  }

  update(now: number): void {
    // pictures still arriving are taken over a few at a time, not one upload for each
    if (this.seen !== this.atlas.version && Math.abs(now - this.lastCopy) > 1.2) {
      this.lastCopy = now;
      this.copy();
    }
    this.aHover.needsUpdate = true;
    this.aDim.needsUpdate = true;
  }
}
