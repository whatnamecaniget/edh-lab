import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  backTexture,
  CARD_H,
  CARD_W,
  cardMaterial,
  loadTexture,
  outlineMesh,
  type ProtoCard,
  stackGeometry,
} from "./cards";
import { deckTitle } from "./deckdata";

export { deckTitle };

import { GOLD, MANA, mulberry32 } from "./fx";
import { GEM_BODIES, gemMaterial, ORB_KEYS, starTexture, type Textures } from "./hall";
import { CARVED_PLAIN, carvedBand, carvedSides } from "./props";
import { agedGold, carvedStone, chamberStone } from "./room";

/**
 * A Commander deck box, made from what the hall is made of: a body of the pillars' fluted stone, a lid wrapped in one
 * of their gold rune bands, aged gold fittings, the commander's art behind an arched window, the deck's name in plain
 * letters on a plaque, and a clasp set with the gems of its colours. Sizes are in card widths; the box is centred on its middle.
 */
const W = 1.0;
const D = 0.72;
const BODY = 1.02;
const SEAM = 0.03;
const LID = 0.3;
const LID_W = W + 0.04;
const LID_D = D + 0.04;
const ROOF = 0.1;
const LID_Y = BODY + SEAM;
const ROOF_Y = LID_Y + LID + 0.035;
const H = ROOF_Y + ROOF;
const FRONT = D / 2;
/** The window the art shows through: its width, the height of its straight sides, the rise of its arch, its sill. */
const WIN = { w: 0.66, side: 0.38, rise: 0.15, y: 0.33 };
const SEAL = { y: BODY - 0.06, z: FRONT + 0.07, r: 0.112 };
/** The part of a card's picture that is its art: middle, top and height, in shares of the card. */
const ART = { x: 0.5, top: 0.118, h: 0.43 };

/** An upright opening with a low arched head, its sill on y = 0. */
function archPath<T extends THREE.Path>(path: T, w: number, side: number, rise: number, y = 0): T {
  const r = (w * w) / 4 / (2 * rise) + rise / 2;
  const cy = y + side + rise - r;
  const a = Math.atan2(y + side - cy, w / 2);
  path.moveTo(-w / 2, y);
  path.lineTo(w / 2, y);
  path.lineTo(w / 2, y + side);
  path.absarc(0, cy, r, a, Math.PI - a, false);
  path.lineTo(-w / 2, y);
  return path;
}

/** The deck inside a box: how large its cards are against the box (they lie flat, long side across it), how thick it is. */
const STACK = { scale: 0.62, thick: 0.3 };
/** Where the lid turns: the back edge of its foot. */
const HINGE = { y: LID_Y - H / 2, z: -LID_D / 2 };
/** How far back the lid swings (radians), and how far over its mouth the deck comes to rest. */
const LID_OPEN = 1.95;
const STACK_RISE = 0.34;

/** The parts every box shares. */
export interface DeckBoxKit {
  tex: Textures;
  lite: boolean;
  gold: THREE.MeshStandardMaterial;
  dark: THREE.Material;
  /** The gold on the body (foot, lip, shoes, window frame, plate, clasp, hinges) and on the lid (bands, straps, roof plate). */
  fittings: THREE.BufferGeometry;
  lidFittings: THREE.BufferGeometry;
  /** The dark gap of the seam, on the body. */
  seam: THREE.BufferGeometry;
  /** The lid's lining, and the mouth of the box with the light inside it. */
  lining: THREE.BufferGeometry;
  mouth: THREE.BufferGeometry;
  /** The deck itself, and what it is made of: the top card's back, the same underneath, the cut edges. */
  stack: THREE.BufferGeometry;
  stackSkin: THREE.Material[];
  roof: THREE.BufferGeometry;
  window: THREE.BufferGeometry;
  plaque: THREE.BufferGeometry;
  gem: THREE.BufferGeometry;
  stud: THREE.BufferGeometry;
}

