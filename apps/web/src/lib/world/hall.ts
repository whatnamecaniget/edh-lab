import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Wordmark, type WordmarkAssets } from "./wordmark";
import { Bolt, GOLD, MANA, circleTexture, glowTexture, makeParticles, mulberry32 } from "./fx";

export interface Textures {
  slate: THREE.Texture;
  gold: THREE.Texture;
  brass: THREE.Texture;
  wordmark: WordmarkAssets;
  glow: THREE.Texture;
  circle: THREE.Texture;
  /** The same circle in the three parts that turn on the hall floor: runes, star, centre. */
  circleLayers: THREE.Texture[];
  /** Gyroscope model: frame, ring_outer > ring_mid > ring_inner > socket_0..4. */
  gyro: THREE.Object3D;
}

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
      new THREE.MeshBasicMaterial({ map, color: GOLD.clone().multiplyScalar(0.95), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    circle.rotation.x = -Math.PI / 2;
    circle.position.y = 0.02 + i * 0.001;
    circle.name = `circle-${i}`;
    g.add(circle);
  });
  return g;
}

export function makeRoom(tex: Textures): THREE.Group {
  const g = new THREE.Group();
  const slate = tex.slate.clone();
  slate.wrapS = slate.wrapT = THREE.RepeatWrapping;
  slate.repeat.set(9, 2);
  slate.needsUpdate = true;
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 24, 22, 64, 1, true),
    new THREE.MeshStandardMaterial({ map: slate, color: 0x2a2734, roughness: 0.95, side: THREE.BackSide }),
  );
  wall.position.y = 10;
  g.add(wall);
  const pillarMat = new THREE.MeshStandardMaterial({ map: slate, color: 0x34303e, roughness: 0.9 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.05, 22, 20), pillarMat);
    p.position.set(Math.cos(a) * 20.5, 10, Math.sin(a) * 20.5);
    g.add(p);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.6, 2.6), pillarMat);
    cap.position.set(p.position.x, 0.3, p.position.z);
    g.add(cap);
  }
  return g;
}

/** The gyroscope mark (modelled in Blender: edh-lab-art/blender/gyroscope.blend) around a blazing core. */
export class Gyro {
  readonly group = new THREE.Group();
  /** Gimbal pivots, outer to inner; each one's pins sit on the axis it turns about. */
  readonly rings: THREE.Object3D[] = [];
  /** Five glowing inlets on the inner ring where the energy enters. */
  readonly sockets: THREE.Object3D[] = [];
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
    for (let i = 0; i < 5; i++) {
      const s = model.getObjectByName(`socket_${i}`);
      if (s) this.sockets.push(s);
    }
    this.core = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 32, 16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.55, 1.1) }),
    );
    this.group.add(this.core);
    this.halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex.glow, color: new THREE.Color(0.9, 0.65, 0.4), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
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

interface Piece {
  axis: THREE.Vector3;
  u: THREE.Vector3;
  v: THREE.Vector3;
  r: number;
  phase: number;
  speed: number;
  wob: number;
  rotAxis: THREE.Vector3;
  rotSpeed: number;
  scale: number;
}

