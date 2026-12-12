import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CARD_H, CARD_W, loadTexture, type ProtoCard } from "./cards";
import { GOLD, MANA, mulberry32 } from "./fx";
import { GEM_BODIES, gemMaterial, loadTex, ORB_KEYS, starTexture } from "./hall";
import { agedGold } from "./room";

/**
 * A Commander deck box after the vault picture the owner picked (C6-2): tall and thin like a book, dark leather with a
 * slim gold edge, and a front of tooled, gilded leather that is the picture's own box face, flattened of its light and
 * laid on (see the face maps below). In the middle a raised gold bezel holds a cameo of the commander's art, set with
 * the gems of the deck's colours; under it a brass plate carries the deck's name. Sizes are in card widths; the box is
 * centred on its middle.
 */
const W = 1.0;
const H = 1.37;
const D = 0.36;
/** How thick a cover is, and how far the block between the covers stands back from their edges. */
const COVER = 0.036;
const INSET = 0.02;
const FRONT = D / 2;
/** The gold edging round a cover: its width on the face. */
const RIM = 0.024;
const FACE_W = W - RIM * 2;
const FACE_H = H - RIM * 2;
/** The medallion, where the picture has its own: the middle of the bezel's ring and how much taller than wide it is. */
const MEDAL = { y: -0.008, r: 0.178, tall: 1.17, tube: 0.017 };
/** The name plate, over the lower pair of the picture's flowers. */
const PLATE = { y: -0.375, w: 0.68, h: 0.2 };
/** The part of a card's picture that is its art: middle, top and height, in shares of the card. */
const ART = { x: 0.5, top: 0.118, h: 0.43 };

/**
 * The face maps, cut from the picture's two boxes (static/proto/deckbox-*.webp): its colours with the baked light taken
 * out, and a relief map made from the same cut (red: height, green: roughness, blue: where it is gilded).
 */
const FACES = ["a", "b"] as const;
interface FaceMaps {
  map: THREE.Texture;
  relief: THREE.Texture | null;
}

/** One flat colour standing in for a picture that has not arrived, so the shader is the same before and after. */
function swatch(r: number, g: number, b: number, srgb: boolean): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** The parts every box shares. */
export interface DeckBoxKit {
  lite: boolean;
  gold: THREE.MeshStandardMaterial;
  body: THREE.BufferGeometry;
  fittings: THREE.BufferGeometry;
  /** The front as the picture has it, and mirrored. */
  faces: [THREE.BufferGeometry, THREE.BufferGeometry];
  cameo: THREE.BufferGeometry;
  plate: THREE.BufferGeometry;
  gem: THREE.BufferGeometry;
  blank: FaceMaps;
  dark: THREE.Texture;
  /** Fetches the face maps, once, when the section is first looked at. */
  maps: () => Promise<FaceMaps[]>;
}

