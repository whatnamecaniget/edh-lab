import * as THREE from "three";
import {
  backTexture,
  CardSwarm,
  cardMesh,
  cardShadow,
  closeUp,
  large,
  outlineMesh,
  type ProtoCard,
  type ProtoData,
  stackGeometry,
} from "./cards";
import { boxGlint, boxRim, DeckBox, deckBoxKit } from "./deckbox";
import type { FoilKit } from "./foil";
import { GOLD, MANA, mulberry32 } from "./fx";
import {
  circleLayers,
  floorWithCircle,
  Gyro,
  ORB_KEYS,
  polishFloor,
  type Textures,
  turnCircles,
} from "./hall";
import { archPath, carvedDrum, Jewel, paintedStream } from "./props";
import { agedGold, carvedStone, chamberStone, WING_TONES, Wing } from "./room";

export interface Panel {
  kind: "card" | "commander" | "deck" | "pod" | "lab";
  title: string;
  mc?: string;
  ci?: string;
  rows: [string, string][];
  text?: string;
  actions: string[];
  note?: string;
}

export interface StationCtx {
  camera: THREE.PerspectiveCamera;
  pointer: THREE.Vector2;
  raycaster: THREE.Raycaster;
  /** Upright and not wide: the panel sits below the scene instead of beside it. */
  upright: () => boolean;
  /** Width and height of the picture, in CSS pixels. */
  size: () => [number, number];
  /** Phones and tablets get the lighter cards. */
  lite: boolean;
  /** Where the page is served from: what comes before /proto/ in a picture's address. */
  base: string;
  /** The Collection vortex as a spiral storm (`?vortex=storm`), for comparing with the usual one. */
  storm: boolean;
  /** A finger leaves no pointer to tilt a card with, so a card held up sways by itself. */
  touch: () => boolean;
  /** The foil kit, once it has arrived (never on phones and tablets). */
  foil: FoilKit | null;
  panel: (p: Panel | null) => void;
  sfx: (name: "tick" | "rustle" | "whoosh" | "chime" | "crackle" | "select") => void;
  setCursor: (c: string) => void;
}

export interface Station {
  id: string;
  name: string;
  group: THREE.Group;
  view: { pos: THREE.Vector3; target: THREE.Vector3 };
  enter(): void;
  exit(): void;
  /** Called as the view cuts to or away from the section: what only it needs drawn. */
  show(on: boolean): void;
  /**
   * Something made of the section's own materials, for the one draw before the gate that builds every shader: without
   * it they are built in the first frame the section is seen, which stalls.
   */
  warm?(): THREE.Object3D;
  update(dt: number, t: number): void;
  hover?(): void;
  click?(): boolean;
  key?(e: KeyboardEvent): boolean;
  step?(d: 1 | -1): void;
  filter?(f: CollectionFilter): number;
  scroll?(dy: number): void;
  anchors?(): { pos: THREE.Vector3; text: string; sub?: string }[];
  /** How far (px) the picture should be drawn to the left while the panel is open, so the section sits beside it. */
  aside?(): number;
  back?(): boolean;
}

const WHITE = new THREE.Color(1, 1, 1);
const eur = (e: number | null) => (e == null ? "n/a" : `${e.toFixed(2)} EUR`);
const shortType = (t: string) => t.split(" // ")[0];

/** What every section stands in: a wing of the hall (the same chamber, in its gem's tone) and its floor circle. */
interface Stage {
  g: THREE.Group;
  /** The viewer has just arrived. */
  arrive(): void;
  /** Drawn only while the viewer is there (it holds no light, so hiding it is free). */
  show(on: boolean): void;
  /** Dust, sparkles, runes and the floor circle, each frame. */
  tick(dt: number, t: number): void;
}

function stageBase(tex: Textures, origin: THREE.Vector3, gem: number, lite: boolean): Stage {
  const g = new THREE.Group();
  g.position.copy(origin);
  const floor = floorWithCircle(tex, 21, 13);
  polishFloor(floor, WING_TONES[gem].floor, 0.6, 0.09);
  const circles = circleLayers(floor);
  g.add(floor);
  const wing = new Wing(tex, WING_TONES[gem], lite ? 0.6 : 1);
  wing.group.visible = false;
  g.add(wing.group);
  g.add(new THREE.HemisphereLight(0x5a5070, 0x0a0810, 0.6));
  // nothing in a wing ever moves: its places are worked out once here, and the walk over the whole scene that every
  // draw begins with (three a frame) passes its several hundred parts by
  g.updateMatrixWorld(true);
  wing.group.updateMatrixWorld = () => {};
  return {
    g,
    arrive: () => wing.arrive(),
    show(on) {
      wing.group.visible = on;
    },
    tick(dt, t) {
      wing.update(dt, t);
      turnCircles(circles, dt, t);
    },
  };
}

/** Shared focus: a card flies to the camera, spins, glows, and shows its panel. */
class Focus {
  mesh: ReturnType<typeof cardMesh> | null = null;
  private readonly shadow = cardShadow(0.34, 0.72);
  outline = outlineMesh();
  active = false;
  private from = new THREE.Matrix4();
  private k = 0;
  private dir = 0;
  constructor(
    private readonly root: THREE.Group,
    private readonly ctx: StationCtx,
  ) {
    this.outline.visible = false;
  }
  open(
    card: ProtoCard,
    fromWorld: THREE.Matrix4,
    holo: boolean,
    thumb: { map: THREE.Texture; rect: THREE.Vector4 },
  ) {
    this.close(true);
    const mesh = cardMesh(null);
    const u = mesh.material.uniforms;
    u.uHolo.value = holo ? 1 : 0;
    // the small picture it had in the swarm flies up; the sharp ones replace it as they arrive
    u.uMap.value = thumb.map;
    u.uRect.value.copy(thumb.rect);
    u.uHas.value = 1;
    let best = 0;
    const sharpen = (url: string, rank: number) =>
      closeUp(url).then((tex) => {
        if (rank < best) return;
        best = rank;
        u.uMap.value = tex;
        u.uRect.value.set(0, 0, 1, 1);
      });
    sharpen(card.img, 1).catch(() => {});
    if (!this.ctx.lite) sharpen(large(card.img), 2).catch(() => {});
    this.mesh = mesh;
    // settled as it is picked up: a kit that arrives while the card is in the air waits for the next one
    if (holo) this.ctx.foil?.wear(mesh);
    this.mesh.add(this.shadow);
    this.mesh.add(this.outline);
    this.outline.position.z = -0.02;
    this.outline.visible = true;
    this.root.add(this.mesh);
    this.from.copy(fromWorld);
    this.k = 0;
    this.dir = 1;
    this.active = true;
  }
  close(instant = false) {
    if (!this.mesh) return;
    if (instant) {
      this.drop();
      this.active = false;
      return;
    }
    this.dir = -1;
  }
  private drop() {
    if (!this.mesh) return;
    this.root.remove(this.mesh);
    this.mesh.material.dispose();
    this.mesh = null;
  }
  update(dt: number, t: number): boolean {
    if (!this.mesh) return false;
    this.k = Math.min(1, Math.max(0, this.k + dt * this.dir * 1.6));
    const e = this.k < 0.5 ? 4 * this.k ** 3 : 1 - (-2 * this.k + 2) ** 3 / 2;
    const cam = this.ctx.camera;
    // upright screens: centred and closer, since the panel sits below instead of beside
    const target = (
      this.ctx.upright() ? new THREE.Vector3(0, 0, -3.6) : new THREE.Vector3(-0.5, -0.02, -3.6)
    ).applyMatrix4(cam.matrixWorld);
    const p0 = new THREE.Vector3(),
      q0 = new THREE.Quaternion(),
      s0 = new THREE.Vector3();
    this.from.decompose(p0, q0, s0);
    const inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    const tLocal = target.applyMatrix4(inv);
    const p0Local = p0.applyMatrix4(inv);
    this.mesh.position.lerpVectors(p0Local, tLocal, e);
    const camQ = cam.quaternion.clone();
    const touch = this.ctx.touch();
    // never quite still: the light keeps moving on it, widely where there is no pointer to tilt it with
    const sway = touch ? 1 : 0.14;
    const tilt = new THREE.Euler(
      Math.sin(t * 0.53) * 0.12 * sway - (touch ? 0 : this.ctx.pointer.y * 0.25),
      Math.sin(t * 0.71) * 0.3 * sway + (touch ? 0.06 : this.ctx.pointer.x * 0.35 + 0.18),
      0,
    );
    const qT = camQ.multiply(new THREE.Quaternion().setFromEuler(tilt));
    this.mesh.quaternion.slerpQuaternions(q0, qT, e);
    this.mesh.rotateY((1 - e) * Math.PI * 2 * this.dir);
    this.mesh.scale.setScalar(THREE.MathUtils.lerp(s0.x, 1.0, e));
    this.outline.material.uniforms.uTime.value = t;
    this.outline.material.uniforms.uAmt.value = e * 0.8;
    if (this.dir < 0 && this.k <= 0) {
      this.drop();
      this.active = false;
      return true;
    }
    return false;
  }
}