export function deckBoxKit(tex: Textures, lite: boolean): DeckBoxKit {
  // the lid lifts: what is on it is kept apart from what is on the body
  const parts: THREE.BufferGeometry[] = [];
  const lidParts: THREE.BufferGeometry[] = [];
  let into = parts;
  const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => {
    geo.translate(x, y - H / 2, z);
    into.push(geo.index ? geo.toNonIndexed() : geo);
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    add(new THREE.BoxGeometry(w, h, d), x, y, z);
  // foot, the raised band along the lid's lower edge, the rim under the roof
  box(W + 0.07, 0.07, D + 0.07, 0, 0.035, 0);
  into = lidParts;
  box(LID_W + 0.05, 0.05, LID_D + 0.05, 0, LID_Y + 0.025, 0);
  into = parts;
  // a thin lip on the body's own top edge: the seam is the dark line between the two
  box(W + 0.03, 0.022, D + 0.03, 0, BODY - 0.011, 0);
  into = lidParts;
  box(LID_W + 0.04, 0.035, LID_D + 0.04, 0, LID_Y + LID + 0.0175, 0);
  // corner pieces: shoes on the foot, straps up the lid
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      into = parts;
      box(0.1, 0.17, 0.1, sx * (W / 2 - 0.036), 0.085, sz * (D / 2 - 0.036));
      into = lidParts;
      box(0.06, LID, 0.06, sx * (LID_W / 2 - 0.018), LID_Y + LID / 2, sz * (LID_D / 2 - 0.018));
    }
  into = parts;
  // the window's frame, with its sill
  const frame = archPath(new THREE.Shape(), WIN.w + 0.06, WIN.side + 0.03, WIN.rise + 0.03, -0.03);
  frame.holes.push(archPath(new THREE.Path(), WIN.w, WIN.side, WIN.rise));
  add(
    new THREE.ExtrudeGeometry(frame, {
      depth: 0.03,
      bevelEnabled: true,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      bevelSegments: 1,
      curveSegments: lite ? 8 : 16,
    }),
    0,
    WIN.y,
    FRONT - 0.004,
  );
  box(WIN.w + 0.13, 0.03, 0.06, 0, WIN.y - 0.043, FRONT + 0.03);
  // the plate the nameplate lies on
  box(0.66, 0.17, 0.024, 0, 0.195, FRONT + 0.012);
  // the clasp: an eight-sided seal over the seam and the ring that holds its gem
  const seal = new THREE.CylinderGeometry(SEAL.r - 0.012, SEAL.r, 0.07, 8);
  seal.rotateX(Math.PI / 2);
  add(seal, 0, SEAL.y, SEAL.z - 0.035);
  add(new THREE.TorusGeometry(0.066, 0.013, 6, lite ? 12 : 24), 0, SEAL.y, SEAL.z);
  if (!lite) {
    // hinges across the seam at the back, a plate on the roof
    for (const sx of [-1, 1]) box(0.16, 0.14, 0.03, sx * 0.26, LID_Y + 0.02, -LID_D / 2 - 0.02);
    into = lidParts;
    box(LID_W * 0.5, 0.02, LID_D * 0.5, 0, H, 0);
    into = parts;
  }
  // the roof (a low four-sided cap) and the dark gap of the seam
  const roof = new THREE.CylinderGeometry(0.39, Math.SQRT1_2, ROOF, 4, 1);
  roof.rotateY(Math.PI / 4);
  roof.scale(LID_W + 0.04, 1, LID_D + 0.04);
  roof.translate(0, ROOF_Y + ROOF / 2 - H / 2, 0);
  const seam = new THREE.BoxGeometry(W - 0.03, SEAM + 0.02, D - 0.03);
  seam.translate(0, BODY + SEAM / 2 - H / 2, 0);
  // seen only when the box is open: the lid's dark lining inside its gold edge, and the mouth with the light in it
  // (shut, both lie inside the seam and the lid's band)
  const lining = new THREE.PlaneGeometry(LID_W - 0.07, LID_D - 0.07);
  lining.rotateX(Math.PI / 2);
  lining.translate(0, LID_Y - 0.002 - H / 2, 0);
  const mouth = new THREE.PlaneGeometry(W - 0.05, D - 0.05);
  mouth.rotateX(-Math.PI / 2);
  mouth.translate(0, BODY + SEAM + 0.012 - H / 2, 0);
  const stack = stackGeometry(STACK.scale, STACK.thick);
  // the cards lie with their long side across the box; the stack's foot is at y = 0, so it can be thinned from the top
  stack.rotateY(Math.PI / 2);
  stack.translate(0, STACK.thick / 2, 0);
  const edges = document.createElement("canvas");
  edges.width = 4;
  edges.height = 64;
  const eg = edges.getContext("2d") as CanvasRenderingContext2D;
  const rnd = mulberry32(31);
  for (let y = 0; y < 64; y++) {
    const v = y % 2 ? 150 + rnd() * 60 : 70 + rnd() * 40;
    eg.fillStyle = `rgb(${v},${v * 0.93},${v * 0.8})`;
    eg.fillRect(0, y, 4, 1);
  }
  const edgeMap = new THREE.CanvasTexture(edges);
  edgeMap.colorSpace = THREE.SRGBColorSpace;
  const paper = new THREE.MeshStandardMaterial({ map: edgeMap, roughness: 0.8 });
  const back = new THREE.MeshStandardMaterial({
    map: backTexture(),
    color: 0xb0b0b0,
    roughness: 0.9,
    envMapIntensity: 0.15,
  });
  // the art: the window's opening, showing the card's picture from its art box
  const window = new THREE.ShapeGeometry(
    archPath(new THREE.Shape(), WIN.w, WIN.side, WIN.rise),
    lite ? 8 : 16,
  );
  const p = window.attributes.position as THREE.BufferAttribute;
  const uv = window.attributes.uv as THREE.BufferAttribute;
  const k = (ART.h * CARD_H) / (WIN.side + WIN.rise);
  for (let i = 0; i < p.count; i++)
    uv.setXY(
      i,
      ART.x + (p.getX(i) * k) / CARD_W,
      1 - ART.top - ((WIN.side + WIN.rise - p.getY(i)) * k) / CARD_H,
    );
  window.setAttribute("aFace", new THREE.BufferAttribute(new Float32Array(p.count), 1));
  window.translate(0, WIN.y - H / 2, FRONT + 0.004);
  const plaque = new THREE.PlaneGeometry(0.62, 0.13);
  plaque.translate(0, 0.195 - H / 2, FRONT + 0.0245);
  const gem = new THREE.IcosahedronGeometry(0.066, lite ? 0 : 1);
  gem.scale(1, 1, 0.62);
  const stud = new THREE.IcosahedronGeometry(0.036, 0);
  const gold = agedGold();
  gold.map = tex.brass;
  // the brass picture is far yellower than the hall's aged gold: this brings the two together
  gold.color.set(0xb0b0c8);
  return {
    tex,
    lite,
    gold,
    dark: chamberStone(tex).stoneDark,
    fittings: mergeGeometries(parts) as THREE.BufferGeometry,
    lidFittings: mergeGeometries(lidParts) as THREE.BufferGeometry,
    seam,
    lining,
    mouth,
    stack,
    stackSkin: [back, back, paper],
    roof,
    window,
    plaque,
    gem,
    stud,
  };
}

