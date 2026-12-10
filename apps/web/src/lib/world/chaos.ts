import * as THREE from "three";
import { Bolt, GOLD, MANA, makeParticles, mulberry32 } from "./fx";

/**
 * The magical chaos behind the mark: deconstructed matter, not objects. Light, water, dark, sparks and leaves each
 * drift to their own orb (W U B R G) when they pass near it; earth, rock and metal stay mixed through the swirl.
 */

/** Sprite kinds, in orb order first: 0 light, 1 water, 2 dark, 3 spark, 4 leaf; then 5 earth, which has no orb. */
const KINDS: { count: number; size: [number, number] }[] = [
  { count: 240, size: [0.08, 0.22] },
  { count: 380, size: [0.09, 0.22] },
  { count: 240, size: [0.2, 0.5] },
  { count: 300, size: [0.16, 0.4] },
  { count: 300, size: [0.16, 0.38] },
  { count: 700, size: [0.035, 0.1] },
];

const VERT = /* glsl */ `
  attribute float aSeed, aKind, aSize;
  uniform float uTime, uRadius, uSort, uHalfH, uNear, uFar;
  uniform vec3 uCenter;
  uniform vec3 uOrb[5];
  varying vec3 vColor;
  varying float vKind, vRand, vTwinkle, vSpin, vSquash, vPull;
  varying vec2 vDir;
  float h1(float n){ return fract(sin(n) * 43758.5453); }
  /** Where this particle is at time tt: its own tilted orbit, some turbulence, then the pull of its orb. w = pull. */
  vec3 place(float tt, out float w){
    float s = aSeed * 1000.0;
    vec3 n = normalize(vec3(h1(s + 1.0), h1(s + 2.0), h1(s + 3.0)) * 2.0 - 1.0);
    vec3 u = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 v = cross(n, u);
    float speed = (0.25 + h1(s + 4.0) * 0.6) * (h1(s + 5.0) < 0.5 ? 1.0 : -1.0);
    float a = h1(s + 6.0) * 6.2832 + tt * speed;
    float rr = (0.35 + pow(h1(s + 7.0), 0.7) * 0.65) * uRadius * (1.0 + sin(tt * 0.7 + h1(s + 8.0) * 10.0) * 0.12);
    vec3 p = (u * cos(a) + v * sin(a)) * rr;
    p += 0.1 * uRadius * vec3(sin(tt * 1.3 + h1(s + 9.0) * 20.0 + p.y * 2.0), sin(tt * 1.1 + h1(s + 10.0) * 17.0 + p.z * 2.0), sin(tt * 0.9 + h1(s + 11.0) * 13.0 + p.x * 2.0));
    p.y *= 0.8;
    p += uCenter;
    w = 0.0;
    if (aKind < 4.5) {
      vec3 o = uOrb[int(aKind + 0.5)];
      // depth counts for less, so what looks near an orb from the front is drawn to it
      float d = length((p - o) * vec3(1.0, 1.0, 0.35));
      w = uSort * smoothstep(uFar, uNear, d);
      float a2 = h1(s + 12.0) * 6.2832 + tt * (0.5 + h1(s + 13.0) * 0.9);
      float r2 = 0.4 + pow(h1(s + 14.0), 1.5) * 1.0;
      vec3 q = o + (u * cos(a2) + v * sin(a2)) * r2;
      p = mix(p, q, w * w * (3.0 - 2.0 * w));
    }
    return p;
  }
  void main(){
    float s = aSeed * 1000.0;
    float w, w1;
    vec3 p = place(uTime, w);
    vec3 p1 = place(uTime - 0.07, w1);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec4 mv1 = modelViewMatrix * vec4(p1, 1.0);
    vec2 d = mv.xy - mv1.xy;
    vDir = length(d) > 1e-5 ? normalize(d) : vec2(0.0, 1.0);
    gl_Position = projectionMatrix * mv;
    float grow = min(1.0, 0.45 + uRadius * 0.25);
    gl_PointSize = clamp(aSize * grow * projectionMatrix[1][1] * uHalfH / -mv.z, 1.5, 110.0);
    float h = h1(s + 20.0);
    vRand = h;
    vKind = aKind;
    vPull = w;
    vTwinkle = 0.75 + 0.25 * sin(uTime * (2.0 + h * 6.0) + h * 40.0);
    vSpin = h * 6.2832 + uTime * (h1(s + 21.0) - 0.5) * 3.0;
    vSquash = 0.3 + 0.7 * abs(cos(uTime * (0.6 + h1(s + 22.0) * 1.6) + h * 9.0));
    if (aKind < 0.5) vColor = mix(vec3(1.0, 0.86, 0.62), vec3(1.0, 0.97, 0.9), h) * (0.5 + h * 0.5);
    else if (aKind < 1.5) vColor = mix(vec3(0.1, 0.38, 1.0), vec3(0.4, 0.78, 1.0), h);
    else if (aKind < 2.5) vColor = mix(vec3(0.4, 0.16, 0.8), vec3(0.68, 0.32, 1.0), h);
    else if (aKind < 3.5) vColor = mix(vec3(1.0, 0.2, 0.04), vec3(1.0, 0.55, 0.1), h);
    else if (aKind < 4.5) vColor = mix(vec3(0.05, 0.26, 0.06), vec3(0.3, 0.52, 0.08), h);
    else vColor = mix(vec3(0.26, 0.17, 0.1), vec3(0.6, 0.45, 0.3), h);
  }`;