/** The congested magical chaos: hundreds of artifacts, crystals and glowing motes tangled with elemental streams. */
export class Chaos {
  readonly group = new THREE.Group();
  center = new THREE.Vector3(0, 3.2, 0);
  radius = 1;
  swirl = 1;
  private readonly sets: { mesh: THREE.InstancedMesh; pieces: Piece[] }[] = [];
  private readonly streams: ReturnType<typeof makeParticles>;
  private readonly smoke: ReturnType<typeof makeParticles>;
  private readonly bolts: Bolt[] = [];
  private readonly dummy = new THREE.Object3D();
  private time = 0;
  private readonly rnd = mulberry32(21);
  constructor() {
    const rnd = this.rnd;
    const palette = [MANA.w, MANA.u, MANA.b, MANA.r, MANA.g, GOLD];
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number, scale: [number, number], colorize?: (i: number) => THREE.Color) => {
      const mesh = new THREE.InstancedMesh(geo, mat, count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      const pieces: Piece[] = [];
      for (let i = 0; i < count; i++) {
        const axis = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
        const u = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(axis).normalize();
        const v = new THREE.Vector3().crossVectors(axis, u);
        pieces.push({
          axis, u, v,
          r: 0.35 + rnd() ** 0.7 * 0.65,
          phase: rnd() * Math.PI * 2,
          speed: (0.25 + rnd() * 0.6) * (rnd() < 0.5 ? 1 : -1),
          wob: rnd() * 10,
          rotAxis: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
          rotSpeed: (rnd() - 0.5) * 3,
          scale: scale[0] + rnd() * (scale[1] - scale[0]),
        });
        if (colorize) mesh.setColorAt(i, colorize(i));
      }
      this.group.add(mesh);
      this.sets.push({ mesh, pieces });
    };
    const motes = new THREE.MeshBasicMaterial({ color: 0xffffff });
    mk(new THREE.SphereGeometry(1, 12, 8), motes, 35, [0.05, 0.12], () => palette[Math.floor(rnd() * palette.length)].clone().multiplyScalar(1.1 + rnd() * 1.1));
    const crystal = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.1, roughness: 0.08, flatShading: true, emissive: 0x1a1426 });
    mk(new THREE.IcosahedronGeometry(1, 0), crystal, 55, [0.08, 0.26], () => palette[Math.floor(rnd() * palette.length)].clone().lerp(new THREE.Color(1, 1, 1), 0.35));
    const gold = new THREE.MeshStandardMaterial({ color: 0xe0a650, metalness: 1, roughness: 0.25, flatShading: true });
    mk(new THREE.OctahedronGeometry(1, 0), gold, 35, [0.07, 0.2]);
    const brass = new THREE.MeshStandardMaterial({ color: 0xc89350, metalness: 1, roughness: 0.3 });
    mk(new THREE.TorusGeometry(1, 0.12, 8, 32), brass, 22, [0.12, 0.34]);
    const obsidian = new THREE.MeshStandardMaterial({ color: 0x0b0910, metalness: 0.4, roughness: 0.08, flatShading: true });
    const shard = new THREE.TetrahedronGeometry(1, 0);
    shard.scale(0.5, 1.6, 0.5);
    mk(shard, obsidian, 50, [0.08, 0.28]);
    const stone = new THREE.MeshStandardMaterial({ color: 0x55505e, roughness: 0.9, flatShading: true });
    mk(new THREE.DodecahedronGeometry(1, 0), stone, 18, [0.1, 0.22]);

    this.streams = makeParticles({
      count: 2000,
      colors: [MANA.r.clone().multiplyScalar(0.9), new THREE.Color(0.9, 0.35, 0.08), MANA.g.clone().multiplyScalar(0.7), MANA.u.clone().multiplyScalar(0.8), MANA.w.clone().multiplyScalar(0.7), GOLD.clone().multiplyScalar(0.8), MANA.b.clone().multiplyScalar(0.9)],
      mode: "stream",
      size: 4,
      seed: 4,
    });
    this.group.add(this.streams);
    this.smoke = makeParticles({ count: 500, colors: [new THREE.Color(0.02, 0.015, 0.03)], mode: "smoke", size: 60, seed: 8 });
    this.group.add(this.smoke);
    const boltCols = [MANA.w, MANA.u, MANA.r, MANA.g, GOLD, MANA.b];
    for (let i = 0; i < 3; i++) {
      const b = new Bolt(boltCols[i % boltCols.length], 1.6, 18, 3.5);
      this.bolts.push(b);
      this.group.add(b.line);
    }
  }
  update(dt: number): void {
    this.time += dt * this.swirl;
    const t = this.time;
    const R = this.radius;
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const someWorld: THREE.Vector3[] = [];
    for (const set of this.sets) {
      const { mesh, pieces } = set;
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        const a = p.phase + t * p.speed;
        const rr = p.r * R * (1 + Math.sin(t * 0.7 + p.wob) * 0.12);
        pos.copy(p.u).multiplyScalar(Math.cos(a) * rr).addScaledVector(p.v, Math.sin(a) * rr);
        pos.y *= 0.8;
        pos.add(this.center);
        q.setFromAxisAngle(p.rotAxis, t * p.rotSpeed + p.wob);
        this.dummy.position.copy(pos);
        this.dummy.quaternion.copy(q);
        this.dummy.scale.setScalar(p.scale * Math.min(1, 0.45 + R * 0.25));
        this.dummy.updateMatrix();
        mesh.setMatrixAt(i, this.dummy.matrix);
        if (i % 37 === 0) someWorld.push(pos.clone());
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const m of [this.streams, this.smoke]) {
      m.material.uniforms.uTime.value = t;
      m.material.uniforms.uCenter.value.copy(this.center);
      m.material.uniforms.uSpread.value = R * 1.05;
    }
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i];
      if (this.rnd() < 0.18) {
        const a = someWorld[Math.floor(this.rnd() * someWorld.length)];
        const c = someWorld[Math.floor(this.rnd() * someWorld.length)];
        if (a && c && a.distanceTo(c) < R * 1.4) {
          b.update(a, c, 0.6);
          b.opacity = 1;
        }
      } else b.opacity = Math.max(0, b.mat.opacity - dt * 4);
    }
  }
}

