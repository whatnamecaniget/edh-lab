import * as THREE from "three";
import { mulberry32 } from "./fx";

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
export const small = (img: string) => img.replace("/normal/", "/small/");
export const large = (img: string) => img.replace("/normal/", "/large/");

const ROUNDED = /* glsl */ `
  float cardSdf(vec2 uv, float r){
    vec2 p = (uv - 0.5) * vec2(1.0, 1.396);
    vec2 q = abs(p) - (vec2(0.5, 0.698) - r);
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y); }
  float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a*noise(p); p *= 2.03; a *= 0.5; } return v; }
  vec3 cardBack(vec2 uv){
    float d = cardSdf(uv, 0.045);
    vec3 c = vec3(0.05, 0.04, 0.09);
    float border = smoothstep(-0.035, -0.03, d) - smoothstep(-0.02, -0.015, d);
    float ring = abs(length((uv - 0.5) * vec2(1.0, 1.396)) - 0.22);
    c += vec3(0.9, 0.62, 0.3) * (border * 0.9 + smoothstep(0.012, 0.0, ring) * 0.7);
    return c;
  }
`;

/** One card with its own texture: rounded corners, dark back, optional holo sheen and dissolve. */
export function cardMaterial(map: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uHas: { value: map ? 1 : 0 },
      uHolo: { value: 0 },
      uTime: { value: 0 },
      uTilt: { value: new THREE.Vector2() },
      uDiss: { value: 0 },
      uBright: { value: 0.95 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uHas, uHolo, uTime, uDiss, uBright; uniform vec2 uTilt; varying vec2 vUv;
      ${ROUNDED}
      vec3 hue(float h){ return clamp(abs(mod(h*6.0 + vec3(0,4,2), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
      void main(){
        if (cardSdf(vUv, 0.045) > 0.0) discard;
        float n = fbm(vUv * 5.0 + 3.1);
        if (n < uDiss) discard;
        vec3 col;
        if (!gl_FrontFacing) col = cardBack(vec2(1.0 - vUv.x, vUv.y));
        else if (uHas > 0.5) col = texture2D(uMap, vUv).rgb * uBright;
        else col = cardBack(vUv);
        if (uHolo > 0.0 && gl_FrontFacing) {
          float h = vUv.x * 1.3 + vUv.y * 0.7 + uTilt.x * 1.5 + uTilt.y + fbm(vUv * 3.0) * 0.6;
          float l = dot(col, vec3(0.299, 0.587, 0.114));
          col += hue(h) * uHolo * 0.28 * smoothstep(0.15, 0.7, l);
          col += vec3(1.0) * pow(max(0.0, 1.0 - abs(vUv.x - 0.5 - uTilt.x) * 3.0), 6.0) * uHolo * 0.12;
        }
        float edge = smoothstep(uDiss + 0.07, uDiss, n) * step(0.001, uDiss);
        col = mix(col, vec3(4.0, 1.6, 0.4), edge);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide,
  });
}

/** A glowing magic outline drawn on a plane slightly bigger than the card. */
export function outlineMesh(color = new THREE.Color(1.0, 0.7, 0.3)): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: color }, uAmt: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uAmt; uniform vec3 uColor; varying vec2 vUv;
      ${ROUNDED}
      void main(){
        vec2 uv = (vUv - 0.5) * 1.3 + 0.5;
        float d = cardSdf(uv, 0.05);
        float flick = 0.65 + 0.35 * fbm(vec2(atan(uv.y - 0.5, uv.x - 0.5) * 3.0, uTime * 1.5));
        float g = exp(-abs(d) * 90.0) * 2.4 + exp(-max(d, 0.0) * 18.0) * 0.5 * step(0.0, d);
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

export function cardMesh(img: string | null): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W, CARD_H), cardMaterial(null));
  if (img)
    loadTexture(img).then((t) => {
      mesh.material.uniforms.uMap.value = t;
      mesh.material.uniforms.uHas.value = 1;
    });
  return mesh;
}

/** All collection cards in one draw call: a 28 x 20 atlas of Scryfall small images. */
export class CardSwarm {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly count: number;
  readonly diss: Float32Array;
  readonly dissTarget: Float32Array;
  readonly hover: Float32Array;
  private readonly aDiss: THREE.InstancedBufferAttribute;
  private readonly aHover: THREE.InstancedBufferAttribute;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private dirty = false;
  private lastUpload = 0;
  loaded = 0;
  static COLS = 28;
  static ROWS = 20;
  static CW = 146;
  static CH = 204;

  constructor(cards: ProtoCard[]) {
    this.count = Math.min(cards.length, CardSwarm.COLS * CardSwarm.ROWS);
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.canvas.height = 4096;
    this.ctx = this.canvas.getContext("2d") as CanvasRenderingContext2D;
    this.ctx.fillStyle = "#000";
    this.ctx.fillRect(0, 0, 4096, 4096);
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    const geo = new THREE.PlaneGeometry(CARD_W, CARD_H);
    const cell = new Float32Array(this.count * 2);
    const seed = new Float32Array(this.count);
    const rnd = mulberry32(9);
    for (let i = 0; i < this.count; i++) {
      cell[i * 2] = i % CardSwarm.COLS;
      cell[i * 2 + 1] = Math.floor(i / CardSwarm.COLS);
      seed[i] = rnd();
    }
    this.diss = new Float32Array(this.count);
    this.dissTarget = new Float32Array(this.count);
    this.hover = new Float32Array(this.count);
    this.aDiss = new THREE.InstancedBufferAttribute(this.diss, 1);
    this.aHover = new THREE.InstancedBufferAttribute(this.hover, 1);
    geo.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 2));
    geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 1));
    geo.setAttribute("aDiss", this.aDiss);
    geo.setAttribute("aHover", this.aHover);
    const loadedArr = new Float32Array(this.count);
    geo.setAttribute("aLoaded", new THREE.InstancedBufferAttribute(loadedArr, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uAtlas: { value: this.tex },
        uCell: { value: new THREE.Vector2(CardSwarm.CW / 4096, CardSwarm.CH / 4096) },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec2 aCell; attribute float aSeed, aDiss, aHover, aLoaded;
        varying vec2 vUv; varying vec2 vCell; varying float vSeed, vDiss, vHover, vLoaded;
        void main(){
          vUv = uv; vCell = aCell; vSeed = aSeed; vDiss = aDiss; vHover = aHover; vLoaded = aLoaded;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas; uniform vec2 uCell; uniform float uTime;
        varying vec2 vUv; varying vec2 vCell; varying float vSeed, vDiss, vHover, vLoaded;
        ${ROUNDED}
        void main(){
          float d = cardSdf(vUv, 0.045);
          if (d > 0.0) discard;
          float n = fbm(vUv * 5.0 + vSeed * 17.0);
          if (n < vDiss) discard;
          vec3 col;
          if (!gl_FrontFacing || vLoaded < 0.5) col = cardBack(vUv);
          else {
            vec2 uv = (vCell + vec2(vUv.x, 1.0 - vUv.y)) * uCell;
            uv.y = 1.0 - uv.y;
            col = texture2D(uAtlas, uv).rgb * 0.92;
          }
          float rim = smoothstep(-0.03, 0.0, d);
          col += vec3(1.2, 0.8, 0.35) * rim * vHover * 2.5;
          col *= 1.0 + vHover * 0.12;
          float edge = smoothstep(vDiss + 0.08, vDiss, n) * step(0.001, vDiss);
          col = mix(col, vec3(4.0, 1.5, 0.35), edge);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // the cards move every frame, and three computes an instanced mesh's bounds only once: give it a fixed sphere
    // wide enough for every view, or only the cards near the middle can be hovered and clicked
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
    this.load(cards, loadedArr, geo.getAttribute("aLoaded") as THREE.InstancedBufferAttribute);
  }

  private load(cards: ProtoCard[], loadedArr: Float32Array, attr: THREE.InstancedBufferAttribute) {
    let next = 0;
    const worker = async () => {
      while (next < this.count) {
        const i = next++;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = small(cards[i].img);
        try {
          await img.decode();
          const x = (i % CardSwarm.COLS) * CardSwarm.CW;
          const y = Math.floor(i / CardSwarm.COLS) * CardSwarm.CH;
          this.ctx.drawImage(img, x, y, CardSwarm.CW, CardSwarm.CH);
          loadedArr[i] = 1;
          attr.needsUpdate = true;
          this.loaded++;
          this.dirty = true;
        } catch {
          /* leave the card back */
        }
      }
    };
    for (let k = 0; k < 10; k++) worker();
  }

  update(now: number, dt: number): void {
    if (this.dirty && now - this.lastUpload > 0.35) {
      this.tex.needsUpdate = true;
      this.dirty = false;
      this.lastUpload = now;
    }
    let changed = false;
    for (let i = 0; i < this.count; i++) {
      const tgt = this.dissTarget[i];
      const cur = this.diss[i];
      if (cur !== tgt) {
        const step = dt * 0.9;
        this.diss[i] = tgt > cur ? Math.min(tgt, cur + step) : Math.max(tgt, cur - step);
        changed = true;
      }
    }
    if (changed) this.aDiss.needsUpdate = true;
    this.aHover.needsUpdate = true;
    this.mesh.material.uniforms.uTime.value = now;
  }
}