export function deckBoxKit(base: string, lite: boolean): DeckBoxKit {
  const parts: THREE.BufferGeometry[] = [];
  const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => {
    geo.translate(x, y, z);
    // merged parts must all be of one kind, and none of them needs its picture coordinates
    const flat = geo.index ? geo.toNonIndexed() : geo;
    flat.deleteAttribute("uv");
    parts.push(flat);
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    add(new THREE.BoxGeometry(w, h, d), x, y, z);
  /** Four bars round an upright opening w by h, each `wide` across and `deep` through, centred on (0, y, z). */
  const frame = (w: number, h: number, wide: number, deep: number, y: number, z: number) => {
    for (const s of [-1, 1]) {
      box(wide, h + wide, deep, (s * w) / 2, y, z);
      box(w - wide, wide, deep, 0, y + (s * h) / 2, z);
    }
  };
  // the leather: the block, and a cover front and back that stands a little proud of it, as on a book
  const block = lite
    ? new THREE.BoxGeometry(W - INSET * 2, H - INSET * 2, D - COVER * 2)
    : new RoundedBoxGeometry(W - INSET * 2, H - INSET * 2, D - COVER * 2, 2, 0.012);
  const covers = [-1, 1].map((s) =>
    new THREE.BoxGeometry(W, H, COVER).translate(0, 0, s * (FRONT - COVER / 2)),
  );
  const body = mergeGeometries([block, ...covers].map((g) => (g.index ? g.toNonIndexed() : g)));
  // the gold: the edging that caps the front cover's rim (and the back one's), the bezel, the plate's frame and pins
  frame(W - RIM + 0.008, H - RIM + 0.008, RIM, COVER + 0.016, 0, FRONT - COVER / 2 + 0.004);
  if (!lite) frame(W - 0.012, H - 0.012, 0.02, COVER + 0.008, 0, -FRONT + COVER / 2);
  const ring = new THREE.TorusGeometry(MEDAL.r, MEDAL.tube, lite ? 6 : 10, lite ? 28 : 56);
  ring.scale(1, MEDAL.tall, 1.25);
  add(ring, 0, MEDAL.y, FRONT + 0.012);
  if (!lite) {
    // the beading round the bezel
    const beads = 44;
    for (let i = 0; i < beads; i++) {
      const a = (i / beads) * Math.PI * 2;
      const r = MEDAL.r + MEDAL.tube + 0.014;
      add(
        new THREE.IcosahedronGeometry(0.0085, 0),
        Math.cos(a) * r,
        MEDAL.y + Math.sin(a) * r * MEDAL.tall,
        FRONT + 0.008,
      );
    }
  }
  frame(PLATE.w + 0.012, PLATE.h + 0.012, 0.014, 0.022, PLATE.y, FRONT + 0.008);
  for (const s of [-1, 1])
    add(new THREE.IcosahedronGeometry(0.011, lite ? 0 : 1), s * (PLATE.w / 2 - 0.03), PLATE.y, FRONT + 0.014);
  // the front, as the picture has it and mirrored
  const face = new THREE.PlaneGeometry(FACE_W + 0.006, FACE_H + 0.006);
  face.translate(0, 0, FRONT + 0.0015);
  const mirrored = face.clone();
  const fuv = mirrored.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < fuv.count; i++) fuv.setX(i, 1 - fuv.getX(i));
  // the cameo: a low dome showing the card's picture from its art box
  const inner = MEDAL.r - MEDAL.tube * 0.6;
  const cameo = new THREE.SphereGeometry(1, lite ? 16 : 32, lite ? 4 : 8, 0, Math.PI * 2, 0, Math.PI / 2);
  cameo.rotateX(Math.PI / 2);
  cameo.scale(inner, inner * MEDAL.tall, 0.022);
  cameo.computeVertexNormals();
  const p = cameo.attributes.position as THREE.BufferAttribute;
  const uv = cameo.attributes.uv as THREE.BufferAttribute;
  // the art box is wider than it is tall: the cameo takes its full height and the middle of its width
  const k = (ART.h * CARD_H) / (inner * MEDAL.tall * 2);
  for (let i = 0; i < p.count; i++)
    uv.setXY(i, ART.x + (p.getX(i) * k) / CARD_W, 1 - ART.top - ART.h / 2 + (p.getY(i) * k) / CARD_H);
  cameo.translate(0, MEDAL.y, FRONT + 0.004);
  const plate = new THREE.PlaneGeometry(PLATE.w, PLATE.h);
  plate.translate(0, PLATE.y, FRONT + 0.006);
  const gem = new THREE.IcosahedronGeometry(1, lite ? 0 : 1);
  gem.scale(1, 1, 0.7);
  let maps: Promise<FaceMaps[]> | null = null;
  return {
    lite,
    gold: Object.assign(agedGold(), { roughness: 0.35 }),
    body,
    fittings: mergeGeometries(parts),
    faces: [face, mirrored],
    cameo,
    plate,
    gem,
    blank: { map: swatch(190, 170, 140, true), relief: lite ? null : swatch(128, 200, 0, false) },
    dark: swatch(12, 10, 9, true),
    maps: () => {
      maps ??= Promise.all(
        FACES.map(async (f) => {
          const [map, relief] = await Promise.all([
            loadTex(`${base}/proto/deckbox-face-${f}.webp`),
            lite ? null : loadTex(`${base}/proto/deckbox-relief-${f}.webp`, false),
          ]);
          return { map, relief };
        }),
      );
      return maps;
    },
  };
}

