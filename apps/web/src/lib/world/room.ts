import * as THREE from "three";
import { GOLD } from "./fx";
import type { Textures } from "./hall";

/**
 * The hall: an alchemists' sanctum of dark stone and aged gold, kept dim. It has almost no light of its own; what
 * shows is what the magic in the middle throws on it, so it changes as the elements turn, flares when the core
 * breaks, and takes the colour of the gem under the pointer. Pillars stand clear of the camera's line of sight.
 */
const BAYS = 12;
const PILLAR_R = 14;
const WALL_R = 18.5;
const WALL_H = 13;

export interface RoomTextures {
  pillar: THREE.Texture;
  pillarGlow: THREE.Texture;
  pillarNormal: THREE.Texture;
}

/** Faint lines of runes running from the floor circle out to each pillar. White on transparent. */
function spokesTexture(size = 2048): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const R = size / 2;
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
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
      for (const off of [-0.012, 0.012]) {
        g.lineWidth = 2 * lw;
        g.beginPath();
        g.moveTo(0.47 * R, off * R);
        g.lineTo(0.93 * R, off * R);
        g.stroke();
      }
      g.lineWidth = 2.2 * lw;
      for (let k = 0; k < 16; k++) {
        const x = (0.49 + k * 0.027) * R;
        const s = 0.007 * R;
        g.beginPath();
        for (let n = 0; n < 3; n++) {
          g.moveTo(x + (rnd() - 0.5) * s * 1.6, (rnd() - 0.5) * s * 2);
          g.lineTo(x + (rnd() - 0.5) * s * 1.6, (rnd() - 0.5) * s * 2);
        }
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

export class Room {
  readonly group = new THREE.Group();
  /** 0 to 1: how awake the hall's gold and rune lines are (follows the mark's energy). */
  energy = 0;
  /** Colour of the gem under the pointer; the gold in the hall leans toward it. */
  tint: THREE.Color | null = null;
  /** Set to 1 when the core breaks; dies away by itself. */
  flash = 0;
  private readonly gold: THREE.MeshStandardMaterial[] = [];
  private readonly glows: THREE.MeshBasicMaterial[] = [];
  private readonly pillarMat: THREE.MeshStandardMaterial;
  private readonly lean = new THREE.Color(1, 1, 1);
  private readonly warm = new THREE.Color();

  constructor(tex: Textures) {
    const g = this.group;
    const slate = (rx: number, ry: number) => {
      const t = tex.slate.clone();
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      t.needsUpdate = true;
      return t;
    };
    const stone = new THREE.MeshStandardMaterial({ map: slate(2, 2), color: 0x3b3a4c, roughness: 0.88 });
    const stoneDark = new THREE.MeshStandardMaterial({ map: slate(2, 2), color: 0x23222e, roughness: 0.92 });
    const goldMat = (strength: number) => {
      const m = new THREE.MeshStandardMaterial({ color: 0xb98a3e, metalness: 1, roughness: 0.38, emissive: 0xc9852e, emissiveIntensity: 0 });
      m.userData.strength = strength;
      this.gold.push(m);
      return m;
    };
    const trim = goldMat(0.16);

    // wall drum, and behind each bay a deeper niche so the arches have real depth
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(WALL_R + 2.2, WALL_R + 2.2, WALL_H, 72, 1, true),
      new THREE.MeshStandardMaterial({ map: slate(14, 2), color: 0x1d1c27, roughness: 0.95, side: THREE.BackSide }),
    );
    wall.position.y = WALL_H / 2;
    g.add(wall);

    for (const p of [tex.room.pillar, tex.room.pillarGlow, tex.room.pillarNormal]) {
      p.wrapS = p.wrapT = THREE.RepeatWrapping;
      p.repeat.set(2, 2.4);
    }
    this.pillarMat = new THREE.MeshStandardMaterial({
      map: tex.room.pillar,
      color: 0x9a9ab0,
      normalMap: tex.room.pillarNormal,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.62,
      metalness: 0.15,
      emissive: 0xffffff,
      emissiveMap: tex.room.pillarGlow,
      emissiveIntensity: 0,
    });
    const shaft = new THREE.CylinderGeometry(1.0, 1.12, WALL_H - 2.6, 28, 1, true);
    const base = new THREE.CylinderGeometry(1.25, 1.55, 1.0, 28);
    const plinth = new THREE.BoxGeometry(3.3, 0.5, 3.3);
    const capital = new THREE.CylinderGeometry(1.6, 1.05, 1.1, 28);
    const band = new THREE.TorusGeometry(1.2, 0.09, 10, 40);
    const half = Math.PI / BAYS;
    // one arch per bay, spanning from pillar to pillar on the wall line, with a gold line along its edge
    const span = 2 * WALL_R * Math.sin(half) * 0.74;
    const archR = span / 2;
    const archY = WALL_H - 2.4 - archR;
    const pier = new THREE.BoxGeometry(1.5, WALL_H, 1.3);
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
    const archGeo = new THREE.ExtrudeGeometry(archShape, { depth: 1.1, bevelEnabled: false, curveSegments: 28 });
    const archLine = new THREE.TorusGeometry(archR - 0.05, 0.07, 8, 48, Math.PI);
    const jamb = new THREE.BoxGeometry(0.12, archY, 0.12);
    const emblemMat = (i: number) => {
      const m = new THREE.MeshBasicMaterial({ map: tex.circleLayers[i % 3 === 0 ? 0 : 1], color: GOLD.clone(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      this.glows.push(m);
      return m;
    };
    const emblem = new THREE.PlaneGeometry(archR * 1.5, archR * 1.5);

    for (let i = 0; i < BAYS; i++) {
      // pillars sit on the half-steps, so the camera looks between two of them
      const a = ((i + 0.5) / BAYS) * Math.PI * 2;
      const px = Math.cos(a) * PILLAR_R, pz = Math.sin(a) * PILLAR_R;
      const col = new THREE.Group();
      col.position.set(px, 0, pz);
      col.rotation.y = -a;
      const s = new THREE.Mesh(shaft, this.pillarMat);
      s.position.y = 1.5 + (WALL_H - 2.6) / 2;
      const b = new THREE.Mesh(base, stone);
      b.position.y = 1.0;
      const pl = new THREE.Mesh(plinth, stoneDark);
      pl.position.y = 0.25;
      const cap = new THREE.Mesh(capital, stone);
      cap.position.y = WALL_H - 0.55;
      col.add(s, b, pl, cap);
      for (const y of [1.55, WALL_H - 1.15]) {
        const t = new THREE.Mesh(band, trim);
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
      const arch = new THREE.Mesh(archGeo, stone);
      arch.position.z = -0.55;
      bay.add(arch);
      const line = new THREE.Mesh(archLine, trim);
      line.position.set(0, archY, 0.6);
      bay.add(line);
      for (const sx of [-1, 1]) {
        const j = new THREE.Mesh(jamb, trim);
        j.position.set(sx * (archR - 0.05), archY / 2, 0.6);
        bay.add(j);
        const pr = new THREE.Mesh(pier, stoneDark);
        pr.position.set(sx * (span / 2 + 1.4), WALL_H / 2, 0.2);
        bay.add(pr);
      }
      const em = new THREE.Mesh(emblem, emblemMat(i));
      em.position.set(0, archY - archR * 0.15, -1.9);
      bay.add(em);
      g.add(bay);
    }

    // cornice ring and a ribbed dome, mostly in shadow
    const cornice = new THREE.Mesh(new THREE.TorusGeometry(PILLAR_R, 0.75, 10, 96), stoneDark);
    cornice.rotation.x = Math.PI / 2;
    cornice.position.y = WALL_H + 0.3;
    g.add(cornice);
    const corniceLine = new THREE.Mesh(new THREE.TorusGeometry(PILLAR_R - 0.72, 0.07, 8, 128), trim);
    corniceLine.rotation.x = Math.PI / 2;
    corniceLine.position.y = WALL_H + 0.1;
    g.add(corniceLine);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(WALL_R + 2.2, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: slate(10, 4), color: 0x191822, roughness: 0.95, side: THREE.BackSide }),
    );
    dome.scale.y = 0.55;
    dome.position.y = WALL_H;
    g.add(dome);
    const rib = new THREE.TorusGeometry(WALL_R + 1.9, 0.22, 8, 40, Math.PI / 2);
    for (let i = 0; i < BAYS; i++) {
      const r = new THREE.Mesh(rib, stoneDark);
      r.scale.y = 0.55;
      r.position.y = WALL_H;
      r.rotation.y = ((i + 0.5) / BAYS) * Math.PI * 2;
      g.add(r);
    }

    // rune lines on the floor, from the circle to each pillar
    const spokes = new THREE.MeshBasicMaterial({ map: spokesTexture(), color: GOLD.clone(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    this.glows.push(spokes);
    const lines = new THREE.Mesh(new THREE.PlaneGeometry(PILLAR_R * 2.1, PILLAR_R * 2.1), spokes);
    lines.rotation.x = -Math.PI / 2;
    lines.position.y = 0.018;
    g.add(lines);
  }

  update(dt: number, t: number): void {
    this.flash *= Math.exp(-dt * 2.2);
    this.lean.lerp(this.tint ?? WHITE, Math.min(1, dt * 4));
    const breath = 0.85 + 0.15 * Math.sin(t * 0.7);
    const lit = this.energy * breath + this.flash * 1.1;
    this.warm.set(0xc9852e).multiply(this.lean);
    for (const m of this.gold) {
      m.emissive.copy(this.warm);
      m.emissiveIntensity = lit * (m.userData.strength as number);
    }
    this.pillarMat.emissive.copy(this.lean);
    this.pillarMat.emissiveIntensity = lit * 0.4;
    this.glows.forEach((m, i) => {
      // each emblem breathes at its own pace; the floor lines (last) run steadier
      const own = i === this.glows.length - 1 ? 1 : 0.6 + 0.4 * Math.sin(t * 0.5 + i * 1.9);
      m.opacity = Math.min(1, lit * 0.34 * own);
      m.color.copy(GOLD).multiply(this.lean);
    });
  }
}
const WHITE = new THREE.Color(1, 1, 1);
