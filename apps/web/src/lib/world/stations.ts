import * as THREE from "three";
import { CARD_H, CARD_W, CardSwarm, type ProtoCard, type ProtoData, cardMesh, cardShadow, closeUp, large, outlineMesh } from "./cards";
import { Bolt, GOLD, MANA, mulberry32 } from "./fx";
import { Gyro, type Textures, circleLayers, floorWithCircle, polishFloor, turnCircles } from "./hall";
import { WING_TONES, Wing } from "./room";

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
  /** Phones and tablets get the lighter cards. */
  lite: boolean;
  /** The Collection vortex as a spiral storm (`?vortex=storm`), for comparing with the usual one. */
  storm: boolean;
  /** A finger leaves no pointer to tilt a card with, so a card held up sways by itself. */
  touch: () => boolean;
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
  update(dt: number, t: number): void;
  hover?(): void;
  click?(): boolean;
  key?(e: KeyboardEvent): boolean;
  step?(d: 1 | -1): void;
  filter?(f: CollectionFilter): number;
  scroll?(dy: number): void;
  anchors?(): { pos: THREE.Vector3; text: string; sub?: string }[];
  back?(): boolean;
}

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
  private spin = 0;
  constructor(private readonly root: THREE.Group, private readonly ctx: StationCtx) {
    this.outline.visible = false;
  }
  open(card: ProtoCard, fromWorld: THREE.Matrix4, holo: boolean, thumb: { map: THREE.Texture; rect: THREE.Vector4 }) {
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
    this.mesh.add(this.shadow);
    this.mesh.add(this.outline);
    this.outline.position.z = -0.02;
    this.outline.visible = true;
    this.root.add(this.mesh);
    this.from.copy(fromWorld);
    this.k = 0;
    this.dir = 1;
    this.spin = 0;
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
    const target = (this.ctx.upright() ? new THREE.Vector3(0, 0, -3.6) : new THREE.Vector3(-0.5, -0.02, -3.6)).applyMatrix4(cam.matrixWorld);
    const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3();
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
export const TYPE_NAMES = ["Creature", "Instant", "Sorcery", "Artifact", "Enchantment", "Planeswalker", "Land"];

/** The shape of the storm vortex: lengths in the scene's units, angles in radians. */
const VX = {
  /** About one arm for every `perArm` cards shown, within these bounds; an arm is up to `maxLanes` files of `perLane` cards. */
  perArm: 80, minArms: 5, maxArms: 7, perLane: 26, maxLanes: 3,
  /** The clear middle round the gyroscope, and how far out the arms reach. */
  Rin: 2.4, Rout: 5.9,
  /** Between the files of an arm (in card widths), the dark lane between two arms, the least and most from card to card. */
  lane: 1.03, gap: 1.1, dmin: 0.1, dmax: 0.62, show: 0.27,
  /** How far in front of the next an overlapping card must stand. */
  clear: 0.04,
  /** Below `roomy` cards they grow, up to `maxZoom`; an upright screen shows them at `sizeUp`. */
  roomy: 300, maxZoom: 1.6, size: 0.6, sizeUp: 0.7,
  /** A card at the head of an arm against one at its end; a crowded arm's cards against a thin one's. */
  head: 1.16, tail: 0.74, crowd: 0.8,
  /** The swell that runs out along the arms: its height, its speed, how much the cards tip with it; and the roll. */
  swell: 0.42, swellUp: 0.2, flow: 1.1, tip: 0.1, lean: -0.1, roll: 0.014, rollJ: 0.1,
  /** Its turning at rest. */
  spin: 0.055,
  /** Drawn out sideways to the screen's width less `sideGap`, within these bounds; and its depth, wide and upright. */
  sideGap: 1.6, minWide: 0.52, maxWide: 1.9, deep: 0.76, deepUp: 0.74,
  /** How much further a card far from the eye comes out when the pointer is on it. */
  pull: 0.3,
  /** The far side darkens: from this far behind the middle, down to this, by this far behind. */
  fadeFrom: 0, fadeFloor: 0.5, fadeTo: 6,
  /** Up to this many cards stand in one row round the front instead. */
  few: 10,
};

export function collectionStation(tex: Textures, data: ProtoData, ctx: StationCtx, origin: THREE.Vector3): Station {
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
    if (rest < 0 || restFor < 0 || (restFor += dt) < 0.12) return;
    restFor = -1;
    const i = rest;
    closeUp(cards[i].img)
      .then((tex) => {
        if (hovered === i) swarm.setDetail(i, tex);
      })
      .catch(() => {});
  };
  // current transform per card, eased toward a per-mode target each frame
  const cur = cards.map(() => ({ p: new THREE.Vector3((rnd() - 0.5) * 30, (rnd() - 0.5) * 20, -10), q: new THREE.Quaternion(), s: 0.62 }));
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
  const cols = () => (upright() ? 5 : 9);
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
      const x = k(a), y = k(b);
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
    armZoom = THREE.MathUtils.clamp(Math.sqrt(VX.roomy / Math.max(1, matches)), 1, VX.maxZoom) * (tall ? VX.sizeUp : 1);
    const firstFile: number[][] = [];
    const lanes: number[] = [];
    files = 0;
    let out = 0, arm = 0;
    fileCards.fill(0);
    for (let gi = 0; gi < 7; gi++) {
      firstFile.push([]);
      const inArm = groupCount[gi] / Math.max(1, arms[gi]);
      lanes.push(tall ? 1 : THREE.MathUtils.clamp(Math.round(inArm / VX.perLane), 1, VX.maxLanes));
      // a crowded arm's cards are smaller, so that it is no broader than a thin one
      const size = THREE.MathUtils.clamp(Math.sqrt((VX.perLane * lanes[gi]) / Math.max(1, inArm)), VX.crowd, 1.12);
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
    fileSize[f] * THREE.MathUtils.lerp(VX.head, VX.tail, THREE.MathUtils.smoothstep(along / Math.max(0.01, fileReach[f] * 0.77), 0, 1));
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
    return out.set(Math.cos(a) * r * reach.x, Math.sin(a) * r * reach.y, (Math.sin(swellHere) + 0.3 * Math.sin(swellHere * 2.3)) * (tall ? VX.swellUp : VX.swell) * Math.min(1, (r - armIn) / 1.5 + 0.3));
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
    const most = Math.max(0.5, ((VX.Rout * VX.Rout - armIn * armIn) / (2 * armTurn)));
    const cosTilt = Math.cos(vortex.rotation.x), sinTilt = Math.sin(vortex.rotation.x);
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
        const nx = tipAside(swellHere), ny = -tipBack(swellHere);
        const dx = pb.x - pa.x, dy = pb.y - pa.y, dz = pb.z - pa.z;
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
        for (let q = Math.max(0, m - within); q <= Math.min(SAMPLES - 1, m + within); q++) least = Math.min(least, back[q]);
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
          const apart = Math.max(1, 1.3 * Math.min((VX.size * size * 1.04) / (here * across[m]), (VX.clear * size) / (here * depth[m])));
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
    let lo = 0, hi = SAMPLES;
    if (n >= fileCount[at + hi]) return fileReach[f] + ((n - fileCount[at + hi]) * ds) / Math.max(1e-4, fileCount[at + hi] - fileCount[at + hi - 1]);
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
    vortex: storm ? { p: new THREE.Vector3(0, 4.2, 0), rx: -0.87 } : { p: new THREE.Vector3(0, 4.0, 4.5), rx: -0.3 },
    wall: { p: new THREE.Vector3(0, 3.9, 8.4), rx: 0 },
    curve: { p: new THREE.Vector3(0, 5.0, 6.6), rx: -0.08 },
  };
  const uprightPose = {
    vortex: storm ? { p: new THREE.Vector3(0, 5.1, 2.4), rx: -0.55 } : { p: new THREE.Vector3(0, 4.0, 1.5), rx: -0.3 },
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
        const step = Math.min((Math.PI * 2) / Math.max(1, matches), Math.max(0.3, (size * 1.12) / (r * reach.x)));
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
      te.set(-0.12, 0, (j[0] * 0.05));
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
        dummy.position.addScaledVector(toCam, h * (0.75 + (storm && mode === "vortex" ? VX.pull * Math.max(0, far - 11) : 0)));
        // and turns square to the eye
        dummy.quaternion.slerp(storm && mode === "vortex" ? unTilt : tq.identity(), h * 0.6);
      }
      dummy.scale.setScalar((i === selected ? 0.0001 : c.s) * (1 + h * 0.18));
      dummy.updateMatrix();
      swarm.mesh.setMatrixAt(i, dummy.matrix);
    }
    swarm.mesh.instanceMatrix.needsUpdate = true;
    // the curve's piles are slivers of cards lying close: full shadows would turn them black
    if (storm && mode === "vortex") swarm.setView(camLocal.distanceTo(origin0), 0.65, VX.fadeFrom, VX.fadeFloor, VX.fadeTo);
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
  const MV_LABELS = ["Lands", "0", "1", "2", "3", "4", "5", "6", "7+"];
  recompute({ q: "", colors: [], types: [], mv: [], maxPrice: null, sort: "rank", mode: "vortex" });
  return {
    id: "collection",
    name: "Collection",
    group: g,
    view: { pos: new THREE.Vector3(0, 5.2, 15.5).add(origin), target: new THREE.Vector3(0, 3.9, 0).add(origin) },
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
      for (let i = 0; i < N; i++) swarm.hover[i] += ((i === hovered ? 1 : 0) - swarm.hover[i]) * Math.min(1, dt * 10);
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
      const hit = ctx.raycaster.intersectObject(swarm.mesh, false).find((h) => h.instanceId != null && swarm.diss[h.instanceId] < 0.5);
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
      const m = new THREE.Matrix4();
      swarm.mesh.getMatrixAt(hovered, m);
      m.premultiply(vortex.matrixWorld);
      selected = hovered;
      focus.open(cards[hovered], m, foilish[hovered], swarm.thumb(hovered));
      showPanel(cards[hovered], foilish[hovered]);
      ctx.sfx("select");
      hovered = -1;
      return true;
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
      return MV_LABELS.map((l, c) => ({ pos: vortex.localToWorld(new THREE.Vector3((c - 4) * 0.98, -2.62, 0.3)), text: `${l}`, sub: `${mvCount[c]}` }));
    },
  };
}