export interface CollectionFilter {
  q: string;
  colors: string[];
  types: string[];
  mv: number[];
  maxPrice: number | null;
  sort: "rank" | "price" | "mv" | "name";
  mode: "vortex" | "wall" | "curve";
}

const mvOf = (mc: string) => {
  let n = 0;
  for (const m of mc.split(" // ")[0].matchAll(/\{([^}]+)\}/g)) {
    const s = m[1];
    if (/^\d+$/.test(s)) n += Number(s);
    else if (s !== "X" && s !== "Y") n += 1;
  }
  return n;
};

/** The shape of the storm vortex: lengths in the scene's units, angles in radians. */
const VX = {
  /** About one arm for every `perArm` cards shown, within these bounds; an arm is up to `maxLanes` files of `perLane` cards. */
  perArm: 80,
  minArms: 5,
  maxArms: 7,
  perLane: 26,
  maxLanes: 3,
  /** The clear middle round the gyroscope, and how far out the arms reach. */
  Rin: 2.4,
  Rout: 5.9,
  /** Between the files of an arm (in card widths), the dark lane between two arms, the least and most from card to card. */
  lane: 1.03,
  gap: 1.1,
  dmin: 0.1,
  dmax: 0.62,
  show: 0.27,
  /** How far in front of the next an overlapping card must stand. */
  clear: 0.04,
  /** Below `roomy` cards they grow, up to `maxZoom`; an upright screen shows them at `sizeUp`. */
  roomy: 300,
  maxZoom: 1.6,
  size: 0.6,
  sizeUp: 0.7,
  /** A card at the head of an arm against one at its end; a crowded arm's cards against a thin one's. */
  head: 1.16,
  tail: 0.74,
  crowd: 0.8,
  /** The swell that runs out along the arms: its height, its speed, how much the cards tip with it; and the roll. */
  swell: 0.42,
  swellUp: 0.2,
  flow: 1.1,
  tip: 0.1,
  lean: -0.1,
  roll: 0.014,
  rollJ: 0.1,
  /** Its turning at rest. */
  spin: 0.055,
  /** Drawn out sideways to the screen's width less `sideGap`, within these bounds; and its depth, wide and upright. */
  sideGap: 1.6,
  minWide: 0.52,
  maxWide: 1.9,
  deep: 0.76,
  deepUp: 0.74,
  /** How much further a card far from the eye comes out when the pointer is on it. */
  pull: 0.3,
  /** The far side darkens: from this far behind the middle, down to this, by this far behind. */
  fadeFrom: 0,
  fadeFloor: 0.5,
  fadeTo: 6,
  /** Up to this many cards stand in one row round the front instead. */
  few: 10,
};