/** The lettering of the plate: the page's own serif when it is there, else whatever serif the device has. */
const PLATE_FONT = '"Fraunces Variable", Georgia, "Times New Roman", serif';
const PLATE_PX = { w: 544, h: 160, pad: 56 };

/** A name as the letters a reader sees (an emoji or an accented letter is one), so no cut falls inside one. */
function letters(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl)
    return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map(
      (s) => s.segment,
    );
  return Array.from(text);
}

/**
 * Sets a name on at most two lines no wider than `max`: whole words where they fit, a word too long for a line cut
 * between letters, and whatever is left over after two lines replaced by an ellipsis. `wide` measures a line.
 */
export function fitLines(text: string, max: number, wide: (s: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const joined = line ? `${line} ${word}` : word;
    if (wide(joined) <= max) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const ch of letters(word)) {
      if (line && wide(line + ch) > max) {
        lines.push(line);
        line = ch;
      } else line += ch;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= 2) return lines;
  const last = letters(lines[1]);
  while (last.length && wide(`${last.join("")}…`) > max) last.pop();
  return [lines[0], `${last.join("").trimEnd()}…`];
}

/** The deck's name engraved on aged brass: one line if it fits, smaller, then two lines, then cut short. */
function paintPlate(canvas: HTMLCanvasElement, name: string, seed: number): void {
  const { w, h, pad } = PLATE_PX;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const rnd = mulberry32(seed * 977 + 13);
  const shade = g.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, "#c2a66a");
  shade.addColorStop(0.5, "#b0925a");
  shade.addColorStop(1, "#8c7040");
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);
  // the brushing of the metal and a few dull spots: no two plates alike
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = rnd() < 0.5 ? "rgba(255,240,200,0.05)" : "rgba(40,24,8,0.06)";
    g.lineWidth = 1 + rnd() * 1.5;
    const y = rnd() * h;
    const x = rnd() * w;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 60 + rnd() * 220, y + (rnd() - 0.5) * 3);
    g.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = 14 + rnd() * 30;
    const spot = g.createRadialGradient(x, y, 0, x, y, r);
    spot.addColorStop(0, "rgba(52,34,12,0.16)");
    spot.addColorStop(1, "rgba(52,34,12,0)");
    g.fillStyle = spot;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // an engraved line round the edge
  g.strokeStyle = "rgba(255,236,190,0.35)";
  g.lineWidth = 2;
  g.strokeRect(11.5, 11.5, w - 21, h - 21);
  g.strokeStyle = "rgba(36,22,8,0.8)";
  g.strokeRect(10, 10, w - 21, h - 21);
  const text = name.trim().replace(/\s+/g, " ");
  if (!text) return;
  const max = w - pad * 2;
  const font = (px: number) => {
    g.font = `600 ${px}px ${PLATE_FONT}`;
  };
  const wide = (s: string) => g.measureText(s).width;
  let px = 64;
  let lines = [text];
  font(px);
  while (wide(text) > max && px > 46) {
    px -= 2;
    font(px);
  }
  if (wide(text) > max) {
    px = 50;
    font(px);
    lines = fitLines(text, max, wide);
    // too long for two lines at this size: smaller, down to the smallest that still reads
    while (px > 36 && lines.length > 1 && lines[1].endsWith("…")) {
      px -= 2;
      font(px);
      lines = fitLines(text, max, wide);
    }
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  const lead = px * 1.12;
  lines.forEach((line, i) => {
    const y = h / 2 + (i - (lines.length - 1) / 2) * lead + px * 0.04;
    // each letter twice: a pale lip low and to the right of the dark cut
    g.fillStyle = "rgba(255,238,196,0.5)";
    g.fillText(line, w / 2 + 1.2, y + 1.8);
    g.fillStyle = "#1c1207";
    g.fillText(line, w / 2, y);
  });
}