/** The lettering of the plate: the page's own serif when it is there, else whatever serif the device has. */
const PLATE_FONT = '"Fraunces Variable", Georgia, "Times New Roman", serif';
const PLATE_PX = { w: 512, h: 108, pad: 30 };

/** The light inside an open box, seen through its mouth: hot in the middle, falling off to the dark of the walls. */
function mouthMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uGlow: { value: 0 }, uTone: { value: new THREE.Color(1, 0.62, 0.24) } },
    vertexShader:
      "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform float uGlow; uniform vec3 uTone; varying vec2 vUv;
      void main(){
        vec2 p = (vUv - 0.5) * 2.0;
        // looked into from the front and above: the floor of the box shows toward the back of its mouth, the near
        // wall hides its front; the light wells up from the floor and dies up the walls
        vec2 f = (p - vec2(0.0, 0.2)) / vec2(0.74, 0.62);
        // no edge to the floor's light: it is a glow, hot only in the middle, and gone well before the walls
        float d = length(max(abs(f) - vec2(0.4, 0.25), 0.0));
        float floorIn = 1.0 - smoothstep(0.0, 0.85, d);
        float well = exp(-dot(f, f) * 2.4);
        float wall = 1.0 - smoothstep(0.0, 1.0, max(abs(p.x), abs(p.y)));
        float lit = mix(0.1 + 0.5 * wall, 0.16 + 1.75 * well, floorIn * floorIn);
        vec3 col = vec3(0.012, 0.009, 0.014) + uTone * lit * uGlow;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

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
 * between letters, and what is left after two lines replaced by an ellipsis (cut at a word where there is one).
 * `wide` measures a line; `cut` says the ellipsis was needed.
 */
export function fitLines(
  text: string,
  max: number,
  wide: (s: string) => number,
): { lines: string[]; cut: boolean } {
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
  if (lines.length <= 2) return { lines, cut: false };
  let last = lines[1];
  const room = (s: string) => wide(`${s}…`) <= max;
  while (last.includes(" ") && !room(last)) last = last.slice(0, last.lastIndexOf(" "));
  const rest = letters(last);
  while (rest.length && !room(rest.join(""))) rest.pop();
  return { lines: [lines[0], `${rest.join("").trimEnd()}…`], cut: true };
}

/** The deck's name engraved in dark ink on the gold plate: one line if it fits, smaller, then two lines, then cut short. */
function paintPlate(canvas: HTMLCanvasElement, name: string): void {
  const { w, h, pad } = PLATE_PX;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const shade = g.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, "#b2955c");
  shade.addColorStop(1, "#86693a");
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "#1d1206";
  g.lineWidth = 3;
  g.strokeRect(7, 7, w - 14, h - 14);
  const text = name.trim().replace(/\s+/g, " ");
  if (!text) return;
  const max = w - pad * 2;
  const font = (px: number) => {
    g.font = `600 ${px}px ${PLATE_FONT}`;
  };
  const wide = (s: string) => g.measureText(s).width;
  let px = 58;
  let lines = [text];
  font(px);
  while (wide(text) > max && px > 40) {
    px -= 2;
    font(px);
  }
  if (wide(text) > max) {
    // two lines, as large as lets the whole name in; if none does, the smallest, with an ellipsis
    px = 40;
    font(px);
    let set = fitLines(text, max, wide);
    while (set.cut && px > 28) {
      px -= 2;
      font(px);
      set = fitLines(text, max, wide);
    }
    lines = set.lines;
  }
  // whatever the glyphs do (stacked accents, tall emoji), nothing leaves the frame; the clip is undone below so a
  // second paint (after the font arrives) starts from an unclipped canvas
  g.save();
  g.beginPath();
  g.rect(11, 11, w - 22, h - 22);
  g.clip();
  g.textAlign = "center";
  g.textBaseline = "middle";
  const lead = px * 1.1;
  lines.forEach((line, i) => {
    const y = h / 2 + (i - (lines.length - 1) / 2) * lead + px * 0.04;
    // each letter twice: a pale lip low and to the right of the dark cut
    g.fillStyle = "rgba(255,238,196,0.45)";
    g.fillText(line, w / 2 + 1, y + 1.6);
    g.fillStyle = "#1d1206";
    g.fillText(line, w / 2, y);
  });
  g.restore();
}