/** Output is premultiplied: alpha 0 adds light (glow, sparks), alpha 1 covers what is behind (leaf, earth, dark). */
const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vKind, vRand, vTwinkle, vSpin, vSquash, vPull;
  varying vec2 vDir;
  void main(){
    vec2 pc = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) * 2.0 - 1.0;
    float r = length(pc);
    vec3 rgb = vec3(0.0);
    float alpha = 0.0;
    if (vKind < 0.5) {
      // light: a soft mote with a hot centre
      float g = exp(-r * r * 9.0) * 0.6 + exp(-r * r * 70.0) * 1.6;
      rgb = vColor * g * vTwinkle * smoothstep(1.0, 0.6, r);
    } else if (vKind < 1.5) {
      // water: a clear bead, dark blue inside, bright at the rim and one glint
      float m = smoothstep(0.82, 0.74, r);
      float rim = pow(r / 0.8, 4.0);
      float low = smoothstep(0.1, -0.7, pc.y) * rim;
      float glint = exp(-dot(pc - vec2(-0.28, 0.34), pc - vec2(-0.28, 0.34)) * 38.0);
      alpha = m * 0.42;
      rgb = (vColor * 0.16 * alpha + vColor * (rim * 0.45 + low * 1.1) + vec3(1.0) * glint * 1.3) * m;
    } else if (vKind < 2.5) {
      // dark: a hole in the light with a violet edge
      // dark: a soft blot that puts out what is behind it, with a faint violet haze so it shows against the hall
      alpha = 0.88 * exp(-r * r * 9.0);
      rgb = vColor * exp(-r * r * 3.2) * 0.16 * vTwinkle * smoothstep(1.0, 0.7, r);
    } else if (vKind < 3.5) {
      // spark: a streak along the way it is moving, white-hot at the head
      float along = dot(pc, vDir);
      float across = dot(pc, vec2(-vDir.y, vDir.x));
      float tail = exp(-across * across * 90.0) * smoothstep(-0.95, 0.45, along) * smoothstep(0.7, 0.45, along);
      vec2 hd = pc - vDir * 0.45;
      float head = exp(-dot(hd, hd) * 40.0);
      float i = (tail * 0.9 + head * 1.3) * vTwinkle;
      rgb = mix(vColor, vec3(1.0, 0.72, 0.3), clamp(head * 0.9, 0.0, 1.0)) * i * 1.7;
    } else if (vKind < 4.5) {
      // leaf or plant piece: two arcs, a midrib, turning so it thins and widens
      float c = cos(vSpin), s = sin(vSpin);
      vec2 q = vec2(c * pc.x + s * pc.y, (-s * pc.x + c * pc.y) / vSquash);
      float off = vRand > 0.7 ? 1.25 : 0.62;
      float rad = sqrt(0.83 + off * off);
      float dist = max(length(q - vec2(0.0, off)), length(q + vec2(0.0, off))) - rad;
      float m = smoothstep(0.03, -0.03, dist);
      float rib = 1.0 + 0.5 * smoothstep(0.06, 0.0, abs(q.y)) - 0.18 * step(0.0, q.y);
      alpha = m * 0.96;
      rgb = vColor * rib * (0.5 + 0.5 * vSquash) * alpha;
    } else {
      // earth: a small rough crumb, lit from above
      float ang = atan(pc.y, pc.x);
      float rad = 0.62 + 0.2 * sin(ang * 3.0 + vRand * 40.0) + 0.1 * sin(ang * 7.0 + vRand * 90.0);
      alpha = smoothstep(rad, rad - 0.12, r);
      rgb = vColor * (0.65 + 0.35 * pc.y) * alpha;
    }
    rgb *= 1.0 + vPull * 0.35;
    if (alpha + rgb.r + rgb.g + rgb.b < 0.004) discard;
    gl_FragColor = vec4(rgb, alpha);
  }`;

interface Piece {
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

/** A rough lump: every corner of the solid pushed in or out a little, faces left flat. */
function lump(geo: THREE.BufferGeometry, rnd: () => number, amount: number, squash = new THREE.Vector3(1, 1, 1)): THREE.BufferGeometry {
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

export class Chaos {
  readonly group = new THREE.Group();
  center = new THREE.Vector3(0, 3.2, 0);
  radius = 1;
  swirl = 1;
  /** World positions of the five orbs, W U B R G; the owner of the orbs keeps them current. */
  readonly orbs = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
  /** 0: nothing is drawn to the orbs. 1: each kind gathers at its own. */
  sort = 0;
  private readonly sprites: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly sets: { mesh: THREE.InstancedMesh; pieces: Piece[] }[] = [];
  private readonly smoke: ReturnType<typeof makeParticles>;
  private readonly bolts: Bolt[] = [];
  private readonly dummy = new THREE.Object3D();
  private time = 0;
  private readonly rnd = mulberry32(21);

  /** `density`: share of the full particle count, lower on phones. */
  constructor(density = 1) {
    const rnd = this.rnd;
    const total = KINDS.reduce((n, k) => n + Math.round(k.count * density), 0);
    const seed = new Float32Array(total);
    const kind = new Float32Array(total);
    const size = new Float32Array(total);
    let n = 0;
    KINDS.forEach((k, ki) => {
      for (let i = 0; i < Math.round(k.count * density); i++, n++) {
        seed[n] = rnd();
        kind[n] = ki;
        size[n] = k.size[0] + rnd() ** 2 * (k.size[1] - k.size[0]);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    geo.setAttribute("aKind", new THREE.BufferAttribute(kind, 1));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uRadius: { value: 1 },
        uSort: { value: 0 },
        uHalfH: { value: 450 },
        uNear: { value: 1.4 },
        uFar: { value: 6.5 },
        uCenter: { value: new THREE.Vector3() },
        uOrb: { value: this.orbs },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.sprites = new THREE.Points(geo, mat);
    this.sprites.frustumCulled = false;
    const buffer = new THREE.Vector2();
    // sprite sizes are in metres: the shader needs the height of whatever is being drawn into
    this.sprites.onBeforeRender = (renderer) => {
      const target = renderer.getRenderTarget();
      mat.uniforms.uHalfH.value = (target ? target.height : renderer.getDrawingBufferSize(buffer).y) / 2;
    };
    this.group.add(this.sprites);

    // rock and metal are solid: small lumps and slivers that catch the light as they tumble
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, count: number, scale: [number, number], tint: () => THREE.Color) => {
      const mesh = new THREE.InstancedMesh(g, m, count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      const pieces: Piece[] = [];
      for (let i = 0; i < count; i++) {
        const axis = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
        const u = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(axis).normalize();
        pieces.push({
          u,
          v: new THREE.Vector3().crossVectors(axis, u),
          r: 0.35 + rnd() ** 0.7 * 0.65,
          phase: rnd() * Math.PI * 2,
          speed: (0.25 + rnd() * 0.6) * (rnd() < 0.5 ? 1 : -1),
          wob: rnd() * 10,
          rotAxis: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
          rotSpeed: (rnd() - 0.5) * 3,
          scale: scale[0] + rnd() ** 2 * (scale[1] - scale[0]),
        });
        mesh.setColorAt(i, tint());
      }
      this.group.add(mesh);
      this.sets.push({ mesh, pieces });
    };
    const stone = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true });
    const stoneTints = [new THREE.Color(0x5a5560), new THREE.Color(0x4a4038), new THREE.Color(0x6e6862), new THREE.Color(0x3a3340)];
    mk(lump(new THREE.IcosahedronGeometry(1, 0), rnd, 0.5), stone, Math.round(60 * density), [0.05, 0.15], () => stoneTints[Math.floor(rnd() * stoneTints.length)]);
    mk(lump(new THREE.DodecahedronGeometry(1, 0), rnd, 0.6, new THREE.Vector3(1, 0.7, 0.85)), stone, Math.round(40 * density), [0.04, 0.12], () => stoneTints[Math.floor(rnd() * stoneTints.length)]);
    const metal = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.28, flatShading: true });
    const metalTints = [new THREE.Color(0xe0a650), new THREE.Color(0xc9ccd4), new THREE.Color(0xc27a4a), new THREE.Color(0xe8c070)];
    mk(lump(new THREE.OctahedronGeometry(1, 0), rnd, 0.7, new THREE.Vector3(1, 0.16, 0.55)), metal, Math.round(70 * density), [0.05, 0.15], () => metalTints[Math.floor(rnd() * metalTints.length)]);
    mk(lump(new THREE.TetrahedronGeometry(1, 0), rnd, 0.6, new THREE.Vector3(0.35, 1.3, 0.2)), metal, Math.round(40 * density), [0.05, 0.13], () => metalTints[Math.floor(rnd() * metalTints.length)]);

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
    const u = this.sprites.material.uniforms;
    u.uTime.value = t;
    u.uRadius.value = R;
    u.uSort.value = Math.max(0, Math.min(1, this.sort));
    u.uCenter.value.copy(this.center);
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const someWorld: THREE.Vector3[] = [];
    for (const { mesh, pieces } of this.sets) {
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
        if (i % 17 === 0) someWorld.push(pos.clone());
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.smoke.material.uniforms.uTime.value = t;
    this.smoke.material.uniforms.uCenter.value.copy(this.center);
    this.smoke.material.uniforms.uSpread.value = R * 1.05;
    for (const b of this.bolts) {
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