/** A fan of cards arcing downward like a hand; the selected card is nearest, biggest and outlined. */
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
  const meshes: THREE.Mesh[] = [];
  const brassMap = tex.brass.clone();
  brassMap.needsUpdate = true;
  for (const c of items) {
    const node = new THREE.Group();
    const m = cardMesh(c.img);
    if (opts.boxes) {
      const depth = 0.5;
      const side = new THREE.MeshStandardMaterial({ color: 0x241c14, metalness: 0.4, roughness: 0.55, map: brassMap });
      const box = new THREE.Mesh(new THREE.BoxGeometry(CARD_W * 1.08, CARD_H * 1.06, depth), side);
      box.position.z = -depth / 2 - 0.02;
      node.add(box);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(CARD_W * 1.12, 0.06, depth * 1.04), new THREE.MeshStandardMaterial({ color: 0xd9a55a, metalness: 1, roughness: 0.3 }));
      trim.position.set(0, CARD_H * 0.53, -depth / 2);
      node.add(trim);
      const trim2 = trim.clone();
      trim2.position.y = -CARD_H * 0.53;
      node.add(trim2);
    }
    m.userData.index = nodes.length;
    node.add(m);
    // a boxed deck stands on its own; the loose cards of the hand shade the ones behind them
    if (!opts.boxes) m.add(cardShadow(0.18, 0.62));
    holder.add(node);
    nodes.push(node);
    meshes.push(m);
  }
  const outline = outlineMesh();
  outline.position.z = opts.boxes ? 0.02 : -0.02;
  let sel = mid;
  let cur = mid;
  let hovered = -1;
  const spot = new THREE.SpotLight(0xffd9a0, 40, 20, 0.5, 0.6, 1.5);
  spot.position.set(0, 9, 6);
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
    view: { pos: new THREE.Vector3(0, 4.3, 9.5).add(origin), target: new THREE.Vector3(0, 3.0, 0).add(origin) },
    show: stage.show,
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
        const th = d * (opts.boxes ? 0.2 : 0.17);
        const R = opts.boxes ? 9 : 7.5;
        const near = Math.max(0, 1 - ad);
        if (opts.boxes) {
          node.position.set(Math.sin(th) * R, Math.sin(t * 0.9 + i) * 0.08, -(1 - Math.cos(th)) * R + near * 1.6);
          node.rotation.set(0, -th * 0.9, 0);
        } else {
          node.position.set(Math.sin(th) * R, (Math.cos(th) - 1) * R - ad * 0.05 + near * 0.15, -ad * 0.32 + near * 1.5);
          node.rotation.set(0, 0, -th);
        }
        if (Math.abs(i - sel) < 0.5) {
          const sway = ctx.touch() ? 1 : 0.15;
          node.rotation.x += Math.sin(t * 0.53) * 0.1 * sway - ctx.pointer.y * 0.18;
          node.rotation.y += Math.sin(t * 0.71) * 0.28 * sway + ctx.pointer.x * 0.25;
        }
        const s = (opts.boxes ? 1.0 : 1.05) + near * 0.45 + (i === hovered ? 0.06 : 0);
        node.scale.setScalar(s);
        node.visible = ad < 6;
        const mat = (meshes[i] as ReturnType<typeof cardMesh>).material;
        // the card in front shows its true colours; the others sit back in the shade
        mat.uniforms.uBright.value = Math.min(1, 0.3 + near * 0.7 + (ad < 1.5 ? 0.12 : 0) - Math.min(0.14, ad * 0.03));
      });
      const selNode = nodes[sel];
      if (outline.parent !== meshes[sel]) meshes[sel].add(outline);
      outline.material.uniforms.uTime.value = t;
      outline.material.uniforms.uAmt.value = Math.max(0, 1 - Math.abs(sel - cur) * 2);
      spot.target.position.copy(selNode.position).add(holder.position);
    },
    hover() {
      const hit = ctx.raycaster.intersectObjects(meshes, false)[0];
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

export function commandersStation(tex: Textures, data: ProtoData, ctx: StationCtx, origin: THREE.Vector3): Station {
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

export function decksStation(tex: Textures, data: ProtoData, ctx: StationCtx, origin: THREE.Vector3): Station {
  const picks = ["Edgar Markov", "Atraxa, Praetors' Voice", "Korvold, Fae-Cursed King", "Krenko, Mob Boss", "Muldrotha, the Gravetide"];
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

export function podStation(tex: Textures, ctx: StationCtx, origin: THREE.Vector3): Station {
  const stage = stageBase(tex, origin, 3, ctx.lite);
  const g = stage.g;
  const slate = tex.slate.clone();
  slate.wrapS = slate.wrapT = THREE.RepeatWrapping;
  slate.repeat.set(3, 1);
  slate.needsUpdate = true;
  const stone = new THREE.MeshStandardMaterial({ map: slate, color: 0x4a4554, roughness: 0.9 });
  const table = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.45, 72), stone);
  table.position.y = 1.35;
  g.add(table);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, 1.2, 32), stone);
  ped.position.y = 0.6;
  g.add(ped);
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(3.0, 72),
    new THREE.MeshBasicMaterial({ map: tex.circle, color: GOLD.clone().multiplyScalar(0.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  top.rotation.x = -Math.PI / 2;
  top.position.y = 1.59;
  g.add(top);
  const decks = [
    { name: "Atraxa", cols: [MANA.w, MANA.u] },
    { name: "Korvold", cols: [MANA.r, MANA.g] },
    { name: "Edgar", cols: [MANA.b, MANA.r] },
    { name: "Krenko", cols: [GOLD, MANA.r] },
  ];
  const pillars: THREE.Vector3[] = [];
  const shards: { m: THREE.Mesh; i: number; a: number; r: number; y: number; s: number }[] = [];
  const rnd = mulberry32(77);
  decks.forEach((d, i) => {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const p = new THREE.Vector3(Math.cos(a) * 4.6, 0, Math.sin(a) * 4.6);
    pillars.push(p);
    const seat = new THREE.Group();
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.2), stone);
    s1.position.y = 0.45;
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 0.3), stone);
    s2.position.set(0, 1.4, 0.5);
    seat.add(s1, s2);
    seat.position.copy(p);
    seat.lookAt(0, 0, 0);
    seat.rotateY(Math.PI);
    g.add(seat);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 16, 32, 1, true),
      new THREE.ShaderMaterial({
        uniforms: { uA: { value: d.cols[0].clone().multiplyScalar(0.55) }, uB: { value: d.cols[1].clone().multiplyScalar(0.55) }, uTime: { value: 0 } },
        vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `uniform vec3 uA, uB; uniform float uTime; varying vec2 vUv;
          void main(){ float edge = pow(sin(vUv.x * 3.14159 * 2.0) * 0.5 + 0.5, 2.0);
            float band = 0.6 + 0.4 * sin(vUv.y * 40.0 - uTime * 3.0 + vUv.x * 12.0);
            float fade = smoothstep(0.0, 0.1, vUv.y) * (1.0 - smoothstep(0.4, 1.0, vUv.y));
            vec3 c = mix(uA, uB, 0.5 + 0.5 * sin(vUv.y * 6.0 + uTime + vUv.x * 6.28));
            gl_FragColor = vec4(c * (0.35 + edge * 0.65) * band * fade, 1.0); }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    beam.position.set(p.x, 8, p.z);
    beam.name = `beam${i}`;
    g.add(beam);
    const light = new THREE.PointLight(d.cols[0], 6, 9, 2);
    light.position.set(p.x, 3, p.z);
    g.add(light);
    for (let k = 0; k < 10; k++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.45), new THREE.MeshBasicMaterial({ color: d.cols[k % 2].clone().multiplyScalar(0.8), side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
      g.add(m);
      shards.push({ m, i, a: rnd() * 6.28, r: 0.9 + rnd() * 0.6, y: 2 + rnd() * 4, s: 0.4 + rnd() * 0.6 });
    }
  });
  const pairs: [number, number, number][] = [
    [0, 1, 0.62], [0, 2, 0.48], [0, 3, 0.55], [1, 2, 0.58], [1, 3, 0.7], [2, 3, 0.4],
  ];
  const bolts = pairs.map(([a, b]) => {
    const bolt = new Bolt(decks[a].cols[0].clone().lerp(decks[b].cols[0], 0.5), 2.2, 30, 3);
    g.add(bolt.line);
    return bolt;
  });
  const table2 = [
    ["Atraxa vs Korvold", "62%"],
    ["Atraxa vs Edgar", "48%"],
    ["Korvold vs Krenko", "70%"],
    ["Edgar vs Krenko", "40%"],
  ] as [string, string][];
  return {
    id: "pod",
    name: "Pod",
    group: g,
    view: { pos: new THREE.Vector3(0, 7.5, 12.5).add(origin), target: new THREE.Vector3(0, 2.4, 0).add(origin) },
    show: stage.show,
    enter() {
      stage.arrive();
      ctx.panel({ kind: "pod", title: "Friday pod", rows: table2, actions: ["Run matchups", "Change decks"], note: "Sample numbers. Brighter arcs are stronger matchups." });
    },
    exit() {
      ctx.panel(null);
    },
    update(dt, t) {
      stage.tick(dt, t);
      for (let i = 0; i < 4; i++) ((g.getObjectByName(`beam${i}`) as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uTime.value = t + i;
      pairs.forEach(([a, b, w], k) => {
        const pa = pillars[a].clone().setY(2.6);
        const pb = pillars[b].clone().setY(2.6);
        if (Math.random() < 0.5) bolts[k].update(pa, pb, 0.35);
        bolts[k].opacity = (0.1 + w * w * 0.9) * (0.6 + Math.random() * 0.4);
      });
      for (const s of shards) {
        s.a += dt * s.s;
        const c = pillars[s.i];
        s.m.position.set(c.x + Math.cos(s.a) * s.r, s.y + Math.sin(t * s.s + s.a) * 0.3, c.z + Math.sin(s.a) * s.r);
        s.m.rotation.set(t * s.s, s.a, 0);
      }
    },
  };
}

export function labStation(tex: Textures, ctx: StationCtx, origin: THREE.Vector3): Station {
  const stage = stageBase(tex, origin, 4, ctx.lite);
  const g = stage.g;
  const rnd = mulberry32(42);
  const slate = tex.slate.clone();
  slate.needsUpdate = true;
  const stoneMat = new THREE.MeshStandardMaterial({ map: slate, color: 0x575166, roughness: 0.9, flatShading: true });
  const stones: { m: THREE.Mesh; y: number; p: number }[] = [];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    if (Math.sin(a) > 0.35) continue;
    const geo = new THREE.BoxGeometry(0.9 + rnd() * 0.5, 2.4 + rnd() * 1.6, 0.6 + rnd() * 0.3, 2, 3, 2);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) * (0.85 + rnd() * 0.3), p.getY(k), p.getZ(k) * (0.85 + rnd() * 0.3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, stoneMat);
    m.position.set(Math.cos(a) * 6.3, 0, Math.sin(a) * 6.3);
    m.lookAt(0, m.position.y, 0);
    g.add(m);
    stones.push({ m, y: 2.4 + rnd() * 1.4, p: rnd() * 6 });
  }
  const watcher = new Gyro(tex, 0.35);
  watcher.group.position.set(0, 7.4, -1);
  g.add(watcher.group);
  // kill-turn histogram as columns of light
  const dist = [0.02, 0.05, 0.11, 0.18, 0.21, 0.17, 0.11, 0.07, 0.04, 0.025, 0.015, 0.01];
  const cols: { m: THREE.Mesh; h: number }[] = [];
  const maxD = Math.max(...dist);
  dist.forEach((d, i) => {
    const x = (i - (dist.length - 1) / 2) * 0.62;
    const hot = d / maxD;
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 1, 0.3),
      new THREE.MeshBasicMaterial({ color: GOLD.clone().multiplyScalar(0.35 + hot * 1.1), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    m.position.set(x, 0, -0.5);
    g.add(m);
    cols.push({ m, h: d * 22 });
  });
  let grow = 0;
  return {
    id: "lab",
    name: "Lab",
    group: g,
    view: { pos: new THREE.Vector3(0, 5.8, 12.5).add(origin), target: new THREE.Vector3(0, 2.6, 0).add(origin) },
    show: stage.show,
    enter() {
      stage.arrive();
      grow = 0;
      ctx.panel({
        kind: "lab",
        title: "Goldfish: Krenko",
        rows: [["Games", "10,000"], ["Median kill turn", "7"], ["Kill by turn 8", "64%"], ["Mulligans", "11%"]],
        actions: ["Run again", "Compare"],
        note: "Sample numbers. Columns show the kill turn.",
      });
    },
    exit() {
      ctx.panel(null);
    },
    update(dt, t) {
      stage.tick(dt, t);
      watcher.update(dt, t);
      grow = Math.min(1, grow + dt * 0.45);
      const e = 1 - (1 - grow) ** 3;
      cols.forEach((c, i) => {
        const h = Math.max(0.01, c.h * Math.min(1, Math.max(0, e * 1.6 - i * 0.05)));
        c.m.scale.y = h;
        c.m.position.y = h / 2 + 0.05;
      });
      for (const s of stones) s.m.position.y = s.y + Math.sin(t * 0.6 + s.p) * 0.25;
    },
  };
}