function plaqueTexture(name: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = PLATE_PX.w;
  canvas.height = PLATE_PX.h;
  paintPlate(canvas, name);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  // the page's serif may not have been fetched yet (nothing else in this view uses it): set again when it has
  const face = `600 48px ${PLATE_FONT}`;
  if (name.trim() && document.fonts && !document.fonts.check(face, name))
    document.fonts
      .load(face, name)
      .then((got) => {
        if (!got.length) return;
        paintPlate(canvas, name);
        tex.needsUpdate = true;
      })
      .catch(() => {
        // it keeps the device's serif
      });
  return tex;
}

export class DeckBox {
  readonly group = new THREE.Group();
  /** The stone of the box: what the pointer finds. */
  readonly body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  /** The colour of its first gem, for the glint. */
  readonly tone: THREE.Color;
  /** The lid's stone: the pointer finds it too. */
  readonly lid: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  /** The deck inside: its foot rests in the mouth until the box is opened. Its place and turn are where the cards come from. */
  readonly stack: THREE.Mesh;
  private readonly hinge = new THREE.Group();
  private readonly mouth: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly art: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly gems: { mat: THREE.ShaderMaterial; body: THREE.Color }[] = [];
  private readonly lidParts: THREE.Group;
  /** The commander's picture, once it has arrived: the open deck shows the same one on its card. */
  picture: THREE.Texture | null = null;