function plateTexture(name: string, seed: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = PLATE_PX.w;
  canvas.height = PLATE_PX.h;
  paintPlate(canvas, name, seed);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  // the page's serif may not have been fetched yet (nothing else in this view uses it): set again when it has
  const face = `600 48px ${PLATE_FONT}`;
  if (name && document.fonts && !document.fonts.check(face, name))
    document.fonts
      .load(face, name)
      .then((got) => {
        if (!got.length) return;
        paintPlate(canvas, name, seed);
        tex.needsUpdate = true;
      })
      .catch(() => {
        // it keeps the device's serif
      });
  return tex;
}

export class DeckBox {
  readonly group = new THREE.Group();
  /** The leather of the box, all round: what the pointer finds. */
  readonly body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  /** The colour of its first gem, for the glint. */
  readonly tone: THREE.Color;
  /** Where its first gem sits, for the glint. */
  readonly gemAt = new THREE.Vector3(0, MEDAL.y, FRONT + 0.03);
  private readonly face: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly cameo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly gems: { mat: THREE.ShaderMaterial; body: THREE.Color }[] = [];
  private readonly gold: THREE.MeshStandardMaterial;
  /** The front's own colour in full light. */
  private readonly leather: THREE.Color;
  private asked = false;

  /** `name` is what the plate says: the deck's name, as its panel has it. */
  constructor(
    private readonly kit: DeckBoxKit,
    private readonly card: ProtoCard,
    name: string,
    private readonly seed: number,
  ) {
    const gemsOf = [...card.ci].map((ch) => "WUBRG".indexOf(ch)).filter((i) => i >= 0);
    this.tone = gemsOf.length ? MANA[ORB_KEYS[gemsOf[0]]].clone() : GOLD.clone();
    // dark brown leather (not black, or the box's thickness is lost), leaning a little to the deck's colour
    this.body = new THREE.Mesh(
      kit.body,
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x3a2a1c).lerp(this.tone, 0.1),
        roughness: 0.62,
        metalness: 0.05,
      }),
    );
    // the tooled front: every other box has it mirrored, and its leather leans to the deck's colour too
    // (the amber is the picture's own warmth, which went out with its baked light)
    this.leather = new THREE.Color(0xf0c98a).lerp(this.tone, 0.1);
    this.face = new THREE.Mesh(
      kit.faces[(seed >> 1) % 2],
      new THREE.MeshStandardMaterial({
        map: kit.blank.map,
        color: this.leather.clone(),
        ...(kit.blank.relief
          ? {
              bumpMap: kit.blank.relief,
              bumpScale: 0.6,
              roughnessMap: kit.blank.relief,
              metalnessMap: kit.blank.relief,
              roughness: 1,
              metalness: 1,
              envMapIntensity: 0.7,
            }
          : { roughness: 0.7, metalness: 0.2 }),
      }),
    );
    // the cameo is enamel: it takes the hall's light as the box does, and keeps a little light of its own so that a
    // dark picture can still be told
    this.cameo = new THREE.Mesh(
      kit.cameo,
      new THREE.MeshStandardMaterial({
        map: kit.dark,
        emissiveMap: kit.dark,
        emissive: 0xffffff,
        emissiveIntensity: 0,
        color: 0xd0d0d0,
        roughness: 0.55,
        metalness: 0,
        envMapIntensity: 0.3,
      }),
    );
    const plate = new THREE.Mesh(
      kit.plate,
      // (the unlit second picture only makes its shader the cameo's, so one is built for both)
      new THREE.MeshStandardMaterial({
        map: plateTexture(name, seed),
        emissiveMap: kit.dark,
        emissive: 0x000000,
        roughness: 0.5,
        metalness: 0.45,
      }),
    );
    // its gold is its own: the picked box's warms as the lamp finds it
    this.gold = kit.gold.clone();
    this.group.add(this.body, this.face, new THREE.Mesh(kit.fittings, this.gold), this.cameo, plate);
    // the gems of its colours, set in the bezel over the cameo, in WUBRG order
    gemsOf.forEach((gem, i) => {
      // the white gem is far brighter than the others: held back, or it burns out to a blob under the lamp
      const body = new THREE.Color(GEM_BODIES[gem]).multiplyScalar(gem ? 1 : 0.55);
      const mat = gemMaterial(body.clone(), gem + seed * 1.3);
      const mesh = new THREE.Mesh(kit.gem, mat);
      const a = Math.PI / 2 - (i - (gemsOf.length - 1) / 2) * 0.52;
      // on the bezel's outer side, clear of the art's top edge
      const r = MEDAL.r + 0.02;
      mesh.position.set(Math.cos(a) * r, MEDAL.y + Math.sin(a) * r * MEDAL.tall, FRONT + 0.03);
      mesh.scale.setScalar(gemsOf.length > 1 ? 0.034 : 0.042);
      if (!i) this.gemAt.copy(mesh.position);
      this.group.add(mesh);
      this.gems.push({ mat, body });
    });
  }

  /** Fetches its pictures: called when the section is first looked at, never before. */
  load(): void {
    if (this.asked) return;
    this.asked = true;
    this.kit
      .maps()
      .then((maps) => {
        const { map, relief } = maps[this.seed % maps.length];
        const m = this.face.material;
        m.map = map;
        if (relief) m.bumpMap = m.roughnessMap = m.metalnessMap = relief;
      })
      .catch((e) => console.warn("deck box face left plain", e));
    loadTexture(this.card.img)
      .then((t) => {
        this.cameo.material.map = this.cameo.material.emissiveMap = t;
      })
      .catch(() => {
        // no picture: the cameo stays dark
      });
  }

  /** `near` is 1 for the box in front and 0 for the rest; `bright` is how much of its own light the art keeps. */
  shade(near: number, bright: number, t: number): void {
    // out of the lamp a box keeps its shape and loses its colour, as in the picture
    this.face.material.color.copy(this.leather).multiplyScalar(0.09 + 0.91 * bright ** 2.5);
    this.cameo.material.emissiveIntensity = 0.1 + bright * 0.4;
    this.gold.emissiveIntensity = near * 0.5;
    for (const g of this.gems) {
      g.mat.uniforms.uTime.value = t;
      (g.mat.uniforms.uBody.value as THREE.Color).copy(g.body).multiplyScalar(0.35 + 0.65 * near);
    }
  }
}