export function collectionStation(
  tex: Textures,
  data: ProtoData,
  ctx: StationCtx,
  origin: THREE.Vector3,
): Station {
  const stage = stageBase(tex, origin, 0, ctx.lite);
  const g = stage.g;
  const swarm = new CardSwarm(data.cards, ctx.lite);
  const vortex = new THREE.Group();
  vortex.position.set(0, 4.2, 0);
  vortex.rotation.x = -0.35;
  vortex.add(swarm.mesh);
  g.add(vortex);
  const core = new Gyro(tex, 0.42);
  core.group.position.set(0, 4.2, 0);
  g.add(core.group);
  const N = swarm.count;
  const cards = data.cards.slice(0, N);
  const mv = cards.map((c) => mvOf(c.mc));
  const group = (c: ProtoCard) => (c.ci.length === 0 ? 6 : c.ci.length > 1 ? 5 : "WUBRG".indexOf(c.ci));
  const rnd = mulberry32(5);
  const jitter = cards.map(() => [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd()]);
  const foilish = cards.map(() => rnd() < 0.12);
  swarm.setFoil(foilish);
  /** The card the pointer rests on, and since when: it is then shown from its sharper image. */
  let rest = -1;
  let restFor = 0;
  const sharpen = (dt: number) => {
    if (hovered !== rest) {
      rest = hovered;
      restFor = 0;
      return;
    }
    // a moment's wait, so sweeping the pointer over the wall does not fetch every card it crosses
    if (rest < 0 || restFor < 0) return;
    restFor += dt;
    if (restFor < 0.12) return;
    restFor = -1;
    const i = rest;
    closeUp(cards[i].img)
      .then((tex) => {
        if (hovered === i) swarm.setDetail(i, tex);
      })
      .catch(() => {});
  };
  // current transform per card, eased toward a per-mode target each frame
  const cur = cards.map(() => ({
    p: new THREE.Vector3((rnd() - 0.5) * 30, (rnd() - 0.5) * 20, -10),
    q: new THREE.Quaternion(),
    s: 0.62,
  }));
  const match: boolean[] = cards.map(() => true);
  let slotGroup: number[] = cards.map(() => 0); // index within colour group among matches
  let slotAll: number[] = cards.map((_, i) => i); // index among matches in sort order
  let slotMv: number[] = cards.map(() => 0); // index within its mana value column
  const storm = ctx.storm;
  // the storm vortex. An arm is a few files of cards side by side; for each card its file and its place in it, then for
  // each file where it leaves the middle, how many cards it holds, their size, and what it shares with its arm
  const fileOf = new Uint8Array(N);
  const placeOf = new Uint16Array(N);
  const FILES = 48;
  const fileAngle = new Float32Array(FILES);
  const fileCards = new Uint16Array(FILES);
  const fileSize = new Float32Array(FILES);
  const fileLead = new Float32Array(FILES);
  const filePhase = new Float32Array(FILES);
  const fileOut = new Float32Array(FILES); // how far out from the first file of the vortex this one runs
  let files = 7;
  let turns = 1; // the sum of all files' and lanes' widths: what one turn of an arm moves outward
  let tall = false; // laid out for an upright screen
  let few = false; // so few cards that they stand in a row
  let armZoom = 1; // how much larger than usual the cards are
  let armTurn = 1; // how fast an arm winds outward
  let armIn = VX.Rin; // how far from the middle the arms begin
  let now = 0; // the storm's own clock
  let calm = 0;
  // how far along its file (the columns: steps of `fileReach` / SAMPLES) the n-th card stands, for each file
  const SAMPLES = 96;
  const fileReach = new Float32Array(FILES);
  const fileCount = new Float32Array(FILES * (SAMPLES + 1));
  const across = new Float32Array(SAMPLES);
  const back = new Float32Array(SAMPLES);
  const depth = new Float32Array(SAMPLES);
  const sized = new Float32Array(SAMPLES);
  const paced = new Float32Array(SAMPLES);
  const unTilt = new THREE.Quaternion();
  let groupCount = [0, 0, 0, 0, 0, 0, 0];
  let mvCount = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  let matches = N;
  const isLand = cards.map((c) => /\bLand\b/.test(c.t.split(" // ")[0]) && !/Creature/.test(c.t));
  const colOf = (i: number) => (isLand[i] ? 0 : 1 + Math.min(7, mv[i]));
  let stackStep = 0.075;
  let mode: CollectionFilter["mode"] = "vortex";
  let scroll = 0;
  let scrollTarget = 0;
  let spin = 0;
  const idle = storm ? VX.spin : 0.035; // the vortex's turning when left alone
  let spinVel = idle;
  let hovered = -1;
  let selected = -1;
  const focus = new Focus(g, ctx);
  /** An upright screen is too narrow for the full wall or curve at their usual distance. */
  const upright = ctx.upright;
  // read once for each layout: asking the page for its size for every card is slow
  let colCount = upright() ? 5 : 9;
  const cols = () => colCount;
  const recompute = (f: CollectionFilter) => {
    const q = f.q.trim().toLowerCase();
    const allowed = new Set(f.colors.map((c) => c.toUpperCase()));
    for (let i = 0; i < N; i++) {
      const c = cards[i];
      let ok = !q || c.n.toLowerCase().includes(q) || c.t.toLowerCase().includes(q);
      if (ok && allowed.size) ok = [...c.ci].every((x) => allowed.has(x));
      if (ok && f.types.length) ok = f.types.some((t) => c.t.includes(t));
      if (ok && f.mv.length) ok = f.mv.includes(Math.min(7, mv[i]));
      if (ok && f.maxPrice != null) ok = c.e != null && c.e <= f.maxPrice;
      match[i] = ok;
    }
    const idx = cards.map((_, i) => i).filter((i) => match[i]);
    const key: Record<CollectionFilter["sort"], (i: number) => number | string> = {
      rank: (i) => cards[i].r,
      price: (i) => -(cards[i].e ?? 0),
      mv: (i) => mv[i] * 100000 + cards[i].r,
      name: (i) => cards[i].n,
    };
    const k = key[f.sort];
    idx.sort((a, b) => {
      const x = k(a),
        y = k(b);
      return typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number);
    });
    groupCount = [0, 0, 0, 0, 0, 0, 0];
    mvCount = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    slotGroup = cards.map(() => 0);
    slotAll = cards.map(() => 0);
    slotMv = cards.map(() => 0);
    idx.forEach((i, n) => {
      slotAll[i] = n;
      slotGroup[i] = groupCount[group(cards[i])]++;
      slotMv[i] = mvCount[colOf(i)]++;
    });
    matches = idx.length;
    if (storm) reshape();
    stackStep = Math.min(0.06, 3.6 / Math.max(1, ...mvCount));
    if (f.mode !== mode) {
      mode = f.mode;
      scroll = scrollTarget = 0;
      ctx.sfx("whoosh");
    }
    scrollTarget = Math.min(scrollTarget, maxScroll());
    let changed = 0;
    for (let i = 0; i < N; i++) {
      const tgt = match[i] ? 0 : 1;
      if (swarm.dissTarget[i] !== tgt) changed++;
      swarm.dissTarget[i] = tgt;
    }
    if (changed) ctx.sfx("crackle");
    return matches;
  };
  /**
   * The storm vortex: each colour group gets arms in proportion to its share, so a filtered view is as full and balanced as
   * the whole collection, and each arm is a few files of cards with a dark lane to the next arm. Fewer cards are shown
   * larger and further apart; a phone shows them smaller, one file to an arm.
   */
  const reshape = () => {
    tall = upright();
    few = matches <= VX.few;
    const want = THREE.MathUtils.clamp(Math.round(matches / VX.perArm), VX.minArms, VX.maxArms);
    const arms = groupCount.map((n) => (n ? Math.max(1, Math.round((n / Math.max(1, matches)) * want)) : 0));
    armZoom =
      THREE.MathUtils.clamp(Math.sqrt(VX.roomy / Math.max(1, matches)), 1, VX.maxZoom) *
      (tall ? VX.sizeUp : 1);
    const firstFile: number[][] = [];
    const lanes: number[] = [];
    files = 0;
    let out = 0,
      arm = 0;
    fileCards.fill(0);
    for (let gi = 0; gi < 7; gi++) {
      firstFile.push([]);
      const inArm = groupCount[gi] / Math.max(1, arms[gi]);
      lanes.push(tall ? 1 : THREE.MathUtils.clamp(Math.round(inArm / VX.perLane), 1, VX.maxLanes));
      // a crowded arm's cards are smaller, so that it is no broader than a thin one
      const size = THREE.MathUtils.clamp(
        Math.sqrt((VX.perLane * lanes[gi]) / Math.max(1, inArm)),
        VX.crowd,
        1.12,
      );
      for (let a = 0; a < arms[gi]; a++, arm++) {
        firstFile[gi].push(files);
        for (let l = 0; l < lanes[gi]; l++, files++) {
          fileOut[files] = out;
          fileSize[files] = size;
          filePhase[files] = arm * 2.4;
          // the files of an arm begin one after another, and so end
          fileLead[files] = l * 0.45 + (arm % 2) * 0.5;
          out += VX.lane * size;
        }
        out += tall ? 0 : VX.gap;
      }
    }
    turns = Math.max(0.01, out);
    for (let i = 0; i < N; i++) {
      if (!match[i]) continue;
      const gi = group(cards[i]);
      const n = slotGroup[i];
      // dealt round the arms of its group, then across the files of its arm
      fileOf[i] = firstFile[gi][n % arms[gi]] + (Math.floor(n / arms[gi]) % lanes[gi]);
      placeOf[i] = Math.floor(n / (arms[gi] * lanes[gi]));
      fileCards[fileOf[i]]++;
    }
  };
  /** How large a card is at a point `along` file f, against the usual. */
  const sizeAt = (f: number, along: number) =>
    fileSize[f] *
    THREE.MathUtils.lerp(
      VX.head,
      VX.tail,
      THREE.MathUtils.smoothstep(along / Math.max(0.01, fileReach[f] * 0.77), 0, 1),
    );
  /**
   * The swell: where it is in its rise and fall, this far out and this far round. It is one wave over the whole vortex,
   * so that cards near each other ride it together whichever arm they are in.
   */
  const swellAt = (r: number, a: number) => now * VX.flow - r * 0.9 + a * 2;
  /** Where a point `along` a file lies in the vortex, at this moment of its turning: x across, y back, z up off its plane. */
  const filePoint = (f: number, along: number, out: THREE.Vector3) => {
    const s = along + fileLead[f];
    const th = (-armIn + Math.sqrt(armIn * armIn + 2 * armTurn * s)) / armTurn;
    const r = armIn + armTurn * th;
    const a = fileAngle[f] - th + spin;
    swellHere = swellAt(r, a);
    return out.set(
      Math.cos(a) * r * reach.x,
      Math.sin(a) * r * reach.y,
      (Math.sin(swellHere) + 0.3 * Math.sin(swellHere * 2.3)) *
        (tall ? VX.swellUp : VX.swell) *
        Math.min(1, (r - armIn) / 1.5 + 0.3),
    );
  };
  let swellHere = 0; // the swell at the point last asked for
  /** How a card there is tipped by the swell: back, and aside. */
  const tipBack = (w: number) => VX.lean + Math.cos(w) * VX.tip;
  const tipAside = (w: number) => Math.sin(w * 0.83 + 1) * VX.tip;
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  /**
   * Sets the cards out along the files for this frame. Each card faces the eye, so of two that overlap one is in front;
   * and as the vortex turns, which one changes wherever a file runs straight across the view. There the cards are
   * moved apart until they no longer overlap, so none ever passes through its neighbour or jumps in front of it.
   */
  const spread = () => {
    const unit = VX.size * armZoom;
    // files that pass side by side must clear each other too: a narrow screen presses them together
    const widen = Math.max(1, (1.13 * VX.head) / VX.lane / reach.x);
    armTurn = (turns * unit * widen) / (Math.PI * 2);
    armIn = Math.max(VX.Rin, (unit * 1.2 * files) / (Math.PI * 2 * reach.x));
    const most = Math.max(0.5, (VX.Rout * VX.Rout - armIn * armIn) / (2 * armTurn));
    const cosTilt = Math.cos(vortex.rotation.x),
      sinTilt = Math.sin(vortex.rotation.x);
    for (let f = 0; f < files; f++) {
      fileAngle[f] = Math.PI / 2 + (fileOut[f] / turns) * Math.PI * 2;
      const n = Math.max(1, fileCards[f]);
      const length = Math.max(0.5, most - fileLead[f]);
      let step = THREE.MathUtils.clamp(length / n, VX.dmin * armZoom, VX.dmax * armZoom * fileSize[f]);
      // the file is measured a little past where it should end
      const full = Math.round(SAMPLES / 1.3);
      const ds = (n * step) / full;
      fileReach[f] = ds * SAMPLES;
      filePoint(f, 0, pa);
      for (let m = 0; m < SAMPLES; m++) {
        filePoint(f, (m + 1) * ds, pb);
        // which way a card here faces, in the scene: square to the screen but for the swell
        // (the tips are small: near enough their own sines)
        const nx = tipAside(swellHere),
          ny = -tipBack(swellHere);
        const dx = pb.x - pa.x,
          dy = pb.y - pa.y,
          dz = pb.z - pa.z;
        across[m] = Math.max(1e-4, Math.abs(dx) / ds);
        // how far the next card along would stand in front of this one or behind it
        back[m] = Math.abs(dx * nx + dy * (ny * cosTilt + sinTilt) + dz * (cosTilt - ny * sinTilt)) / ds;
        // big cards stand further apart than small ones, and they bunch and thin a little along the file
        const at = (m + 0.5) * ds;
        sized[m] = sizeAt(f, at) * armZoom;
        paced[m] = (sizeAt(f, at) / fileSize[f]) * (1 + 0.28 * Math.sin(at * 2.1 + filePhase[f] * 1.7 + f));
        pa.copy(pb);
      }
      // two cards can stand either side of the place where the file turns back: the least depth anywhere within
      // reach of a point is what counts there
      const within = Math.ceil((0.75 * unit * fileSize[f]) / (reach.x * ds));
      for (let m = 0; m < SAMPLES; m++) {
        let least = back[m];
        for (let q = Math.max(0, m - within); q <= Math.min(SAMPLES - 1, m + within); q++)
          least = Math.min(least, back[q]);
        depth[m] = Math.max(1e-4, least);
      }
      // moving them apart lengthens the file: the rest then stand closer, until all are on it again
      for (let pass = 0; pass < 3; pass++) {
        let count = 0;
        fileCount[f * (SAMPLES + 1)] = 0;
        for (let m = 0; m < SAMPLES; m++) {
          const size = sized[m];
          // never so close that only an edge of each shows
          const here = Math.max(VX.show * VX.size * size, step * paced[m]);
          // apart sideways by a card's width, unless one already stands clear of the other in depth
          const apart = Math.max(
            1,
            1.3 *
              Math.min((VX.size * size * 1.04) / (here * across[m]), (VX.clear * size) / (here * depth[m])),
          );
          count += ds / (here * apart);
          fileCount[f * (SAMPLES + 1) + m + 1] = count;
        }
        const fit = fileCount[f * (SAMPLES + 1) + full] / n;
        if (fit > 0.985) break;
        step *= Math.max(0.5, fit);
      }
    }
  };
  /** How far along file f its n-th card stands. */
  const alongFile = (f: number, n: number): number => {
    const at = f * (SAMPLES + 1);
    const ds = fileReach[f] / SAMPLES;
    let lo = 0,
      hi = SAMPLES;
    if (n >= fileCount[at + hi])
      return (
        fileReach[f] +
        ((n - fileCount[at + hi]) * ds) / Math.max(1e-4, fileCount[at + hi] - fileCount[at + hi - 1])
      );
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (fileCount[at + mid] <= n) lo = mid;
      else hi = mid;
    }
    return (lo + (n - fileCount[at + lo]) / Math.max(1e-6, fileCount[at + hi] - fileCount[at + lo])) * ds;
  };
  const maxScroll = () => (mode === "wall" ? Math.max(0, Math.ceil(matches / cols()) * 1.0 - 3.5) : 0);
  const tp = new THREE.Vector3();
  const te = new THREE.Euler();
  const tq = new THREE.Quaternion();
  const dummy = new THREE.Object3D();
  const groupPose = {
    vortex: storm
      ? { p: new THREE.Vector3(0, 4.2, 0), rx: -0.87 }
      : { p: new THREE.Vector3(0, 4.0, 4.5), rx: -0.3 },
    wall: { p: new THREE.Vector3(0, 3.9, 8.4), rx: 0 },
    curve: { p: new THREE.Vector3(0, 5.0, 6.6), rx: -0.08 },
  };
  const uprightPose = {
    vortex: storm
      ? { p: new THREE.Vector3(0, 5.1, 2.4), rx: -0.55 }
      : { p: new THREE.Vector3(0, 4.0, 1.5), rx: -0.3 },
    wall: { p: new THREE.Vector3(0, 4.7, 7.6), rx: 0 },
    curve: { p: new THREE.Vector3(0, 4.6, -3.5), rx: -0.08 },
  };
  const target = (i: number, t: number): number => {
    const j = jitter[i];
    let scale = 0.62;
    if (mode === "vortex" && storm) {
      if (few) {
        // a handful: one row round the front of the gyroscope, the first in the middle
        const n = slotAll[i];
        const size = VX.size * armZoom * 1.15;
        const r = 3.3;
        const step = Math.min(
          (Math.PI * 2) / Math.max(1, matches),
          Math.max(0.3, (size * 1.12) / (r * reach.x)),
        );
        const a = -Math.PI / 2 + (n - (matches - 1) / 2) * step;
        const w = t * 0.8 - n * 0.9;
        tp.set(Math.cos(a) * r * reach.x, Math.sin(a) * r * reach.y, Math.sin(w) * 0.08);
        te.set(VX.lean + Math.cos(w) * 0.04, Math.sin(w * 0.83) * 0.04, -tp.x * VX.roll);
        tq.setFromEuler(te).premultiply(unTilt);
        return size;
      }
      // a spiral storm lying tilted under the eye: the arms sweep out from the gyroscope, a colour to each, and every
      // card stands upright and faces out of the screen, so the ones behind show over the ones in front
      const f = fileOf[i];
      const along = alongFile(f, placeOf[i]);
      filePoint(f, along, pa);
      // a swell runs out along each arm and the cards ride it; neighbours move together, so none cuts through another
      const w = swellHere;
      tp.copy(pa);
      scale = VX.size * armZoom * sizeAt(f, along);
      te.set(tipBack(w), tipAside(w), -pa.x * VX.roll + j[1] * VX.rollJ);
      tq.setFromEuler(te).premultiply(unTilt);
      return scale;
    }
    if (mode === "vortex") {
      const gi = group(cards[i]);
      const k = slotGroup[i];
      let x: number, y: number, z: number;
      if (gi < 5) {
        const r = 1.7 + Math.sqrt(k) * 0.72;
        const a = (gi / 5) * Math.PI * 2 + r * 0.42 + spin + j[0] * 0.08;
        x = Math.cos(a) * r;
        y = Math.sin(a) * r;
        z = j[1] * 0.9 + Math.sin(t * 0.6 + j[3] * 20) * 0.08;
      } else if (gi === 5) {
        const a = k * 2.399 + spin * 2;
        const r = 0.45 + Math.sqrt(k / Math.max(1, groupCount[5])) * 1.25;
        x = Math.cos(a) * r;
        y = Math.sin(a) * r;
        z = j[2] * 1.4;
      } else {
        const a = (k / Math.max(1, groupCount[6])) * Math.PI * 2 - spin * 0.6;
        const r = 9.2 + j[0] * 0.8;
        x = Math.cos(a) * r;
        y = Math.sin(a) * r;
        z = j[1] * 0.6 - 0.6;
      }
      tp.set(x, y, z);
      te.set(0.35 + j[2] * 0.25, j[0] * 0.5, Math.atan2(y, x) - Math.PI / 2 + j[1] * 0.4);
    } else if (mode === "wall") {
      const n = slotAll[i];
      const col = n % cols();
      const row = Math.floor(n / cols());
      tp.set((col - (cols() - 1) / 2) * 0.74, 1.15 - row * 1.0 + scroll, Math.sin(t * 0.8 + j[3] * 9) * 0.03);
      te.set(0, 0, 0);
      const vis = 1 - THREE.MathUtils.smoothstep(Math.abs(tp.y + 0.55), 2.0, 2.7);
      scale = 0.62 * Math.max(0.0001, vis);
    } else {
      const c = colOf(i);
      const k = slotMv[i];
      tp.set((c - 4) * 0.98, -2.1 + k * stackStep, -k * 0.012);
      te.set(-0.12, 0, j[0] * 0.05);
    }
    tq.setFromEuler(te);
    return scale;
  };
  const camLocal = new THREE.Vector3(0, 0, 11);
  const reach = new THREE.Vector2(1.4, 1);
  const origin0 = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  /** The storm's shape for this frame. */
  const stormFrame = (dt: number, middle: THREE.Vector3) => {
    // drawn out sideways to the width of the screen, and pulled in on a narrow one
    const halfW = Math.tan((ctx.camera.fov * Math.PI) / 360) * camLocal.length() * ctx.camera.aspect;
    const wide = THREE.MathUtils.clamp((halfW - VX.sideGap) / VX.Rout, VX.minWide, VX.maxWide);
    reach.x += (wide - reach.x) * Math.min(1, dt * 3);
    if (upright() !== tall) reshape();
    reach.y = tall ? VX.deepUp : VX.deep;
    if (mode !== "vortex") return;
    spread();
    // the gyroscope stays in the middle of it
    core.group.position.lerp(middle, Math.min(1, dt * 3));
  };
  const layout = (dt: number, t: number) => {
    colCount = upright() ? 5 : 9;
    // the storm slows under the pointer, so that a card can be caught
    calm += ((storm && (hovered >= 0 || focus.active) ? 1 : 0) - calm) * Math.min(1, dt * 6);
    const pace = 1 - 0.88 * calm;
    spin += dt * spinVel * pace;
    spinVel += (idle - spinVel) * Math.min(1, dt * 0.8);
    now += dt * pace;
    scrollTarget = Math.min(scrollTarget, maxScroll()); // the wall has fewer rows after a turn to landscape
    scroll += (scrollTarget - scroll) * Math.min(1, dt * 8);
    const pose = (upright() ? uprightPose : groupPose)[mode];
    vortex.position.lerp(pose.p, Math.min(1, dt * 3));
    vortex.rotation.x += (pose.rx - vortex.rotation.x) * Math.min(1, dt * 3);
    const k = Math.min(1, dt * 4.5);
    vortex.updateMatrixWorld();
    unTilt.setFromEuler(te.set(-vortex.rotation.x, 0, 0));
    camLocal.copy(ctx.camera.position);
    vortex.worldToLocal(camLocal);
    if (storm) stormFrame(dt, pose.p);
    for (let i = 0; i < N; i++) {
      const c = cur[i];
      if (match[i] || swarm.diss[i] < 0.02) {
        const s = target(i, t);
        if (match[i]) {
          c.p.lerp(tp, k);
          c.q.slerp(tq, k);
          c.s += (s - c.s) * k;
        }
      }
      const h = swarm.hover[i];
      dummy.position.copy(c.p);
      dummy.quaternion.copy(c.q);
      if (h > 0.001) {
        const far = toCam.subVectors(camLocal, c.p).length();
        toCam.divideScalar(far);
        // a card deep in the storm comes further out of it
        dummy.position.addScaledVector(
          toCam,
          h * (0.75 + (storm && mode === "vortex" ? VX.pull * Math.max(0, far - 11) : 0)),
        );
        // and turns square to the eye
        dummy.quaternion.slerp(storm && mode === "vortex" ? unTilt : tq.identity(), h * 0.6);
      }
      dummy.scale.setScalar((i === selected ? 0.0001 : c.s) * (1 + h * 0.18));
      dummy.updateMatrix();
      swarm.mesh.setMatrixAt(i, dummy.matrix);
    }
    swarm.mesh.instanceMatrix.needsUpdate = true;
    // the curve's piles are slivers of cards lying close: full shadows would turn them black
    if (storm && mode === "vortex")
      swarm.setView(camLocal.distanceTo(origin0), 0.65, VX.fadeFrom, VX.fadeFloor, VX.fadeTo);
    else swarm.setView(camLocal.distanceTo(origin0), mode === "curve" ? 0.1 : 0.65);
    // the gyroscope holds a light: hiding the whole of it would change the light count, and three then rebuilds every lit
    // material while the picture freezes
    for (const o of core.group.children) if (o !== core.light) o.visible = mode === "vortex";
    core.light.intensity = mode === "vortex" ? 7 : 0;
  };
  const showPanel = (c: ProtoCard, foil: boolean) =>
    ctx.panel({
      kind: "card",
      title: c.n,
      mc: c.mc,
      ci: c.ci,
      rows: [
        ["Type", shortType(c.t)],
        ["Price", eur(c.e)],
        ["EDHREC rank", `#${c.r}`],
        ["Finish", foil ? "Foil" : "Non-foil"],
      ],
      text: c.x,
      actions: ["Add to deck", "Close"],
    });
  /** Holds card i up in front of the eye and opens its panel. */
  const hold = (i: number) => {
    const m = new THREE.Matrix4();
    swarm.mesh.getMatrixAt(i, m);
    m.premultiply(vortex.matrixWorld);
    selected = i;
    focus.open(cards[i], m, foilish[i], swarm.thumb(i));
    showPanel(cards[i], foilish[i]);
    ctx.sfx("select");
    hovered = -1;
  };
  /** Holds up the card d places on in the current order (the first one when none is held). */
  const turn = (d: number): boolean => {
    if (!matches) return false;
    const n =
      focus.active && selected >= 0 && match[selected] ? (slotAll[selected] + d + matches) % matches : 0;
    const i = cards.findIndex((_, j) => match[j] && slotAll[j] === n);
    if (i < 0) return false;
    hold(i);
    return true;
  };
  const MV_LABELS = ["Lands", "0", "1", "2", "3", "4", "5", "6", "7+"];
  recompute({ q: "", colors: [], types: [], mv: [], maxPrice: null, sort: "rank", mode: "vortex" });
  return {
    id: "collection",
    name: "Collection",
    group: g,
    view: {
      pos: new THREE.Vector3(0, 5.2, 15.5).add(origin),
      target: new THREE.Vector3(0, 3.9, 0).add(origin),
    },
    show: stage.show,
    enter() {
      stage.arrive();
    },
    exit() {
      focus.close(true);
      selected = -1;
      ctx.panel(null);
    },
    update(dt, t) {
      stage.tick(dt, t);
      core.update(dt, t);
      for (let i = 0; i < N; i++)
        swarm.hover[i] += ((i === hovered ? 1 : 0) - swarm.hover[i]) * Math.min(1, dt * 10);
      swarm.update(t, dt);
      layout(dt, t);
      sharpen(dt);
      if (focus.update(dt, t)) selected = -1;
    },
    hover() {
      if (focus.active) {
        hovered = -1;
        return;
      }
      const hit = ctx.raycaster
        .intersectObject(swarm.mesh, false)
        .find((h) => h.instanceId != null && swarm.diss[h.instanceId] < 0.5);
      const id = hit?.instanceId ?? -1;
      if (id !== hovered && id >= 0) ctx.sfx("rustle");
      hovered = id;
      ctx.setCursor(id >= 0 ? "pointer" : "default");
    },
    click() {
      if (focus.active) {
        focus.close();
        ctx.panel(null);
        ctx.sfx("whoosh");
        return true;
      }
      if (hovered < 0) return false;
      hold(hovered);
      return true;
    },
    // without a pointer: Enter holds up the first card of the current order, the arrows (or a sideways swipe) the next
    key(e) {
      if (e.key === "ArrowRight") return turn(1);
      if (e.key === "ArrowLeft") return turn(-1);
      if (e.key === "Enter" && !focus.active) return turn(0);
      return false;
    },
    step(d) {
      if (focus.active) turn(d);
    },
    back() {
      if (!focus.active) return false;
      focus.close();
      ctx.panel(null);
      ctx.sfx("whoosh");
      return true;
    },
    filter: recompute,
    scroll(dy) {
      if (mode === "wall") scrollTarget = Math.max(0, Math.min(maxScroll(), scrollTarget + dy * 0.004));
      else if (mode === "vortex") spinVel += dy * 0.0004;
    },
    anchors() {
      if (mode !== "curve") return [];
      return MV_LABELS.map((l, c) => ({
        pos: vortex.localToWorld(new THREE.Vector3((c - 4) * 0.98, -2.62, 0.3)),
        text: `${l}`,
        sub: `${mvCount[c]}`,
      }));
    },
  };
}

