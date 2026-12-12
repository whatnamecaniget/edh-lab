import * as THREE from "three";
import {
  CARD_H,
  CardSheet,
  cardMesh,
  closeUp,
  loadTexture,
  outlineMesh,
  type ProtoCard,
  type ProtoData,
  poolAtlas,
  small,
} from "./cards";
import { BOX_MOUTH, boxGlint, boxOutline, DeckBox, deckBoxKit } from "./deckbox";
import {
  breakdown,
  CATEGORIES,
  type CategoryId,
  categoryOf,
  type Deck,
  type DeckBreakdown,
  type DeckCard,
  sampleDeck,
} from "./deckdata";
import { checkGuide, type DeckGuide, deckGuide } from "./deckguide";
import {
  columnPose,
  type DeckLayoutMode,
  layoutTable,
  type Pose,
  type Shelf,
  shelfLine,
  shelfPose,
  type TableLayout,
  type TableSpec,
} from "./decklayout";
import { GOLD, strokeRune } from "./fx";
import type { Textures } from "./hall";
import {
  type Anchor,
  type DeckPanel,
  eur,
  Focus,
  type Panel,
  type Station,
  type StationCtx,
  shortType,
  stageBase,
} from "./stations";

const WHITE = new THREE.Color(1, 1, 1);
const ss = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);

/**
 * How a deck opens, in seconds on one clock that runs forward to open and back to shut, so it can be turned round at
 * any moment: the lid swings, the light comes up, the deck rises from the box, the box goes to its place beside the
 * table, and the cards leave the deck one after another.
 */
const OPEN = {
  all: 1.3,
  /** Shutting runs the same clock back, this much faster. */
  back: 1.3,
  lid: [0, 0.45],
  glow: [0.08, 0.5],
  rise: [0.18, 0.55],
  move: [0.12, 0.8],
  /** The first card leaves at `deal`, the last `over` later, and each is `flight` on its way. */
  deal: 0.4,
  over: 0.5,
  flight: 0.4,
};
/** How far from the eye the table stands, and the most cards a deck lays on it one by one. */
const TABLE_AWAY = 6;
const ROOM = 99;
const PILES = 5;
/** A wide table is this many card widths high; its cards are never drawn wider than this many pixels. */
const WIDE_H = 9.5;
const MAX_PX = 118;

/** What stands on the table besides the deck's single cards: the commander, and a pile for each kind of basic land. */
interface Extra {
  mesh: ReturnType<typeof cardMesh>;
  card: DeckCard | null;
  /** Its place: -1 the commander's, else place `j` of the lands' shelf and of the lands' column. */
  shelf: number;
  j: number;
  col: number;
  cj: number;
  cur: Pose;
  order: number;
}

