import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ChaosTextures } from "./chaos";
import { Bolt, circleTexture, GOLD, glowTexture, MANA } from "./fx";
import type { RoomTextures } from "./room";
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

export function floorWithCircle(tex: Textures, radius = 26, circleSize = 13): THREE.Group {
  const g = new THREE.Group();
  const slate = tex.slate.clone();
  slate.wrapS = slate.wrapT = THREE.RepeatWrapping;
  slate.repeat.set(10, 10);
  slate.needsUpdate = true;
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 96),
    new THREE.MeshStandardMaterial({ map: slate, color: 0x3a3742, roughness: 0.92, metalness: 0.05 }),
  );
  floor.rotation.x = -Math.PI / 2;
  g.add(floor);
  tex.circleLayers.forEach((map, i) => {
    const circle = new THREE.Mesh(
      new THREE.PlaneGeometry(circleSize, circleSize),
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
  return g;
}

/**
 * Worn, polished stone: coloured lights slide across it. The sheen on plain stone is the colour of the light (the
 * hall's blue rim light); `sheen` (0 to 1) gives it the stone's own colour instead, and `own` lets the stone show a little of
 * that colour whatever the light, for a floor with a tone of its own (the light everywhere is blue, so tint alone does not show).
 */
export function polishFloor(floor: THREE.Group, color = 0x2c2b38, sheen = 0.15, own = 0): void {
  const slab = (floor.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
  slab.color.set(color);
  slab.roughness = 0.6;
  slab.metalness = sheen;
  if (own > 0) {
    slab.emissive.set(color);
    slab.emissiveIntensity = own;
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
    (c.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(t * 1.2) * 0.08 + boost;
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
  const [pillar, pillarGlow, pillarNormal] = await Promise.all([
    loadTex(`${base}/proto/hall-pillar.webp`),
    loadTex(`${base}/proto/hall-pillar-glow.webp`),
    loadTex(`${base}/proto/hall-pillar-n.webp`, false),
  ]);
  const room: RoomTextures = { pillar, pillarGlow, pillarNormal };
  return {
    slate,
    brass,
    wordmark,
    chaos,
    room,
    glow,
    circleLayers: (["runes", "star", "core"] as const).map((l) => circleTexture(2048, 3, l)),
    gyro,
  };
}