/**
 * A fan of cards arcing downward like a hand; the selected card is nearest, biggest and outlined. With `boxes` the
 * items are deck boxes hanging in a shallow arc instead, as in the vault picture: the picked one in the middle, larger
 * and in the light, the others stepping down in size on each side, turned a little toward it, into the shade.
 */
function fanStation(opts: {
  id: string;
  name: string;
  /** Its gem, 0 to 4: the tone of its wing. */
  gem: number;
  tex: Textures;
  ctx: StationCtx;
  origin: THREE.Vector3;
  items: ProtoCard[];
  boxes?: boolean;
  panel: (c: ProtoCard, i: number) => Parameters<StationCtx["panel"]>[0];
}): Station {
  const { tex, ctx, origin } = opts;
  const mid = Math.floor((opts.items.length - 1) / 2);
  const order = opts.items.map((_, i) => (i === 0 ? mid : i % 2 ? mid + Math.ceil(i / 2) : mid - i / 2));
  const items: ProtoCard[] = new Array(opts.items.length);
  const rankOf: number[] = new Array(opts.items.length);
  opts.items.forEach((c, i) => {
    items[order[i]] = c;
    rankOf[order[i]] = i;
  });
  const stage = stageBase(tex, origin, opts.gem, ctx.lite);
  const g = stage.g;
  const holder = new THREE.Group();
  holder.position.set(0, 3.4, 0);
  g.add(holder);
  const nodes: THREE.Object3D[] = [];
  /** What the pointer finds: the card, or the leather of the box. */
  const meshes: THREE.Mesh[] = [];
  const cards: ReturnType<typeof cardMesh>[] = [];
  const boxes: DeckBox[] = [];
  const kit = opts.boxes ? deckBoxKit(ctx.base, ctx.lite) : null;
  items.forEach((c, at) => {
    let node: THREE.Group;
    let m: THREE.Mesh;
    if (kit) {
      const box = new DeckBox(kit, c, opts.panel(c, rankOf[at])?.title ?? "", at);
      boxes.push(box);
      node = box.group;
      m = box.body;
    } else {
      node = new THREE.Group();
      const card = cardMesh(c.img);
      // the loose cards of the hand shade the ones behind them
      card.add(cardShadow(0.18, 0.62));
      node.add(card);
      cards.push(card);
      m = card;
    }
    m.userData.index = at;
    holder.add(node);
    nodes.push(node);
    meshes.push(m);
  });
  // the picked card has a glowing outline behind it; the picked box's own gold edge glows instead
  const outline = kit ? null : outlineMesh();
  if (outline) outline.position.z = -0.02;
  const rim = kit ? boxRim() : null;
  // the picked box's gem glints (not on phones and tablets)
  const glint = kit && !ctx.lite ? boxGlint() : null;
  let sel = mid;
  let cur = mid;
  let hovered = -1;
  // the boxes' lamp is narrow: it falls on the picked one and leaves the rest in the dusk
  const spot = opts.boxes
    ? new THREE.SpotLight(0xffc67c, 34, 20, 0.3, 0.9, 1.5)
    : new THREE.SpotLight(0xffd9a0, 40, 20, 0.5, 0.6, 1.5);
  // the boxes' lamp hangs nearly overhead, so the top of the picked box is the brightest, as in the picture
  spot.position.set(0, 9, opts.boxes ? 3.6 : 6);
  g.add(spot);
  spot.target.position.set(0, 3.4, 1.5);
  g.add(spot.target);
  const select = (i: number) => {
    const n = Math.max(0, Math.min(items.length - 1, i));
    if (n === sel) return;
    sel = n;
    ctx.sfx("whoosh");
    ctx.panel(opts.panel(items[sel], rankOf[sel]));
  };
  return {
    id: opts.id,
    name: opts.name,
    group: g,
    view: {
      pos: new THREE.Vector3(0, 4.3, 9.5).add(origin),
      target: new THREE.Vector3(0, 3.0, 0).add(origin),
    },
    warm: kit
      ? () => {
          // a spare box, with the picked box's edge light and glint: never shown, and kept, so its shaders are too
          const spare = new DeckBox(kit, items[0], "", 0).group;
          spare.add(boxRim());
          if (glint) spare.add(boxGlint());
          spare.traverse((o) => {
            o.frustumCulled = false;
          });
          return spare;
        }
      : undefined,
    show(on) {
      stage.show(on);
      // the boxes' pictures are fetched when the section is first looked at
      if (on) for (const box of boxes) box.load();
    },
    enter() {
      stage.arrive();
      ctx.panel(opts.panel(items[sel], rankOf[sel]));
    },
    exit() {
      ctx.panel(null);
    },
    update(dt, t) {
      stage.tick(dt, t);
      cur += (sel - cur) * Math.min(1, dt * 6);
      nodes.forEach((node, i) => {
        const d = i - cur;
        const ad = Math.abs(d);
        const th = d * 0.17;
        const R = 7.5;
        const near = Math.max(0, 1 - ad);
        let s = 1.05 + near * 0.45;
        if (opts.boxes) {
          // the first step to each side is the widest (the picked box is the biggest), the rest close up behind it
          const first = Math.min(ad, 1);
          const rest = Math.max(0, ad - 1);
          const side = d < 0 ? -1 : 1;
          s = 1.25 + near * 0.55 - 0.45 * (1 - Math.exp(-rest * 0.45));
          // an upright screen has the room for bigger boxes, and their name plates need it
          if (ctx.upright()) s *= 1.2;
          node.position.set(
            side * (first * 1.62 + rest * 1.15),
            Math.sin(t * 0.9 + i) * 0.06 + near * 0.1 - rest * 0.04,
            near * 1.4 - rest * 0.5,
          );
          // each is turned toward the middle, a little past facing the eye, so its dark outer side shows
          // and the picked one rests a little turned too, so its thickness and gold edge show (a finger's box sways)
          node.rotation.set(0, -side * (first * 0.3 + rest * 0.1) + (ctx.touch() ? 0 : near * 0.17), 0);
        } else {
          node.position.set(
            Math.sin(th) * R,
            (Math.cos(th) - 1) * R - ad * 0.05 + near * 0.15,
            -ad * 0.32 + near * 1.5,
          );
          node.rotation.set(0, 0, -th);
        }
        if (Math.abs(i - sel) < 0.5) {
          const sway = ctx.touch() ? 1 : 0.15;
          node.rotation.x += Math.sin(t * 0.53) * 0.1 * sway - ctx.pointer.y * 0.18;
          node.rotation.y += Math.sin(t * 0.71) * 0.28 * sway + ctx.pointer.x * 0.25;
        }
        node.scale.setScalar(s + (i === hovered ? 0.06 : 0));
        node.visible = ad < 6;
        // the one in front shows its true colours; the others sit back in the shade
        const bright = Math.min(1, 0.3 + near * 0.7 + (ad < 1.5 ? 0.12 : 0) - Math.min(0.14, ad * 0.03));
        if (kit) boxes[i].shade(near, bright, t);
        else cards[i].material.uniforms.uBright.value = bright;
      });
      const selNode = nodes[sel];
      const amt = Math.max(0, 1 - Math.abs(sel - cur) * 2);
      if (outline) {
        if (outline.parent !== meshes[sel]) meshes[sel].add(outline);
        outline.material.uniforms.uTime.value = t;
        outline.material.uniforms.uAmt.value = amt;
      }
      if (rim) {
        if (rim.parent !== selNode) selNode.add(rim);
        rim.glow(amt, t);
      }
      if (glint) {
        if (glint.parent !== selNode) {
          selNode.add(glint);
          glint.material.color.copy(boxes[sel].tone).lerp(WHITE, 0.5).multiplyScalar(0.7);
          glint.position.copy(boxes[sel].gemAt);
          glint.position.z += 0.13;
        }
        glint.scale.setScalar((0.13 + Math.sin(t * 2.1 + sel * 2.3) * 0.04) * amt + 0.001);
        glint.material.rotation = t * 0.15 + sel;
      }
      spot.target.position.copy(selNode.position).add(holder.position);
    },
    hover() {
      // a card put away (out of the fan's reach) is not drawn, so it cannot be pointed at either
      const hit = ctx.raycaster
        .intersectObjects(meshes, false)
        .find((h) => h.object.parent?.visible !== false);
      const id = hit ? (hit.object.userData.index as number) : -1;
      if (id !== hovered && id >= 0 && id !== sel) ctx.sfx("rustle");
      hovered = id;
      ctx.setCursor(id >= 0 ? "pointer" : "default");
    },
    click() {
      if (hovered < 0) return false;
      if (hovered === sel) {
        ctx.sfx("select");
        return true;
      }
      select(hovered);
      return true;
    },
    step(d) {
      select(sel + d);
    },
    key(e) {
      if (e.key === "ArrowRight") select(sel + 1);
      else if (e.key === "ArrowLeft") select(sel - 1);
      else return false;
      return true;
    },
  };
}