const RIM_LIGHT = new THREE.Color(1.0, 0.55, 0.18);

/**
 * The light of the box that is picked: its gold edge itself glows (a thin solid line round the front cover, which the
 * bloom softens), so nothing see-through ever crosses the box. Hang it on that box's group and give it its strength.
 */
export function boxRim(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> & {
  glow(amount: number, t: number): void;
} {
  const bars: THREE.BufferGeometry[] = [];
  const w = W + 0.02;
  const h = H + 0.02;
  for (const s of [-1, 1]) {
    bars.push(new THREE.BoxGeometry(0.012, h + 0.012, 0.03).translate((s * w) / 2, 0, FRONT - 0.012));
    bars.push(new THREE.BoxGeometry(w - 0.012, 0.012, 0.03).translate(0, (s * h) / 2, FRONT - 0.012));
  }
  const mesh = new THREE.Mesh(mergeGeometries(bars), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  return Object.assign(mesh, {
    glow(amount: number, t: number) {
      mesh.visible = amount > 0.01;
      mesh.material.color.copy(RIM_LIGHT).multiplyScalar(amount * (0.9 + 0.1 * Math.sin(t * 1.7)));
    },
  });
}

/** The glint on the picked box's first gem: hang it on that box's group, well in front of the bezel. */
export function boxGlint(): THREE.Sprite {
  const star = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: starTexture(),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  star.renderOrder = 12;
  return star;
}
