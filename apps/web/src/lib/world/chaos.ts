import * as THREE from "three";
import { Bolt, GOLD, MANA, mulberry32 } from "./fx";

/**
 * The magical chaos around the mark. Before entry it is one big core: every element wound into a tight vortex.
 * When the core breaks, each of the five gems becomes the source of its own element, and the elements run from gem
 * to gem in a wheel around the mark, thickest behind it, with rock and gold turning in a dust disc at the back.
 *
 * The detail is painted (sheets of 16 different pieces per element, see edh-lab-art/chaos-tex); the motion is a
 * small particle simulation that carries those pieces, turned to face the way they travel.
 */

export interface ChaosTextures {
  /** In orb order W U B R G: light, water, shadow, fire, growth. 4 x 4 sheets, each piece heading right. */
  elements: THREE.Texture[];
  /** Same order: one long painted stream per element, thick end on the right. */
  strips: THREE.Texture[];
  dust: THREE.Texture;
  core: THREE.Texture;
  glow: THREE.Texture;
}

interface Kind {
  /** Painted pieces alive at once, and loose specks of the same colour. */
  pieces: number;
  specks: number;
  cells: number;
  size: [number, number];
  /** 0 adds light to what is behind, 1 covers it. */
  cover: number;
  gain: number;
  /** How far a piece may be turned off its direction of travel (radians), and how fast it keeps turning. */
  jitter: number;
  spin: number;
  speck: THREE.Color;
}
const KINDS: Kind[] = [
  {
    pieces: 52,
    specks: 70,
    cells: 16,
    size: [0.8, 1.5],
    cover: 0.45,
    gain: 0.5,
    jitter: 0.25,
    spin: 0,
    speck: new THREE.Color(1.3, 1.15, 0.85),
  },
  {
    pieces: 46,
    specks: 70,
    cells: 16,
    size: [0.8, 1.5],
    cover: 0.7,
    gain: 0.62,
    jitter: 0.3,
    spin: 0,
    speck: new THREE.Color(0.4, 0.85, 1.4),
  },
  {
    pieces: 44,
    specks: 40,
    cells: 15,
    size: [0.9, 1.6],
    cover: 0.85,
    gain: 0.6,
    jitter: 0.25,
    spin: 0,
    speck: new THREE.Color(0.8, 0.3, 1.3),
  },
  {
    pieces: 46,
    specks: 90,
    cells: 16,
    size: [0.8, 1.5],
    cover: 0.6,
    gain: 0.8,
    jitter: 0.25,
    spin: 0,
    speck: new THREE.Color(1.6, 0.6, 0.12),
  },
  {
    pieces: 44,
    specks: 50,
    cells: 16,
    size: [0.8, 1.4],
    cover: 0.9,
    gain: 0.62,
    jitter: 0.5,
    spin: 0,
    speck: new THREE.Color(0.5, 1.1, 0.25),
  },
];

const VERT = /* glsl */ `
  attribute vec3 iPos, iVel;
  attribute vec4 iData; // size, age as a share of life, sheet cell (-1: a speck), seed
  uniform float uTime, uJitter, uSpin;
  varying vec2 vUv;
  varying float vAlpha, vCell, vSeed;
  void main(){
    float size = iData.x, k = iData.y, seed = iData.w;
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    vec2 d = (modelViewMatrix * vec4(iVel, 0.0)).xy;
    float sp = length(d);
    vec2 dir = sp > 1e-4 ? d / sp : vec2(1.0, 0.0);
    float a = (fract(seed * 7.31) - 0.5) * uJitter + uSpin * uTime * (fract(seed * 3.7) - 0.5);
    dir = mat2(cos(a), sin(a), -sin(a), cos(a)) * dir;
    vec2 side = vec2(-dir.y, dir.x) * (fract(seed * 5.1) < 0.5 ? 1.0 : -1.0);
    float s = size * mix(0.55, 1.0, smoothstep(0.0, 0.1, k));
    // pieces are drawn long, head to tail along the current, so one runs into the next
    float stretch = iData.z < 0.0 ? 1.0 : 1.55 + min(sp * 0.04, 0.7);
    mv.xy += dir * position.x * s * stretch + side * position.y * s;
    gl_Position = projectionMatrix * mv;
    vUv = position.xy + 0.5;
    vAlpha = smoothstep(0.0, 0.07, k) * (1.0 - smoothstep(0.4, 1.0, k));
    vCell = iData.z;
    vSeed = seed;
  }`;

/** Premultiplied output: alpha 0 adds light, alpha 1 covers. */
const FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime, uCover, uGain;
  uniform vec3 uSpeck;
  varying vec2 vUv;
  varying float vAlpha, vCell, vSeed;
  void main(){
    if (vCell < 0.0) {
      float r = length(vUv - 0.5) * 2.0;
      float g = exp(-r * r * 6.0) * 0.5 + exp(-r * r * 45.0) * 1.6;
      float tw = 0.7 + 0.3 * sin(uTime * (3.0 + vSeed * 7.0) + vSeed * 50.0);
      gl_FragColor = vec4(uSpeck * g * vAlpha * tw * smoothstep(1.0, 0.7, r), 0.0);
      return;
    }
    // a slow wobble inside each piece, so the paint itself seems to flow
    vec2 uv = vUv + 0.014 * vec2(sin(uTime * 2.6 + vSeed * 40.0 + vUv.y * 9.0), cos(uTime * 2.2 + vSeed * 30.0 + vUv.x * 9.0));
    uv = clamp(uv, 0.015, 0.985);
    vec4 t = texture2D(uMap, (vec2(mod(vCell, 4.0), 3.0 - floor(vCell / 4.0)) + uv) / 4.0);
    float a = t.a * vAlpha;
    float flick = 0.88 + 0.12 * sin(uTime * (5.0 + vSeed * 6.0) + vSeed * 80.0);
    gl_FragColor = vec4(t.rgb * a * uGain * flick, a * uCover);
  }`;

const DISC_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity, uCover, uGain, uTwist, uTime;
  varying vec2 vUv;
  void main(){
    // the inside turns faster than the rim, so the painted arms keep winding
    vec2 p = vUv - 0.5;
    float r = length(p) * 2.0;
    float a = uTwist * (1.0 - r) + 0.05 * sin(uTime * 0.7 + r * 9.0);
    p = mat2(cos(a), sin(a), -sin(a), cos(a)) * p;
    vec4 t = texture2D(uMap, p + 0.5);
    float al = t.a * uOpacity;
    gl_FragColor = vec4(t.rgb * al * uGain, al * uCover);
  }`;