  constructor(kit: DeckBoxKit, card: ProtoCard, seed: number) {
    const gemsOf = [...card.ci].map((ch) => "WUBRG".indexOf(ch)).filter((i) => i >= 0);
    this.tone = gemsOf.length ? MANA[ORB_KEYS[gemsOf[0]]].clone() : GOLD.clone();
    // every box takes another stretch of the picture, and another of its three rune bands for the lid
    const turn = 0.47 + ((seed * 0.37) % 1) * 0.06;
    const stone = carvedSides({
      width: W,
      depth: D,
      y0: -H / 2,
      y1: BODY - H / 2,
      v: CARVED_PLAIN,
      turn: turn + seed * 0.31,
    });
    const lidStone = carvedSides({
      width: LID_W,
      depth: LID_D,
      y0: LID_Y - H / 2,
      y1: LID_Y + LID - H / 2,
      v: carvedBand(seed % 3, 0.05),
      turn,
    });
    const carved = carvedStone(kit.tex);
    // the stone leans a little to the deck's colour; its rune band wakes when the box is picked
    carved.color.set(0xd6d2ce).lerp(this.tone, 0.2);
    carved.emissive.copy(GOLD).lerp(this.tone, 0.3);
    this.body = new THREE.Mesh(stone, carved);
    this.lid = new THREE.Mesh(lidStone, carved);
    this.art = new THREE.Mesh(kit.window, cardMaterial(null));
    loadTexture(card.img)
      .then((t) => {
        this.picture = t;
        this.art.material.uniforms.uMap.value = t;
        this.art.material.uniforms.uHas.value = 1;
      })
      .catch(() => {
        // no picture: the window keeps the card back
      });
    const plate = kit.gold.clone();
    plate.map = plaqueTexture(deckTitle(card));
    plate.color.set(0xffffff);
    this.mouth = new THREE.Mesh(kit.mouth, mouthMaterial());
    this.mouth.material.uniforms.uTone.value.lerp(this.tone, 0.18);
    this.stack = new THREE.Mesh(kit.stack, kit.stackSkin);
    // shut, the deck lies just under the mouth, out of sight
    this.stack.position.y = BODY + SEAM - H / 2 - STACK.thick;
    this.stack.visible = false;
    // the lid's parts keep the box's own measures: the hinge group turns them about the lid's back edge
    const lid = new THREE.Group();
    lid.position.set(0, -HINGE.y, -HINGE.z);
    lid.add(
      this.lid,
      new THREE.Mesh(kit.roof, kit.dark),
      new THREE.Mesh(kit.lidFittings, kit.gold),
      new THREE.Mesh(kit.lining, kit.dark),
    );
    this.hinge.position.set(0, HINGE.y, HINGE.z);
    this.hinge.add(lid);
    this.lidParts = lid;
    this.group.add(
      this.body,
      new THREE.Mesh(kit.seam, kit.dark),
      new THREE.Mesh(kit.fittings, kit.gold),
      this.art,
      new THREE.Mesh(kit.plaque, plate),
      this.mouth,
      this.stack,
      this.hinge,
    );
    // the first colour's gem in the clasp, the others as studs along the lid's band, in WUBRG order
    gemsOf.forEach((gem, i) => {
      // the white gem is far brighter than the others: held back, or it burns out to a blob under the lamp
      const body = new THREE.Color(GEM_BODIES[gem]).multiplyScalar(gem ? 1 : 0.55);
      const mat = gemMaterial(body.clone(), gem + seed * 1.3);
      const mesh = new THREE.Mesh(i ? kit.stud : kit.gem, mat);
      if (i)
        mesh.position.set((i % 2 ? 1 : -1) * (0.2 + 0.13 * ((i - 1) >> 1)), LID_Y + 0.025, LID_D / 2 + 0.03);
      else mesh.position.set(0, SEAL.y, SEAL.z);
      mesh.position.y -= H / 2;
      // the studs sit on the lid's band and lift with it; the clasp's gem stays on the body
      (i ? this.lidParts : this.group).add(mesh);
      this.gems.push({ mat, body });
    });
  }

