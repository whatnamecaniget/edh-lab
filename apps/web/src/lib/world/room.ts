import * as THREE from "three";
import { GOLD, MANA, runesFor, strokeRune } from "./fx";
import { ORB_ANGLES, ORB_KEYS } from "./hall";
import type { Textures } from "./hall";

/** One word per floor line, read from the pillar in toward the circle. */
const SPOKE_WORDS = ["light", "order", "water", "mind", "shadow", "will", "fire", "heart", "growth", "life", "gold", "stone"];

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
  for (const [blur, lw, alpha] of [[5, 3, 0.5], [0, 1, 1]]) {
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

export class Room {
  /** The runes travelling along the floor lines. */
  private runeFlow!: THREE.ShaderMaterial;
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

  constructor(tex: Textures, density = 1) {
    const g = this.group;
    this.buildAir(tex, density);
    const slate = (rx: number, ry: number) => {
      const t = tex.slate.clone();
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      t.needsUpdate = true;
      return t;
    };
    const stone = new THREE.MeshStandardMaterial({ map: slate(2, 2), color: 0x44413f, roughness: 0.88 });
    const stoneDark = new THREE.MeshStandardMaterial({ map: slate(2, 2), color: 0x282625, roughness: 0.92 });
    const goldMat = (strength: number) => {
      // aged gold: dull and dark until light falls on it (the owner found the first version far too vivid)
      const m = new THREE.MeshStandardMaterial({ color: 0x8f7442, metalness: 1, roughness: 0.52, emissive: 0x8a5a22, emissiveIntensity: 0 });
      m.userData.strength = strength;
      this.gold.push(m);
      return m;
    };
    const trim = goldMat(0.06);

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
      color: 0xa8a4a0,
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

    // between each pair of rails, runes travel from the pillar in to the circle, with a slow wave of light on them
    const R = PILLAR_R * 1.05;
    const len = 0.44 * R;
    this.runeFlow = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: runeStripTexture() }, uTime: { value: 0 }, uOpacity: { value: 0 }, uColor: { value: GOLD.clone() }, uRepeat: { value: (len / 0.55) / 32 } },
      vertexShader: "attribute float aPhase; varying vec2 vUv; varying float vPhase; void main(){ vUv = uv; vPhase = aPhase; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uTime, uOpacity, uRepeat; uniform vec3 uColor;
        varying vec2 vUv; varying float vPhase;
        void main(){
          // uv.x runs from the circle (0) out to the pillar (1); sliding the picture outward in uv moves the runes inward
          float a = texture2D(uMap, vec2((vUv.x + uTime * 0.045) * uRepeat + vPhase, vUv.y)).a;
          float ends = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
          float wave = 0.55 + 0.45 * sin((vUv.x + uTime * 0.16) * 9.0 + vPhase * 20.0);
          gl_FragColor = vec4(uColor * a * ends * wave * uOpacity, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pos: number[] = [], uv: number[] = [], phase: number[] = [], index: number[] = [];
    for (let i = 0; i < BAYS; i++) {
      const a = ((i + 0.5) / BAYS) * Math.PI * 2;
      const cx = Math.cos(a), cz = Math.sin(a);
      const r0 = 0.48 * R, r1 = r0 + len, w = 0.25;
      // corners: inner-left, inner-right, outer-left, outer-right
      for (const [r, s, u, v] of [[r0, -w, 0, 0], [r0, w, 0, 1], [r1, -w, 1, 0], [r1, w, 1, 1]]) {
        pos.push(cx * r - cz * s, 0.021, cz * r + cx * s);
        uv.push(u, v);
        phase.push(i * 0.137);
      }
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    }
    const flowGeo = new THREE.BufferGeometry();
    flowGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    flowGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    flowGeo.setAttribute("aPhase", new THREE.Float32BufferAttribute(phase, 1));
    flowGeo.setIndex(index);
    this.runeFlow.side = THREE.DoubleSide;
    g.add(new THREE.Mesh(flowGeo, this.runeFlow));
  }

  private readonly hazes: { sprite: THREE.Sprite; base: THREE.Color; k: number }[] = [];
  private rays!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private motes!: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly mist: THREE.Sprite[] = [];
  /** Index of the gem under the pointer, or -1: its haze swells, the others thin. */
  hover = -1;

  /** The air of the hall: coloured haze where each element's light hangs, shafts from the core, floor mist, and drifting sparkles. */
  private buildAir(tex: Textures, density: number) {
    const centre = new THREE.Vector3(0, 3.3, 0);
    const soft = () => new THREE.SpriteMaterial({ map: tex.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false });
    ORB_KEYS.forEach((k, i) => {
      const a = ORB_ANGLES[i] - 0.65;
      const sprite = new THREE.Sprite(soft());
      sprite.position.set(centre.x + Math.cos(a) * 7.5, Math.max(2.2, centre.y + Math.sin(a) * 5.5), -6.5);
      sprite.scale.set(17, 13, 1);
      sprite.renderOrder = -2;
      this.group.add(sprite);
      this.hazes.push({ sprite, base: MANA[k].clone(), k: 0.5 });
    });
    const warm = new THREE.Sprite(soft());
    warm.position.set(0, 3.6, -4);
    warm.scale.set(20, 15, 1);
    warm.renderOrder = -2;
    this.group.add(warm);
    this.hazes.push({ sprite: warm, base: new THREE.Color(1, 0.72, 0.4), k: 0.55 });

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
      const a = rnd() * Math.PI * 2, w = 0.01 + rnd() * 0.05, len = 300 + rnd() * 210;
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
    const rayTex = new THREE.CanvasTexture(c);
    rayTex.colorSpace = THREE.SRGBColorSpace;
    this.rays = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ map: rayTex, color: new THREE.Color(1, 0.82, 0.55), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.rays.position.set(0, 3.3, -3.2);
    this.rays.renderOrder = -1;
    this.group.add(this.rays);

    for (let i = 0; i < 7; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.glow, color: 0x6a6478, depthWrite: false, transparent: true, opacity: 0.05, fog: false }));
      s.userData = { a: (i / 7) * Math.PI * 2, r: 5 + rnd() * 7, sp: 0.02 + rnd() * 0.03 };
      s.scale.set(16, 3.2, 1);
      s.renderOrder = -1;
      this.mist.push(s);
      this.group.add(s);
    }

    // sparkles: fine dust that catches the light, a few large soft ones close to the eye, each twinkling in its own time
    const n = Math.round(520 * density);
    const pos = new Float32Array(n * 3), data = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = 1.5 + Math.sqrt(rnd()) * 15;
      pos.set([Math.cos(a) * r, 0.3 + rnd() ** 1.3 * 11, Math.sin(a) * r], i * 3);
      data.set([rnd(), rnd() < 0.035 ? 3.5 + rnd() * 2.5 : 0.5 + rnd() ** 2 * 1.6, Math.floor(rnd() * 6)], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aData", new THREE.BufferAttribute(data, 3));
    this.motes = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uHalfH: { value: 450 }, uLit: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute vec3 aData;
          uniform float uTime, uHalfH;
          varying float vBig, vTw; varying vec3 vCol;
          void main(){
            float s = aData.x;
            vec3 p = position;
            // slow rise and drift, wrapping at the top
            p.y = mod(p.y + uTime * (0.05 + s * 0.09), 11.5) + 0.2;
            p.x += sin(uTime * 0.21 + s * 40.0) * 0.5;
            p.z += cos(uTime * 0.17 + s * 31.0) * 0.5;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(0.045 * aData.y * projectionMatrix[1][1] * uHalfH / -mv.z, 1.5, 90.0);
            vBig = step(3.0, aData.y);
            float tw = sin(uTime * (0.6 + s * 2.2) + s * 90.0);
            vTw = 0.25 + 0.75 * pow(max(tw, 0.0), 3.0);
            vec3 gold = vec3(1.0, 0.8, 0.5);
            float k = aData.z;
            vCol = k < 0.5 ? vec3(1.0, 0.96, 0.86) : k < 1.5 ? vec3(0.45, 0.7, 1.0) : k < 2.5 ? vec3(0.75, 0.45, 1.0) : k < 3.5 ? vec3(1.0, 0.5, 0.25) : k < 4.5 ? vec3(0.5, 1.0, 0.55) : gold;
            vCol = mix(gold, vCol, 0.45);
            // fade near the far walls and right at the eye
            vCol *= smoothstep(1.2, 4.0, -mv.z) * (1.0 - smoothstep(22.0, 34.0, -mv.z));
          }`,
        fragmentShader: /* glsl */ `
          uniform float uLit;
          varying float vBig, vTw; varying vec3 vCol;
          void main(){
            vec2 p = gl_PointCoord * 2.0 - 1.0;
            float r = length(p);
            // close ones are soft discs out of focus; the rest are a hot point with a four-pointed glint when they catch
            float disc = smoothstep(1.0, 0.35, r) * 0.045;
            float core = exp(-r * r * 9.0);
            float glint = (exp(-abs(p.x) * 26.0) + exp(-abs(p.y) * 26.0)) * exp(-r * 2.6) * vTw;
            float a = mix(core * (0.35 + 0.65 * vTw) + glint * 0.9, disc * (0.6 + 0.4 * vTw), vBig);
            gl_FragColor = vec4(vCol * a * (0.35 + 0.65 * uLit), 1.0);
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.motes.frustumCulled = false;
    const buf = new THREE.Vector2();
    this.motes.onBeforeRender = (renderer) => {
      const target = renderer.getRenderTarget();
      this.motes.material.uniforms.uHalfH.value = (target ? target.height : renderer.getDrawingBufferSize(buf).y) / 2;
    };
    this.group.add(this.motes);
  }

  private air(dt: number, t: number, lit: number) {
    const on = Math.min(1.4, lit);
    this.hazes.forEach((h, i) => {
      const lead = this.hover < 0 || i > 4 ? 1 : this.hover === i ? 2.2 : 0.45;
      h.k += (lead - h.k) * Math.min(1, dt * 3);
      const m = h.sprite.material;
      m.color.copy(h.base);
      m.opacity = 0.085 * on * h.k * (0.85 + 0.15 * Math.sin(t * 0.4 + i * 1.3));
    });
    this.rays.rotation.z = t * 0.02;
    this.rays.material.opacity = 0.16 * on * (0.8 + 0.2 * Math.sin(t * 0.53));
    for (const s of this.mist) {
      const u = s.userData as { a: number; r: number; sp: number };
      const a = u.a + t * u.sp;
      s.position.set(Math.cos(a) * u.r, 0.55 + Math.sin(t * 0.2 + u.a) * 0.15, Math.sin(a) * u.r - 2);
      s.material.opacity = 0.035 + 0.03 * on;
    }
    this.motes.material.uniforms.uTime.value = t;
    this.motes.material.uniforms.uLit.value = Math.min(1, lit);
  }

  update(dt: number, t: number): void {
    this.flash *= Math.exp(-dt * 2.2);
    this.lean.lerp(this.tint ?? WHITE, Math.min(1, dt * 4));
    const breath = 0.85 + 0.15 * Math.sin(t * 0.7);
    const lit = this.energy * breath + this.flash * 1.1;
    this.warm.set(0x8a5a22).multiply(this.lean);
    for (const m of this.gold) {
      m.emissive.copy(this.warm);
      m.emissiveIntensity = lit * (m.userData.strength as number);
    }
    this.pillarMat.emissive.copy(this.lean);
    this.pillarMat.emissiveIntensity = lit * 0.22;
    this.air(dt, t, lit);
    this.runeFlow.uniforms.uTime.value = t;
    this.runeFlow.uniforms.uOpacity.value = Math.min(1.6, lit * 1.1);
    (this.runeFlow.uniforms.uColor.value as THREE.Color).copy(GOLD).multiply(this.lean);
    this.glows.forEach((m, i) => {
      // each emblem breathes at its own pace; the floor lines (last) run steadier
      const own = i === this.glows.length - 1 ? 1 : 0.6 + 0.4 * Math.sin(t * 0.5 + i * 1.9);
      m.opacity = Math.min(1, lit * 0.34 * own);
      m.color.copy(GOLD).multiply(this.lean);
    });
  }
}
const WHITE = new THREE.Color(1, 1, 1);