/**
 * A long painted stream laid along a path. The still paint is moved by a warp and a travelling wave. When its element's
 * clip plays (`uMix` toward 1) the picture comes from the clip instead: light painted on black, so black is see-through
 * and the body covers as the still did; the clip moves by itself, so the warp and the tearing calm to a gentle level.
 */
const STRIP_VERT =
  "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const STRIP_FRAG = /* glsl */ `
  uniform sampler2D uMap, uVid;
  uniform float uTime, uOpacity, uCover, uGain, uSeed, uMix, uKey, uWarp, uTear;
  uniform vec4 uVidUv;
  uniform vec3 uTint;
  varying vec2 vUv;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  vec3 toLinear(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
  void main(){
    // uv.x: 1 at the gem (thick end), 0 at the far tip. The warp runs from the gem outward.
    float away = 1.0 - vUv.x;
    vec2 q = vec2(vUv.x * 5.0 + uTime * 0.55 + uSeed, vUv.y * 3.0 + uSeed * 3.0);
    float n1 = noise(q), n2 = noise(q * 2.1 + 7.0);
    vec2 uv = vUv + vec2((n2 - 0.5) * 0.035, (n1 - 0.5) * 0.11) * (0.35 + away) * mix(1.0, uWarp, uMix);
    // premultiplied colour and cover of the still paint, then of the clip
    vec3 rgb = vec3(0.0);
    float a = 0.0;
    if (uMix < 0.999) {
      vec4 t = texture2D(uMap, clamp(uv, 0.003, 0.997));
      rgb = t.rgb * t.a * (1.0 - uMix);
      a = t.a * (1.0 - uMix);
    }
    if (uMix > 0.001) {
      vec3 v = texture2D(uVid, clamp(uv * uVidUv.xy + uVidUv.zw, 0.003, 0.997)).rgb;
      // its cover follows its brightest channel (fitted to the still's own alpha), then the colour is decoded
      float k = clamp((max(v.r, max(v.g, v.b)) - 0.02) / (uKey - 0.02), 0.0, 1.0);
      float va = 1.0 - (1.0 - k) * (1.0 - k);
      rgb += toLinear(min(v / max(va, 0.02), 1.0)) * uTint * va * uMix;
      a += va * uMix;
    }
    // it tears into wisps toward the tip, and the tears travel (gently once the clip moves it)
    float tear = noise(vec2(vUv.x * 7.0 + uTime * 0.9 + uSeed, vUv.y * 5.0));
    tear = mix(tear, 0.5 + (tear - 0.5) * uTear, uMix);
    float torn = smoothstep(0.0, 0.45, tear + vUv.x * 1.6 - 0.25);
    float pulse = 0.88 + 0.12 * sin(vUv.x * 14.0 + uTime * 2.6 + uSeed);
    float f = torn * uOpacity;
    gl_FragColor = vec4(rgb * f * uGain * pulse, a * f * uCover);
  }`;

const DISC_VERT =
  "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";

const premultiplied = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
} as const;

function disc(
  map: THREE.Texture,
  size: number,
  cover: number,
  gain: number,
): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: map },
        uOpacity: { value: 1 },
        uCover: { value: cover },
        uGain: { value: gain },
        uTwist: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: DISC_VERT,
      fragmentShader: DISC_FRAG,
      side: THREE.DoubleSide,
      ...premultiplied,
    }),
  );
}

/** The material of a painted stream: uv.x is 1 at its source (the thick end) and 0 at its far tip. */
export function stripMaterial(
  map: THREE.Texture,
  cover: number,
  gain: number,
  seed: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uCover: { value: cover },
      uGain: { value: gain },
      uSeed: { value: seed },
      // the clip: the still stands in until its first frame is on the card
      uVid: { value: map },
      uMix: { value: 0 },
      uKey: { value: 0.42 },
      uWarp: { value: 0.35 },
      uTear: { value: 0.45 },
      uVidUv: { value: new THREE.Vector4(1, 1, 0, 0) },
      uTint: { value: new THREE.Color(1, 1, 1) },
    },
    vertexShader: STRIP_VERT,
    fragmentShader: STRIP_FRAG,
    side: THREE.DoubleSide,
    ...premultiplied,
  });
}
/** How far each element's stream covers what is behind it, and how bright it is: light, water, shadow, fire, growth. */
export const STRIP_COVER = [0.3, 0.6, 0.96, 0.5, 0.92];
export const STRIP_GAIN = [0.7, 0.9, 1.0, 0.95, 0.95];

/**
 * The moving streams: one looping clip per element (edh-lab-art/streams-video, encoded by visual-runs/run16/encode.sh),
 * light painted on black. Per element: the brightest channel at which the paint is solid (fitted to the stills' own
 * alpha: the dark violet shadow is solid sooner), how much of the still's warp is kept, and how far the clip replaces
 * the still. Light, water, shadow, fire, growth.
 */
const CLIP_NAMES = ["light", "water", "shadow", "fire", "growth"];
const CLIP_KEY = [0.42, 0.42, 0.17, 0.42, 0.42];
/** Light's clip barely moves (its frames differ by under 1 in 255), so it keeps the still's full warp. */
const CLIP_WARP = [1, 0.35, 0.35, 0.3, 0.35];
const CLIP_SHARE = [1, 1, 1, 1, 1];
/** Fire's clip runs a little more yellow than its still (measured over the loop by visual-runs/run16/tint.py). */
const CLIP_TINT = [
  new THREE.Color(1, 1, 1),
  new THREE.Color(1, 1, 1),
  new THREE.Color(1, 1, 1),
  new THREE.Color(1.04, 0.92, 0.95),
  new THREE.Color(1, 1, 1),
];
/**
 * Where each of an element's two layers reads its clip (scale x, y, offset x, y), so the two never look doubled, and how
 * much of the still's tearing each keeps: the wide faint layer behind is shorter and still breaks into wisps.
 */
const CLIP_UV = [new THREE.Vector4(1.14, 0.84, -0.14, 0.08), new THREE.Vector4(1, 1, 0, 0)];
const CLIP_TEAR = [0.85, 0.45];

interface Clip {
  readonly video: HTMLVideoElement;
  readonly tex: THREE.VideoTexture;
  /** Its first frame is on the card. */
  ready: boolean;
  failed: boolean;
  /** play() asked for and not paused since. */
  playing: boolean;
  /** The browser refused to play it before a press. */
  blocked: boolean;
  /** 0: the still paint, 1: the clip. */
  mix: number;
  /** Seconds it has been asked to play without its time moving on, and the time last seen. */
  stuck: number;
  at: number;
}

/**
 * Hidden, muted, looping videos, one per element, created and loaded behind the gate (their first frames go to the
 * card as soon as they arrive). They play only while the hall is drawn and the tab is shown, and keep their time.
 */
class StreamClips {
  readonly clips: Clip[];
  /** On the lowest quality step the still paintings come back. */
  stills = false;
  private want = false;
  private lastStep = 0;
  private readonly timer: number;
  private readonly kick: number;

  constructor(renderer: THREE.WebGLRenderer, base: string, lite: boolean) {
    this.clips = CLIP_NAMES.map((name) => {
      const video = document.createElement("video");
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.setAttribute("muted", "");
      video.preload = "auto";
      const tex = new THREE.VideoTexture(video);
      // read raw and decoded in the strip's shader, after the black is keyed out
      tex.colorSpace = THREE.NoColorSpace;
      const clip: Clip = {
        video,
        tex,
        ready: false,
        failed: false,
        playing: false,
        blocked: false,
        mix: 0,
        stuck: 0,
        at: -1,
      };
      video.addEventListener("loadeddata", () => {
        if (clip.ready) return;
        tex.needsUpdate = true;
        renderer.initTexture(tex);
        clip.ready = true;
        if (!this.want) this.pause(clip);
      });
      video.addEventListener("error", () => {
        clip.failed = true;
        console.warn(`stream clip ${name} left out: the still stays`);
      });
      video.src = `${base}/proto/stream-${name}${lite ? "-s" : ""}.webm`;
      video.load();
      return clip;
    });
    // a browser that loads nothing until asked to play (some phones): play each to its first frame, then rest it
    this.kick = window.setTimeout(() => {
      for (const c of this.clips) if (!c.ready) this.play(c);
    }, 1500);
    this.timer = window.setInterval(this.watch, 250);
    window.addEventListener("pointerdown", this.retry, true);
    window.addEventListener("keydown", this.retry, true);
  }

  private play(c: Clip) {
    if (c.playing || c.failed) return;
    c.playing = true;
    c.video.play().then(
      () => {
        c.blocked = false;
        if (!this.want && c.ready) this.pause(c);
      },
      (e: DOMException) => {
        // a pause and a new play() before this landed: the newer play() holds
        c.playing = !c.video.paused;
        // paused before it started is no failure; refused before a press is retried on the first press
        if (e.name === "NotAllowedError") c.blocked = true;
        else if (e.name !== "AbortError") c.failed = true;
      },
    );
  }

  private pause(c: Clip) {
    if (!c.playing) return;
    c.playing = false;
    c.video.pause();
  }

  /** The first press is a gesture every browser lets a video play from. */
  private retry = () => {
    for (const c of this.clips) {
      if (!c.blocked) continue;
      c.blocked = false;
      this.play(c);
    }
  };

  /** Not drawn for a while (inside a section, or the tab hidden): rest the clips. Also notices a clip that stalls. */
  private watch = () => {
    if (performance.now() - this.lastStep > 400) {
      this.want = false;
      for (const c of this.clips) this.pause(c);
    }
    for (const c of this.clips) {
      // paused by the browser behind our back (power saving): ask again, not stall on the still
      if (c.playing && c.video.paused) c.playing = false;
      if (!(c.playing && this.want && c.ready)) {
        c.stuck = 0;
        continue;
      }
      const t = c.video.currentTime;
      c.stuck = t === c.at ? c.stuck + 0.25 : 0;
      c.at = t;
    }
  };

  /** Each frame the hall is drawn. `wanted`: the core has broken, so the streams are (about to be) out. */
  step(dt: number, wanted: boolean, calm: number) {
    this.lastStep = performance.now();
    const want = wanted && !this.stills && !document.hidden;
    this.want = want;
    const ease = dt / 0.8;
    this.clips.forEach((c, i) => {
      // refused: retried on the next press, not every frame
      if (want && c.ready && !c.blocked) this.play(c);
      else if (!want) this.pause(c);
      // the clip takes over once it shows moving pictures, and gives way to the still if it fails, is refused or stalls
      const target = c.ready && !c.failed && !c.blocked && !this.stills && c.stuck < 1.5 ? CLIP_SHARE[i] : 0;
      // while the streams are hidden it switches at once; in view it crossfades
      c.mix = calm < 0.01 ? target : c.mix + Math.max(-ease, Math.min(ease, target - c.mix));
    });
  }

  dispose() {
    window.clearInterval(this.timer);
    window.clearTimeout(this.kick);
    window.removeEventListener("pointerdown", this.retry, true);
    window.removeEventListener("keydown", this.retry, true);
    for (const c of this.clips) {
      c.video.pause();
      c.video.removeAttribute("src");
      c.video.load();
      c.tex.dispose();
    }
  }
}

const SEGMENTS = 44;
/** One painted stream, from a gem clockwise round the wheel. */
class Strip {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pos: Float32Array;
  constructor(
    map: THREE.Texture,
    cover: number,
    gain: number,
    /** Radians it runs round the wheel, how far it swings wide, how deep it ends, width, and whether the paint is flipped. */
    private readonly shape: {
      span: number;
      wide: number;
      depth: number;
      width: number;
      flip: boolean;
      strength: number;
    },
    seed: number,
  ) {
    const n = SEGMENTS + 1;
    this.pos = new Float32Array(n * 2 * 3);
    const uv = new Float32Array(n * 2 * 2);
    const index: number[] = [];
    for (let i = 0; i < n; i++) {
      const u = 1 - i / SEGMENTS;
      uv.set([u, shape.flip ? 1 : 0, u, shape.flip ? 0 : 1], i * 4);
      if (i < SEGMENTS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geo = new THREE.BufferGeometry();
    const p = new THREE.BufferAttribute(this.pos, 3);
    p.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", p);
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, stripMaterial(map, cover, gain, seed));
    this.mesh.frustumCulled = false;
  }
  /** Which picture it shows: the still (mix 0), its element's clip (1), or between while one gives way to the other. */
  clip(tex: THREE.Texture | null, mix: number) {
    const m = this.mesh.material.uniforms;
    m.uMix.value = tex ? mix : 0;
    if (tex) m.uVid.value = tex;
  }
  /** Lay it from the gem round the centre; `calm` 0 hides it (the gems are still flying). */
  place(gem: THREE.Vector3, center: THREE.Vector3, t: number, calm: number) {
    const s = this.shape;
    const m = this.mesh.material.uniforms;
    m.uTime.value = t;
    m.uOpacity.value = calm * s.strength;
    this.mesh.visible = calm > 0.01;
    if (!this.mesh.visible) return;
    const gx = gem.x - center.x,
      gy = gem.y - center.y,
      gz = gem.z - center.z;
    const r0 = Math.hypot(gx, gy);
    const a0 = Math.atan2(gy, gx);
    const seed = m.uSeed.value as number;
    for (let i = 0; i <= SEGMENTS; i++) {
      const k = i / SEGMENTS;
      // clockwise, swinging wide of the wheel and sinking behind it, with a wave that runs out from the gem
      const a = a0 - k * s.span * (0.6 + 0.4 * calm);
      const wave =
        Math.sin(k * 7 - t * 1.3 + seed) * 0.09 * k + Math.sin(k * 3.1 - t * 0.6 + seed * 2) * 0.12 * k;
      const r = r0 + s.wide * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.62) + wave;
      const z = gz + (s.depth - gz) * k ** 0.8 + Math.sin(k * 5 - t * 0.9 + seed) * 0.12 * k;
      const w = s.width * (0.5 + 0.5 * Math.min(1, k * 5)) * 0.5;
      const cx = Math.cos(a),
        cy = Math.sin(a);
      this.pos.set(
        [
          center.x + cx * (r + w),
          center.y + cy * (r + w),
          center.z + z,
          center.x + cx * (r - w),
          center.y + cy * (r - w),
          center.z + z,
        ],
        i * 6,
      );
    }
    (this.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** One element: a pool of painted pieces and specks, born at its source and carried by the shared current. */
class Stream {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly n: number;
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  private readonly data: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  /** Each one's own lane in the wheel: ring radius and depth it settles toward. */
  readonly lane: Float32Array;
  private cursorPiece = 0;
  private cursorSpeck = 0;
  private owed = 0;
  private owedSpecks = 0;
  readonly source = new THREE.Vector3();
  readonly sourceVel = new THREE.Vector3();
  private readonly prev = new THREE.Vector3();
  private started = false;

  constructor(
    private readonly kind: Kind,
    map: THREE.Texture,
    density: number,
    private readonly rnd: () => number,
  ) {
    this.pieces = Math.round(kind.pieces * density);
    this.n = this.pieces + Math.round(kind.specks * density);
    const n = this.n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.data = new Float32Array(n * 4);
    this.age = new Float32Array(n).fill(1);
    this.life = new Float32Array(n).fill(1);
    this.lane = new Float32Array(n * 2);
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute("position", quad.attributes.position);
    for (const [name, arr, size] of [
      ["iPos", this.pos, 3],
      ["iVel", this.vel, 3],
      ["iData", this.data, 4],
    ] as const) {
      const attr = new THREE.InstancedBufferAttribute(arr, size);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, attr);
    }
    geo.instanceCount = n;
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: map },
          uTime: { value: 0 },
          uCover: { value: kind.cover },
          uGain: { value: kind.gain },
          uJitter: { value: kind.jitter },
          uSpin: { value: kind.spin },
          uSpeck: { value: kind.speck },
        },
        vertexShader: VERT,
        fragmentShader: FRAG,
        ...premultiplied,
      }),
    );
    this.mesh.frustumCulled = false;
  }
  private readonly pieces: number;

  /** Move the source; its speed is what throws a trail behind a flying gem. */
  aim(p: THREE.Vector3, dt: number) {
    this.prev.copy(this.source);
    this.source.copy(p);
    if (this.started && dt > 0) this.sourceVel.subVectors(this.source, this.prev).divideScalar(dt);
    this.started = true;
  }

  private spawn(i: number, speck: boolean, carry: number, wide: number) {
    const r = this.rnd;
    const k = this.kind;
    const spread = speck ? 0.3 : 0.12;
    for (let c = 0; c < 3; c++) {
      this.pos[i * 3 + c] = this.source.getComponent(c) + (r() - 0.5) * spread;
      this.vel[i * 3 + c] = this.sourceVel.getComponent(c) * carry + (r() - 0.5) * (speck ? 1.6 : 0.25);
    }
    this.age[i] = 0;
    this.life[i] = speck ? 1.2 + r() * 2.2 : 3.0 + r() * 2.2;
    // lanes: most follow the wheel through the gems, some cut inside through the rings, some drift wide behind
    const pick = r();
    let ring = 2.5 + (r() - 0.5) * 0.4;
    let depth = 0.7 - r() * 0.9;
    if (pick < 0.16) {
      ring = 1.2 + r() * 0.5;
      depth = -0.7 - r() * 0.6;
    } else if (pick < 0.42) {
      ring = 3.1 + r() * 0.7 * wide;
      depth = -1.2 - r() * 1.2;
    }
    if (speck) ring += (r() - 0.5) * 0.8;
    this.lane[i * 2] = ring;
    this.lane[i * 2 + 1] = depth;
    this.data[i * 4] = speck ? 0.05 + r() ** 2 * 0.12 : k.size[0] + r() ** 1.6 * (k.size[1] - k.size[0]);
    this.data[i * 4 + 2] = speck ? -1 : Math.floor(r() * k.cells);
    this.data[i * 4 + 3] = r();
  }

  step(dt: number, t: number, flow: Flow) {
    // births
    const lifeAvg = 4.1;
    // steady births, plus one for every stretch the source travels, so a flying gem leaves an unbroken trail
    this.owed +=
      (this.pieces / lifeAvg) * dt * flow.loose + ((this.sourceVel.length() * dt) / 0.45) * flow.trail;
    this.owedSpecks += ((this.n - this.pieces) / 2.3) * dt;
    this.owed = Math.min(this.owed, 6);
    while (this.owed >= 1) {
      this.owed -= 1;
      this.spawn(this.cursorPiece, false, flow.carry, flow.scale);
      this.cursorPiece = (this.cursorPiece + 1) % this.pieces;
    }
    while (this.owedSpecks >= 1 && this.n > this.pieces) {
      this.owedSpecks -= 1;
      this.spawn(this.pieces + this.cursorSpeck, true, flow.carry, flow.scale);
      this.cursorSpeck = (this.cursorSpeck + 1) % (this.n - this.pieces);
    }
    const { pos, vel, age, life, lane, data } = this;
    const c = flow.center;
    const drag = Math.min(1, flow.drag * dt);
    for (let i = 0; i < this.n; i++) {
      if (age[i] >= life[i]) {
        data[i * 4 + 1] = 1;
        continue;
      }
      age[i] += dt;
      const x = pos[i * 3] - c.x,
        y = pos[i * 3 + 1] - c.y,
        z = pos[i * 3 + 2] - c.z;
      const r = Math.hypot(x, y) || 1e-3;
      const seed = data[i * 4 + 3];
      const speck = data[i * 4 + 2] < 0;
      // the current: round the wheel clockwise, eased onto its own lane, with a slow churn
      const ring = lane[i * 2] * flow.scale;
      const depth = lane[i * 2 + 1] * flow.scale;
      const along = flow.speed * (0.75 + seed * 0.5) * (speck ? 1.25 : 1);
      const churn = flow.churn * (speck ? 1.8 : 1);
      const fx =
        (y / r) * along -
        (x / r) * ((r - ring) * flow.hold - flow.out) +
        Math.sin(t * 0.9 + seed * 31 + y * 1.3) * churn;
      const fy =
        (-x / r) * along -
        (y / r) * ((r - ring) * flow.hold - flow.out) +
        Math.cos(t * 0.8 + seed * 17 + x * 1.3) * churn;
      const fz = -(z - depth) * flow.hold + Math.sin(t * 0.7 + seed * 23 + (x + y) * 0.9) * churn * 0.7;
      vel[i * 3] += (fx - vel[i * 3]) * drag;
      vel[i * 3 + 1] += (fy - vel[i * 3 + 1]) * drag;
      vel[i * 3 + 2] += (fz - vel[i * 3 + 2]) * drag;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      data[i * 4 + 1] = Math.min(1, age[i] / life[i]);
    }
    const g = this.mesh.geometry;
    (g.attributes.iPos as THREE.InstancedBufferAttribute).needsUpdate = true;
    (g.attributes.iVel as THREE.InstancedBufferAttribute).needsUpdate = true;
    (g.attributes.iData as THREE.InstancedBufferAttribute).needsUpdate = true;
    this.mesh.material.uniforms.uTime.value = t;
  }
}

/** The shared current all elements ride. */
interface Flow {
  center: THREE.Vector3;
  /** Size of the whole wheel: small while it is one core. */
  scale: number;
  speed: number;
  /** How firmly a piece is held to its lane; 0 lets it fly free. */
  hold: number;
  drag: number;
  churn: number;
  /** Share of the source's own speed a newborn piece keeps. */
  carry: number;
  /** 1: a moving source lays a trail; 0: it does not (the sources circling inside the one core). */
  trail: number;
  /** Outward drift, for trails thrown wide. */
  out: number;
  /** Share of the loose pieces born; fewer once the long streams carry the picture. */
  loose: number;
}

interface Lump {
  radius: number;
  depth: number;
  phase: number;
  speed: number;
  rotAxis: THREE.Vector3;
  rotSpeed: number;
  scale: number;
  wob: number;
}

/** A rough lump: every corner of the solid pushed in or out a little, faces left flat. */
function lump(
  geo: THREE.BufferGeometry,
  rnd: () => number,
  amount: number,
  squash = new THREE.Vector3(1, 1, 1),
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const moved = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    const k = moved.get(key) ?? 1 + (rnd() - 0.5) * amount;
    moved.set(key, k);
    pos.setXYZ(i, pos.getX(i) * k * squash.x, pos.getY(i) * k * squash.y, pos.getZ(i) * k * squash.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * The shockwave's cross-section: a narrow crest with a feathered front and a longer, fainter wake behind it, its
 * strength wandering round the circle so it never reads as one flat hoop.
 */
function shockTexture(): THREE.Texture {
  const n = 512;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = (x + 0.5) / (n / 2) - 1,
        py = (y + 0.5) / (n / 2) - 1;
      const a = Math.atan2(py, px);
      const d = Math.hypot(px, py) - (0.95 + 0.004 * Math.sin(a * 7 + 1) + 0.003 * Math.sin(a * 13));
      const crest = Math.exp(-((d / (d > 0 ? 0.011 : 0.016)) ** 2));
      const wake = d < 0 ? 0.13 * Math.exp(-((d / 0.05) ** 2)) : 0;
      const vary = 0.74 + 0.16 * Math.sin(a * 3 + 2) + 0.1 * Math.sin(a * 11 + 4 * Math.sin(a * 2));
      const i = (y * n + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(255 * Math.min(1, (crest * 0.85 + wake) * vary));
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Chaos {
  readonly group = new THREE.Group();
  /** Centre of the mark, which everything turns about. */
  readonly center = new THREE.Vector3(0, 3.3, 0);
  /** World positions of the five gems, W U B R G; whoever owns the gems keeps them current. */
  readonly orbs = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
  /** 0: one big core, all elements wound together. 1: broken, each gem feeds its own element into the wheel. */
  burst = 0;
  /** Below 1 the core is being crushed inward, just before it breaks. */
  squeeze = 1;
  /** 0 to 1: the gems are spinning in, so the elements are let off their lanes and thrown wide. */
  fling = 0;
  /** 0 to 1: the gems are home, so the long painted streams are laid out round the wheel. */
  calm = 0;
  /** Speeds the whole current up. */
  swirl = 1;
  private readonly strips: Strip[][];
  /** The moving streams, when their clips load and play; null keeps the still paintings. */
  private clips: StreamClips | null = null;
  /** One coloured light part-way along each stream, so the gold, the rock and the floor pick up its colour. */
  private readonly lights: THREE.PointLight[] = [];
  private readonly ring: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private ringT = 1;
  /** Index of the gem under the pointer, or -1. */
  hover = -1;
  private readonly lead = [1, 1, 1, 1, 1];
  private readonly streams: Stream[];
  private readonly dust: ReturnType<typeof disc>;
  private readonly dustTilt = new THREE.Group();
  private readonly cores: ReturnType<typeof disc>[];
  private readonly sets: { mesh: THREE.InstancedMesh; lumps: Lump[] }[] = [];
  private readonly bolts: Bolt[] = [];
  private readonly flashes: { sprite: THREE.Sprite; t: number }[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly rnd = mulberry32(21);
  private time = 0;
  private nextFlash = 1;
  private readonly flow: Flow = {
    center: this.center,
    scale: 1,
    speed: 1.6,
    hold: 2.2,
    drag: 1.6,
    churn: 0.5,
    carry: 0.12,
    trail: 0,
    out: 0,
    loose: 1,
  };

  /** `density`: share of the full piece count, lower on phones. */
  constructor(tex: ChaosTextures, density = 1) {
    const rnd = this.rnd;
    // back to front: dust disc, rock and gold, shadow, growth, water, fire, light, the core's own whirl, flashes
    this.dust = disc(tex.dust, 8.6, 0.85, 0.6);
    this.dust.renderOrder = 1;
    this.dustTilt.add(this.dust);
    this.dustTilt.rotation.x = -0.3;
    this.group.add(this.dustTilt);

    const mk = (
      g: THREE.BufferGeometry,
      m: THREE.Material,
      count: number,
      scale: [number, number],
      tint: () => THREE.Color,
    ) => {
      const mesh = new THREE.InstancedMesh(g, m, count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      const lumps: Lump[] = [];
      for (let i = 0; i < count; i++) {
        const radius = 1.3 + rnd() ** 0.8 * 2.6;
        lumps.push({
          radius,
          depth: (rnd() - 0.5) * 0.9,
          phase: rnd() * Math.PI * 2,
          speed: (0.5 + rnd() * 0.3) / Math.sqrt(radius),
          rotAxis: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
          rotSpeed: (rnd() - 0.5) * 2.2,
          scale: scale[0] + rnd() ** 2.2 * (scale[1] - scale[0]),
          wob: rnd() * 10,
        });
        mesh.setColorAt(i, tint());
      }
      this.dustTilt.add(mesh);
      this.sets.push({ mesh, lumps });
    };
    const stone = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    const stoneTints = [
      new THREE.Color(0x8a8078),
      new THREE.Color(0x6e5c4c),
      new THREE.Color(0x9a9088),
      new THREE.Color(0x5a5058),
    ];
    mk(
      lump(new THREE.IcosahedronGeometry(1, 1), rnd, 0.55),
      stone,
      Math.round(55 * density),
      [0.07, 0.3],
      () => stoneTints[Math.floor(rnd() * stoneTints.length)],
    );
    mk(
      lump(new THREE.DodecahedronGeometry(1, 0), rnd, 0.6, new THREE.Vector3(1, 0.7, 0.85)),
      stone,
      Math.round(40 * density),
      [0.06, 0.22],
      () => stoneTints[Math.floor(rnd() * stoneTints.length)],
    );
    const metal = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 1,
      roughness: 0.3,
      flatShading: true,
    });
    const metalTints = [new THREE.Color(0xe8b050), new THREE.Color(0xf0c870), new THREE.Color(0xd09040)];
    mk(
      lump(new THREE.OctahedronGeometry(1, 0), rnd, 0.7, new THREE.Vector3(1, 0.3, 0.6)),
      metal,
      Math.round(45 * density),
      [0.07, 0.24],
      () => metalTints[Math.floor(rnd() * metalTints.length)],
    );
    mk(
      lump(new THREE.TetrahedronGeometry(1, 0), rnd, 0.6, new THREE.Vector3(0.45, 1.2, 0.3)),
      metal,
      Math.round(30 * density),
      [0.06, 0.2],
      () => metalTints[Math.floor(rnd() * metalTints.length)],
    );

    const order = [2, 4, 1, 3, 0];
    // per element: a wide faint stream far behind, then the main one from its gem toward the next
    const stripCover = STRIP_COVER;
    const stripGain = STRIP_GAIN;
    this.strips = KINDS.map((_, i) => [
      new Strip(
        tex.strips[i],
        stripCover[i],
        stripGain[i] * 0.7,
        { span: 2.5, wide: 1.5, depth: -2.4, width: 2.5, flip: true, strength: 0.6 },
        i * 1.7 + 4,
      ),
      new Strip(
        tex.strips[i],
        stripCover[i],
        stripGain[i],
        { span: 1.55, wide: 0.55, depth: -0.7, width: 1.75, flip: false, strength: 1 },
        i * 2.3,
      ),
    ]);
    this.strips.forEach((pair, i) => {
      pair.forEach((s, layer) => {
        const u = s.mesh.material.uniforms;
        u.uKey.value = CLIP_KEY[i];
        u.uWarp.value = CLIP_WARP[i];
        u.uVidUv.value = CLIP_UV[layer];
        u.uTear.value = CLIP_TEAR[layer];
        u.uTint.value = CLIP_TINT[i];
      });
    });
    for (const layer of [0, 1]) {
      order.forEach((i, n) => {
        const mesh = this.strips[i][layer].mesh;
        mesh.renderOrder = 2 + layer * 0.5 + n * 0.05;
        this.group.add(mesh);
      });
    }
    this.streams = KINDS.map((k, i) => new Stream(k, tex.elements[i], density, mulberry32(100 + i)));
    order.forEach((i, n) => {
      this.streams[i].mesh.renderOrder = 3 + n;
      this.group.add(this.streams[i].mesh);
    });

    const lightCols = [0xfff0d0, 0x3fa8ff, 0x9a40ff, 0xff6a1a, 0x58e060];
    for (const col of lightCols) {
      const l = new THREE.PointLight(col, 0, 0, 1.5);
      this.lights.push(l);
      this.group.add(l);
    }
    // the shockwave when the core breaks: a thin ring of light racing outward, soft on both sides
    this.ring = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({
        map: shockTexture(),
        color: new THREE.Color(1.35, 1.05, 0.7),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide,
      }),
    );
    this.ring.renderOrder = 10;
    this.group.add(this.ring);
    this.cores = [disc(tex.core, 6.4, 0.75, 0.62), disc(tex.core, 4.0, 0.4, 0.4)];
    this.cores.forEach((c, i) => {
      c.renderOrder = 8 + i;
      this.group.add(c);
    });

    const boltCols = [MANA.w, MANA.u, MANA.r, MANA.g, GOLD, MANA.b];
    for (let i = 0; i < 4; i++) {
      const b = new Bolt(boltCols[i % boltCols.length], 1.6, 18, 3.2);
      b.opacity = 0;
      this.bolts.push(b);
      this.group.add(b.line);
    }
    for (let i = 0; i < 6; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tex.glow,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          transparent: true,
          opacity: 0,
        }),
      );
      sprite.renderOrder = 11;
      this.flashes.push({ sprite, t: 1 });
      this.group.add(sprite);
    }
  }

  /** The ring that races out when the core breaks. */
  shockwave(): void {
    this.ringT = 0;
  }

  /**
   * Start the five stream clips loading, behind the gate (`lite`: the smaller ones). `?streams=still` keeps the still
   * paintings, as does a browser that cannot play WebM VP9.
   */
  playClips(renderer: THREE.WebGLRenderer, base: string, lite: boolean): void {
    if (this.clips || new URLSearchParams(location.search).get("streams") === "still") return;
    if (!document.createElement("video").canPlayType('video/webm; codecs="vp9"')) return;
    this.clips = new StreamClips(renderer, base, lite);
  }

  /** On the lowest quality step the streams go back to the still paintings (and their clips rest). */
  set stills(on: boolean) {
    if (this.clips) this.clips.stills = on;
  }

  dispose(): void {
    this.clips?.dispose();
    this.clips = null;
  }

  /** Everything shown once, so the first real use of each material and picture costs nothing later. */
  warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, tex: ChaosTextures): void {
    const hidden: THREE.Object3D[] = [];
    this.group.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    for (const t of [...tex.elements, ...tex.strips, tex.dust, tex.core, tex.glow]) renderer.initTexture(t);
    // a real draw, into a scrap target: programs are built and the pictures are on the card before the gate shows
    const scrap = new THREE.WebGLRenderTarget(64, 64);
    renderer.setRenderTarget(scrap);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    scrap.dispose();
    for (const o of hidden) o.visible = false;
  }

  update(dt: number): void {
    this.time += dt * this.swirl;
    const t = this.time;
    const b = Math.max(0, Math.min(1, this.burst));
    const sdt = dt * (0.6 + 0.4 * this.swirl);
    // one core: a tight, fast ball. Broken: the wide slow wheel.
    const scale = (0.42 + 0.58 * b) * this.squeeze;
    const f = this.flow;
    f.scale = scale;
    f.speed = (2.6 - 1.3 * b) * (0.7 + 0.3 * this.swirl);
    f.hold = 2.2 * (1 - this.fling * 0.92);
    f.drag = 1.6 * (1 - this.fling * 0.8);
    f.churn = 0.35 + this.fling * 0.25;
    f.trail = b;
    f.out = this.fling * 5.5;
    f.loose = 1 - 0.55 * this.calm;
    this.clips?.step(dt, this.burst > 0.5, this.calm);
    this.strips.forEach((pair, i) => {
      const clip = this.clips?.clips[i];
      for (const s of pair) {
        s.place(this.orbs[i], this.center, t, this.calm);
        s.clip(clip?.ready ? clip.tex : null, clip?.mix ?? 0);
      }
      // the stream's light sits a quarter-turn on from its gem, a little in front, and flickers with it
      const gx = this.orbs[i].x - this.center.x,
        gy = this.orbs[i].y - this.center.y;
      // pushed outward and a little back, so it reaches the pillars and walls on its own side of the hall
      const a = Math.atan2(gy, gx) - 0.65;
      const r = Math.hypot(gx, gy) + 2.2;
      const l = this.lights[i];
      // kept well off the floor, or the polished stone shows it as a hot spot
      l.position.set(
        this.center.x + Math.cos(a) * r,
        Math.max(3.0, this.center.y + Math.sin(a) * r),
        this.center.z - 1.6,
      );
      const flick =
        i === 3
          ? 0.75 + 0.25 * Math.sin(t * 11 + Math.sin(t * 5.3) * 2)
          : 0.88 + 0.12 * Math.sin(t * 1.3 + i * 1.7);
      // the gem under the pointer takes the hall; the others step back
      const lead = this.hover < 0 ? 1 : this.hover === i ? 2.6 : 0.35;
      this.lead[i] += (lead - this.lead[i]) * Math.min(1, dt * 4);
      l.intensity =
        [30, 40, 36, 44, 34][i] *
        (this.calm * flick * this.lead[i] + (1 - this.ringT) ** 2 * 1.1 * (this.ringT < 1 ? 1 : 0));
    });
    if (this.ringT < 1) {
      this.ringT = Math.min(1, this.ringT + dt / 0.9);
      const k = 1 - (1 - this.ringT) ** 3;
      this.ring.position.copy(this.center);
      this.ring.position.z += 0.6;
      this.ring.scale.setScalar(0.4 + k * 15);
      this.ring.material.opacity = (1 - this.ringT) ** 1.5;
    }
    this.ring.visible = this.ringT < 1;
    const src = new THREE.Vector3();
    this.streams.forEach((s, i) => {
      // while it is one core the five sources circle close inside it
      const a = t * 2.4 + (i / 5) * Math.PI * 2;
      src
        .set(Math.cos(a) * 0.55 * scale, Math.sin(a) * 0.55 * scale, Math.sin(a * 1.3) * 0.3)
        .add(this.center)
        .lerp(this.orbs[i], b);
      s.aim(src, dt);
      s.step(sdt, t, f);
    });

    // rock and gold in the dust disc: tucked inside the core at first, spread out behind the mark afterwards
    const back = -2.1 * b;
    this.dustTilt.position.copy(this.center);
    this.dustTilt.position.z += back;
    this.dust.rotation.z -= dt * 0.16 * this.swirl;
    this.dust.scale.setScalar(scale);
    this.dust.material.uniforms.uTime.value = t;
    this.dust.material.uniforms.uTwist.value = Math.sin(t * 0.2) * 0.35;
    const some: THREE.Vector3[] = [];
    const q = new THREE.Quaternion();
    for (const { mesh, lumps } of this.sets) {
      for (let i = 0; i < lumps.length; i++) {
        const l = lumps[i];
        const a = l.phase - t * l.speed;
        const r = l.radius * scale * (1 + Math.sin(t * 0.5 + l.wob) * 0.06);
        this.dummy.position.set(Math.cos(a) * r, Math.sin(a) * r, l.depth * (0.5 + 0.5 * b));
        q.setFromAxisAngle(l.rotAxis, t * l.rotSpeed + l.wob);
        this.dummy.quaternion.copy(q);
        this.dummy.scale.setScalar(l.scale * (0.55 + 0.45 * b));
        this.dummy.updateMatrix();
        mesh.setMatrixAt(i, this.dummy.matrix);
        if (i % 13 === 0) some.push(this.dummy.position.clone().applyMatrix4(this.dustTilt.matrixWorld));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    // the core's own painted whirl: two layers turning at different rates; it flares and is gone when the core breaks
    this.cores.forEach((c, i) => {
      c.position.copy(this.center);
      c.position.z += 0.2 + i * 0.25;
      c.rotation.z -= dt * (i ? -0.5 : 0.75) * this.swirl;
      c.scale.setScalar((0.55 + 0.45 * this.squeeze) * (1 + b * 1.6));
      c.visible = b < 0.99;
      c.material.uniforms.uOpacity.value = (1 - b) ** 2;
      c.material.uniforms.uTwist.value = (i ? -1 : 1) * (0.6 + Math.sin(t * 0.6 + i) * 0.5);
      c.material.uniforms.uTime.value = t;
    });

    // arcs between pieces of the current, and flashes at the gems where one element runs into the next
    for (const bolt of this.bolts) {
      if (this.rnd() < 0.1) {
        const s1 = this.streams[Math.floor(this.rnd() * 5)];
        const s2 = this.streams[Math.floor(this.rnd() * 5)];
        const i1 = Math.floor(this.rnd() * s1.n) * 3;
        const i2 = Math.floor(this.rnd() * s2.n) * 3;
        const p1 = new THREE.Vector3(s1.pos[i1], s1.pos[i1 + 1], s1.pos[i1 + 2]);
        const p2 = new THREE.Vector3(s2.pos[i2], s2.pos[i2 + 1], s2.pos[i2 + 2]);
        const d = p1.distanceTo(p2);
        if (d > 0.4 && d < 2.6 * scale + 0.6 && p1.lengthSq() > 0.01 && p2.lengthSq() > 0.01) {
          bolt.update(p1, p2, 0.6);
          bolt.opacity = 0.9;
        }
      } else bolt.opacity = Math.max(0, bolt.mat.opacity - dt * 5);
    }
    this.nextFlash -= dt;
    if (this.nextFlash <= 0) {
      this.nextFlash = 0.25 + this.rnd() * 0.9;
      const fl = this.flashes.find((x) => x.t >= 1);
      if (fl) {
        const i = Math.floor(this.rnd() * 5);
        fl.t = 0;
        fl.sprite.position.copy(
          b > 0.5 ? this.orbs[i] : (some[Math.floor(this.rnd() * some.length)] ?? this.center),
        );
        fl.sprite.position.x += (this.rnd() - 0.5) * 0.5;
        fl.sprite.position.y += (this.rnd() - 0.5) * 0.5;
        (fl.sprite.material as THREE.SpriteMaterial).color
          .copy(KINDS[i].speck)
          .lerp(new THREE.Color(1.5, 1.4, 1.2), 0.5);
        fl.sprite.userData.size = 0.7 + this.rnd() * 1.1;
      }
    }
    for (const fl of this.flashes) {
      if (fl.t >= 1) continue;
      fl.t = Math.min(1, fl.t + dt * 4.5);
      fl.sprite.material.opacity = Math.sin(Math.PI * fl.t) ** 2 * 0.9;
      fl.sprite.scale.setScalar((fl.sprite.userData.size as number) * (0.5 + fl.t));
    }
  }
}