/** The mark: gyroscope, five orbs in a pentagon in front of it, energy along the edges and into the core, the wordmark below. */
export class Mark {
  readonly group = new THREE.Group();
  readonly gyro: Gyro;
  readonly orbs: THREE.Mesh[] = [];
  readonly orbGlows: THREE.Sprite[] = [];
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
    ORB_KEYS.forEach((k, i) => {
      const col = MANA[k];
      const mat = new THREE.MeshPhysicalMaterial({
        color: k === "b" ? 0x120a1c : col,
        emissive: col.clone().multiplyScalar(k === "b" ? 0.35 : 0.55),
        roughness: 0.12,
        metalness: 0.0,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
      });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 48, 24), mat);
      orb.userData.index = i;
      const a = ORB_ANGLES[i];
      const home = new THREE.Vector3(Math.cos(a) * 2.45, Math.sin(a) * 2.45, 1.15);
      this.orbHome.push(home);
      this.group.add(orb);
      this.orbs.push(orb);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.glow, color: col.clone().multiplyScalar(0.7), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      glow.scale.setScalar(1.4);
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
  update(dt: number, t: number): void {
    this.gyro.update(dt, t);
    const s = Math.max(0.0001, this.appear);
    this.gyro.group.scale.setScalar(s);
    const core = new THREE.Vector3();
    for (let i = 0; i < 5; i++) {
      this.hoverAmt[i] += ((this.hovered === i ? 1 : 0) - this.hoverAmt[i]) * Math.min(1, dt * 8);
      const h = this.hoverAmt[i];
      const o = this.orbs[i];
      const home = this.orbHome[i];
      o.position.copy(home).multiplyScalar(this.orbOut);
      o.position.y += Math.sin(t * 1.3 + i * 1.7) * 0.06 * this.orbOut;
      o.position.z += h * 0.35;
      o.scale.setScalar(Math.max(0.0001, this.orbOut) * (1 + h * 0.35));
      o.rotation.y += dt * 0.6;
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
    new THREE.TextureLoader().load(url, (t) => {
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      res(t);
    }, undefined, rej),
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
  const [model, meta, letters, lettersNormal, stone, stoneNormal, gyro, coreGlow, coreHalo, halo] = await Promise.all([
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
  const [carve, carveSoft] = await Promise.all([loadTex(`${dir}/wm-carve.webp`, false), loadTex(`${dir}/wm-carve-soft.webp`, false)]);
  return { model, meta, maps: { letters, lettersNormal, stone, stoneNormal, gyro, coreGlow, coreHalo, halo, carve, carveSoft } };
}

/** `lite`: the gyroscope copy with a quarter of the triangles, for phones and tablets. */
export async function loadTextures(base: string, lite = false): Promise<Textures> {
  const [[slate, gold, brass], gyro, wordmark] = await Promise.all([
    Promise.all(["slate", "gold", "brass"].map((n) => loadTex(`${base}/proto/${n}.jpg`))),
    loadModel(`${base}/proto/${lite ? "gyroscope-lite" : "gyroscope"}.glb`, base),
    loadWordmark(base),
  ]);
  gyro.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.name === "socket") m.emissiveIntensity = 5;
  });
  return { slate, gold, brass, wordmark, glow: glowTexture(), circle: circleTexture(), circleLayers: (["runes", "star", "core"] as const).map((l) => circleTexture(2048, 3, l)), gyro };
}