/** A category's mark: its rune in its tint on a dark disc with a thin gold ring. */
function medallion(rune: number, css: string, px: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const r = px / 2;
  g.translate(r, r);
  const disc = g.createRadialGradient(0, -r * 0.2, r * 0.1, 0, 0, r * 0.9);
  disc.addColorStop(0, "#221c2c");
  disc.addColorStop(1, "#0c0a12");
  g.fillStyle = disc;
  g.beginPath();
  g.arc(0, 0, r * 0.88, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(232,181,106,0.85)";
  g.lineWidth = px * 0.022;
  g.stroke();
  g.strokeStyle = css;
  g.globalAlpha = 0.5;
  g.lineWidth = px * 0.012;
  g.beginPath();
  g.arc(0, 0, r * 0.74, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 1;
  g.lineWidth = px * 0.06;
  g.lineCap = g.lineJoin = "round";
  strokeRune(g, rune, r * 0.62, r * 0.86);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const RIBBON_STEPS = 16;
/** The line a fan stands on: a thin band in the category's tint, strong at its mark and thinning out along the fan. */
function ribbon(rgb: [number, number, number]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const n = (RIBBON_STEPS + 1) * 2;
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const col = new Float32Array(n * 4);
  const index: number[] = [];
  for (let i = 0; i <= RIBBON_STEPS; i++) {
    const k = i / RIBBON_STEPS;
    // the tint runs into the hall's gold along the way, and fades at the far end
    const a = (1 - k) ** 1.5 * 0.85 + 0.12 * (1 - k);
    for (const v of [0, 1]) {
      const at = (i * 2 + v) * 4;
      col[at] = rgb[0] + (GOLD.r - rgb[0]) * k * 0.6;
      col[at + 1] = rgb[1] + (GOLD.g - rgb[1]) * k * 0.6;
      col[at + 2] = rgb[2] + (GOLD.b - rgb[2]) * k * 0.6;
      col[at + 3] = a;
    }
    if (i < RIBBON_STEPS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 4));
  geo.setIndex(index);
  return geo;
}

/** Lays a ribbon along its shelf's line. */
function bendRibbon(geo: THREE.BufferGeometry, sh: Shelf): void {
  const p = geo.attributes.position as THREE.BufferAttribute;
  const at = { x: 0, y: 0 };
  for (let i = 0; i <= RIBBON_STEPS; i++) {
    const k = i / RIBBON_STEPS;
    shelfLine(sh, k, at);
    const thick = 0.022 - 0.012 * k;
    p.setXYZ(i * 2, at.x, at.y + thick, 0);
    p.setXYZ(i * 2 + 1, at.x, at.y - thick, 0);
  }
  p.needsUpdate = true;
  geo.computeBoundingSphere();
}

/** How wide the page draws a label (its type is the page's CSS: .anchor), measured once for each text. */
let pen: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
function textWidth(text: string, px: number, weight: number): number {
  const key = `${weight} ${px} ${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    pen ??= document.createElement("canvas").getContext("2d");
    if (!pen) return text.length * px * 0.56;
    pen.font = `${weight} ${px}px "Inter Variable", system-ui, sans-serif`;
    w = pen.measureText(text).width;
    widths.set(key, w);
  }
  return w;
}

/** A mana cost in plain text: "{2}{G}{G}" is "2GG" (a double-faced card's front). */
const plainCost = (mc: string): string => mc.split(" // ")[0].replace(/\{([^}]+)\}/g, "$1");

/** Pixels of the width the panel takes beside the table, with its margin (the page's CSS). */
const panelTakes = (w: number, h: number) =>
  h <= 500 ? Math.min(340, w * 0.44) + 13 : Math.min(380, w * 0.86) + 32;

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
  const listed: ProtoCard[] = picks
    .map((n) => pool.find((c) => c.n === n))
    .filter((c): c is ProtoCard => !!c);
  for (const c of data.commanders) if (listed.length < 7 && !listed.includes(c)) listed.push(c);
  // the first deck stands in the middle, the next ones alternately right and left of it
  const mid = Math.floor((listed.length - 1) / 2);
  const order = listed.map((_, i) => (i === 0 ? mid : i % 2 ? mid + Math.ceil(i / 2) : mid - i / 2));
  const items: ProtoCard[] = new Array(listed.length);
  const decks: Deck[] = new Array(listed.length);
  listed.forEach((c, i) => {
    items[order[i]] = c;
    decks[order[i]] = sampleDeck(c, data, i);
  });

  const stage = stageBase(tex, origin, 2, ctx.lite);
  const g = stage.g;
  const holder = new THREE.Group();
  holder.position.set(0, 3.4, 0);
  g.add(holder);
  const kit = deckBoxKit(tex, ctx.lite);
  const boxes: DeckBox[] = [];
  const nodes: THREE.Group[] = [];
  /** What the pointer finds: the stone of each box and of its lid. */
  const meshes: THREE.Mesh[] = [];
  items.forEach((c, i) => {
    const box = new DeckBox(kit, c, i);
    box.body.userData.index = i;
    box.lid.userData.index = i;
    boxes.push(box);
    nodes.push(box.group);
    meshes.push(box.body, box.lid);
    holder.add(box.group);
  });
  const outline = boxOutline();
  // the picked box's gem glints (not on phones and tablets)
  const glint = ctx.lite ? null : boxGlint();
  let sel = mid;
  let cur = mid;
  let hovered = -1;
  const spot = new THREE.SpotLight(0xffd9a0, 40, 20, 0.5, 0.6, 1.5);
  spot.position.set(0, 9, 6);
  g.add(spot);
  spot.target.position.set(0, 3.4, 1.5);
  g.add(spot.target);
  // the light inside an open box: there from the start at no strength (a light added later would rebuild every
  // material); phones and tablets go without it
  const lamp = ctx.lite ? null : new THREE.PointLight(0xffb463, 0, 7, 1.8);
  if (lamp) g.add(lamp);

  // ---- the table of an open deck ----
  const view = {
    pos: new THREE.Vector3(0, 4.3, 9.5).add(origin),
    target: new THREE.Vector3(0, 3.0, 0).add(origin),
  };
  /** An open deck is looked at from a little closer. */
  const eyeOpen = {
    pos: new THREE.Vector3(0, 4.15, 8.8).add(origin),
    target: new THREE.Vector3(0, 3.05, 0).add(origin),
  };
  const table = new THREE.Group();
  g.add(table);
  const sheet = new CardSheet(poolAtlas(data.cards), ROOM, ctx.lite);
  table.add(sheet.mesh);
  // the curve tells the categories apart by a tab of the category's tint at each card's shoulder
  const tabs = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.05, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
    ROOM,
  );
  tabs.frustumCulled = false;
  tabs.raycast = () => {};
  tabs.setColorAt(0, WHITE);
  table.add(tabs);
  const hero = cardMesh(null);
  const heroGlow = outlineMesh();
  heroGlow.position.z = -0.02;
  heroGlow.raycast = () => {};
  hero.add(heroGlow);
  const extras: Extra[] = [];
  const blank = (): Pose => ({ x: 0, y: 0, z: 0, r: 0, s: 1 });
  extras.push({ mesh: hero, card: null, shelf: -1, j: 0, col: -1, cj: 0, cur: blank(), order: 0 });
  for (let i = 0; i < PILES; i++) {
    const top = cardMesh(null);
    // a pile: two more of the same card under the top one, each a little down and aside
    for (let k = 1; k <= 2; k++) {
      const under = new THREE.Mesh(top.geometry, top.material);
      under.position.set(0.06 * k, -0.05 * k, -0.03 * k);
      under.raycast = () => {};
      top.add(under);
    }
    extras.push({ mesh: top, card: null, shelf: 0, j: 0, col: 0, cj: 0, cur: blank(), order: 0 });
  }
  for (const e of extras) {
    e.mesh.visible = false;
    table.add(e.mesh);
  }
  // each category's mark and the line its fan stands on; the panel shows the same marks, as pictures
  const markUrl: Partial<Record<CategoryId, string>> = {};
  const discs = CATEGORIES.map((cat) => {
    const map = medallion(cat.rune, cat.css, ctx.lite ? 64 : 128);
    markUrl[cat.id] = (map.image as HTMLCanvasElement).toDataURL("image/png");
    return map;
  });
  const marks = CATEGORIES.map((cat, i) => ({ cat, map: discs[i] }))
    .filter(({ cat }) => cat.id !== "commander")
    .map(({ cat, map }) => {
      const disc = new THREE.Mesh(
        new THREE.PlaneGeometry(0.4, 0.4),
        new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
      );
      const line = new THREE.Mesh(
        ribbon(cat.rgb),
        new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
      );
      disc.raycast = () => {};
      line.raycast = () => {};
      disc.visible = line.visible = false;
      table.add(line, disc);
      return { cat, disc, line, shelf: -1, lit: 0 };
    });
  const focus = new Focus(g, ctx);

  /** The clock of the opening (0 shut, OPEN.all open), and which way it runs. */
  let u = 0;
  let want: 0 | 1 = 0;
  /** The deck on the table: the one in the box that was opened; and the deck whose cards the sheet holds (-1: none yet). */
  let open = sel;
  let laid = -1;
  let mode: DeckLayoutMode = "categories";
  let layout: TableLayout | null = null;
  let spec: TableSpec = { shelves: [], columns: [] };
  let formKey = "";
  /** The deck's single cards, in the sheet's order; for each its shelf and place, its column and place, its turn to leave the box. */
  let cards: DeckCard[] = [];
  const shelfOf = new Int16Array(ROOM);
  const placeOf = new Int16Array(ROOM);
  const colOf = new Int16Array(ROOM);
  const rowOf = new Int16Array(ROOM);
  const turnOf = new Float32Array(ROOM);
  const now = Array.from({ length: ROOM }, blank);
  let spread: number[] = [];
  /** The category brought forward: picked (a click in the panel, a tap, the arrow keys) or under the pointer. */
  let pinned: CategoryId | null = null;
  let hot: CategoryId | null = null;
  let hotFor = 0;
  let overCard = -1;
  let overExtra = -1;
  /**
   * What the panel picks out on the table ("mv:3", "cat:ramp", "card:<name>"): under the pointer there (`shown`) or
   * picked (`kept`); the cards it means are `lit` (the sheet's, then the extras'), and each comes forward by `rise`.
   */
  let shown = "";
  let kept = "";
  let anyLit = false;
  const lit = new Uint8Array(ROOM + 1 + PILES);
  const rise = new Float32Array(ROOM);
  /** Pixels of an upright screen the panel covers, when the page has said so (a taller sheet than the Cards tab's). */
  let sheetPx = 0;
  /** What the panel's other tabs show of each deck, made when the deck is first opened. */
  const views = new Map<number, { breakdown: DeckBreakdown; guide: DeckGuide }>();
  /** The card held up: a place in the sheet, or 100 + a place among the extras; -1 for none. */
  let held = -1;
  let rest = -1;
  let restFor = 0;
  let scroll = 0;
  let scrollTo = 0;
  let scrollMax = 0;
  /** A card's width on the table: in the scene's units, and in pixels. */
  let unit = 0.4;
  let pxPer = 80;
  /** How much of the table's height shows above the sheet on an upright screen, in card widths. */
  let seen = 1e3;
  const pileArt = new Map<string, Promise<THREE.Texture>>();

  /** The hover label: one anchor, changed in place, so a pointer moving over the cards makes no garbage. */
  const tipAt = new THREE.Vector3();
  const tipAnchor: Anchor = { pos: tipAt, text: "", tip: true };
  /** The label for a card standing at (x, y) of the table with the scale s: above its top edge. */
  const tipFor = (c: DeckCard, x: number, y: number, s: number): Anchor => {
    table.localToWorld(tipAt.set(x, y + (CARD_H / 2) * s + 0.05, 0));
    tipAnchor.text = c.card.n.split(" // ")[0];
    tipAnchor.sub = shortType(c.card.t);
    tipAnchor.cost = plainCost(c.card.mc);
    tipAnchor.drop = CARD_H * s * pxPer;
    return tipAnchor;
  };

  const closedPanel = (i: number): Panel => {
    const d = decks[i];
    return {
      kind: "deck",
      title: d.title,
      ci: items[i].ci,
      rows: [
        ["Commander", items[i].n],
        ["Cards", String(d.counts.cards)],
        ["Average mana value", d.averageMv.toFixed(1)],
        ["Value", `${Math.round(d.value)} EUR`],
      ],
      actions: ["Open deck", "Simulate"],
      note: "Sample list and prices. Use the arrow keys or click a deck.",
    };
  };
  const openPanel = (): Panel => {
    const d = decks[open];
    let v = views.get(open);
    if (!v) {
      v = { breakdown: breakdown(d), guide: deckGuide(d) };
      views.set(open, v);
      if (import.meta.env.DEV) {
        // the guide's rule (PLAN.md F13): every card it names is in the deck
        const strangers = checkGuide(d, v.guide);
        if (strangers.length)
          console.error(`Guide of ${d.title} names cards the deck does not have:`, strangers);
      }
    }
    const deck: DeckPanel = {
      id: d.id,
      tabs: [
        { id: "cards", label: "Cards" },
        { id: "breakdown", label: "Breakdown" },
        { id: "guide", label: "Guide" },
        { id: "stats", label: "Stats" },
      ],
      tab: "cards",
      summary: `${d.counts.cards} cards, ${d.counts.lands} lands, average mana value ${d.averageMv.toFixed(1)}`,
      layout: mode,
      categories: d.categories.map((c) => {
        const cat = categoryOf(c.id);
        return { id: c.id, name: c.name, count: c.count, css: cat.css, mark: markUrl[c.id] ?? "" };
      }),
      active: pinned,
      highlight: kept || null,
      breakdown: v.breakdown,
      guide: v.guide,
      stats: d.simulated,
    };
    return { kind: "deckopen", title: d.title, ci: items[open].ci, rows: [], actions: ["Close"], deck };
  };
  const cardPanel = (c: DeckCard): Panel => ({
    kind: "card",
    title: c.card.n,
    mc: c.card.mc,
    ci: c.card.ci,
    rows: [
      ["Type", shortType(c.card.t)],
      [
        "In this deck",
        c.qty > 1 ? `${categoryOf(c.category).name}, ${c.qty} copies` : categoryOf(c.category).name,
      ],
      ["Price", `${eur(c.price)}, sample`],
      ...(c.basic ? [] : ([["EDHREC rank", `#${c.card.r}`]] as [string, string][])),
    ],
    text: c.card.x,
    actions: ["Close"],
  });

  /** Puts a deck's cards in the sheet and gives each its place in both layouts and its turn to leave the box. */
  const load = (i: number) => {
    open = i;
    laid = i;
    const d = decks[i];
    const singles = d.categories.flatMap((c) => c.cards.filter((x) => !x.basic && c.id !== "commander"));
    cards = singles.slice(0, ROOM);
    sheet.assign(cards.map((c) => c.pool));
    const lists = d.categories.filter((c) => c.id !== "commander");
    const lands = d.categories.find((c) => c.id === "lands");
    const piles = (lands?.cards ?? []).filter((c) => c.basic).slice(0, PILES);
    const landCards = (lands?.cards ?? []).filter((c) => !c.basic);
    spec = {
      shelves: lists.map((c) => ({ id: c.id, n: c.cards.length })),
      columns: [
        { label: "Lands", n: landCards.length + piles.length, count: lands?.count ?? 0 },
        ...d.curve.map((c) => {
          const n = c.cards.filter((x) => x !== d.commander).length;
          return { label: c.label, n, count: n };
        }),
      ],
    };
    cards.forEach((c, k) => {
      const s = lists.findIndex((l) => l.id === c.category);
      shelfOf[k] = s;
      placeOf[k] = lists[s].cards.indexOf(c);
      if (c.land) {
        colOf[k] = 0;
        rowOf[k] = landCards.indexOf(c);
      } else {
        const col = d.curve[Math.min(7, c.mv)];
        colOf[k] = 1 + col.mv;
        rowOf[k] = col.cards.filter((x) => x !== d.commander).indexOf(c);
      }
      // dealt category by category, with a little unevenness so it is not a machine
      turnOf[k] = (k + ((k * 7) % 5) * 0.6) / Math.max(1, cards.length);
      const tint = categoryOf(c.category).rgb;
      tabs.setColorAt(k, new THREE.Color(tint[0], tint[1], tint[2]).convertSRGBToLinear());
    });
    if (tabs.instanceColor) tabs.instanceColor.needsUpdate = true;
    tabs.count = cards.length;
    spread = lists.map(() => 0);
    marks.forEach((m) => {
      m.shelf = lists.findIndex((l) => l.id === m.cat.id);
    });
    // the commander's card shows the picture its box already has; a pile shows its land once that has come
    const cmd = extras[0];
    cmd.card = d.commander;
    cmd.mesh.material.uniforms.uHas.value = 0;
    const landShelf = lists.findIndex((l) => l.id === "lands");
    extras.slice(1).forEach((e, k) => {
      const c = piles[k] ?? null;
      e.card = c;
      e.shelf = landShelf;
      e.j = landCards.length + k;
      e.col = 0;
      e.cj = landCards.length + k;
      e.order = 1;
      const m = e.mesh.material.uniforms;
      m.uHas.value = 0;
      if (!c) return;
      const url = ctx.lite ? small(c.card.img) : c.card.img;
      let art = pileArt.get(url);
      if (!art) {
        art = loadTexture(url);
        pileArt.set(url, art);
      }
      art
        .then((t) => {
          if (e.card !== c) return;
          m.uMap.value = t;
          m.uHas.value = 1;
        })
        .catch(() => pileArt.delete(url));
    });
    layout = null;
    formKey = "";
    scroll = scrollTo = 0;
  };

  const eyeQ = new THREE.Quaternion();
  const eyeP = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const up = new THREE.Vector3();
  /**
   * Stands the table before the eye, sized so it fills the room the panel leaves, and lays it out for that shape. It
   * goes with the eye (the hall behind it shifts as the pointer moves, the table and its labels do not), so nothing on
   * it slides out from under the pointer or off the screen.
   */
  const frame = () => {
    const [w, h] = ctx.size();
    const wide = !ctx.upright();
    const pos = eyeP.copy(ctx.camera.position).sub(origin);
    eyeQ.copy(ctx.camera.quaternion);
    fwd.set(0, 0, -1).applyQuaternion(eyeQ);
    up.set(0, 1, 0).applyQuaternion(eyeQ);
    const perPx = (2 * TABLE_AWAY * Math.tan((ctx.camera.fov * Math.PI) / 360)) / h;
    let px: number;
    let width: number;
    let above: number;
    if (wide) {
      const top = 80;
      const freeW = w - panelTakes(w, h) - 40;
      const freeH = h - top - 16;
      px = Math.min(freeH / WIDE_H, freeW / 11.2, MAX_PX);
      width = Math.min(freeW / px, 17);
      // the table's top edge, in pixels above the middle of the picture
      above = h / 2 - top - Math.max(0, (freeH - WIDE_H * px) / 2);
      scrollMax = 0;
      seen = 1e3;
    } else {
      width = THREE.MathUtils.clamp(w / 74, 5, 8.6);
      px = (w - 28) / width;
      const top = 68;
      // the picture is drawn higher while the sheet is up (World.applyLift)
      const lift = (w < 700 ? 0.17 : 0.12) * h;
      above = h / 2 - lift - top;
      // the sheet of an open deck is about this high (the page's CSS)
      seen = (h - top - (sheetPx || 284)) / px;
      scrollMax = Math.max(0, (layout?.height ?? 0) - seen + 0.4);
    }
    unit = px * perPx;
    pxPer = px;
    const key = `${wide ? "w" : "u"}${width.toFixed(2)}${mode}${open}`;
    if (key !== formKey || !layout) {
      formKey = key;
      // the compass stands in the lower left corner of a wide screen
      const compass = w >= 768 && h > 500;
      layout = layoutTable(spec, mode, {
        wide,
        width,
        height: WIDE_H,
        clear: compass ? [132 / px, 150 / px] : [0, 0],
      });
      for (const m of marks) {
        const sh = m.shelf >= 0 ? layout.shelves[m.shelf] : undefined;
        if (sh) bendRibbon(m.line.geometry, sh);
      }
    }
    scrollTo = Math.min(scrollTo, scrollMax);
    table.position
      .copy(pos)
      .addScaledVector(fwd, TABLE_AWAY)
      .addScaledVector(up, above * perPx + scroll * unit);
    table.quaternion.copy(eyeQ);
    table.scale.setScalar(unit);
    table.updateMatrixWorld(true);
  };

  const m4 = new THREE.Matrix4();
  const inv = new THREE.Matrix4();
  const p0 = new THREE.Vector3();
  const q0 = new THREE.Quaternion();
  const s0 = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const qt = new THREE.Quaternion();
  const Z = new THREE.Vector3(0, 0, 1);
  const pose = blank();
  const dummy = new THREE.Object3D();
  /** In the box the cards lie face down, long side across it. */
  const LIE = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
  const boxQ = new THREE.Quaternion();
  const boxP = new THREE.Vector3();
  // tipped toward the eye so its mouth shows: more where it stands high on the screen (upright), less where it stands low
  const TILT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.42, -0.42, 0.04));
  const TILT_UP = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.95, -0.3, 0.03));
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  let cleared = false;

  /** Where a place of the table is now: on its shelf (spread as its category is) or in its column. */
  const placeAt = (shelf: number, j: number, col: number, cj: number, out: Pose): Pose => {
    const l = layout as TableLayout;
    if (l.mode === "categories") return shelfPose(l.shelves[shelf], j, spread[shelf] ?? 0, out);
    return columnPose(l.columns[col], cj, out);
  };
  /** How far a card is on its way from the box (0) to the table (1). */
  const outAt = (turn: number) => {
    const k = THREE.MathUtils.clamp((u - OPEN.deal - turn * OPEN.over) / OPEN.flight, 0, 1);
    return k * k * (3 - 2 * k);
  };
  /** Sets `dummy` between the top of the deck in the box (p0, q0, s0) and a pose on the table. */
  const fly = (to: Pose, a: number, lift: number, grow: number) => {
    pt.set(to.x, to.y, to.z + lift);
    qt.setFromAxisAngle(Z, to.r);
    dummy.position.lerpVectors(p0, pt, a);
    // out toward the eye on the way, so the cards pass in front of the box and of each other
    if (!ctx.lite) dummy.position.z += Math.sin(a * Math.PI) * 0.9;
    dummy.quaternion.slerpQuaternions(q0, qt, a);
    dummy.scale.setScalar(a <= 0 ? 0 : THREE.MathUtils.lerp(s0.x, to.s * grow, a));
    dummy.updateMatrix();
  };

  const doOpen = () => {
    if (want === 1) return;
    if (sel !== laid) {
      // another box may still be shutting: it is shut. The deck's pictures go to the graphics card now, at the click
      // (one frame of some 40 ms), and not while the boxes are turning
      u = 0;
      clear();
      load(sel);
    }
    want = 1;
    pinned = hot = null;
    shown = kept = "";
    sheetPx = 0;
    light();
    ctx.panel(openPanel());
    ctx.sfx("select");
    ctx.sfx("rustle");
  };
  const doClose = () => {
    if (want === 0) return;
    want = 0;
    if (focus.active) focus.close(true);
    release();
    pinned = hot = null;
    shown = kept = "";
    light();
    // a table that was scrolled comes back to its head, where the box stands
    scrollTo = 0;
    ctx.panel(closedPanel(sel));
    ctx.sfx("whoosh");
  };
  const release = () => {
    if (held >= 100) extras[held - 100].mesh.visible = true;
    held = -1;
  };
  /** Works out which cards the panel picks out: those of a mana value, of a category, or one card by name. */
  const light = () => {
    const key = shown || kept;
    const at = key.indexOf(":");
    const kind = key.slice(0, at);
    const what = key.slice(at + 1);
    const means = (c: DeckCard | null): boolean =>
      !!c &&
      (kind === "mv"
        ? !c.land && Math.min(7, c.mv) === Number(what)
        : kind === "cat"
          ? c.category === what
          : kind === "card" && c.card.n === what);
    anyLit = false;
    for (let k = 0; k < lit.length; k++) {
      const c = k < ROOM ? (cards[k] ?? null) : extras[k - ROOM].card;
      lit[k] = key && means(c) ? 1 : 0;
      if (lit[k]) anyLit = true;
    }
  };
  /** Holds a card of the table up before the eye and shows its panel. */
  const hold = (id: number) => {
    release();
    // the panel that pointed at a card is gone with its pointer
    if (shown) {
      shown = "";
      light();
    }
    if (id >= 100) {
      const e = extras[id - 100];
      if (!e.card) return;
      e.mesh.updateMatrixWorld();
      const u2 = e.mesh.material.uniforms;
      focus.open(e.card.card, e.mesh.matrixWorld, false, {
        map: u2.uHas.value ? (u2.uMap.value as THREE.Texture) : sheet.thumb(0).map,
        rect: u2.uHas.value ? new THREE.Vector4(0, 0, 1, 1) : new THREE.Vector4(0, 0, 0, 0),
      });
      e.mesh.visible = false;
      ctx.panel(cardPanel(e.card));
    } else {
      sheet.mesh.getMatrixAt(id, m4);
      m4.premultiply(table.matrixWorld);
      focus.open(cards[id].card, m4, false, sheet.thumb(id));
      ctx.panel(cardPanel(cards[id]));
    }
    held = id;
    overCard = overExtra = -1;
    ctx.sfx("select");
  };
  const putDown = () => {
    focus.close();
    ctx.panel(openPanel());
    ctx.sfx("whoosh");
  };
  /** The next card on the table from the one held up, in the order the categories are listed. */
  const turn = (d: number) => {
    if (held < 0 || held >= 100 || !cards.length) return;
    hold((held + d + cards.length) % cards.length);
  };
  const pin = (id: CategoryId | null) => {
    pinned = id;
    if (id && layout && !layout.columns.length && scrollMax > 0) {
      // an upright table scrolls the category into sight
      const sh = layout.shelves.find((s) => s.id === id);
      if (sh) scrollTo = THREE.MathUtils.clamp(-sh.y - 1.6, 0, scrollMax);
    }
    ctx.panel(openPanel());
  };
  const settled = () => want === 1 && u >= OPEN.all - 0.25;
  const active = () => (mode === "categories" ? (pinned ?? hot) : null);

  const select = (i: number) => {
    const n = Math.max(0, Math.min(items.length - 1, i));
    if (n === sel) return;
    sel = n;
    ctx.sfx("whoosh");
    ctx.panel(closedPanel(sel));
  };

  /** The table for this frame: every card between the box and its place. */
  const lay = (dt: number, t: number) => {
    frame();
    const l = layout as TableLayout;
    const box = boxes[open];
    // where the cards come from: the top of the deck in the box, as the table sees it
    box.group.updateMatrixWorld(true);
    box.stackTop(pt);
    dummy.position.copy(pt);
    dummy.quaternion.copy(LIE);
    dummy.scale.setScalar(DeckBox.STACK_SCALE);
    dummy.updateMatrix();
    inv.copy(table.matrixWorld).invert();
    m4.multiplyMatrices(box.group.matrixWorld, dummy.matrix).premultiply(inv);
    m4.decompose(p0, q0, s0);
    const on = active();
    const ease = Math.min(1, dt * 7);
    spread.forEach((v, s) => {
      spread[s] = v + ((l.shelves[s]?.id === on ? 1 : 0) - v) * Math.min(1, dt * 8);
    });
    const curve = l.mode === "curve";
    let dealt = 0;
    for (let k = 0; k < cards.length; k++) {
      const c = now[k];
      placeAt(shelfOf[k], placeOf[k], colOf[k], rowOf[k], pose);
      const a = outAt(turnOf[k]);
      if (a <= 0) {
        // still in the box: it starts for wherever its place is now
        c.x = pose.x;
        c.y = pose.y;
        c.z = pose.z;
        c.r = pose.r;
        c.s = pose.s;
      } else {
        dealt++;
        c.x += (pose.x - c.x) * ease;
        c.y += (pose.y - c.y) * ease;
        c.z += (pose.z - c.z) * ease;
        c.r += (pose.r - c.r) * ease;
        c.s += (pose.s - c.s) * ease;
      }
      const h = sheet.hover[k];
      sheet.hover[k] = h + ((k === overCard ? 1 : 0) - h) * Math.min(1, dt * 10);
      // a card held up has the light: the table waits in the shade; so do the fans behind the one brought forward
      const shade = held >= 0 ? 0.5 : anyLit ? (lit[k] ? 0 : 0.62) : on && cards[k].category !== on ? 0.3 : 0;
      sheet.dim[k] += (shade - sheet.dim[k]) * Math.min(1, dt * 6);
      // what the panel picks out stands a little proud of its fan
      const up = rise[k] + ((anyLit && lit[k] && held < 0 ? 1 : 0) - rise[k]) * Math.min(1, dt * 9);
      rise[k] = up;
      // the card under the pointer comes out of its fan or column, and straightens
      pose.x = c.x;
      pose.y = c.y + (curve ? 0 : h * 0.12 + up * 0.1);
      pose.z = c.z + up * 0.12;
      pose.r = c.r * (1 - h);
      pose.s = c.s;
      fly(pose, k === held ? 0 : a, h * 0.6, 1 + h * 0.1);
      sheet.mesh.setMatrixAt(k, dummy.matrix);
      // its tab, in the curve only
      if (curve && a > 0.98 && k !== held) {
        dummy.position.set(c.x - (0.5 + 0.045) * c.s, c.y + (CARD_H / 2 - 0.16) * c.s, c.z);
        dummy.quaternion.identity();
        dummy.scale.setScalar(c.s);
        dummy.updateMatrix();
        tabs.setMatrixAt(k, dummy.matrix);
      } else tabs.setMatrixAt(k, zero);
    }
    sheet.mesh.instanceMatrix.needsUpdate = true;
    tabs.instanceMatrix.needsUpdate = true;
    cleared = false;
    // the commander and the piles
    extras.forEach((e, k) => {
      if (!e.card) {
        e.mesh.visible = false;
        return;
      }
      if (k === 0) {
        pose.x = l.hero.x;
        pose.y = l.hero.y;
        pose.z = l.hero.z;
        pose.r = 0;
        pose.s = l.hero.s;
      } else placeAt(e.shelf, e.j, e.col, e.cj, pose);
      const a = outAt(e.order);
      const c = e.cur;
      if (a <= 0) Object.assign(c, pose);
      else {
        c.x += (pose.x - c.x) * ease;
        c.y += (pose.y - c.y) * ease;
        c.z += (pose.z - c.z) * ease;
        c.r += (pose.r - c.r) * ease;
        c.s += (pose.s - c.s) * ease;
      }
      const over = overExtra === k ? 1 : 0;
      e.mesh.userData.h =
        ((e.mesh.userData.h as number) || 0) * (1 - Math.min(1, dt * 10)) + over * Math.min(1, dt * 10);
      const h = e.mesh.userData.h as number;
      fly(c, a, h * 0.3, 1 + h * 0.04);
      e.mesh.position.copy(dummy.position);
      e.mesh.quaternion.copy(dummy.quaternion);
      e.mesh.scale.copy(dummy.scale);
      if (k === 0 && !ctx.touch()) {
        // the commander's card is never quite still, and leans after the pointer
        e.mesh.rotateY(a * (ctx.pointer.x * 0.16 + Math.sin(t * 0.6) * 0.03));
        e.mesh.rotateX(a * -ctx.pointer.y * 0.1);
      }
      e.mesh.visible = a > 0 && held !== 100 + k;
      const shade =
        held >= 0 ? 0.5 : anyLit ? (lit[ROOM + k] ? 1 : 0.42) : k > 0 && on && on !== "lands" ? 0.7 : 1;
      e.mesh.material.uniforms.uBright.value +=
        (shade - e.mesh.material.uniforms.uBright.value) * Math.min(1, dt * 6);
      if (a > 0) dealt++;
    });
    const cmd = extras[0];
    if (!cmd.mesh.material.uniforms.uHas.value && box.picture) {
      cmd.mesh.material.uniforms.uMap.value = box.picture;
      cmd.mesh.material.uniforms.uHas.value = 1;
    }
    heroGlow.material.uniforms.uTime.value = t;
    heroGlow.material.uniforms.uAmt.value = outAt(0) * 0.55;
    // what is left in the box
    const left = 1 - dealt / Math.max(1, cards.length + extras.filter((e) => e.card).length);
    box.open(
      ss(u, OPEN.lid[0], OPEN.lid[1]),
      ss(u, OPEN.glow[0], OPEN.glow[1]),
      ss(u, OPEN.rise[0], OPEN.rise[1]),
      left,
    );
    // marks and lines come up once the cards are down
    const shown = curve ? 0 : ss(u, OPEN.all - 0.35, OPEN.all);
    const at = { x: 0, y: 0 };
    for (const m of marks) {
      const sh = m.shelf >= 0 ? l.shelves[m.shelf] : undefined;
      const see = sh ? shown : 0;
      m.disc.visible = m.line.visible = see > 0.01;
      if (!sh || see <= 0.01) continue;
      shelfLine(sh, 0, at);
      m.lit += ((sh.id === on ? 1 : 0) - m.lit) * Math.min(1, dt * 8);
      m.disc.position.set(at.x + 0.2, at.y - 0.26, -0.04);
      m.disc.scale.setScalar((0.9 + 0.2 * m.lit) * (0.6 + 0.4 * see));
      m.disc.material.opacity = see;
      m.disc.material.color.setScalar(on && sh.id !== on ? 0.55 : 1 + 0.5 * m.lit);
      m.line.position.z = -0.05;
      m.line.material.opacity = see * (on && sh.id !== on ? 0.4 : 1);
    }
  };

  /** A shut deck: nothing of the table is drawn (its cards have no size), and the box is whole. */
  const clear = () => {
    if (cleared) return;
    cleared = true;
    for (let k = 0; k < ROOM; k++) {
      sheet.mesh.setMatrixAt(k, zero);
      tabs.setMatrixAt(k, zero);
    }
    sheet.mesh.instanceMatrix.needsUpdate = true;
    tabs.instanceMatrix.needsUpdate = true;
    for (const e of extras) e.mesh.visible = false;
    for (const m of marks) m.disc.visible = m.line.visible = false;
    boxes[open].open(0, 0, 0, 1);
    extras[0].mesh.material.uniforms.uHas.value = 0;
    if (lamp) lamp.intensity = 0;
  };

  const sharpen = (dt: number) => {
    if (overCard !== rest) {
      rest = overCard;
      restFor = 0;
      return;
    }
    if (rest < 0 || restFor < 0 || ctx.lite) return;
    restFor += dt;
    if (restFor < 0.12) return;
    restFor = -1;
    const i = rest;
    const deck = open;
    closeUp(cards[i].card.img)
      .then((tex) => {
        if (overCard === i && open === deck) sheet.setDetail(i, tex);
      })
      .catch(() => {});
  };

  clear();

  return {
    id: "decks",
    name: "Decks",
    group: g,
    view,
    show: stage.show,
    warm() {
      // one of everything an opened deck first shows, drawn before the gate so no shader is built at the first opening
      const spare = new THREE.Group();
      const warmBox = new DeckBox(kit, items[0], 0);
      warmBox.open(1, 1, 1, 1);
      warmBox.shade(1, 1, 0);
      warmBox.group.add(boxOutline());
      if (glint) warmBox.group.add(boxGlint());
      const one = new CardSheet(poolAtlas(data.cards), 1, ctx.lite);
      one.assign([0]);
      one.mesh.setMatrixAt(0, new THREE.Matrix4());
      const tab = new THREE.InstancedMesh(tabs.geometry, tabs.material, 1);
      tab.setMatrixAt(0, new THREE.Matrix4());
      tab.setColorAt(0, WHITE);
      const disc = new THREE.Mesh(marks[0].disc.geometry, marks[0].disc.material);
      const line = new THREE.Mesh(marks[0].line.geometry, marks[0].line.material);
      spare.add(warmBox.group, one.mesh, tab, disc, line);
      spare.traverse((o) => {
        o.frustumCulled = false;
      });
      return spare;
    },
    enter() {
      stage.arrive();
      ctx.panel(closedPanel(sel));
    },
    exit() {
      focus.close(true);
      release();
      want = 0;
      u = 0;
      pinned = hot = null;
      overCard = overExtra = -1;
      clear();
      ctx.panel(null);
    },
    eye: () => (want === 1 ? eyeOpen : null),
    aside() {
      if (want !== 1 || ctx.upright()) return 0;
      const [w, h] = ctx.size();
      return panelTakes(w, h) / 2;
    },
    update(dt, t) {
      stage.tick(dt, t);
      u = THREE.MathUtils.clamp(u + (want ? dt : -dt * OPEN.back), 0, OPEN.all);
      const openness = ss(u, 0, 0.5);
      cur += (sel - cur) * Math.min(1, dt * 6);
      scroll += (scrollTo - scroll) * Math.min(1, dt * 10);
      if (u > 0) lay(dt, t);
      else clear();
      sheet.update(t);
      nodes.forEach((node, i) => {
        const d = i - cur;
        const ad = Math.abs(d);
        const th = d * 0.2;
        const R = 9;
        const near = Math.max(0, 1 - ad);
        // while a deck is open the other boxes stand back, in the shade
        const away = i === open ? 0 : openness;
        node.position.set(
          Math.sin(th) * R * (1 + away * 0.9),
          Math.sin(t * 0.9 + i) * 0.08 - away * 1.1,
          -(1 - Math.cos(th)) * R + near * 1.6 - away * 13,
        );
        // each stands a little turned out, as on a turntable, so its side shows as it comes round
        // and the one in front is turned a little too, so it is never seen flat on (a finger's box sways instead)
        node.rotation.set(0, th * 0.5 + (ctx.touch() ? 0 : near * 0.2), 0);
        if (Math.abs(i - sel) < 0.5) {
          const sway = ctx.touch() ? 1 : 0.15;
          node.rotation.x += Math.sin(t * 0.53) * 0.1 * sway - ctx.pointer.y * 0.18;
          node.rotation.y += Math.sin(t * 0.71) * 0.28 * sway + ctx.pointer.x * 0.25;
        }
        const s = 1.0 + near * 0.45 + (i === hovered && u <= 0 ? 0.06 : 0);
        node.scale.setScalar(s);
        node.visible = ad < 6;
        // the one in front shows its true colours; the others sit back in the shade
        const bright = Math.min(1, 0.3 + near * 0.7 + (ad < 1.5 ? 0.12 : 0) - Math.min(0.14, ad * 0.03));
        boxes[i].shade(near, i === open ? bright : bright * (1 - 0.85 * openness), t);
      });
      if (u > 0 && layout) {
        // the open box goes to its place beside the table, tipped toward the eye so its mouth shows
        const node = nodes[open];
        const k = ss(u, OPEN.move[0], OPEN.move[1]);
        boxP.set(layout.box.x, layout.box.y, -0.9).applyMatrix4(table.matrixWorld);
        g.worldToLocal(boxP).sub(holder.position);
        boxQ.copy(eyeQ).multiply(ctx.upright() ? TILT_UP : TILT);
        node.position.lerp(boxP, k);
        // lifted a little as it goes, clear of its neighbours
        node.position.y += Math.sin(k * Math.PI) * 0.25;
        node.quaternion.slerp(boxQ, k);
        node.scale.setScalar(THREE.MathUtils.lerp(node.scale.x, layout.box.s * unit, k));
        if (lamp) {
          node.updateMatrixWorld(true);
          lamp.position.copy(BOX_MOUTH).applyMatrix4(node.matrixWorld);
          g.worldToLocal(lamp.position);
          lamp.intensity = ss(u, OPEN.glow[0], OPEN.glow[1]) * (5 + Math.sin(t * 2.3) * 0.5);
        }
      }
      const selNode = nodes[sel];
      if (outline.parent !== selNode) selNode.add(outline);
      const picked = Math.max(0, 1 - Math.abs(sel - cur) * 2) * (1 - openness);
      if (glint) {
        if (glint.parent !== selNode) {
          selNode.add(glint);
          glint.material.color.copy(boxes[sel].tone).lerp(WHITE, 0.5).multiplyScalar(0.7);
        }
        glint.scale.setScalar((0.17 + Math.sin(t * 2.1 + sel * 2.3) * 0.05) * picked + 0.001);
        glint.material.rotation = t * 0.15 + sel;
      }
      outline.material.uniforms.uTime.value = t;
      outline.material.uniforms.uAmt.value = picked;
      spot.target.position.copy(selNode.position).add(holder.position);
      spot.intensity = 40 - 16 * openness;
      sharpen(dt);
      if (focus.update(dt, t)) release();
      if (hot && overCard < 0) {
        // the pointer has left the fan: it stays out a moment, then closes
        hotFor += dt;
        if (hotFor > 0.22) hot = null;
      }
    },
    hover() {
      overCard = overExtra = -1;
      if (focus.active) {
        hovered = -1;
        return;
      }
      if (u > 0) {
        hovered = -1;
        if (!settled()) return void ctx.setCursor("default");
        const hit = ctx.raycaster.intersectObject(sheet.mesh, false).find((h) => h.instanceId != null);
        const other = ctx.raycaster.intersectObjects(
          extras.filter((e) => e.card && e.mesh.visible).map((e) => e.mesh),
          false,
        )[0];
        if (other && (!hit || other.distance < hit.distance))
          overExtra = extras.findIndex((e) => e.mesh === other.object);
        else if (hit) {
          const id = hit.instanceId ?? -1;
          if (id !== overCard && id !== rest) ctx.sfx("rustle");
          overCard = id;
          // a finger brings a fan forward with a tap of its own (see click)
          if (!ctx.touch()) {
            hot = cards[id].category;
            hotFor = 0;
          }
        }
        // the open box shuts the deck
        const onBox =
          overCard < 0 &&
          overExtra < 0 &&
          ctx.raycaster.intersectObjects([boxes[open].body, boxes[open].lid], false).length > 0;
        hovered = onBox ? open : -1;
        ctx.setCursor(overCard >= 0 || overExtra >= 0 || onBox ? "pointer" : "default");
        return;
      }
      // a box put away (out of the row's reach) is not drawn, so it cannot be pointed at either
      const hit = ctx.raycaster
        .intersectObjects(meshes, false)
        .find((h) => nodes[h.object.userData.index]?.visible);
      const id = hit ? (hit.object.userData.index as number) : -1;
      if (id !== hovered && id >= 0 && id !== sel) ctx.sfx("rustle");
      hovered = id;
      ctx.setCursor(id >= 0 ? "pointer" : "default");
    },
    click() {
      if (focus.active) {
        putDown();
        return true;
      }
      if (u > 0) {
        if (!settled()) return true;
        if (overExtra >= 0) hold(100 + overExtra);
        else if (overCard >= 0) {
          const cat = cards[overCard].category;
          // a finger's first tap on a fan at rest brings it forward; the next one picks a card from it
          if (ctx.touch() && mode === "categories" && pinned !== cat) pin(cat);
          else hold(overCard);
        } else if (hovered === open) doClose();
        else if (pinned) pin(null);
        return true;
      }
      if (hovered < 0) return false;
      if (hovered === sel) doOpen();
      else select(hovered);
      return true;
    },
    step(d) {
      if (focus.active) turn(d);
      else if (u <= 0 && want === 0) select(sel + d);
    },
    key(e) {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (focus.active) {
        if (d) turn(d);
        return d !== 0;
      }
      if (want === 1) {
        // the arrows bring one category after another forward
        if (d && mode === "categories" && layout) {
          const ids = layout.shelves.map((s) => s.id);
          const at = pinned ? ids.indexOf(pinned) : d > 0 ? -1 : 0;
          pin(ids[(at + d + ids.length) % ids.length]);
          ctx.sfx("rustle");
        }
        return d !== 0;
      }
      // a deck still shutting is not left for another one (a swipe does not either: see step)
      if (d) {
        if (u <= 0) select(sel + d);
      } else if (e.key === "Enter") doOpen();
      else return false;
      return true;
    },
    back() {
      if (focus.active) {
        putDown();
        return true;
      }
      if (want === 1) {
        doClose();
        return true;
      }
      return false;
    },
    command(name, arg) {
      if (name === "open") doOpen();
      else if (name === "close") {
        if (focus.active) putDown();
        else doClose();
      } else if (want !== 1) return;
      else if (name === "category") {
        if (focus.active) putDown();
        // asked for from the curve: back to the categories, with this one forward
        const was = mode;
        mode = "categories";
        pin(was === "categories" && pinned === arg ? null : ((arg as CategoryId | undefined) ?? null));
        ctx.sfx(was === mode ? "rustle" : "whoosh");
      } else if (name === "highlight") {
        if ((arg ?? "") === shown) return;
        shown = arg ?? "";
        light();
      } else if (name === "pick") {
        // picked again, it is let go; and so is what the pointer is still on, so the table is seen to clear
        const next = !arg || arg === kept ? "" : arg;
        if (next === kept) return;
        kept = next;
        if (!next) shown = "";
        light();
        ctx.panel(openPanel());
        ctx.sfx("rustle");
      } else if (name === "hold") {
        if (!settled() || !arg) return;
        const at = cards.findIndex((c) => c.card.n === arg);
        if (at >= 0) hold(at);
        else if (extras[0].card?.card.n === arg) hold(100);
      } else if (name === "sheet") {
        sheetPx = Number(arg) || 0;
      } else if (name === "layout" && (arg === "categories" || arg === "curve") && arg !== mode) {
        if (focus.active) putDown();
        mode = arg;
        pinned = hot = null;
        scrollTo = 0;
        ctx.panel(openPanel());
        ctx.sfx("whoosh");
      }
    },
    scroll(dy) {
      // a finger's drag moves the table as far as the finger (the page sends 2.8 for each pixel)
      if (want === 1 && scrollMax > 0)
        scrollTo = THREE.MathUtils.clamp(scrollTo + dy / 2.8 / pxPer, 0, scrollMax);
    },
    anchors() {
      if (!layout || u < OPEN.all - 0.3 || want !== 1 || focus.active) return [];
      const l = layout;
      const out: Anchor[] = [];
      const put = (x: number, y: number, a: Omit<Anchor, "pos">) => {
        // a table that scrolls: no label for what is under the top bar or the sheet
        if (seen < 500 && (-y < scroll + 0.2 || -y > scroll + seen)) return;
        out.push({ pos: table.localToWorld(new THREE.Vector3(x, y, 0)), ...a });
      };
      const on = active();
      const [vw, vh] = ctx.size();
      const small = vw <= 699 || vh <= 500;
      put(l.hero.x, l.hero.y - (l.hero.s * CARD_H) / 2 - 0.1, { text: "Commander" });
      const at = { x: 0, y: 0 };
      const d = decks[open];
      if (l.mode === "categories")
        l.shelves.forEach((sh) => {
          const cat = d.categories.find((c) => c.id === sh.id);
          shelfLine(sh, 0, at);
          // the room a name has: as far as the next mark on its row, or the table's edge. A name too long for it
          // gives way to its short one, so no two ever run together
          const next = l.shelves.find((o) => o !== sh && o.y === sh.y && o.x0 > sh.x0);
          const room = ((next ? next.x0 : sh.max) - sh.x0 - 0.48) * pxPer - 8;
          const kind = categoryOf(sh.id);
          const count = String(cat?.count ?? 0);
          const fits = (s: string) =>
            textWidth(s, 13, 500) + 6.4 + textWidth(count, small ? 10 : 11, 400) <= room;
          put(at.x + 0.48, at.y - 0.13, {
            text: fits(kind.name) ? kind.name : fits(kind.short) ? kind.short : "",
            sub: count,
            side: "start",
            tone: categoryOf(sh.id).css,
            on: sh.id === on,
          });
        });
      else for (const c of l.columns) put(c.x, c.head, { text: c.label, sub: String(c.count) });
      // how many of each basic land its pile stands for
      extras.forEach((e, k) => {
        if (k === 0 || !e.card) return;
        // under its pile, on the line of the shelf's own name (beside it in the curve, where the next card lies under it)
        if (l.mode === "categories")
          put(e.cur.x - 0.3 * e.cur.s, e.cur.y - (CARD_H / 2) * e.cur.s - 0.2, {
            text: `× ${e.card.qty}`,
            side: "start",
          });
        else
          put(e.cur.x + 0.68 * e.cur.s, e.cur.y - 0.5 * e.cur.s, { text: `× ${e.card.qty}`, side: "start" });
      });
      // the card under the pointer says what it is (a finger has no pointer: no label)
      if (!ctx.touch()) {
        const e = overExtra >= 0 ? extras[overExtra] : null;
        if (e?.card) out.push(tipFor(e.card, e.cur.x, e.cur.y, e.cur.s));
        else if (overCard >= 0 && cards[overCard]) {
          const h = sheet.hover[overCard];
          const c = now[overCard];
          out.push(
            tipFor(cards[overCard], c.x, c.y + (l.mode === "curve" ? 0 : h * 0.12), c.s * (1 + h * 0.1)),
          );
        }
      }
      return out;
    },
  };
}