  private glow = 0;
  /**
   * Opens the box, each from 0 to 1: `lid` swings it back on its hinges, `glow` is the light inside, `rise` lifts the
   * deck out over the mouth, `left` is how much of the deck is still in the stack (its cards go to the table).
   */
  open(lid: number, glow: number, rise: number, left: number): void {
    this.hinge.rotation.x = -LID_OPEN * lid;
    this.glow = glow;
    const stack = this.stack;
    // a deck that is all on the table, or shut away, is not drawn
    stack.visible = lid > 0.02 && left > 0.004;
    stack.scale.y = Math.max(0.004, left);
    stack.position.y = BODY + SEAM - H / 2 - STACK.thick * (1 - rise) + rise * STACK_RISE;
  }

  /** The top of the deck inside, in the box's own measures: where a card leaves it, lying face down, long side across. */
  stackTop(out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, this.stack.position.y + STACK.thick * this.stack.scale.y, 0);
  }
  static readonly STACK_SCALE = STACK.scale;

  /** `near` is 1 for the box in front and 0 for the rest; `bright` is how much of its true colours the art shows. */
  shade(near: number, bright: number, t: number): void {
    this.art.material.uniforms.uBright.value = bright;
    this.body.material.emissiveIntensity = near * 0.5;
    this.mouth.material.uniforms.uGlow.value = this.glow;
    for (const g of this.gems) {
      g.mat.uniforms.uTime.value = t;
      (g.mat.uniforms.uBody.value as THREE.Color).copy(g.body).multiplyScalar(0.35 + 0.65 * near);
    }
  }
}

/** Where the light inside an open box is, for a lamp: in the box's own measures. */
export const BOX_MOUTH = new THREE.Vector3(0, BODY + SEAM - H / 2 + 0.12, 0);

/** The soft gold light round the front of the box that is picked: hang it on that box's group. */
export function boxOutline(): ReturnType<typeof outlineMesh> {
  const outline = outlineMesh();
  // round the front as far up as the roof's rim, and softer than a card's: there is more gold here already
  outline.scale.set((LID_W + 0.07) / CARD_W, (ROOF_Y + 0.02) / CARD_H, 1);
  outline.material.uniforms.uColor.value.multiplyScalar(0.7);
  // clear of the rims and the frame; the clasp alone reaches through it, in the middle, where it gives no light
  outline.position.set(0, (ROOF_Y - H) / 2, FRONT + 0.06);
  return outline;
}

/** The glint on the picked box's gem: hang it on that box's group, well in front of the clasp. */
export function boxGlint(): THREE.Sprite {
  const star = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: starTexture(),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  star.position.set(0, SEAL.y - H / 2, SEAL.z + 0.16);
  star.renderOrder = 12;
  return star;
}