export function commandersStation(
  tex: Textures,
  data: ProtoData,
  ctx: StationCtx,
  origin: THREE.Vector3,
): Station {
  return fanStation({
    id: "commanders",
    name: "Commanders",
    gem: 1,
    tex,
    ctx,
    origin,
    items: data.commanders,
    panel: (c, i) => ({
      kind: "commander",
      title: c.n,
      mc: c.mc,
      ci: c.ci,
      rows: [
        ["Rank for you", `#${i + 1}`],
        ["Type", shortType(c.t)],
        ["Price", eur(c.e)],
        ["Owned cards that fit", "sample"],
      ],
      text: c.x,
      actions: ["Build a deck", "Details"],
      note: "Use the arrow keys or click a card.",
    }),
  });
}

export function decksStation(
  tex: Textures,
  data: ProtoData,
  ctx: StationCtx,
  origin: THREE.Vector3,
): Station {
  const picks = [
    "Edgar Markov",
    "Atraxa, Praetors' Voice",
    "Korvold, Fae-Cursed King",
    "Krenko, Mob Boss",
    "Muldrotha, the Gravetide",
  ];
  const pool = [...data.commanders, ...data.cards];
  const items: ProtoCard[] = picks.map((n) => pool.find((c) => c.n === n)).filter((c): c is ProtoCard => !!c);
  for (const c of data.commanders) if (items.length < 7 && !items.includes(c)) items.push(c);
  return fanStation({
    id: "decks",
    name: "Decks",
    gem: 2,
    tex,
    ctx,
    origin,
    items,
    boxes: true,
    panel: (c) => ({
      kind: "deck",
      title: `${c.n.split(",")[0]} deck`,
      ci: c.ci,
      rows: [
        ["Commander", c.n],
        ["Cards", "100"],
        ["Average mana value", "3.1"],
        ["Value", "sample"],
      ],
      actions: ["Open deck", "Simulate"],
      note: "Use the arrow keys or click a deck.",
    }),
  });
}

