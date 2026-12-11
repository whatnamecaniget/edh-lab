import * as THREE from "three";
import { GOLD, MANA, mulberry32, strokeRune } from "./fx";

/**
 * The sealed core at the gate: twelve carved five-sided plates locked round the gyroscope, light leaking through
 * the seams. It cannot hold what is inside: on entry the plates strain, lift and are blown apart.
 * Our own design: a dodecahedron (five-sided plates for the five colours) carved with the same Elder Futhark as the
 * gyroscope's rings.
 */
const INRADIUS = 2.15;
const EDGE = INRADIUS / 1.113516;
const CIRCUM = EDGE * 0.850651;
const BASE = CIRCUM * 0.94;
const TOP = CIRCUM * 0.78;
const THICK = 0.24;

function plateGeometry(): THREE.BufferGeometry {
  const ring = (r: number, z: number) =>
    [0, 1, 2, 3, 4].map((k) => {
      const a = ((36 + 72 * k) * Math.PI) / 180;
      return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z);
    });
  const base = ring(BASE, 0),
    top = ring(TOP, THICK),
    under = ring(BASE * 0.9, -0.05);
  const pos: number[] = [],
    uv: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, face: boolean) => {
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z);
      // only the outer face carries the carving; everything else samples the dark corner of the picture
      if (face) uv.push(0.5 + p.x / (2 * BASE), 0.5 + p.y / (2 * BASE));
      else uv.push(0.01, 0.01);
    }
  };
  const centreTop = new THREE.Vector3(0, 0, THICK),
    centreUnder = new THREE.Vector3(0, 0, -0.05);
  for (let k = 0; k < 5; k++) {
    const n = (k + 1) % 5;
    tri(centreTop, top[k], top[n], true);
    tri(base[k], base[n], top[n], false);
    tri(base[k], top[n], top[k], false);
    tri(under[n], under[k], centreUnder, false);
    tri(base[n], base[k], under[k], false);
    tri(base[n], under[k], under[n], false);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** One plate's carving: an inset five-sided line and a rune, white on black, with a soft glow. */
function carving(rune: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.fillStyle = "#000";
  g.fillRect(0, 0, 256, 256);
  g.translate(128, 128);
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const [blur, lw, alpha] of [
    [7, 2.6, 0.7],
    [0, 1, 1],
  ]) {
    g.filter = blur ? `blur(${blur}px)` : "none";
    g.strokeStyle = `rgba(255,255,255,${alpha})`;
    g.lineWidth = 3 * lw;
    for (const r of [88, 76]) {
      g.beginPath();
      for (let k = 0; k <= 5; k++) {
        const a = ((36 + 72 * k) * Math.PI) / 180;
        const x = Math.cos(a) * r,
          y = -Math.sin(a) * r;
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      if (r === 76) g.lineWidth = 1.5 * lw;
      g.stroke();
    }
    g.lineWidth = 6 * lw;
    strokeRune(g, rune, 52, 84);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

interface Plate {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  normal: THREE.Vector3;
  vel: THREE.Vector3;
  axis: THREE.Vector3;
  turn: number;
  seed: number;
}

export class Shell {
  readonly group = new THREE.Group();
  /** 0 to 1: how hard the plates are being pushed from inside. */
  strain = 0;
  private readonly plates: Plate[] = [];
  private readonly key = new THREE.PointLight(0xffe2b8, 14, 14, 1.6);
  private blown = -1;

  constructor() {
    const rnd = mulberry32(64);
    const geo = plateGeometry();
    const phi = (1 + Math.sqrt(5)) / 2;
    const normals: THREE.Vector3[] = [];
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        normals.push(
          new THREE.Vector3(0, a, b * phi),
          new THREE.Vector3(a, b * phi, 0),
          new THREE.Vector3(a * phi, 0, b),
        );
    for (const n of normals) n.normalize();
    const cols = [MANA.w, MANA.u, MANA.b, MANA.r, MANA.g, GOLD];
    normals.forEach((n, i) => {
      // a neighbouring plate gives the direction of one edge; the corners sit 36 degrees off it
      const near = normals.find((m) => m !== n && m.dot(n) > 0.3) as THREE.Vector3;
      const u = near.clone().addScaledVector(n, -near.dot(n)).normalize();
      const v = new THREE.Vector3().crossVectors(n, u);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x2c2832,
        metalness: 0.8,
        roughness: 0.36,
        emissive: cols[i % 6].clone(),
        emissiveMap: carving(Math.floor(rnd() * 24)),
        emissiveIntensity: 1.5,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n));
      this.group.add(mesh);
      this.plates.push({
        mesh,
        normal: n,
        vel: n
          .clone()
          .multiplyScalar(11 + rnd() * 10)
          .add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(5)),
        axis: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
        turn: 3 + rnd() * 7,
        seed: rnd() * 100,
      });
    });
    this.key.position.set(0, 2.6, 5.5);
    this.group.add(this.key);
    this.group.rotation.set(0.35, 0.4, 0.1);
  }

  /** It gives way: every plate is thrown outward, tumbling. */
  burst(): void {
    if (this.blown < 0) this.blown = 0;
  }

  update(dt: number, t: number): void {
    if (this.blown >= 2.4) {
      // only the plates are hidden. The light stays in the scene at zero: taking a light out changes the light
      // count, and three.js then rebuilds every lit material (a two-second freeze, measured).
      for (const p of this.plates) p.mesh.visible = false;
      this.key.intensity = 0;
      return;
    }
    if (this.blown < 0) {
      const s = this.strain;
      this.group.rotation.y += dt * (0.12 + s * 1.6);
      for (const p of this.plates) {
        // breathing at rest; under strain each plate lifts and chatters against its neighbours
        const lift =
          0.035 * (0.5 + 0.5 * Math.sin(t * 1.1 + p.seed)) +
          s * s * 0.34 * (0.6 + 0.4 * Math.sin(t * 9 + p.seed));
        const shake = s * 0.035;
        p.mesh.position.copy(p.normal).multiplyScalar(INRADIUS + lift);
        p.mesh.position.x += (Math.random() - 0.5) * shake;
        p.mesh.position.y += (Math.random() - 0.5) * shake;
        p.mesh.position.z += (Math.random() - 0.5) * shake;
        const flick = s > 0 ? 0.6 + 0.4 * Math.sin(t * (20 + p.seed) + p.seed) : 1;
        p.mesh.material.emissiveIntensity = (1.3 + 0.35 * Math.sin(t * 0.9 + p.seed)) * (1 + s * 5 * flick);
      }
      return;
    }
    this.blown += dt;
    const k = this.blown;
    const gone = Math.max(0, 1 - Math.max(0, k - 1.0) / 1.3);
    for (const p of this.plates) {
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(Math.exp(-dt * 0.5));
      p.mesh.rotateOnAxis(p.axis, p.turn * dt);
      p.mesh.scale.setScalar(Math.max(0.0001, gone));
      p.mesh.material.emissiveIntensity = 6 * Math.exp(-k * 1.6);
    }
    this.key.intensity = 14 * Math.max(0, 1 - k / 0.6);
  }
}