type V3 = [number, number, number];
/**
 * How the Pod and the Lab sit in the picture. They are looked at from one place for wide screens and one for upright
 * ones; the panel's width (the page's CSS) is left free beside them, and what does not fit the rest is drawn smaller.
 */
function framing(
  ctx: StationCtx,
  origin: THREE.Vector3,
  need: number,
  wide: { pos: V3; target: V3 },
  upright: { pos: V3; target: V3 },
) {
  const at = (v: V3) => new THREE.Vector3(...v).add(origin);
  const a = { pos: at(wide.pos), target: at(wide.target) };
  const b = { pos: at(upright.pos), target: at(upright.target) };
  const view = (): Station["view"] => (ctx.upright() ? b : a);
  /** Pixels of the width the panel takes, with its margin. */
  const taken = (): number => {
    const [w, h] = ctx.size();
    if (ctx.upright()) return 0;
    return h <= 500 ? Math.min(340, w * 0.44) + 13 : Math.min(380, w * 0.86) + 32;
  };
  return {
    view,
    aside: () => taken() / 2,
    /** 1, or less where `need` (the width in world units, at the distance of what is looked at) does not fit. */
    scale(): number {
      const [w, h] = ctx.size();
      const v = view();
      const free = taken() ? w - taken() - 24 : w;
      const fits = (free / h) * 2 * v.pos.distanceTo(v.target) * Math.tan((ctx.camera.fov * Math.PI) / 360);
      return Math.max(0.45, Math.min(1, fits / need));
    },
  };
}

/** A flat gold ring round a drum. */
function goldRing(gold: THREE.Material, radius: number, y: number, tube = 0.05, segments = 48): THREE.Mesh {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, segments), gold);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = y;
  return ring;
}

export function podStation(tex: Textures, ctx: StationCtx, origin: THREE.Vector3): Station {
  const stage = stageBase(tex, origin, 3, ctx.lite);
  // table, seats and streams together: drawn smaller where the screen is too narrow for all four decks
  const g = new THREE.Group();
  stage.g.add(g);
  const { stone, stoneDark } = chamberStone(tex);
  const carved = carvedStone(tex);
  const gold = agedGold();
  const round = ctx.lite ? 40 : 72;
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number, to: THREE.Object3D = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    to.add(m);
    return m;
  };
  // the table: a foot, a drum of the pillars' carved stone, a slab with the circle turning on it
  put(new THREE.CylinderGeometry(2.75, 3.05, 0.4, round), stoneDark, 0.2);
  put(carvedDrum({ radius: 2.55, height: 0.9, unit: 0.9, turn: 0.1, segments: round }), carved, 0.4);
  put(new THREE.CylinderGeometry(3.25, 3.0, 0.3, round), stone, 1.45);
  g.add(
    goldRing(gold, 2.6, 0.43, 0.05, round),
    goldRing(gold, 2.6, 1.28, 0.05, round),
    goldRing(gold, 3.22, 1.6, 0.035, round),
  );
  const tableCircles = tex.circleLayers.map((map, i) => {
    const c = new THREE.Mesh(
      new THREE.PlaneGeometry(6.1, 6.1),
      new THREE.MeshBasicMaterial({
        map,
        color: GOLD.clone().multiplyScalar(0.9),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    c.rotation.x = -Math.PI / 2;
    c.position.y = 1.606 + i * 0.001;
    g.add(c);
    return c;
  });

  // Four decks, each with its gem (0 to 4: W U B R G) and that gem's element, in seat order from the near right round
  // to the far right. The two most even pairs sit across the table from each other, so the thin streams cross it and
  // the wide ones run round its sides, clear of the decks.
  const decks = [
    { name: "Atraxa", gem: 0 },
    { name: "Korvold", gem: 4 },
    { name: "Krenko", gem: 3 },
    { name: "Edgar", gem: 2 },
  ];
  // one long side of a deck: the edges of its cards
  const edges = document.createElement("canvas");
  edges.width = 4;
  edges.height = 64;
  const eg = edges.getContext("2d") as CanvasRenderingContext2D;
  const rnd = mulberry32(77);
  for (let y = 0; y < 64; y++) {
    const v = y % 2 ? 150 + rnd() * 60 : 70 + rnd() * 40;
    eg.fillStyle = `rgb(${v},${v * 0.93},${v * 0.8})`;
    eg.fillRect(0, y, 4, 1);
  }
  const edgeMap = new THREE.CanvasTexture(edges);
  edgeMap.colorSpace = THREE.SRGBColorSpace;
  const paper = new THREE.MeshStandardMaterial({ map: edgeMap, roughness: 0.8 });
  // matt, and a little held back: under the gems' lamps a glossier one washes out to a pale glare
  const back = new THREE.MeshStandardMaterial({
    map: backTexture(),
    color: 0x8c8c8c,
    roughness: 0.95,
    envMapIntensity: 0.15,
  });
  const deckGeo = stackGeometry(0.74, 0.26);
  const shaft = carvedDrum({ radius: 0.5, height: 1.2, unit: 1.2, turn: 0.82, segments: ctx.lite ? 16 : 28 });
  const base = new THREE.CylinderGeometry(0.62, 0.8, 0.3, 28);
  const plinth = new THREE.BoxGeometry(1.55, 0.28, 1.55);
  const capital = new THREE.CylinderGeometry(0.82, 0.54, 0.26, 28);
  const GEM_Y = 3.2;
  const jewels: Jewel[] = [];
  const seats: THREE.Vector3[] = [];
  const labels: { pos: THREE.Vector3; at: THREE.Vector3; text: string }[] = [];
  decks.forEach((d, i) => {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const p = new THREE.Vector3(Math.cos(a) * 4.75, 0, Math.sin(a) * 4.75);
    seats.push(p);
    const seat = new THREE.Group();
    seat.position.copy(p);
    // its carving faces the table
    seat.rotation.y = Math.atan2(-p.x, -p.z);
    put(plinth, stoneDark, 0.14, seat);
    put(base, stone, 0.43, seat);
    put(shaft, carved, 0.58, seat);
    put(capital, stone, 1.91, seat);
    seat.add(goldRing(gold, 0.55, 0.6, 0.04), goldRing(gold, 0.55, 1.77, 0.04));
    const deck = new THREE.Mesh(deckGeo, [back, back, paper]);
    deck.position.y = 2.04 + 0.13;
    deck.rotation.y = (rnd() - 0.5) * 0.5;
    seat.add(deck);
    g.add(seat);
    const jewel = new Jewel(tex, d.gem, 0.3, new THREE.Vector3(p.x, GEM_Y, p.z));
    jewels.push(jewel);
    g.add(jewel.mesh);
    const light = new THREE.PointLight(MANA[ORB_KEYS[d.gem]], 6, 9, 2);
    light.position.set(p.x * 0.9, 3.0, p.z * 0.9);
    g.add(light);
    labels.push({ pos: new THREE.Vector3(), at: new THREE.Vector3(p.x, GEM_Y + 0.95, p.z), text: d.name });
  });

  // every pair meets once: [deck, deck, how often the first wins]
  const pairs: [number, number, number][] = [
    [0, 1, 0.62],
    [0, 3, 0.48],
    [0, 2, 0.55],
    [1, 3, 0.58],
    [1, 2, 0.7],
    [3, 2, 0.4],
  ];
  const frame = framing(
    ctx,
    origin,
    12.2,
    { pos: [0, 8.0, 13.6], target: [0, 2.3, 0] },
    { pos: [0, 8.0, 13.4], target: [0, 1.3, 0] },
  );
  const eye = frame.view().pos.clone().sub(origin);
  // the favoured deck's element streams across to the other: the wider and brighter, the more one-sided
  const streams = pairs.map(([a, b, w], k) => {
    const from = w >= 0.5 ? a : b,
      to = w >= 0.5 ? b : a;
    const edge = Math.abs(w - 0.5);
    const start = new THREE.Vector3(seats[from].x, GEM_Y, seats[from].z),
      end = new THREE.Vector3(seats[to].x, GEM_Y, seats[to].z);
    // the two that cross the table pass over each other; the four along its sides swing out round it
    const across = Math.abs(a - b) === 2;
    const path = archPath(
      start.lerp(end, 0.03),
      end,
      across ? (a === 0 ? 0.4 : 0.95) : 0.3,
      across ? 0 : 0.55,
      ctx.lite ? 20 : 40,
    );
    const mesh = paintedStream(tex, decks[from].gem, path, 0.5 + edge * 5.5, eye, k * 1.7 + 1);
    mesh.renderOrder = 2 + Math.max(seats[a].z, seats[b].z) * 0.05 + k * 0.01;
    g.add(mesh);
    return { mesh, strength: 0.4 + edge * 3, k };
  });
  const rows = pairs.map(
    ([a, b, w]) => [`${decks[a].name} vs ${decks[b].name}`, `${Math.round(w * 100)}%`] as [string, string],
  );
  return {
    id: "pod",
    name: "Pod",
    group: stage.g,
    get view() {
      return frame.view();
    },
    aside: frame.aside,
    show: stage.show,
    enter() {
      stage.arrive();
      ctx.panel({
        kind: "pod",
        title: "Friday pod",
        rows,
        actions: ["Run matchups", "Change decks"],
        note: "Sample numbers. Each stream runs from the favoured deck; wider is more one-sided.",
      });
    },
    exit() {
      ctx.panel(null);
    },
    update(dt, t) {
      stage.tick(dt, t);
      g.scale.setScalar(frame.scale());
      turnCircles(tableCircles, -dt * 1.3, t + 2);
      const breath = 0.85 + 0.15 * Math.sin(t * 0.6);
      carved.emissiveIntensity = 0.3 * breath;
      gold.emissiveIntensity = 0.06 * breath;
      for (const j of jewels) j.update(dt, t);
      for (const s of streams) {
        const u = s.mesh.material.uniforms;
        u.uTime.value = t;
        u.uOpacity.value = Math.min(1, s.strength) * (0.9 + 0.1 * Math.sin(t * 0.9 + s.k * 2.1));
      }
    },
    anchors() {
      for (const l of labels) l.pos.copy(l.at).multiplyScalar(g.scale.x).add(origin);
      return labels;
    },
  };
}

export function labStation(tex: Textures, ctx: StationCtx, origin: THREE.Vector3): Station {
  const stage = stageBase(tex, origin, 4, ctx.lite);
  // the chart and the instrument over it together: drawn smaller where the screen is too narrow for every turn
  const g = new THREE.Group();
  stage.g.add(g);
  const { stone, stoneDark } = chamberStone(tex);
  const gold = agedGold();
  const watcher = new Gyro(tex, 0.35);
  watcher.group.position.set(0, 6.35, -0.5);
  // its light stands in front of the chart, on the viewer's side, so the carving on the columns shows
  watcher.light.position.set(0, -1.15 / 0.35, 4.3 / 0.35);
  watcher.light.intensity = 12;
  watcher.light.distance = 16;
  g.add(watcher.group);
  // The kill turn, one column for each turn from FIRST_TURN on: the share of games that ended on it. A column is the
  // pillars' carved stone, one gold band for every 5% of games, so its height can be counted.
  const dist = [0.01, 0.04, 0.09, 0.16, 0.2, 0.14, 0.12, 0.09, 0.07, 0.04, 0.03, 0.01];
  const FIRST_TURN = 3,
    BAND = 0.05,
    UNIT = 1.0,
    GAP = 0.66,
    RADIUS = 0.25,
    Z = -0.5;
  const STEP = 0.14,
    DAIS = 0.62;
  const wide = GAP * dist.length;
  const step = new THREE.Mesh(new THREE.BoxGeometry(wide + 1.5, STEP, 2.3), stoneDark);
  step.position.set(0, STEP / 2, Z);
  const dais = new THREE.Mesh(new THREE.BoxGeometry(wide + 0.7, DAIS - STEP, 1.4), stone);
  dais.position.set(0, (DAIS + STEP) / 2, Z);
  g.add(step, dais);
  for (const dz of [-0.66, 0.66]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(wide + 0.6, 0.035, 0.035), gold);
    line.position.set(0, DAIS + 0.012, Z + dz);
    g.add(line);
  }
  const maxD = Math.max(...dist);
  const median = dist.indexOf(maxD);
  // a thin gold lid: it must not add to what a short column shows
  const capGeo = new THREE.CylinderGeometry(RADIUS + 0.035, RADIUS + 0.01, 0.04, 20);
  const tipGeo = new THREE.ConeGeometry(RADIUS + 0.035, 0.03, 20);
  const rnd = mulberry32(42);
  let jewel: Jewel | null = null;
  const labels: { pos: THREE.Vector3; at: THREE.Vector3; text: string; sub?: string; share: string }[] = [];
  const cols = dist.map((d, i) => {
    const x = (i - (dist.length - 1) / 2) * GAP;
    const h = (d / BAND) * UNIT;
    const col = new THREE.Group();
    const mat = carvedStone(tex);
    const shaft = new THREE.Mesh(
      carvedDrum({
        radius: RADIUS,
        height: h,
        unit: UNIT,
        phase: 0.5,
        plainFoot: true,
        turn: 0.45 + rnd() * 0.45,
        seed: i,
        segments: ctx.lite ? 12 : 20,
      }),
      mat,
    );
    const cap = new THREE.Mesh(capGeo, gold);
    cap.position.y = h + 0.02;
    const tip = new THREE.Mesh(tipGeo, gold);
    tip.position.y = h + 0.055;
    col.add(shaft, cap, tip);
    if (i === median) {
      // the Lab's own gem marks the turn most games end on
      jewel = new Jewel(tex, 4, 0.2, new THREE.Vector3(0, h + 0.6, 0));
      col.add(jewel.mesh);
    }
    col.position.set(x, DAIS, Z);
    g.add(col);
    labels.push({
      pos: new THREE.Vector3(),
      at: new THREE.Vector3(x, DAIS - 0.05, Z + 0.71),
      text: `${FIRST_TURN + i}`,
      share: `${Math.round(d * 100)}%`,
    });
    return { col, mat, h, hot: d / maxD };
  });
  const frame = framing(
    ctx,
    origin,
    9.8,
    { pos: [0, 5.8, 12.5], target: [0, 3.0, 0] },
    { pos: [0, 6.6, 13.4], target: [0, 2.0, 0] },
  );
  let grow = 0;
  return {
    id: "lab",
    name: "Lab",
    group: stage.g,
    get view() {
      return frame.view();
    },
    aside: frame.aside,
    show: stage.show,
    enter() {
      stage.arrive();
      grow = 0;
      ctx.panel({
        kind: "lab",
        title: "Goldfish: Krenko",
        rows: [
          ["Games", "10,000"],
          ["Median kill turn", "7"],
          ["Kill by turn 8", "64%"],
          ["Mulligans", "11%"],
        ],
        actions: ["Run again", "Compare"],
        note: "Sample numbers. One column for each turn; a gold band for every 5% of games.",
      });
    },
    exit() {
      ctx.panel(null);
    },
    update(dt, t) {
      stage.tick(dt, t);
      g.scale.setScalar(frame.scale());
      watcher.update(dt, t);
      grow = Math.min(1, grow + dt * 0.4);
      gold.emissiveIntensity = 0.07;
      cols.forEach((c, i) => {
        // the columns rise out of the dais one after another
        const k = Math.min(1, Math.max(0, grow * 1.9 - i * 0.07));
        const e = 1 - (1 - k) ** 3;
        c.col.position.y = DAIS - c.h * (1 - e);
        // the bands of the fuller columns glow more, and now and then a slow wave of light runs along the turns
        const wave = Math.max(0, Math.sin(t * 0.9 - i * 0.45)) ** 6;
        c.mat.emissiveIntensity = e * (0.12 + c.hot * 0.5 + wave * 0.3);
      });
      jewel?.update(dt, t);
    },
    anchors() {
      // where the chart is drawn small the shares would run together under the turns, so only the turns are named
      const [w, h] = ctx.size();
      const room = w >= 700 && h > 500;
      for (const l of labels) {
        l.pos.copy(l.at).multiplyScalar(g.scale.x).add(origin);
        l.sub = room ? l.share : undefined;
      }
      return labels;
    },
  };
}
