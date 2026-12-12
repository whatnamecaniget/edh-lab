<script lang="ts">
import { onMount, tick } from "svelte";
import { pushState } from "$app/navigation";
import { base } from "$app/paths";
import ManaCost from "$lib/components/ManaCost.svelte";
import { CATEGORY_ICONS, ICON_H, ICON_W, iconPaths } from "$lib/world/categoryicons";
import type { CategoryId } from "$lib/world/deckdata";
import type { GuideSegment } from "$lib/world/deckguide";
import type { Hud, World } from "$lib/world/world";

const TABS = [
  { name: "Collection", sub: "Every card you own" },
  { name: "Commanders", sub: "Who your cards want to follow" },
  { name: "Decks", sub: "Your decks, built and saved" },
  { name: "Pod", sub: "Your table and its matchups" },
  { name: "Lab", sub: "Simulate, test, improve" },
];
const ORB_COLORS = ["#fff3d1", "#4c8cff", "#8c4dd9", "#ff4a26", "#45e05c"];
const ANGLES = [90, 18, -54, -126, 162].map((d) => (d * Math.PI) / 180);
const COLOR_NAMES: Record<string, string> = {
  w: "White",
  u: "Blue",
  b: "Black",
  r: "Red",
  g: "Green",
  c: "Colourless",
};
const TOTAL = 560;

let canvas: HTMLCanvasElement;
let world: World | null = null;
let hud = $state<Hud>({
  phase: "loading",
  station: -1,
  callouts: [],
  panel: null,
  passing: false,
  progress: 0,
  anchors: [],
});
let muted = $state(false);
let shown = $state(TOTAL);
type Mode = "vortex" | "wall" | "curve";
type Sort = "rank" | "price" | "mv" | "name";
let f = $state({
  q: "",
  colors: [] as string[],
  types: [] as string[],
  mv: [] as number[],
  maxPrice: null as number | null,
  sort: "rank" as Sort,
  mode: "vortex" as Mode,
});
const TYPES = ["Creature", "Instant", "Sorcery", "Artifact", "Enchantment", "Planeswalker", "Land"];
const MVS = ["0", "1", "2", "3", "4", "5", "6", "7+"];
const PRICES: [string, number | null][] = [
  ["Any", null],
  ["Up to 1 EUR", 1],
  ["Up to 5 EUR", 5],
  ["Up to 20 EUR", 20],
];
const SORTS: [Sort, string][] = [
  ["rank", "Most played"],
  ["price", "Price, high first"],
  ["mv", "Mana value"],
  ["name", "Name"],
];
const MODES: [Mode, string][] = [
  ["vortex", "Vortex"],
  ["wall", "Wall"],
  ["curve", "Curve"],
];
function toggle<T>(arr: T[], v: T): T[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}
function apply() {
  if (world) shown = world.filter($state.snapshot(f));
}
const picked = $derived(f.colors.length + f.types.length + f.mv.length + (f.maxPrice != null ? 1 : 0));
const active = $derived(f.q !== "" || picked > 0);
function clearAll() {
  f.q = "";
  f.colors = [];
  f.types = [];
  f.mv = [];
  f.maxPrice = null;
  apply();
}
let error = $state("");
let vw = $state(1440);
/** Touch screens: no hover, no keyboard, so the copy and the gestures change. */
let coarse = $state(false);
/** The pointer is over the scene, not over the panel or a bar: a card's hover label is shown only then. */
let overScene = $state(false);
let filtersOpen = $state(false);
let aboutOpen = $state(false);
let aboutBtn = $state<HTMLButtonElement | null>(null);
let moreBtn = $state<HTMLButtonElement | null>(null);
/** The section whose name the compass shows while one of its gems is under the pointer or has the focus. */
let compassHover = $state(-1);
let labelW = $state<number[]>([0, 0, 0, 0, 0]);
let stats = $state<World["stats"] | null>(null);
const touchCopy = (s: string) => (coarse ? s.replace("Use the arrow keys or click", "Swipe or tap") : s);
/** Left edge of a label, kept on the screen. */
function labelLeft(c: Hud["callouts"][number]): number {
  const w = labelW[c.i] || 120;
  if (c.below) return Math.max(w / 2 + 8, Math.min(vw - w / 2 - 8, c.lx));
  const x = c.lx + c.side * (c.tail + 6);
  return c.side > 0 ? Math.min(x, vw - w - 8) : Math.max(x, w + 8);
}

type PanelData = NonNullable<Hud["panel"]>;
/** Stands in until the first real panel, so the sheet, its type and its symbols are painted before they are needed. */
const WARM_PANEL: PanelData = {
  kind: "card",
  title: "Card",
  mc: "{2}{W}",
  ci: "w",
  rows: [
    ["Type", "Land"],
    ["Price", "0.00 EUR"],
    ["EDHREC rank", "#1"],
    ["Finish", "Foil"],
  ],
  text: "Rules text",
  actions: ["Add to deck", "Close"],
};
let lastPanel = $state<PanelData>(WARM_PANEL);
let hadPanel = false;
$effect(() => {
  const p = hud.panel;
  if (p) lastPanel = p;
  // a panel that opens takes the place of the filter sheet
  if (p && !hadPanel) filtersOpen = false;
  hadPanel = !!p;
});
/** What the panel shows: the open one, or the last one while it fades. */
const shownPanel = $derived(hud.panel ?? lastPanel);
/** The tabs of an open deck this page has a view for; a deck may list more, and they appear once their view exists. */
const DECK_VIEWS = ["cards", "breakdown", "guide", "stats"];
/** The tab of the open deck: kept while that deck stays open (a card of it held up included), Cards for the next one. */
let deckTab = $state("cards");
let deckFor = "";
const panelKind = $derived(hud.panel?.kind ?? "");
const deckId = $derived(hud.panel?.deck?.id ?? "");
/** How far each tab of the open deck was scrolled, so it is found again after a card was held up from it. */
const scrollMem = new Map<string, number>();
let guideAt = $state("plan");
let panelEl = $state<HTMLElement | null>(null);
$effect(() => {
  if (panelKind === "deckopen" && deckId) {
    if (deckId === deckFor) return;
    deckFor = deckId;
    deckTab = "cards";
    guideAt = "plan";
    scrollMem.clear();
  } else if (panelKind !== "card") deckFor = "";
});
// an upright screen: the table is told how much of it the sheet covers, so all of it can still be scrolled into sight
$effect(() => {
  if (panelKind !== "deckopen") return;
  const reading = deckTab !== "cards";
  requestAnimationFrame(() =>
    world?.command("sheet", reading && panelEl ? String(panelEl.offsetHeight + 22) : "0"),
  );
});
function pickTab(id: string) {
  if (id === deckTab) return;
  deckTab = id;
  // what the tab left behind picked out on the table is let go; the table's layout and the fan brought forward stay
  world?.command("highlight", "");
  world?.command("pick", "");
}
function stepTab(d: number, to = -1): string {
  const n = DECK_VIEWS.length;
  const at = Math.max(0, DECK_VIEWS.indexOf(deckTab));
  const id = DECK_VIEWS[to >= 0 ? to : (at + d + n) % n];
  pickTab(id);
  return id;
}
/** The tabs as one stop: the arrows, Home and End move among them (and never reach the scene, where arrows turn the fans). */
function tabKey(e: KeyboardEvent) {
  // a shortcut of the browser's (Alt+Left is Back) is not ours
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const n = DECK_VIEWS.length;
  const id =
    e.key === "ArrowRight"
      ? stepTab(1)
      : e.key === "ArrowLeft"
        ? stepTab(-1)
        : e.key === "Home"
          ? stepTab(0, 0)
          : e.key === "End"
            ? stepTab(0, n - 1)
            : "";
  if (!id) return;
  e.preventDefault();
  e.stopPropagation();
  tick().then(() => document.getElementById(`deck-tab-${id}`)?.focus({ preventScroll: true }));
}
/** What the pointer or the focus is on in the panel is picked out on the table (a finger picks with a tap instead). */
const light = (key: string) => {
  if (!coarse) world?.command("highlight", key);
};
const pick = (key: string) => world?.command("pick", key);
const lit = (key: string) => ({
  onpointerenter: () => light(key),
  onpointerleave: () => light(""),
  onfocus: () => light(key),
  onblur: () => light(""),
});
/** A tab's scrolling part: it comes back where it was left. */
function remember(node: HTMLElement, key: string) {
  node.scrollTop = scrollMem.get(key) ?? 0;
  const on = () => scrollMem.set(key, node.scrollTop);
  node.addEventListener("scroll", on, { passive: true });
  return { destroy: () => node.removeEventListener("scroll", on) };
}
/**
 * The fades at the ends of a scrolling part, so it is plain that there is more: the one at the head grows as the part is
 * scrolled, the one at the foot shrinks to nothing at the end, so the last row is never left half faded. Only the two
 * depths (px) are set, and only when they change: no layout is touched.
 */
function fades(node: HTMLElement, axis: "x" | "y" = "y") {
  const full = axis === "y" ? 17 : 24;
  let head = -1;
  let tail = -1;
  const set = () => {
    const at = axis === "y" ? node.scrollTop : node.scrollLeft;
    const room =
      (axis === "y" ? node.scrollHeight - node.clientHeight : node.scrollWidth - node.clientWidth) - at;
    const a = Math.round(Math.min(at, full * 0.8));
    const z = Math.round(Math.min(Math.max(room, 0), full));
    if (a === head && z === tail) return;
    head = a;
    tail = z;
    node.style.setProperty("--fa", `${a}px`);
    node.style.setProperty("--fz", `${z}px`);
  };
  set();
  node.addEventListener("scroll", set, { passive: true });
  const watch = new ResizeObserver(set);
  watch.observe(node);
  return {
    destroy: () => {
      node.removeEventListener("scroll", set);
      watch.disconnect();
    },
  };
}
/** The guide's index marks the section that is being read. */
function guideScroll(e: Event) {
  const body = e.currentTarget as HTMLElement;
  let at = "";
  for (const s of body.querySelectorAll<HTMLElement>("section")) {
    if (s.offsetTop - body.scrollTop > 40 && at) break;
    at = s.dataset.id ?? "";
  }
  // at the very end the last section is the one in sight, however short it is
  if (body.scrollTop + body.clientHeight >= body.scrollHeight - 2)
    at = body.querySelector<HTMLElement>("section:last-of-type")?.dataset.id ?? at;
  if (at && at !== guideAt) guideAt = at;
}
function guideJump(e: MouseEvent, id: string) {
  const body = (e.currentTarget as HTMLElement).closest(".d-view")?.querySelector<HTMLElement>(".g-body");
  const to = body?.querySelector<HTMLElement>(`section[data-id="${id}"]`);
  if (!body || !to) return;
  guideAt = id;
  body.scrollTo({
    top: to.offsetTop,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
}
/**
 * A finger is wider than a name in the guide's text (about 25 px tall): a tap that lands on no button, within 10 px of one,
 * counts for the nearest. A tap on a name itself is never taken from it, which a bigger invisible box would do between two
 * names on lines under each other.
 */
function nearChip(e: MouseEvent) {
  if (!coarse || (e.target as HTMLElement).closest("button")) return;
  let best: HTMLElement | null = null;
  let least = 10.5;
  for (const c of (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(".g-chip")) {
    const r = c.getBoundingClientRect();
    const d = Math.hypot(
      Math.max(r.left - e.clientX, 0, e.clientX - r.right),
      Math.max(r.top - e.clientY, 0, e.clientY - r.bottom),
    );
    if (d < least) {
      least = d;
      best = c;
    }
  }
  best?.click();
}
/** The punctuation a run of the guide's text begins with. */
const punct = (s: GuideSegment | undefined) => (s && !s.card ? (/^[.,;:!?)]+/.exec(s.text)?.[0] ?? "") : "");
const share = (v: number) => `${Math.round(v * 100)}%`;
const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
/** What the Lab measures, for a deck it has not played yet. */
const LAB_MEASURES = [
  "Median kill turn",
  "Games won by turn 8",
  "Win rate in pods of four",
  "Mulligan rate",
  "Win rate when going first",
];
const DECK_LAYOUTS: ["categories" | "curve", string][] = [
  ["categories", "Categories"],
  ["curve", "Curve"],
];
const phase = $derived(hud.phase);
const station = $derived(hud.station);
let whereEl = $state<HTMLElement | null>(null);
/** Whether the last input was a key: only then is the focus moved for the visitor. */
let byKey = false;
// going anywhere shuts the sheets; with the keyboard, the focus lands on the section's name, or back on its label
let cameFrom = -1;
$effect(() => {
  const ph = phase;
  const st = station;
  if (ph !== "station" && ph !== "hall") return;
  filtersOpen = false;
  aboutOpen = false;
  const from = cameFrom;
  cameFrom = st;
  if (!byKey) return;
  requestAnimationFrame(() => {
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected) return;
    if (ph === "station") whereEl?.focus({ preventScroll: true });
    else if (from >= 0)
      document.querySelectorAll<HTMLElement>(".world .label")[from]?.focus({ preventScroll: true });
  });
});
// a deck opened or shut with the keyboard: the focus follows, to its tab or back to the button that opens it
let panelWas = "";
$effect(() => {
  const kind = hud.panel?.kind ?? "";
  const was = panelWas;
  panelWas = kind;
  if (!byKey || kind === was) return;
  const to =
    kind === "deckopen"
      ? '.d-tabs [aria-selected="true"]'
      : was === "deckopen" && kind === "deck"
        ? ".panel .btn.primary"
        : "";
  if (!to) return;
  requestAnimationFrame(() => {
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected && !a.closest("[inert]")) return;
    document.querySelector<HTMLElement>(`.world ${to}`)?.focus({ preventScroll: true });
  });
});
const grab = (node: HTMLElement) => node.focus({ preventScroll: true });
/** Tab runs through the popover's links, then hands the focus back to its button. */
function aboutKey(e: KeyboardEvent) {
  if (e.key !== "Tab") return;
  const box = e.currentTarget as HTMLElement;
  const stops = [...box.querySelectorAll<HTMLElement>("a")];
  const at = document.activeElement;
  if (e.shiftKey ? at === box || at === stops[0] : at === stops[stops.length - 1]) {
    e.preventDefault();
    aboutOpen = false;
    aboutBtn?.focus();
  }
}
/** Symbols of a colour identity; an empty identity is colourless, a missing one shows nothing. */
const pips = (ci: string | undefined) => (ci == null ? [] : ci === "" ? ["c"] : ci.toLowerCase().split(""));
const pct = (v: string) => Math.max(0, Math.min(100, Number.parseFloat(v) || 0));

/** The browser's own Back leaves a section, the same as Esc. */
let pushed = false;
$effect(() => {
  if (phase === "station" && !pushed) {
    pushed = true;
    try {
      pushState("", { inStation: true } as App.PageState);
    } catch {
      pushed = false;
    }
  } else if (phase === "hall" && pushed) {
    pushed = false;
    history.back();
  }
});

onMount(() => {
  let alive = true;
  import("$lib/world/world").then(async ({ World }) => {
    if (!alive) return;
    try {
      const p = new URLSearchParams(location.search);
      // phones and tablets get the lighter gyroscope; `?gyro=full|lite` and `?q=0..2` force a choice for testing;
      // `?vortex=storm` shows the Collection vortex as a spiral storm, to compare with the usual one
      const lite = p.has("gyro") ? p.get("gyro") === "lite" : window.matchMedia("(pointer: coarse)").matches;
      world = new World(canvas, base, (h) => (hud = h), {
        quality: p.has("q") ? Number(p.get("q")) : undefined,
        lite,
        storm: p.get("vortex") === "storm",
      });
      if (window.matchMedia("(pointer: coarse)").matches) world.setPointer(0, 0, true);
      await world.init();
      if (!alive) return;
      if (p.has("fps")) statsTimer = setInterval(() => (stats = world?.stats ?? null), 500);
      if (p.has("auto")) await world.enter();
      const st = p.get("station");
      if (st) {
        await new Promise((r) => setTimeout(r, 300));
        await world.go(Number(st) - 1);
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  });
  const size = () => {
    vw = window.innerWidth;
  };
  size();
  window.addEventListener("resize", size);
  coarse = window.matchMedia("(pointer: coarse)").matches;
  (window as unknown as { __hud: () => Hud; __world: () => World | null }).__hud = () => hud;
  (window as unknown as { __world: () => World | null }).__world = () => world;
  const onKey = (e: KeyboardEvent) => {
    byKey = true;
    const tag = (e.target as HTMLElement)?.tagName;
    if (e.key === "Escape" && (aboutOpen || filtersOpen)) {
      // the open sheet closes first; the focus goes back to the button that opened it
      if (aboutOpen) aboutBtn?.focus();
      else moreBtn?.focus();
      aboutOpen = false;
      filtersOpen = false;
      e.preventDefault();
      return;
    }
    if (tag === "INPUT") {
      if (e.key === "Escape") (e.target as HTMLInputElement).blur();
      return;
    }
    if (tag === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) return;
    // a focused control keeps its own Enter and Space
    if ((tag === "BUTTON" || tag === "A") && (e.key === "Enter" || e.key === " ")) return;
    if (e.key === "m" || e.key === "M") return void toggleSound();
    // an open deck's tabs: the brackets (the digits belong to the sections)
    if ((e.key === "[" || e.key === "]") && hud.panel?.kind === "deckopen") {
      const id = stepTab(e.key === "]" ? 1 : -1);
      // the focus goes along if it was on a tab
      if (document.activeElement?.closest(".d-tabs"))
        tick().then(() => document.getElementById(`deck-tab-${id}`)?.focus({ preventScroll: true }));
      e.preventDefault();
      return;
    }
    if (world?.key(e)) e.preventDefault();
  };
  const onPop = () => {
    if (!pushed) return;
    // a card held up: Back puts it down, as Esc does, and the section keeps its place in the history
    if (hud.panel?.kind === "card") {
      world?.panelAction("Close");
      setTimeout(() => pushState("", { inStation: true } as App.PageState), 0);
      return;
    }
    // mid-flight home() does nothing: keep the section's history entry so the next Back still works
    if (world?.flying) {
      setTimeout(() => pushState("", { inStation: true } as App.PageState), 0);
      return;
    }
    // an open deck: Back shuts it first, and the section keeps its place in the history
    if (hud.panel?.kind === "deckopen") {
      world?.panelAction("Close");
      setTimeout(() => pushState("", { inStation: true } as App.PageState), 0);
      return;
    }
    pushed = false;
    world?.home();
  };
  // a press anywhere else shuts the About popover
  const onDown = (e: PointerEvent) => {
    byKey = false;
    const t = e.target as Node;
    if (aboutOpen && !aboutBtn?.contains(t) && !document.getElementById("world-about")?.contains(t))
      aboutOpen = false;
  };
  window.addEventListener("pointerdown", onDown, true);
  window.addEventListener("keydown", onKey);
  window.addEventListener("popstate", onPop);
  document.body.classList.add("world-mode");
  return () => {
    document.body.classList.remove("world-mode");
    alive = false;
    clearInterval(statsTimer);
    window.removeEventListener("resize", size);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("popstate", onPop);
    window.removeEventListener("pointerdown", onDown, true);
    world?.dispose();
  };
});

let statsTimer: ReturnType<typeof setInterval> | undefined;
const ndc = (e: PointerEvent): [number, number] => {
  const r = canvas.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1];
};
/** One finger: a tap acts, a vertical drag scrolls or spins, a sideways swipe steps. */
let drag: { id: number; x0: number; y0: number; y: number; axis: "" | "x" | "y" } | null = null;
let lastTouch = 0;
/** A press on the scene while a sheet is open only closes the sheet. */
let swallow = false;
function move(e: PointerEvent) {
  if (e.pointerType !== "touch") return void world?.setPointer(...ndc(e));
  if (!drag || drag.id !== e.pointerId) return;
  const dx = Math.abs(e.clientX - drag.x0);
  const dy = Math.abs(e.clientY - drag.y0);
  if (!drag.axis && Math.hypot(dx, dy) > 10) drag.axis = dx > dy ? "x" : "y";
  if (drag.axis === "y") world?.wheel((drag.y - e.clientY) * 2.8);
  drag.y = e.clientY;
}
function down(e: PointerEvent) {
  if (!drag) {
    swallow = aboutOpen || filtersOpen;
    aboutOpen = false;
    filtersOpen = false;
  }
  if (e.pointerType !== "touch") return;
  if (drag) {
    // a second finger: no tap, and the first finger keeps the drag
    drag.axis ||= "y";
    return;
  }
  drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, y: e.clientY, axis: "" };
  world?.setPointer(...ndc(e), true);
}
function up(e: PointerEvent) {
  if (e.pointerType !== "touch" || !drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x0;
  const dy = e.clientY - drag.y0;
  lastTouch = performance.now();
  if (!drag.axis) {
    if (!swallow) world?.tap(...ndc(e));
  } else if (drag.axis === "x" && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5)
    world?.step(dx < 0 ? 1 : -1);
  drag = null;
}
/** The browser also sends a click after a touch; the tap has already handled it. */
function click() {
  if (swallow) {
    swallow = false;
    return;
  }
  if (performance.now() - lastTouch > 700) world?.click();
}
function toggleSound() {
  muted = !muted;
  world?.setMuted(muted);
}
function enterWith(sound: boolean) {
  if (!sound && !muted) toggleSound();
  world?.enter();
}
</script>

<svelte:head><title>EDH Playground (3D draft)</title></svelte:head>

<div class="world" class:station={hud.phase === "station"} class:passing={hud.passing} class:coarse class:decked={hud.phase === "station" && hud.station === 2 && (hud.panel?.kind === "deckopen" || hud.panel?.kind === "card")}>
	<canvas bind:this={canvas} aria-label="The hall, drawn in 3D" onpointerenter={() => (overScene = true)} onpointerleave={() => (overScene = false)} onpointermove={move} onpointerdown={down} onpointerup={up} onpointercancel={() => (drag = null)} onclick={click} onwheel={(e) => world?.wheel(e.deltaY)}></canvas>

	<!-- one gold line carries the loading and stays as the rule over the way in -->
	{#if hud.phase === "loading" || hud.phase === "gate" || hud.phase === "intro"}
		<div class="threshold" class:ready={hud.phase !== "loading"} class:gone={hud.phase === "intro"} inert={hud.phase === "intro"}>
			<div class="t-line" role="progressbar" aria-label="Loading" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(hud.progress * 100)}>
				<span style="transform:scaleX({hud.phase === 'loading' ? hud.progress : 1})"></span>
			</div>
			{#if hud.phase === "loading"}
				{#if !error}<p class="t-status">Loading the hall <span class="num">{Math.round(hud.progress * 100)}%</span></p>{/if}
			{:else}
				<p class="t-title">EDH Playground</p>
				<p class="t-sub">Your Commander collection, as a place.</p>
				<div class="t-actions">
					<button class="btn primary" onclick={() => enterWith(true)}>{#if !coarse}<kbd>Space</kbd>{/if}Enter</button>
					<button class="btn quiet" onclick={() => enterWith(false)}>Enter without sound</button>
				</div>
			{/if}
		</div>
	{/if}

	{#if hud.phase !== "loading"}
		<div class="hall-ui" class:pre={hud.phase !== "hall" && hud.phase !== "station"} inert={hud.phase !== "hall" && hud.phase !== "station"}>
		<header class="top">
			<div class="top-left">
				{#if hud.phase === "station"}
					<!-- with a deck open (or a card of it held up), the first press puts the card down or shuts the deck, as Esc does -->
					<button class="back" onclick={() => (hud.station === 2 && (hud.panel?.kind === "deckopen" || hud.panel?.kind === "card") ? world?.panelAction("Close") : world?.home())} aria-keyshortcuts="Escape">
						<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path d="M10.5 4.5 6 9l4.5 4.5" /></svg>
						<span>Hall</span>
						{#if !coarse}<kbd>Esc</kbd>{/if}
					</button>
					<h1 class="where" tabindex="-1" bind:this={whereEl}>
						<span class="where-gem" style="--g:{ORB_COLORS[hud.station]}"></span>
						<span class="where-name">{TABS[hud.station].name}</span>
						<span class="where-sub">{TABS[hud.station].sub}</span>
					</h1>
				{:else}
					<h1 class="sr">EDH Playground</h1>
				{/if}
			</div>
			<div class="top-right">
				<button class="icon" bind:this={aboutBtn} aria-label="About and credits" title="About and credits" aria-expanded={aboutOpen} aria-controls="world-about" onclick={() => { aboutOpen = !aboutOpen; filtersOpen = false; }}>
					<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><circle cx="9" cy="9" r="6.75" /><path d="M9 8.25v4.25" /><circle class="fill" cx="9" cy="5.7" r="0.55" /></svg>
				</button>
				<button class="icon" onclick={toggleSound} aria-label="Sound" title={muted ? "Sound is off" : "Sound is on"} aria-pressed={!muted} aria-keyshortcuts="M">
					<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
						<path d="M2.75 6.75h2.5L8.75 4v10l-3.5-2.75h-2.5z" />
						{#if muted}<path d="m12 7 3.5 4m0-4L12 11" />{:else}<path d="M11.5 6.75a3.2 3.2 0 0 1 0 4.5M13.6 4.6a6.2 6.2 0 0 1 0 8.8" />{/if}
					</svg>
				</button>
			</div>
		</header>

		<!-- the floor circle in small: five gems on a ring, a needle to where you stand -->
		<nav class="compass" class:off={hud.phase !== "station"} inert={hud.phase !== "station"} aria-label="Sections">
			<svg viewBox="-60 -60 120 120" aria-hidden="true">
				<circle r="58" class="c-back" /><circle r="52" class="c-ticks" />
				<circle r="42" class="c-ring" />
				<polygon points={[0, 2, 4, 1, 3].map((i) => Math.cos(ANGLES[i]) * 42 + "," + -Math.sin(ANGLES[i]) * 42).join(" ")} class="c-star" />
				{#if hud.station >= 0}<line x1="0" y1="0" x2={Math.cos(ANGLES[hud.station]) * 33} y2={-Math.sin(ANGLES[hud.station]) * 33} class="c-needle" />{/if}
			</svg>
			{#each ANGLES as a, i}
				<button
					class="c-node"
					class:on={hud.station === i}
					style="--x:{Math.cos(a).toFixed(4)}; --y:{(-Math.sin(a)).toFixed(4)}; --g:{ORB_COLORS[i]}"
					aria-label={TABS[i].name}
					aria-current={hud.station === i ? "page" : undefined}
					aria-keyshortcuts={String(i + 1)}
					onclick={() => world?.go(i)}
					onpointerenter={() => (compassHover = i)}
					onpointerleave={() => (compassHover = -1)}
					onfocus={() => (compassHover = i)}
					onblur={() => (compassHover = -1)}
				><span></span></button>
			{/each}
			<button class="c-core" aria-label="Hall" onclick={() => world?.home()} onpointerenter={() => (compassHover = 5)} onpointerleave={() => (compassHover = -1)} onfocus={() => (compassHover = 5)} onblur={() => (compassHover = -1)}><span></span></button>
			<span class="c-cap" class:go={compassHover >= 0 && compassHover !== hud.station} aria-hidden="true">{compassHover === 5 ? "Hall" : (TABS[compassHover >= 0 ? compassHover : hud.station]?.name ?? "Hall")}</span>
		</nav>

		</div>
	{/if}

	<!-- built while the gate is still up, unseen, so nothing has to be laid out at the moment the hall appears -->
	{#if hud.phase === "hall" || hud.phase === "gate" || hud.phase === "intro"}
		<div class="hall-ui" class:pre={hud.phase !== "hall"} inert={hud.phase !== "hall"}>
			<svg class="callouts" aria-hidden="true">
				{#each hud.callouts as c (c.i)}
					{#if !c.below}
						<polyline points="{c.x + c.side * 18},{c.y} {c.lx},{c.ly} {c.lx + c.side * c.tail},{c.ly}" class:hover={c.hover} />
						<circle cx={c.x + c.side * 18} cy={c.y} r="2.6" class="dot" class:hover={c.hover} />
					{/if}
				{/each}
			</svg>
			{#each hud.callouts as c (c.i)}
				<button
					class="label"
					class:left={c.side < 0 && !c.below}
					class:below={c.below}
					class:hover={c.hover}
					bind:clientWidth={labelW[c.i]}
					style="left:{labelLeft(c)}px; top:{c.ly}px"
					aria-keyshortcuts={String(c.i + 1)}
					onclick={() => world?.go(c.i)}
					onpointerenter={() => world?.hoverOrb(c.i)}
					onpointerleave={() => world?.hoverOrb(-1)}
					onfocus={() => world?.hoverOrb(c.i)}
					onblur={() => world?.hoverOrb(-1)}
				>
					<span class="head"><span class="idx" aria-hidden="true">0{c.i + 1}</span><span class="name">{TABS[c.i].name}</span></span>
					<span class="sub">{TABS[c.i].sub}</span>
				</button>
			{/each}
			<p class="hint">{#if coarse}Tap a gem{:else}Pick a gem, or press <kbd>1</kbd> to <kbd>5</kbd>{/if}</p>
		</div>
	{/if}

	{#if hud.phase === "station" && hud.station === 0}
		<section class="filters" class:covered={!!hud.panel} aria-label="Find cards">
			<div class="bar">
				<label class="search">
					<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><circle cx="7.75" cy="7.75" r="4.5" /><path d="m11.2 11.2 3.8 3.8" /></svg>
					<input bind:value={f.q} oninput={apply} placeholder="Search name or type" aria-label="Search your collection" enterkeyhint="search" autocomplete="off" spellcheck="false" />
					<span class="count" role="status">{shown === TOTAL ? TOTAL + " cards" : shown + " of " + TOTAL}</span>
				</label>
				<div class="seg" role="group" aria-label="Layout">
					{#each MODES as [m, label]}
						<button class:on={f.mode === m} aria-pressed={f.mode === m} onclick={() => { f.mode = m; apply(); }}>{label}</button>
					{/each}
				</div>
				<select class="sort-bar" bind:value={f.sort} onchange={apply} aria-label="Sort">
					{#each SORTS as [v, l]}<option value={v}>{l}</option>{/each}
				</select>
				<button class="more" class:on={picked > 0} bind:this={moreBtn} aria-expanded={filtersOpen} aria-controls="world-facets" onclick={() => { filtersOpen = !filtersOpen; aboutOpen = false; }}>
					<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path d="M2.5 5.5h4m4 0h5m-13 7h7m4 0h2" /><circle cx="8.5" cy="5.5" r="1.9" /><circle cx="11.5" cy="12.5" r="1.9" /></svg>
					<span>Filters</span>{#if picked}<span class="badge">{picked}</span>{/if}
				</button>
			</div>
			<!-- kept painted while shut (see .hall-ui.pre), so opening it costs no first paint -->
			<div id="world-facets" class="facets sheet" class:open={filtersOpen} inert={!filtersOpen}>
				<div class="facet">
					<span class="facet-name" id="fa-colour">Colour identity</span>
					<div class="opts" role="group" aria-labelledby="fa-colour">
						{#each ["w", "u", "b", "r", "g"] as k}
							<button class="pick" class:on={f.colors.includes(k)} aria-pressed={f.colors.includes(k)} aria-label={COLOR_NAMES[k]} title={COLOR_NAMES[k]} onclick={() => { f.colors = toggle(f.colors, k); apply(); }}><span class="gem gem-{k}"><i class="ms ms-{k}" aria-hidden="true"></i></span></button>
						{/each}
					</div>
				</div>
				<div class="facet">
					<span class="facet-name" id="fa-type">Type</span>
					<div class="opts" role="group" aria-labelledby="fa-type">
						{#each TYPES as t}
							<button class="chip" class:on={f.types.includes(t)} aria-pressed={f.types.includes(t)} onclick={() => { f.types = toggle(f.types, t); apply(); }}>{t}</button>
						{/each}
					</div>
				</div>
				<div class="facet">
					<span class="facet-name" id="fa-mv">Mana value</span>
					<div class="opts" role="group" aria-labelledby="fa-mv">
						{#each MVS as m, i}
							<button class="chip num" class:on={f.mv.includes(i)} aria-pressed={f.mv.includes(i)} onclick={() => { f.mv = toggle(f.mv, i); apply(); }}>{m}</button>
						{/each}
					</div>
				</div>
				<div class="facet">
					<span class="facet-name" id="fa-price">Price</span>
					<div class="opts" role="group" aria-labelledby="fa-price">
						{#each PRICES as [l, v]}
							<button class="chip" class:on={f.maxPrice === v} aria-pressed={f.maxPrice === v} onclick={() => { f.maxPrice = v; apply(); }}>{l}</button>
						{/each}
					</div>
				</div>
				<div class="facet sort-sheet">
					<label class="facet-name" for="fa-sort">Sort</label>
					<div class="opts">
						<select id="fa-sort" bind:value={f.sort} onchange={apply}>
							{#each SORTS as [v, l]}<option value={v}>{l}</option>{/each}
						</select>
					</div>
				</div>
				<div class="facets-foot">
					<button class="btn quiet" disabled={!active} onclick={clearAll}>Clear all</button>
					<button class="btn" onclick={() => { filtersOpen = false; moreBtn?.focus(); }}>Show {shown} {shown === 1 ? "card" : "cards"}</button>
				</div>
			</div>
		</section>
		{#if shown === 0}
			<div class="empty sheet" role="status">
				<p>No cards match.</p>
				<button class="btn" onclick={clearAll}>Clear search and filters</button>
			</div>
		{:else if f.mode === "wall" && !hud.panel}
			<p class="hint">{coarse ? "Drag to move through the wall" : "Scroll to move through the wall"}</p>
		{/if}
	{/if}
	{#if hud.phase === "station"}
		{#each hud.anchors as a}
			{#if a.tip}
				<!-- the card under the pointer: its name, type and cost (the same is in the panel once it is held up) -->
				{#if overScene}<div class="tip" class:below={a.y < 140} style="--x:{a.x}px; left:{a.x}px; top:{a.y + (a.y < 140 ? (a.drop ?? 0) : 0)}px" aria-hidden="true"><b>{a.text}</b><span>{a.sub}{#if a.cost}<em>{a.cost}</em>{/if}</span></div>{/if}
			{:else}
				<div class="anchor" class:start={a.side === "start"} class:on={a.on} style="left:{a.x}px; top:{a.y}px{a.tone ? `; --tone:${a.tone}` : ''}"><span>{a.text}</span>{#if a.sub}<small>{a.sub}</small>{/if}</div>
			{/if}
		{/each}
	{/if}

	<!-- a category's icon, in its tint; the category's name always stands beside it, so the picture is left unread -->
	{#snippet mark(id: CategoryId, css: string)}{@const d = iconPaths(CATEGORY_ICONS[id])}<svg class="c-icon" viewBox="0 0 {ICON_W} {ICON_H}" style="color:{css}" aria-hidden="true"><path d={d.stroke} />{#if d.fill}<path class="solid" d={d.fill} />{/if}</svg>{/snippet}

	<!-- a full stop or comma after a card's name stays on the name's line -->
	{#snippet words(list: GuideSegment[])}{#each list as w, i}{#if w.card}<span class="g-nb"><button class="g-chip" style="--tone:{w.tone}" {...lit(`card:${w.card}`)} onclick={() => world?.command("hold", w.card)}>{w.text}</button>{punct(list[i + 1])}</span>{:else}{i > 0 && list[i - 1].card ? w.text.slice(punct(w).length) : w.text}{/if}{/each}{/snippet}

	<!-- in a section the panel is always there: shut it is painted but unseen (see .hall-ui.pre), so a first card opens without a late frame -->
	{#if hud.phase === "station"}
		{@const p = shownPanel}
		{@const closable = p.actions.includes("Close")}
		{@const ids = pips(p.ci)}
		<aside class="panel sheet k-{p.kind}" class:open={!!hud.panel} class:reading={p.kind === "deckopen" && deckTab !== "cards"} inert={!hud.panel} aria-label="Details" bind:this={panelEl}>
			<header class="p-head">
				<h2 title={p.kind === "deckopen" ? p.title : undefined}>{p.title}</h2>
				{#if closable}
					<button class="icon" aria-label="Close" title="Close" aria-keyshortcuts="Escape" onclick={() => world?.panelAction("Close")}>
						<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path d="m4.75 4.75 8.5 8.5m0-8.5-8.5 8.5" /></svg>
					</button>
				{/if}
			</header>
			{#if p.kind === "deckopen" && p.deck}
				{@const deck = p.deck}
				{@const tabs = deck.tabs.filter((t) => DECK_VIEWS.includes(t.id))}
				{@const tab = tabs.some((t) => t.id === deckTab) ? deckTab : (tabs[0]?.id ?? "cards")}
				<p class="d-sum">{deck.summary}</p>
				<div class="d-tabs" role="tablist" tabindex="-1" aria-label="Deck" onkeydown={tabKey}>
					{#each tabs as t}
						<button role="tab" id="deck-tab-{t.id}" aria-selected={tab === t.id} aria-controls="deck-view" tabindex={tab === t.id ? 0 : -1} class:on={tab === t.id} onclick={() => pickTab(t.id)}>{t.label}</button>
					{/each}
				</div>
				<div class="d-view v-{tab}" id="deck-view" role="tabpanel" aria-labelledby="deck-tab-{tab}">
					{#if tab === "cards"}
						<div class="d-scroll" use:remember={"cards"} use:fades>
						<div class="seg" role="group" aria-label="Layout">
							{#each DECK_LAYOUTS as [m, label]}
								<button class:on={deck.layout === m} aria-pressed={deck.layout === m} onclick={() => world?.command("layout", m)}>{label}</button>
							{/each}
						</div>
						<ul class="d-cats">
							{#each deck.categories as c}
								<li>
									<button class:on={deck.active === c.id} aria-pressed={deck.active === c.id} style="--tone:{c.css}" disabled={c.id === "commander"} onclick={() => world?.command("category", c.id)}>
										{@render mark(c.id, c.css)}
										<span class="d-name">{c.name}</span>
										<span class="d-count">{c.count}</span>
									</button>
								</li>
							{/each}
						</ul>
						</div>
					{:else if tab === "breakdown"}
						{@const b = deck.breakdown}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<div class="d-scroll" tabindex="0" role="group" aria-label="Breakdown" use:remember={"breakdown"} use:fades>
							<section class="b-part">
								<h3>Mana curve</h3>
								<div class="b-curve" class:picked={deck.highlight?.startsWith("mv:")} role="group" aria-label="Mana curve, by mana value">
									{#each b.curve as col}
										{@const key = `mv:${col.mv}`}
										<button class="b-col" class:on={deck.highlight === key} aria-pressed={deck.highlight === key} disabled={!col.count} {...lit(key)} onclick={() => pick(key)}>
											<span class="b-plot">
												<span class="b-n">{col.count}<span class="sr"> {col.count === 1 ? "card" : "cards"} of mana value</span></span>
												<span class="b-bar" style="--h:{col.count / b.curveMax}">{#each col.parts as s}<span style="flex:{s.n}; background:{s.css}"></span>{/each}</span>
											</span>
											<span class="b-mv">{col.label}</span>
										</button>
									{/each}
								</div>
								<ul class="b-legend" aria-label="Colours of the curve">
									{#each b.legend as s}<li>{@render mark(s.id, s.css)}{s.name}</li>{/each}
								</ul>
								<button class="b-lands" class:on={deck.highlight === "cat:lands"} aria-pressed={deck.highlight === "cat:lands"} {...lit("cat:lands")} onclick={() => pick("cat:lands")}>
									<span class="b-lname">Lands <small>not on the curve</small></span>
									<span class="b-lnum">{b.lands.count}</span>
									<span class="b-lbar" aria-hidden="true"><span style="flex:{b.lands.nonbasic}"></span><span style="flex:{b.lands.basics}"></span></span>
									<span class="b-lsub">{b.lands.nonbasic} nonbasic, {b.lands.basics} basic</span>
								</button>
							</section>
							<section class="b-part">
								<h3>Card types</h3>
								<div class="b-split" role="img" aria-label={b.types.map((t) => `${t.count} ${t.name.toLowerCase()}`).join(", ")}>
									{#each b.types as t}<span style="flex:{t.count}; background:{t.css}"></span>{/each}
								</div>
								<ul class="b-types" aria-hidden="true">
									{#each b.types as t}<li><i style="background:{t.css}"></i><span>{t.name}</span><b>{t.count}</b></li>{/each}
								</ul>
							</section>
							<section class="b-part">
								<h3>Colours</h3>
								{#if b.colours.length}
									<ul class="b-colours">
										{#each b.colours as c}
											<li>
												<span class="gem gem-{c.k}" aria-hidden="true"><i class="ms ms-{c.k}"></i></span>
												<span class="b-pair" role="img" aria-label="{c.name}: {c.pips} mana symbols, {share(c.pipShare)} of the deck's; {c.sources} lands make it, {share(c.sourceShare)} of its sources">
													<span class="b-need"><span style="transform:scaleX({c.pipShare})"></span></span>
													<span class="b-have"><span style="transform:scaleX({c.sourceShare})"></span></span>
												</span>
												<span class="b-cnum" aria-hidden="true">{c.pips} symbols<br />{c.sources} lands</span>
											</li>
										{/each}
									</ul>
									<p class="b-key" aria-hidden="true"><i class="k-need"></i>Share of mana symbols<i class="k-have"></i>Share of land colour sources</p>
								{:else}
									<p class="b-none"><span class="gem gem-c" aria-hidden="true"><i class="ms ms-c"></i></span>Colourless. Every land pays for every spell.</p>
								{/if}
							</section>
							<section class="b-part">
								<h3>Roles <span>against sample targets</span></h3>
								<ul class="b-roles">
									{#each b.roles as r}
										{@const key = `cat:${r.id}`}
										<li>
											<button class="s-{r.state}" class:on={deck.highlight === key} aria-pressed={deck.highlight === key} disabled={!r.count} {...lit(key)} onclick={() => pick(key)}>
												<span class="b-rname">{@render mark(r.id, r.css)}{r.name}</span>
												<span class="b-rnum"><b>{r.count}</b> of {r.target}</span>
												<span class="b-meter" aria-hidden="true"><span class="b-want" style="left:{r.from * 100}%; right:{(1 - r.to) * 100}%"></span><span class="b-fill" style="transform:scaleX({r.fill})"></span></span>
												<span class="b-status">{r.status}</span>
											</button>
										</li>
									{/each}
								</ul>
							</section>
							<dl class="b-facts b-part">
								<div><dt>Average mana value</dt><dd>{b.averageMv.toFixed(2)}</dd></div>
								<div><dt>Price, sample</dt><dd>{Math.round(b.value)} EUR</dd></div>
							</dl>
						</div>
					{:else if tab === "guide"}
						{@const g = deck.guide}
						<nav class="g-index" aria-label="Guide sections" use:fades={"x"}>
							{#each g.sections as s}
								<button class:on={guideAt === s.id} aria-current={guideAt === s.id ? "true" : undefined} onclick={(e) => guideJump(e, s.id)}>{s.short}</button>
							{/each}
						</nav>
						<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
						<div class="d-scroll g-body" tabindex="0" role="group" aria-label="Guide" use:remember={"guide"} use:fades onscroll={guideScroll} onclick={nearChip}>
							{#each g.sections as s}
								<section data-id={s.id} aria-labelledby="g-{s.id}">
									<h3 id="g-{s.id}">{s.title}</h3>
									{#if s.kind === "text"}
										{#each s.items as it}<p>{@render words(it.parts)}</p>{/each}
									{:else if s.kind === "list"}
										<ul class="g-list">{#each s.items as it}<li>{@render words(it.parts)}</li>{/each}</ul>
									{:else if s.kind === "turns"}
										<ol class="g-turns">{#each s.items as it}<li><span class="g-when">{it.label}</span><span class="g-what">{@render words(it.parts)}</span></li>{/each}</ol>
									{:else}
										<ul class="g-cards">
											{#each s.items as it}
												<li>
													<button style="--tone:{it.tone}" {...lit(`card:${it.card}`)} onclick={() => world?.command("hold", it.card)}>
														<span class="g-cname"><i></i>{it.card}</span>
														<span class="g-cnote">{#each it.parts as w}{w.text}{/each}</span>
													</button>
												</li>
											{/each}
										</ul>
									{/if}
								</section>
							{/each}
							<p class="g-about">{g.about}</p>
						</div>
					{:else if tab === "stats"}
						{@const sim = deck.stats}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<div class="d-scroll" tabindex="0" role="group" aria-label="Stats" use:remember={"stats"} use:fades>
							{#if sim}
								{@const top = Math.max(0.05, Math.ceil(Math.max(...sim.killTurns) / 0.05 - 1e-9) * 0.05)}
								{@const mid = sim.medianKillTurn - sim.firstTurn}
								{@const n = sim.killTurns.length}
								{@const lines = Array.from({ length: Math.round(top / 0.05) }, (_, i) => (i + 1) * 0.05)}
								<p class="s-lead">Wins on turn <b>{sim.medianKillTurn}</b> in the median game. <b>{share(sim.killByTurn8)}</b> of games are won by turn 8.</p>
								<figure class="s-chart">
									<figcaption>Kill turn, share of games</figcaption>
									<div class="s-plot">
										<svg viewBox="0 0 {n * 10} 100" preserveAspectRatio="none" role="img" aria-label="Kill turns from turn {sim.firstTurn} to turn {sim.firstTurn + n - 1}. The median game ends on turn {sim.medianKillTurn}; {share(sim.killTurns[mid] ?? 0)} of games end on that turn.">
											{#each lines as l}<line class="s-grid" x1="0" x2={n * 10} y1={100 - (l / top) * 100} y2={100 - (l / top) * 100} />{/each}
											{#each sim.killTurns as v, i}<rect class="s-col" class:mid={i === mid} x={i * 10 + 1.5} width="7" y={100 - (v / top) * 100} height={(v / top) * 100}><title>Turn {sim.firstTurn + i}: {share(v)}</title></rect>{/each}
										</svg>
										{#each lines as l, i}{#if (lines.length - i) % 2 === 1}<span class="s-y" style="bottom:{(l / top) * 100}%" aria-hidden="true">{share(l)}</span>{/if}{/each}
										{#if mid >= 0 && mid < n}<span class="s-top" style="left:{((mid + 0.5) / n) * 100}%; bottom:{(sim.killTurns[mid] / top) * 100}%" aria-hidden="true">{share(sim.killTurns[mid])}</span>{/if}
									</div>
									<div class="s-x" aria-hidden="true">{#each sim.killTurns as _, i}<span class:mid={i === mid}>{sim.firstTurn + i}</span>{/each}</div>
									<p class="s-axis" aria-hidden="true">Turn</p>
								</figure>
								<dl class="s-rows">
									<div><dt>Games simulated</dt><dd>{sim.games.toLocaleString("en-GB")}</dd></div>
									<div><dt>Median kill turn</dt><dd>{sim.medianKillTurn}</dd></div>
									<div><dt>Won by turn 8</dt><dd>{share(sim.killByTurn8)}</dd></div>
									<div><dt>Win rate in pods of four</dt><dd>{share(sim.podWinRate)}<small>25% is even</small></dd></div>
									<div><dt>Win rate when going first</dt><dd>{share(sim.firstPlayerWinRate)}</dd></div>
									<div><dt>Mulligan rate</dt><dd>{share(sim.mulliganRate)}</dd></div>
								</dl>
								<p class="s-ran">Last run {longDate(sim.ran)}. Sample numbers.</p>
								<div class="s-act"><button class="btn" onclick={() => world?.panelAction("Simulate")}>Run again</button></div>
							{:else}
								<p class="s-lead">Not simulated yet. Run this deck in the Lab to see how fast it wins.</p>
								<div class="s-act"><button class="btn primary" onclick={() => world?.panelAction("Simulate")}>Simulate in the Lab</button></div>
								<h3 class="s-h">The Lab will measure</h3>
								<ul class="s-will">{#each LAB_MEASURES as m}<li>{m}</li>{/each}</ul>
							{/if}
						</div>
					{/if}
				</div>
				<div class="actions d-foot">
					<button class="btn" onclick={() => world?.panelAction("Close")}>Close deck{#if !coarse}<kbd>Esc</kbd>{/if}</button>
				</div>
			{:else}
			<dl>
				{#if p.mc}<div><dt>Mana cost</dt><dd><ManaCost cost={p.mc} size="md" /></dd></div>{/if}
				{#if ids.length}
					<div>
						<dt>Colour identity</dt>
						<dd><span class="gems" role="img" aria-label={ids.map((k) => COLOR_NAMES[k]).join(", ")}>{#each ids as k}<span class="gem gem-{k}"><i class="ms ms-{k}" aria-hidden="true"></i></span>{/each}</span></dd>
					</div>
				{/if}
				{#each p.rows as [k, v]}
					<div class:wide={k.length + v.length > 22}>
						<dt>{k}</dt>
						<dd>{v}</dd>
						{#if p.kind === "pod"}<span class="meter" aria-hidden="true"><span style="transform:scaleX({pct(v) / 100})"></span></span>{/if}
					</div>
				{/each}
			</dl>
			{#if p.text}<p class="text">{p.text}</p>{/if}
			<div class="actions">
				{#each p.actions.filter((a) => a !== "Close") as a, i}<button class="btn" class:primary={i === 0} onclick={() => world?.panelAction(a)}>{a}</button>{/each}
			</div>
			{#if p.note}<p class="note">{touchCopy(p.note)}</p>{/if}
			{/if}
		</aside>
	{/if}

	{#if aboutOpen}
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<div id="world-about" class="about sheet" role="dialog" aria-label="About EDH Playground" tabindex="-1" use:grab onkeydown={aboutKey}>
			<h2>EDH Playground</h2>
			<p>A 3D draft. Pod and Lab show sample numbers.</p>
			{#if !coarse}
				<dl class="keys">
					<div><dt><kbd>1</kbd> to <kbd>5</kbd></dt><dd>Open a section</dd></div>
					<div><dt><kbd>Esc</kbd></dt><dd>Close, or back to the hall</dd></div>
					<div><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Next card, commander or deck</dd></div>
						<div><dt><kbd>Enter</kbd></dt><dd>Hold up a card in Collection</dd></div>
					<div><dt><kbd>[</kbd> <kbd>]</kbd></dt><dd>Next tab of an open deck</dd></div>
					<div><dt><kbd>M</kbd></dt><dd>Sound on or off</dd></div>
				</dl>
			{/if}
			<ul class="credits">
				<li>Sound effects made with <a href="https://elevenlabs.io" target="_blank" rel="noopener noreferrer">elevenlabs.io</a></li>
				<li>Card images and data from <a href="https://scryfall.com" target="_blank" rel="noopener noreferrer">Scryfall</a></li>
			</ul>
			<p class="fine">Unofficial fan content, not approved or endorsed by Wizards of the Coast. Card images and Magic: The Gathering are property of Wizards of the Coast.</p>
		</div>
	{/if}

	{#if stats}<p class="stats">{stats.fps} fps · quality {stats.quality} · {stats.width}×{stats.height}</p>{/if}
	{#if error}
		<div class="error sheet" role="alert">
			<p><strong>The hall could not load.</strong> {error}</p>
			<button class="btn" onclick={() => location.reload()}>Try again</button>
		</div>
	{/if}
</div>

<style>
	:global(body.world-mode .site-header),
	:global(body.world-mode .site-nav),
	:global(body.world-mode .skip-link) {
		display: none !important;
	}
	/* The interface: dark glass, hairlines, sentence case, and one gold thread (loading line, rule over the way in,
	   label underline, compass needle, panel edge). Only the orb names keep their spaced capitals. */
	.world {
		--text: #efe9dc;
		--muted: rgba(239, 233, 220, 0.64);
		--line: rgba(255, 244, 222, 0.13);
		--line-strong: rgba(255, 244, 222, 0.3);
		--gold: #e8b56a;
		--gold-hi: #f6d7a0;
		--glass: rgba(13, 11, 19, 0.74);
		--blur: blur(16px) saturate(1.15);
		--r-ctl: 10px;
		--r-sheet: 16px;
		--ctl: 2.5rem;
		--ease: cubic-bezier(0.2, 0.8, 0.2, 1);
		position: fixed;
		inset: 0;
		z-index: 1000;
		background: #06050a;
		color: var(--text);
		font-family: "Inter Variable", system-ui, sans-serif;
		font-size: 0.9375rem;
		line-height: 1.4;
		/* clip, not hidden: a label's shade may reach past the edge, and focusing it must not scroll the page sideways */
		overflow: hidden;
		overflow: clip;
		user-select: none;
		-webkit-tap-highlight-color: transparent;
	}
	/* touch: 44 px targets, and no live blur behind the glass (the lighter setting) */
	.world.coarse {
		--ctl: 2.75rem;
		--glass: rgba(13, 11, 19, 0.93);
		--blur: none;
	}
	canvas {
		width: 100%;
		height: 100%;
		display: block;
		touch-action: none;
	}
	button,
	select,
	input {
		font: inherit;
		color: inherit;
	}
	button {
		cursor: pointer;
	}
	.world :global(:focus-visible) {
		outline: 2px solid var(--gold-hi);
		outline-offset: 2px;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	kbd {
		display: inline-grid;
		place-items: center;
		box-sizing: border-box;
		min-width: 1.3rem;
		height: 1.3rem;
		padding: 0 0.3rem;
		border: 1px solid var(--line-strong);
		border-radius: 5px;
		background: rgba(255, 244, 222, 0.05);
		font: inherit;
		font-size: 0.6875rem;
		font-weight: 550;
		line-height: 1;
		letter-spacing: 0;
		color: rgba(239, 233, 220, 0.86);
	}
	svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
		stroke-linecap: round;
		stroke-linejoin: round;
		flex: none;
	}
	svg .fill {
		fill: currentColor;
	}
	.sheet {
		background: var(--glass);
		backdrop-filter: var(--blur);
		border: 1px solid var(--line);
		border-radius: var(--r-sheet);
		box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 244, 222, 0.05);
		box-sizing: border-box;
	}

	/* buttons */
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.55rem;
		min-height: 2.75rem;
		padding: 0 1.1rem;
		box-sizing: border-box;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-ctl);
		background: rgba(255, 244, 222, 0.04);
		font-size: 0.875rem;
		font-weight: 550;
		white-space: nowrap;
		transition: border-color 0.16s, background-color 0.16s, color 0.16s, filter 0.16s;
	}
	.btn:hover {
		border-color: rgba(232, 181, 106, 0.7);
		background: rgba(232, 181, 106, 0.08);
	}
	.btn:active {
		transform: translateY(1px);
	}
	.btn.primary {
		background: linear-gradient(180deg, #f0cb8a, #d7a25a);
		border-color: transparent;
		color: #1a1208;
		font-weight: 650;
	}
	.btn.primary:hover {
		filter: brightness(1.07);
	}
	.btn.primary kbd {
		border-color: rgba(26, 18, 8, 0.45);
		background: rgba(26, 18, 8, 0.08);
		color: #1a1208;
	}
	.btn.quiet {
		border-color: transparent;
		background: none;
		color: var(--muted);
		font-weight: 500;
	}
	.btn.quiet:hover {
		color: var(--text);
		background: rgba(255, 244, 222, 0.06);
	}
	.btn:disabled {
		opacity: 0.4;
		pointer-events: none;
	}
	.icon,
	.back {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: var(--ctl);
		box-sizing: border-box;
		border: 1px solid var(--line);
		border-radius: var(--r-ctl);
		background: rgba(13, 11, 19, 0.5);
		backdrop-filter: var(--blur);
		transition: border-color 0.16s, background-color 0.16s, color 0.16s;
	}
	.icon {
		width: var(--ctl);
		padding: 0;
	}
	.icon:hover,
	.back:hover {
		border-color: rgba(232, 181, 106, 0.6);
	}
	.icon[aria-pressed="false"] {
		color: var(--muted);
	}
	.icon[aria-expanded="true"] {
		border-color: rgba(232, 181, 106, 0.6);
		color: var(--gold-hi);
	}

	/* loading, then the way in */
	.threshold {
		position: absolute;
		inset: auto 0 0 0;
		min-height: 42vh;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: flex-end;
		padding: 0 1.5rem max(9vh, 1.75rem);
		text-align: center;
		pointer-events: none;
		transition: opacity 0.35s ease;
	}
	.threshold.ready {
		background: linear-gradient(to top, rgba(5, 4, 9, 0.86), rgba(5, 4, 9, 0.5) 48%, transparent);
	}
	.threshold.gone {
		opacity: 0;
	}
	.threshold p {
		margin: 0;
	}
	.t-line {
		width: min(15rem, 60vw);
		height: 1px;
		background: var(--line);
	}
	.t-line span {
		display: block;
		height: 1px;
		background: var(--gold);
		box-shadow: 0 0 8px rgba(232, 181, 106, 0.7);
		transform-origin: left;
		transition: transform 0.5s ease;
	}
	.t-status {
		margin-top: 0.9rem !important;
		font-size: 0.8125rem;
		color: var(--muted);
	}
	.num {
		font-variant-numeric: tabular-nums;
	}
	.t-title {
		margin-top: 1.4rem !important;
		font-size: 1.75rem;
		font-weight: 600;
		line-height: 1.15;
		letter-spacing: -0.015em;
	}
	.t-sub {
		margin-top: 0.35rem !important;
		color: rgba(239, 233, 220, 0.74);
	}
	.t-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.5rem;
		margin-top: 1.4rem;
		pointer-events: auto;
	}
	.t-actions .primary {
		min-width: 9rem;
	}
	.threshold.ready .t-title,
	.threshold.ready .t-sub,
	.threshold.ready .t-actions {
		animation: t-in 0.7s var(--ease) both;
	}
	.threshold.ready .t-sub {
		animation-delay: 0.06s;
	}
	.threshold.ready .t-actions {
		animation-delay: 0.12s;
	}
	@keyframes t-in {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}

	/* top bar */
	.top {
		position: absolute;
		inset: 0 0 auto 0;
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		padding: 1rem 1.25rem;
		pointer-events: none;
	}
	.world.station .top::before {
		content: "";
		position: absolute;
		inset: 0 0 -2.5rem 0;
		z-index: -1;
		background: linear-gradient(rgba(5, 4, 9, 0.6), transparent);
	}
	.top-left,
	.top-right {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
		pointer-events: auto;
	}
	.back {
		gap: 0.35rem;
		padding: 0 0.6rem 0 0.4rem;
		font-size: 0.875rem;
		font-weight: 550;
		white-space: nowrap;
		flex: none;
	}
	.back kbd {
		margin-left: 0.25rem;
	}
	.where:focus-visible {
		outline: none;
	}
	.where:focus-visible .where-name {
		text-decoration: underline;
		text-decoration-color: var(--gold);
		text-underline-offset: 5px;
	}
	.where {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		min-width: 0;
		margin: 0 0 0 0.6rem;
		font-family: inherit;
		font-size: 1rem;
		font-weight: 600;
		line-height: 1.2;
		letter-spacing: 0;
		white-space: nowrap;
		text-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
	}
	.where-gem,
	.c-node span {
		flex: none;
		width: 12px;
		height: 12px;
		clip-path: polygon(30% 0, 70% 0, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0 70%, 0 30%);
		background: radial-gradient(circle at 35% 30%, #fff, var(--g) 48%, color-mix(in srgb, var(--g) 45%, black));
	}
	.where-sub {
		font-size: 0.8125rem;
		font-weight: 400;
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* compass */
	.compass {
		--S: 124px;
		--R: calc(var(--S) * 0.35);
		--hit: 28px;
		position: absolute;
		left: 1.25rem;
		bottom: 1.1rem;
		width: var(--S);
		padding-bottom: 1.5rem;
		transition: opacity 0.4s ease;
	}
	.world.coarse .compass {
		--S: 150px;
		--hit: 44px;
	}
	.compass.off {
		opacity: 0.004;
		pointer-events: none;
	}
	.compass svg {
		display: block;
		width: var(--S);
		height: var(--S);
		stroke-width: 1;
	}
	.c-ticks {
		stroke: rgba(232, 181, 106, 0.5);
		stroke-width: 3;
		stroke-dasharray: 0.6 4.845;
		stroke-linecap: butt;
	}
	.c-back {
		stroke: none;
		fill: rgba(6, 5, 10, 0.6);
	}
	.c-ring {
		stroke: rgba(232, 181, 106, 0.5);
	}
	.c-star {
		stroke: rgba(232, 181, 106, 0.2);
	}
	.c-needle {
		stroke: var(--gold);
		stroke-width: 1.2;
	}
	.c-node,
	.c-core {
		position: absolute;
		left: calc(50% + var(--x, 0) * var(--R));
		top: calc(var(--S) / 2 + var(--y, 0) * var(--R));
		width: var(--hit);
		height: var(--hit);
		margin: calc(var(--hit) / -2) 0 0 calc(var(--hit) / -2);
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		display: grid;
		place-items: center;
	}
	.c-node span {
		transition: transform 0.16s var(--ease);
	}
	.c-node:hover span,
	.c-node:focus-visible span {
		transform: scale(1.3);
	}
	.c-node.on span {
		transform: scale(1.35);
	}
	.c-node.on::after {
		content: "";
		position: absolute;
		width: 24px;
		height: 24px;
		border: 1px solid var(--gold-hi);
		border-radius: 50%;
	}
	.c-core span {
		width: 9px;
		height: 9px;
		box-sizing: border-box;
		border: 1px solid var(--gold);
		border-radius: 50%;
		background: #1b1622;
		transition: background-color 0.16s;
	}
	.c-core:hover span,
	.c-core:focus-visible span {
		background: var(--gold-hi);
	}
	.c-cap {
		position: absolute;
		left: 50%;
		bottom: 0;
		transform: translateX(-50%);
		font-size: 0.75rem;
		font-weight: 550;
		white-space: nowrap;
		color: rgba(239, 233, 220, 0.86);
		text-shadow: 0 1px 3px #000;
	}
	.c-cap.go {
		color: var(--gold-hi);
	}

	/* about */
	.about {
		position: absolute;
		top: 4.25rem;
		right: 1.25rem;
		width: min(20.5rem, calc(100vw - 1.6rem));
		max-height: calc(100dvh - 5.25rem);
		overflow-y: auto;
		padding: 1.2rem 1.3rem 1.1rem;
		animation: pop 0.22s var(--ease);
		user-select: text;
		outline: none;
	}
	@keyframes pop {
		from {
			opacity: 0;
			transform: translateY(-6px);
		}
	}
	.about h2 {
		margin: 0;
		font-family: inherit;
		font-size: 1rem;
		font-weight: 600;
		letter-spacing: 0;
	}
	.about p {
		margin: 0.3rem 0 0;
		font-size: 0.8125rem;
		color: var(--muted);
	}
	.keys,
	.credits {
		margin: 0.9rem 0 0;
		padding: 0.8rem 0 0;
		border-top: 1px solid var(--line);
		font-size: 0.8125rem;
	}
	.keys div {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		min-height: 1.85rem;
		padding: 0;
		border: 0;
	}
	.keys dt {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		color: var(--muted);
	}
	.keys dd {
		font-size: 0.8125rem;
		color: var(--text);
	}
	.credits {
		list-style: none;
		display: grid;
		gap: 0.35rem;
		color: rgba(239, 233, 220, 0.86);
	}
	.about a {
		color: var(--gold-hi);
		text-decoration: underline;
		text-decoration-color: rgba(232, 181, 106, 0.5);
		text-underline-offset: 3px;
	}
	.about a:hover {
		text-decoration-color: var(--gold-hi);
	}
	.about .fine {
		margin-top: 0.8rem;
		font-size: 0.75rem;
		line-height: 1.45;
	}

	/* hall: lines from the gems to their names */
	.callouts {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.callouts polyline {
		stroke: rgba(255, 246, 228, 0.6);
		stroke-width: 1.2;
		transition: stroke 0.2s;
	}
	.callouts polyline.hover {
		stroke: var(--gold);
	}
	.callouts .dot {
		fill: rgba(255, 246, 228, 0.85);
		stroke: none;
	}
	.callouts .dot.hover {
		fill: var(--gold);
	}
	.label {
		position: absolute;
		transform: translateY(-50%);
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: center;
		padding: 0.35rem 0.4rem;
		border: 0;
		border-radius: 8px;
		background: none;
		text-align: left;
		text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
		isolation: isolate;
	}
	.label.left {
		transform: translate(-100%, -50%);
		text-align: right;
		align-items: flex-end;
	}
	.label.below {
		transform: translate(-50%, 0);
		align-items: center;
		text-align: center;
	}
	.label:focus-visible {
		outline-offset: 6px;
	}
	.label::before {
		content: "";
		position: absolute;
		inset: -26px -48px;
		z-index: -1;
		background: radial-gradient(closest-side, rgba(5, 4, 9, 0.62), rgba(5, 4, 9, 0.35) 55%, transparent);
		pointer-events: none;
	}
	.label.hover::before,
	.label:hover::before {
		background: radial-gradient(closest-side, rgba(5, 4, 9, 0.72), rgba(5, 4, 9, 0.42) 55%, transparent);
	}
	.label .head {
		display: flex;
		gap: 0.5rem;
		align-items: baseline;
	}
	.label .idx {
		font-size: 0.72rem;
		font-weight: 600;
		letter-spacing: 0.06em;
		font-variant-numeric: tabular-nums;
		color: #f0c98a;
	}
	.world.coarse .label .idx {
		display: none;
	}
	.label .name {
		position: relative;
		font-weight: 600;
		font-size: 1.2rem;
		letter-spacing: 0.26em;
		text-transform: uppercase;
		color: #fffaf0;
		transition: color 0.2s;
	}
	/* the gold line sits under the name alone, whatever the length of the description below it */
	.label .name::after {
		content: "";
		position: absolute;
		left: 0;
		right: 0.26em;
		bottom: -0.3rem;
		height: 1px;
		background: var(--gold);
		transform: scaleX(0);
		transform-origin: left;
		transition: transform 0.3s var(--ease);
	}
	.label.left .name::after {
		transform-origin: right;
	}
	.label .sub {
		display: block;
		font-size: 0.8125rem;
		letter-spacing: 0.02em;
		color: rgba(246, 230, 205, 0.92);
		max-height: 0;
		opacity: 0;
		margin-top: 0;
		transform: translateY(-6px);
		clip-path: inset(0 100% 0 0);
		transition:
			max-height 0.3s ease,
			margin-top 0.3s ease,
			opacity 0.25s ease 0.05s,
			transform 0.35s var(--ease) 0.05s,
			clip-path 0.55s cubic-bezier(0.6, 0, 0.2, 1) 0.08s;
	}
	.label.left .sub {
		clip-path: inset(0 0 0 100%);
		margin-right: 0.26em;
	}
	.label.hover .name,
	.label:hover .name,
	.label:focus-visible .name {
		color: var(--gold-hi);
	}
	.label.hover .name::after,
	.label:hover .name::after,
	.label:focus-visible .name::after {
		transform: scaleX(1);
	}
	.label.hover .sub,
	.label:hover .sub,
	.label:focus-visible .sub {
		max-height: 1.6em;
		margin-top: 0.6rem;
		opacity: 1;
		transform: none;
		clip-path: inset(0 0 0 0);
	}
	.hint {
		position: absolute;
		bottom: 1.5rem;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin: 0;
		font-size: 0.8125rem;
		white-space: nowrap;
		color: rgba(239, 233, 220, 0.9);
		text-shadow: 0 1px 2px #000;
		isolation: isolate;
		pointer-events: none;
	}
	.hint::before {
		content: "";
		position: absolute;
		inset: -14px -44px;
		z-index: -1;
		background: radial-gradient(closest-side, rgba(5, 4, 9, 0.7), rgba(5, 4, 9, 0.4) 60%, transparent);
	}

	/* Collection: one bar, and the filters on a sheet under it */
	.filters {
		position: absolute;
		top: 4.5rem;
		left: 50%;
		transform: translateX(-50%);
		width: min(47.5rem, calc(100vw - 1.6rem));
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		pointer-events: none;
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.375rem;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: var(--glass);
		backdrop-filter: var(--blur);
		pointer-events: auto;
	}
	.search {
		flex: 1 1 12rem;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.55rem;
		height: var(--ctl);
		padding: 0 0.75rem 0 0.65rem;
		box-sizing: border-box;
		border-radius: var(--r-ctl);
		color: var(--muted);
		cursor: text;
		transition: background-color 0.16s;
	}
	.search:focus-within {
		background: rgba(255, 244, 222, 0.06);
		outline: 2px solid var(--gold-hi);
		outline-offset: -2px;
	}
	.search input {
		flex: 1;
		min-width: 0;
		background: none;
		border: 0;
		outline: none;
		color: var(--text);
		font-size: 0.9375rem;
		align-self: stretch;
		user-select: text;
	}
	.search input:focus-visible {
		outline: none;
	}
	.search input::placeholder {
		color: rgba(239, 233, 220, 0.55);
	}
	.count {
		font-size: 0.8125rem;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.seg {
		display: flex;
		gap: 2px;
		height: var(--ctl);
		padding: 2px;
		box-sizing: border-box;
		border: 1px solid var(--line);
		border-radius: var(--r-ctl);
	}
	.seg button {
		padding: 0 0.8rem;
		border: 0;
		border-radius: 8px;
		background: none;
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--muted);
		transition: color 0.16s, background-color 0.16s;
	}
	.seg button:hover {
		color: var(--text);
	}
	.seg button.on {
		background: rgba(232, 181, 106, 0.16);
		box-shadow: inset 0 0 0 1px rgba(232, 181, 106, 0.45);
		color: var(--gold-hi);
	}
	select {
		appearance: none;
		height: var(--ctl);
		padding: 0 2rem 0 0.8rem;
		border: 1px solid var(--line);
		border-radius: var(--r-ctl);
		background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' fill='none' stroke='%23efe9dc' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m3 4.5 3 3 3-3'/%3E%3C/svg%3E") no-repeat right 0.7rem center;
		font-size: 0.8125rem;
		cursor: pointer;
		transition: border-color 0.16s;
	}
	select:hover {
		border-color: rgba(232, 181, 106, 0.5);
	}
	select option {
		background: #16131e;
	}
	.more {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		height: var(--ctl);
		padding: 0 0.8rem 0 0.65rem;
		box-sizing: border-box;
		border: 1px solid var(--line);
		border-radius: var(--r-ctl);
		background: none;
		font-size: 0.8125rem;
		font-weight: 500;
		transition: border-color 0.16s, background-color 0.16s;
	}
	.more:hover,
	.more.on {
		border-color: rgba(232, 181, 106, 0.55);
	}
	.more[aria-expanded="true"] {
		background: rgba(255, 244, 222, 0.08);
	}
	.badge {
		display: grid;
		place-items: center;
		min-width: 1.15rem;
		height: 1.15rem;
		padding: 0 0.25rem;
		box-sizing: border-box;
		border-radius: 999px;
		background: var(--gold);
		color: #1a1208;
		font-size: 0.6875rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.facets {
		display: grid;
		gap: 0.8rem;
		padding: 1rem 1.125rem;
		opacity: 0.004;
		transform: translateY(-6px);
		transition: opacity 0.18s ease, transform 0.28s var(--ease);
	}
	.facets.open {
		opacity: 1;
		transform: none;
		pointer-events: auto;
	}
	.facet {
		display: grid;
		grid-template-columns: 7.5rem 1fr;
		align-items: center;
		gap: 0.75rem;
	}
	.facet-name {
		font-size: 0.8125rem;
		color: var(--muted);
	}
	.opts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.375rem;
	}
	.sort-sheet {
		display: none;
	}
	.chip {
		height: 2rem;
		padding: 0 0.7rem;
		box-sizing: border-box;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: none;
		font-size: 0.8125rem;
		color: rgba(239, 233, 220, 0.88);
		transition: border-color 0.16s, background-color 0.16s, color 0.16s;
	}
	.chip.num {
		min-width: 2.25rem;
		padding: 0 0.4rem;
		font-variant-numeric: tabular-nums;
	}
	.chip:hover {
		border-color: rgba(232, 181, 106, 0.5);
	}
	.chip.on {
		background: rgba(232, 181, 106, 0.16);
		border-color: rgba(232, 181, 106, 0.7);
		color: var(--gold-hi);
	}
	.pick {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2rem;
		padding: 0;
		box-sizing: border-box;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: none;
		transition: border-color 0.16s, background-color 0.16s;
	}
	.pick:hover {
		border-color: rgba(232, 181, 106, 0.5);
	}
	.pick.on {
		background: rgba(232, 181, 106, 0.16);
		border-color: rgba(232, 181, 106, 0.7);
	}
	.pick .gem {
		width: 20px;
		height: 20px;
		font-size: 0.6rem;
		opacity: 0.8;
		transition: opacity 0.16s;
	}
	.pick.on .gem,
	.pick:hover .gem {
		opacity: 1;
	}
	.facets-foot {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		padding-top: 0.8rem;
		border-top: 1px solid var(--line);
	}
	.facets-foot .btn {
		min-height: var(--ctl);
	}
	.empty {
		position: absolute;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		display: grid;
		justify-items: center;
		gap: 0.8rem;
		padding: 1.25rem 1.5rem;
	}
	.empty p {
		margin: 0;
		font-weight: 550;
	}

	/* names the scene carries (Pod decks, Lab turns, Curve columns) */
	.anchor {
		position: absolute;
		transform: translate(-50%, 0);
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		pointer-events: none;
		isolation: isolate;
	}
	.anchor::before {
		content: "";
		position: absolute;
		inset: -8px -18px;
		z-index: -1;
		background: radial-gradient(closest-side, rgba(5, 4, 9, 0.62), rgba(5, 4, 9, 0.3) 60%, transparent);
	}
	.anchor span {
		font-size: 0.9375rem;
		font-weight: 550;
		font-variant-numeric: tabular-nums;
		color: #f6e6c8;
		text-shadow: 0 1px 2px #000;
	}
	.anchor small {
		font-size: 0.6875rem;
		font-variant-numeric: tabular-nums;
		color: rgba(239, 233, 220, 0.72);
		text-shadow: 0 1px 2px #000;
	}

	/* a label set from its left edge: a category of an open deck, with its count beside it */
	.anchor.start {
		transform: translate(0, -50%);
		flex-direction: row;
		align-items: baseline;
		gap: 0.4rem;
		text-align: left;
		white-space: nowrap;
	}
	.anchor.start::before {
		inset: -6px -14px -6px -8px;
	}
	.anchor.start span {
		font-size: 0.8125rem;
		font-weight: 500;
		color: rgba(239, 233, 220, 0.86);
		transition: color 0.16s;
	}
	.anchor.start small {
		color: var(--tone, rgba(239, 233, 220, 0.72));
	}
	.anchor.start.on span {
		color: var(--gold-hi);
	}

	/* the card under the pointer: a small dark-glass label above it (below it near the top bar), kept on the screen by its own
	   width: the shift is the centred one, held between the two edges */
	.tip {
		position: absolute;
		z-index: 3;
		width: max-content;
		max-width: min(19rem, calc(100vw - 1rem));
		box-sizing: border-box;
		padding: 0.45rem 0.7rem 0.5rem;
		border: 1px solid var(--line);
		border-radius: var(--r-ctl);
		background: var(--glass);
		backdrop-filter: var(--blur);
		box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
		pointer-events: none;
		--shift: min(max(-50%, calc(0.5rem - var(--x))), calc(100vw - 0.5rem - var(--x) - 100%));
		transform: translate(var(--shift), calc(-100% - 10px));
		animation: tip-in 0.14s ease-out;
	}
	.tip.below {
		transform: translate(var(--shift), 10px);
	}
	.tip b {
		display: block;
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.25;
		color: var(--text);
	}
	.tip span {
		display: flex;
		justify-content: space-between;
		gap: 0.8rem;
		margin-top: 0.15rem;
		font-size: 0.75rem;
		line-height: 1.3;
		color: var(--muted);
	}
	.tip em {
		flex: none;
		font-style: normal;
		font-variant-numeric: tabular-nums;
		color: var(--gold-hi);
	}
	@keyframes tip-in {
		from {
			opacity: 0;
		}
	}
	/* a finger has nothing to hover with */
	.world.coarse .tip {
		display: none;
	}
	@media (hover: none) {
		.tip {
			display: none;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tip {
			animation: none;
		}
	}

	/* the panel beside (or under) the scene */
	.panel {
		position: absolute;
		right: 1.5rem;
		top: 50%;
		width: min(22.5rem, 86vw);
		max-height: calc(100dvh - 9rem);
		overflow-y: auto;
		padding: 1.3rem 1.5rem 1.25rem;
		background:
			linear-gradient(90deg, transparent, rgba(232, 181, 106, 0.8) 30%, rgba(232, 181, 106, 0.8) 70%, transparent) top center / calc(100% - 3rem) 1px no-repeat,
			var(--glass);
		opacity: 0.004;
		pointer-events: none;
		transform: translate(14px, -50%);
		transition: opacity 0.22s ease, transform 0.36s var(--ease);
	}
	.panel.open {
		opacity: 1;
		pointer-events: auto;
		transform: translate(0, -50%);
	}
	.p-head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 0.75rem;
	}
	.p-head .icon {
		margin: -0.35rem -0.6rem 0 0;
		border-color: transparent;
		background: none;
		backdrop-filter: none;
		color: var(--muted);
	}
	.p-head .icon:hover {
		color: var(--text);
		background: rgba(255, 244, 222, 0.07);
	}
	.panel h2 {
		margin: 0;
		font-family: inherit;
		font-size: 1.375rem;
		font-weight: 600;
		line-height: 1.2;
		letter-spacing: -0.01em;
		text-wrap: balance;
	}
	/* an open deck's name keeps to two lines (the whole of it is the title attribute) */
	.panel.k-deckopen h2 {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		overflow-wrap: anywhere;
	}
	.panel dl {
		margin: 0.9rem 0 0;
		border-top: 1px solid var(--line);
	}
	.panel dl div {
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		column-gap: 1rem;
		min-height: 2.6rem;
		padding: 0.35rem 0;
		box-sizing: border-box;
		border-bottom: 1px solid var(--line);
	}
	.panel dt {
		font-size: 0.8125rem;
		color: var(--muted);
	}
	.panel dd {
		margin: 0;
		justify-self: end;
		text-align: right;
		font-variant-numeric: tabular-nums;
		text-wrap: balance;
	}
	.meter {
		grid-column: 1 / -1;
		position: relative;
		height: 2px;
		margin: 0.1rem 0 0.2rem;
		background: rgba(255, 244, 222, 0.12);
	}
	.meter span {
		position: absolute;
		inset: 0;
		background: var(--gold);
		transform-origin: left;
	}
	.meter::after {
		content: "";
		position: absolute;
		left: 50%;
		top: -2px;
		width: 1px;
		height: 6px;
		background: rgba(255, 244, 222, 0.6);
	}
	.gems {
		display: inline-flex;
		gap: 0.3rem;
		vertical-align: middle;
	}
	.gem {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		clip-path: polygon(30% 0, 70% 0, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0 70%, 0 30%);
		background: radial-gradient(circle at 35% 30%, rgba(255, 255, 255, 0.9), var(--g) 45%, color-mix(in srgb, var(--g) 40%, black));
		font-size: 0.65rem;
		color: rgba(0, 0, 0, 0.65);
	}
	.gem-w { --g: #f3e6c4; }
	.gem-u { --g: #3d7fe8; }
	.gem-b { --g: #6f4a96; color: rgba(255, 255, 255, 0.75); }
	.gem-r { --g: #e2452c; }
	.gem-g { --g: #2fa04a; }
	.gem-c { --g: #a9a3a0; }
	.text {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 5;
		line-clamp: 5;
		overflow: hidden;
		margin: 0.9rem 0 0;
		font-size: 0.8125rem;
		line-height: 1.5;
		white-space: pre-line;
		color: rgba(239, 233, 220, 0.76);
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		margin-top: 1.1rem;
	}
	.actions .btn {
		flex: 1;
	}
	.note {
		margin: 0.8rem 0 0;
		font-size: 0.75rem;
		line-height: 1.45;
		color: var(--muted);
	}

	/* an open deck: one line about it, its tabs, and what the Cards tab lists */
	.d-sum {
		margin: 0.3rem 0 0;
		font-size: 0.8125rem;
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
	.d-tabs {
		display: flex;
		gap: 0.35rem;
		margin-top: 0.85rem;
		border-bottom: 1px solid var(--line);
	}
	.d-tabs button {
		position: relative;
		min-width: var(--ctl);
		min-height: var(--ctl);
		padding: 0 0.45rem;
		border: 0;
		background: none;
		font-size: 0.875rem;
		font-weight: 550;
		color: var(--muted);
		transition: color 0.16s;
	}
	.d-tabs button:hover,
	.d-tabs button.on {
		color: var(--text);
	}
	.d-tabs button:first-child {
		margin-left: -0.45rem;
	}
	.d-tabs button.on::after {
		content: "";
		position: absolute;
		left: 0.45rem;
		right: 0.45rem;
		bottom: -1px;
		height: 1px;
		background: var(--gold);
	}
	.d-view {
		margin-top: 0.9rem;
	}
	.d-view .seg {
		width: 100%;
	}
	.d-view .seg button {
		flex: 1;
	}
	.d-cats {
		list-style: none;
		margin: 0.7rem 0 0;
		padding: 0;
		border-top: 1px solid var(--line);
	}
	.d-cats button {
		display: grid;
		grid-template-columns: 24px 1fr auto;
		align-items: center;
		column-gap: 0.75rem;
		width: 100%;
		min-height: var(--ctl);
		padding: 0 0.5rem 0 0.4rem;
		border: 0;
		border-bottom: 1px solid var(--line);
		background: none;
		text-align: left;
		transition: background-color 0.16s, color 0.16s;
	}
	.d-cats button:disabled {
		cursor: default;
	}
	.d-cats button:not(:disabled):hover {
		background: rgba(255, 244, 222, 0.05);
	}
	.d-cats button.on {
		background: rgba(232, 181, 106, 0.1);
		box-shadow: inset 2px 0 0 var(--gold);
		color: var(--gold-hi);
	}
	/* a category's icon: carved lines in the category's tint, squared ends, one stroke width (categoryicons.ts) */
	.c-icon {
		flex: none;
		display: block;
		width: 18px;
		height: 24px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.4;
		stroke-linecap: butt;
		stroke-linejoin: miter;
		stroke-miterlimit: 6;
	}
	.c-icon .solid {
		fill: currentColor;
		stroke: none;
	}
	.d-cats .c-icon {
		justify-self: center;
	}
	/* small ones are cut a little heavier, so they hold at this size */
	.b-rname .c-icon {
		width: 13.5px;
		height: 18px;
		stroke-width: 2.8;
	}
	.b-legend .c-icon {
		width: 12px;
		height: 16px;
		stroke-width: 3;
	}
	.d-name {
		font-size: 0.875rem;
	}
	.d-count {
		font-size: 0.8125rem;
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
	.d-foot .btn {
		flex: 1;
	}

	/* an open deck keeps one size whatever its tab shows: the tab's own part scrolls */
	.panel.k-deckopen {
		display: flex;
		flex-direction: column;
		height: min(40.5rem, calc(100dvh - 9rem));
		overflow: hidden;
	}
	.panel.k-deckopen > * {
		flex: none;
	}
	.panel.k-deckopen > .d-view {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.d-scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		scrollbar-color: rgba(255, 244, 222, 0.22) transparent;
		/* room for a focus ring at its edges, and the scroll bar stands in the panel's margin */
		margin: -0.25rem -0.9rem -0.25rem -0.25rem;
		padding: 0.25rem 0.9rem 1.1rem 0.25rem;
		/* what runs on above or below fades out, so a cut line is never mistaken for the end (the depths: see fades) */
		mask-image: linear-gradient(transparent, #000 var(--fa, 0px), #000 calc(100% - var(--fz, 1.1rem)), transparent);
	}
	.d-view h3 {
		margin: 0 0 0.6rem;
		font-family: inherit;
		font-size: 0.8125rem;
		font-weight: 600;
		letter-spacing: 0;
		color: var(--text);
	}
	.d-view h3 span {
		font-weight: 400;
		color: var(--muted);
	}
	.d-view dl {
		margin-top: 0;
	}
	.d-view dd small {
		display: block;
		font-size: 0.6875rem;
		color: var(--muted);
	}

	/* Breakdown */
	.b-part {
		margin-top: 1.35rem;
	}
	.b-curve {
		display: grid;
		grid-template-columns: repeat(8, 1fr);
	}
	.b-col {
		display: flex;
		flex-direction: column;
		min-width: 0;
		padding: 0;
		border: 0;
		border-radius: 6px;
		background: none;
	}
	.b-col:disabled {
		cursor: default;
	}
	.b-plot {
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		align-items: center;
		height: 7.25rem;
		padding: 0 2px;
	}
	.b-n {
		margin-bottom: 3px;
		font-size: 0.6875rem;
		font-variant-numeric: tabular-nums;
		line-height: 1;
		color: var(--muted);
		transition: color 0.16s;
	}
	.b-bar {
		display: flex;
		flex-direction: column-reverse;
		gap: 1px;
		width: 100%;
		min-height: 2px;
		height: calc((100% - 1rem) * var(--h));
		border-radius: 3px 3px 0 0;
		overflow: hidden;
		transition: opacity 0.16s, filter 0.16s;
	}
	.b-col:disabled .b-bar {
		min-height: 0;
	}
	.b-mv {
		margin-top: 0;
		padding: 0.3rem 0 0.2rem;
		border-top: 1px solid var(--line-strong);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		color: var(--muted);
		transition: color 0.16s, border-color 0.16s;
	}
	.b-col:not(:disabled):hover .b-bar {
		filter: brightness(1.18);
	}
	.b-col:not(:disabled):hover .b-n,
	.b-col:not(:disabled):hover .b-mv {
		color: var(--text);
	}
	.b-curve.picked .b-col:not(.on) .b-bar {
		opacity: 0.4;
	}
	.b-col.on .b-n,
	.b-col.on .b-mv {
		color: var(--gold-hi);
	}
	.b-col.on .b-mv {
		border-top-color: var(--gold);
		box-shadow: inset 0 1px 0 var(--gold);
	}
	.b-legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.8rem;
		margin: 0.55rem 0 0;
		padding: 0;
		list-style: none;
		font-size: 0.6875rem;
		color: var(--muted);
	}
	.b-legend li {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	.b-types i,
	.g-cname i {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 2px;
	}
	.b-lands {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: baseline;
		gap: 0.3rem 0.75rem;
		width: 100%;
		margin-top: 0.6rem;
		padding: 0.55rem 0.5rem 0.55rem 0.4rem;
		border: 0;
		border-top: 1px solid var(--line);
		border-bottom: 1px solid var(--line);
		background: none;
		text-align: left;
		transition: background-color 0.16s;
	}
	.b-lname {
		font-size: 0.875rem;
	}
	.b-lname small {
		margin-left: 0.3rem;
		font-size: 0.75rem;
		color: var(--muted);
	}
	.b-lnum {
		font-size: 0.875rem;
		font-weight: 550;
		font-variant-numeric: tabular-nums;
	}
	.b-lbar {
		grid-column: 1 / -1;
		display: flex;
		gap: 2px;
		height: 4px;
	}
	.b-lsub {
		grid-column: 1 / -1;
	}
	.b-lbar span {
		border-radius: 2px;
		background: #b98f5c;
	}
	.b-lbar span + span {
		opacity: 0.45;
	}
	.b-lsub {
		font-size: 0.6875rem;
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
	.b-split {
		display: flex;
		gap: 2px;
		height: 8px;
		border-radius: 4px;
		overflow: hidden;
	}
	.b-types {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.3rem 1.5rem;
		margin: 0.65rem 0 0;
		padding: 0;
		list-style: none;
		font-size: 0.8125rem;
	}
	.b-types li {
		display: flex;
		align-items: center;
		gap: 0.45rem;
	}
	.b-types span {
		flex: 1;
		color: rgba(239, 233, 220, 0.8);
	}
	.b-types b {
		font-weight: 500;
		font-variant-numeric: tabular-nums;
	}
	.b-colours {
		display: grid;
		gap: 0.55rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.b-colours li {
		display: grid;
		grid-template-columns: 22px 1fr 5rem;
		align-items: center;
		column-gap: 0.75rem;
	}
	.b-pair {
		display: grid;
		gap: 4px;
	}
	.b-need,
	.b-have,
	.b-meter {
		position: relative;
		height: 4px;
		border-radius: 2px;
		background: rgba(255, 244, 222, 0.1);
	}
	.b-need span,
	.b-have span,
	.b-fill {
		position: absolute;
		inset: 0;
		border-radius: 2px;
		background: rgba(239, 233, 220, 0.82);
		transform-origin: left;
	}
	.b-have span {
		background: var(--gold);
	}
	.b-cnum {
		font-size: 0.6875rem;
		font-variant-numeric: tabular-nums;
		line-height: 1.35;
		text-align: right;
		color: var(--muted);
	}
	.b-key {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.2rem 0.4rem;
		margin: 0.65rem 0 0;
		font-size: 0.6875rem;
		color: var(--muted);
	}
	.b-key i {
		width: 12px;
		height: 4px;
		border-radius: 2px;
		background: rgba(239, 233, 220, 0.82);
	}
	.b-key i.k-have {
		margin-left: 0.5rem;
		background: var(--gold);
	}
	.b-none {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		margin: 0;
		font-size: 0.8125rem;
		color: rgba(239, 233, 220, 0.8);
	}
	.b-roles {
		margin: 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--line);
	}
	.b-roles button {
		--state: #9fd8ae;
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: center;
		gap: 0.4rem 0.9rem;
		width: 100%;
		padding: 0.55rem 0.5rem 0.6rem 0.4rem;
		border: 0;
		border-bottom: 1px solid var(--line);
		background: none;
		text-align: left;
		transition: background-color 0.16s;
	}
	.b-roles button.s-near {
		--state: var(--gold);
	}
	.b-roles button.s-short {
		--state: #ff9d8a;
	}
	.b-roles button:disabled {
		cursor: default;
	}
	.b-roles button:not(:disabled):hover,
	.b-lands:hover {
		background: rgba(255, 244, 222, 0.05);
	}
	.b-roles button.on,
	.b-lands.on {
		background: rgba(232, 181, 106, 0.1);
		box-shadow: inset 2px 0 0 var(--gold);
	}
	.b-rname {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.875rem;
	}
	.b-rnum {
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
	.b-rnum b {
		font-size: 0.875rem;
		font-weight: 550;
		color: var(--text);
	}
	.b-fill {
		background: var(--state);
	}
	.b-want {
		position: absolute;
		top: -3px;
		bottom: -3px;
		border-left: 1px solid rgba(255, 244, 222, 0.7);
		background: rgba(255, 244, 222, 0.07);
	}
	.b-status {
		min-width: 4.4rem;
		font-size: 0.6875rem;
		font-variant-numeric: tabular-nums;
		text-align: right;
		color: var(--state);
	}

	/* Guide */
	.g-index {
		flex: none;
		display: flex;
		gap: 0.1rem;
		margin: -0.3rem -0.45rem 0.7rem;
		padding: 0.15rem 0;
		overflow-x: auto;
		scrollbar-width: none;
		/* the strip runs on past the edge on a narrow screen: its ends fade where there is more (see fades) */
		mask-image: linear-gradient(90deg, transparent, #000 var(--fa, 0px), #000 calc(100% - var(--fz, 0px)), transparent);
	}
	.g-index button {
		flex: none;
		min-height: 1.9rem;
		padding: 0 0.5rem;
		border: 0;
		border-radius: 999px;
		background: none;
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--muted);
		transition: color 0.16s, background-color 0.16s;
	}
	.g-index button:hover {
		color: var(--text);
	}
	.g-index button.on {
		background: rgba(232, 181, 106, 0.12);
		color: var(--gold-hi);
	}
	.g-body {
		position: relative;
		font-size: 0.875rem;
		line-height: 1.55;
		color: rgba(239, 233, 220, 0.86);
		user-select: text;
	}
	.g-body section + section {
		margin-top: 1.5rem;
	}
	.g-body p {
		margin: 0 0 0.6rem;
	}
	.g-list,
	.g-turns,
	.g-cards {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.g-list li {
		position: relative;
		padding-left: 0.95rem;
	}
	.g-list li + li {
		margin-top: 0.6rem;
	}
	.g-list li::before {
		content: "";
		position: absolute;
		left: 0;
		top: 0.72em;
		width: 6px;
		height: 1px;
		background: var(--gold);
	}
	.g-turns li {
		display: grid;
		grid-template-columns: 4.9rem 1fr;
		column-gap: 0.7rem;
		padding: 0.6rem 0;
		border-top: 1px solid var(--line);
	}
	.g-turns li:last-child {
		border-bottom: 1px solid var(--line);
	}
	.g-when {
		padding-top: 0.12rem;
		font-size: 0.75rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--gold-hi);
	}
	.g-chip {
		display: inline;
		margin: 0;
		padding: 0.04rem 0.14rem 0.08rem;
		border: 0;
		border-radius: 4px;
		background: rgba(255, 244, 222, 0.045);
		box-shadow: inset 0 -1.5px 0 var(--tone, var(--gold));
		font-weight: 550;
		line-height: 1.3;
		text-align: left;
		color: var(--text);
		transition: background-color 0.16s, color 0.16s;
	}
	.g-nb {
		white-space: nowrap;
	}
	.g-chip:hover,
	.g-chip:focus-visible {
		background: rgba(232, 181, 106, 0.18);
		color: var(--gold-hi);
	}
	.g-cards {
		border-top: 1px solid var(--line);
	}
	.g-cards button {
		display: grid;
		gap: 0.1rem;
		width: 100%;
		min-height: var(--ctl);
		padding: 0.5rem 0.5rem 0.55rem 0.4rem;
		border: 0;
		border-bottom: 1px solid var(--line);
		background: none;
		text-align: left;
		transition: background-color 0.16s;
	}
	.g-cards button:hover {
		background: rgba(255, 244, 222, 0.05);
	}
	.g-cname {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-weight: 550;
	}
	.g-cname i {
		background: var(--tone);
	}
	.g-cnote {
		padding-left: calc(8px + 0.5rem);
		font-size: 0.8125rem;
		line-height: 1.45;
		color: var(--muted);
	}
	.g-about {
		margin: 1.4rem 0 0.2rem !important;
		padding-top: 0.8rem;
		border-top: 1px solid var(--line);
		font-size: 0.75rem;
		line-height: 1.45;
		color: var(--muted);
	}

	/* Stats */
	.s-lead {
		margin: 0 0 1rem;
		font-size: 0.9375rem;
		line-height: 1.45;
		text-wrap: pretty;
	}
	.s-lead b {
		font-weight: 650;
		font-variant-numeric: tabular-nums;
		color: var(--gold-hi);
	}
	.s-chart {
		--gutter: 1.9rem;
		margin: 0 0 1.1rem;
	}
	.s-chart figcaption {
		margin-bottom: 0.9rem;
		font-size: 0.75rem;
		color: var(--muted);
	}
	.s-plot {
		position: relative;
		height: 8.5rem;
		margin-left: var(--gutter);
	}
	.s-plot svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		display: block;
		overflow: visible;
	}
	.s-grid {
		stroke: rgba(255, 244, 222, 0.1);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}
	.s-col {
		fill: rgba(239, 233, 220, 0.36);
		stroke: none;
	}
	.s-col.mid {
		fill: var(--gold);
	}
	.s-y {
		position: absolute;
		left: calc(-1 * var(--gutter));
		width: calc(var(--gutter) - 0.4rem);
		transform: translateY(50%);
		font-size: 0.625rem;
		font-variant-numeric: tabular-nums;
		line-height: 1;
		text-align: right;
		color: var(--muted);
	}
	.s-top {
		position: absolute;
		transform: translate(-50%, -4px);
		font-size: 0.6875rem;
		font-weight: 650;
		font-variant-numeric: tabular-nums;
		line-height: 1;
		color: var(--gold-hi);
	}
	.s-x {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: 1fr;
		margin-left: var(--gutter);
		padding-top: 0.3rem;
		border-top: 1px solid var(--line-strong);
		font-size: 0.6875rem;
		font-variant-numeric: tabular-nums;
		text-align: center;
		color: var(--muted);
	}
	.s-x .mid {
		font-weight: 650;
		color: var(--gold-hi);
	}
	.s-axis {
		margin: 0.2rem 0 0 var(--gutter);
		font-size: 0.625rem;
		text-align: center;
		color: var(--muted);
	}
	.d-view dl.s-rows,
	.d-view dl.b-facts {
		display: block;
	}
	.s-ran {
		margin: 0.8rem 0 0;
		font-size: 0.75rem;
		color: var(--muted);
	}
	.s-act {
		display: flex;
		margin-top: 0.9rem;
	}
	.s-act .btn {
		flex: 1;
	}
	.d-view h3.s-h {
		margin-top: 1.6rem;
	}
	.s-will {
		margin: 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--line);
	}
	.s-will li {
		padding: 0.6rem 0;
		border-bottom: 1px solid var(--line);
		font-size: 0.875rem;
		color: rgba(239, 233, 220, 0.8);
	}

	/* a gem is between the eye and the view: the interface steps aside (not to 0, so it is painted while unseen) */
	.world.passing > :global(:not(canvas):not(.stats):not(.error)) {
		opacity: 0.004;
		pointer-events: none;
		transition: opacity 0.2s ease;
	}
	.hall-ui {
		transition: opacity 0.9s ease;
		will-change: opacity;
	}
	/* not quite 0: a browser skips painting what is fully transparent, and the first paint is the costly part */
	.hall-ui.pre {
		opacity: 0.004;
		pointer-events: none;
	}
	.hall-ui.pre :global(*) {
		pointer-events: none !important;
	}
	.error {
		position: absolute;
		left: 50%;
		bottom: 2rem;
		transform: translateX(-50%);
		width: min(26rem, calc(100vw - 1.6rem));
		display: grid;
		justify-items: start;
		gap: 0.8rem;
		padding: 1.1rem 1.25rem;
		user-select: text;
	}
	.error p {
		margin: 0;
		font-size: 0.875rem;
		color: rgba(239, 233, 220, 0.86);
		overflow-wrap: anywhere;
	}
	.error strong {
		display: block;
		color: #ffb4a6;
	}
	.stats {
		position: absolute;
		left: 0.6rem;
		top: 0.4rem;
		margin: 0;
		font: 0.68rem ui-monospace, monospace;
		color: #9fe89f;
		background: rgba(0, 0, 0, 0.6);
		padding: 0.15rem 0.4rem;
		border-radius: 4px;
		pointer-events: none;
	}

	/* touch: every control is at least 44 px */
	.world.coarse .chip {
		height: 2.75rem;
		padding: 0 0.9rem;
	}
	.world.coarse .chip.num,
	.world.coarse .pick {
		min-width: 2.75rem;
		height: 2.75rem;
	}
	.world.coarse .pick {
		width: 2.75rem;
	}
	.world.coarse .pick .gem {
		width: 26px;
		height: 26px;
		font-size: 0.75rem;
	}
	.world.coarse .label {
		min-width: 2.75rem;
		min-height: 2.75rem;
	}
	.world.coarse .search input {
		font-size: 1rem;
	}
	.world.coarse .seg {
		height: auto;
	}
	.world.coarse .seg button {
		min-height: 2.75rem;
	}

	/* a window that is wide but not roomy: the panel narrows and leaves the rules text to the card beside it */
	@media (max-width: 1150px) and (orientation: landscape) {
		.panel {
			right: 1rem;
			width: min(19rem, 44vw);
		}
		.where-sub {
			display: none;
		}
	}
	/* too low for the rules text as well: the card beside the panel carries it */
	@media (max-width: 1150px) and (orientation: landscape) and (max-height: 639px) {
		.panel .text {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}
	/* the compass would stand on what the section shows (the Lab's first columns) */
	@media (orientation: landscape) and (max-width: 1150px), (orientation: landscape) and (max-height: 760px) {
		.compass {
			display: none;
		}
	}
	/* narrow: names under the gems, smaller type, tighter shade; the sort order moves onto the filter sheet */
	@media (max-width: 899px) {
		.sort-bar {
			display: none;
		}
		.sort-sheet {
			display: grid;
		}
		.sort-sheet select {
			width: min(100%, 16rem);
		}
		.label .name {
			font-size: 1rem;
			letter-spacing: 0.22em;
			margin-right: -0.22em;
		}
		.label .name::after {
			right: 0.22em;
		}
		.label::before {
			inset: -16px -30px;
		}
		.label.below .sub,
		.label.below .name::after {
			display: none;
		}
		.label.below .head {
			flex-direction: column;
			gap: 0.2rem;
		}
		.where-sub {
			display: none;
		}
	}
	/* upright and not wide: the panel is a sheet along the bottom, and the scene is drawn higher (World.applyLift).
	   Its rows pair up and the rules text is left to the card above, so the sheet stays clear of what it describes. */
	@media (max-width: 899px) and (orientation: portrait) {
		.panel {
			right: auto;
			left: 50%;
			top: auto;
			bottom: max(0.6rem, env(safe-area-inset-bottom));
			width: min(28.75rem, calc(100vw - 1.2rem));
			max-height: 52dvh;
			padding: 1.05rem 1.2rem 1rem;
			background-size: calc(100% - 2.4rem) 1px, auto;
			transform: translate(-50%, 14px);
		}
		.panel.open {
			transform: translate(-50%, 0);
		}
		.panel dl {
			display: grid;
			grid-template-columns: 1fr 1fr;
			grid-auto-flow: dense;
			column-gap: 1.25rem;
			margin-top: 0.7rem;
		}
		.panel dl div {
			min-height: 2.3rem;
			padding: 0.25rem 0;
		}
		.panel dl div.wide {
			grid-column: 1 / -1;
		}
		.panel .text {
			-webkit-line-clamp: 3;
			line-clamp: 3;
			margin-top: 0.7rem;
		}
		.actions {
			margin-top: 0.85rem;
		}
		.note {
			margin-top: 0.6rem;
		}
		.filters.covered {
			display: none;
		}
		.compass {
			left: auto;
			right: 0.75rem;
		}
		/* an open deck's table scrolls under the top bar: the bar's shade is deeper then */
		.world.decked .top::before {
			inset: 0 0 -1.25rem 0;
			background: linear-gradient(rgba(6, 5, 10, 0.95) 58%, rgba(6, 5, 10, 0));
		}
		/* an open deck's sheet stays low, so the table keeps the screen: the categories run in one row that scrolls */
		.panel.k-deckopen {
			max-height: 36dvh;
			padding-bottom: 0.8rem;
		}
		.d-sum {
			margin-top: 0.15rem;
		}
		.d-tabs {
			margin-top: 0.35rem;
		}
		.d-view {
			margin-top: 0.6rem;
		}
		.d-cats {
			display: flex;
			gap: 0.4rem;
			margin: 0.6rem -1.2rem 0;
			padding: 0 1.2rem;
			border: 0;
			overflow-x: auto;
			scrollbar-width: none;
		}
		.d-cats li {
			flex: none;
		}
		.d-cats button {
			grid-template-columns: 24px auto auto;
			column-gap: 0.45rem;
			padding: 0 0.75rem 0 0.6rem;
			border: 1px solid var(--line);
			border-radius: var(--r-ctl);
		}
		.d-cats button.on {
			border-color: rgba(232, 181, 106, 0.55);
			box-shadow: none;
		}
		.d-cats button:disabled,
		.d-foot {
			display: none;
		}
	}
	@media (max-width: 767px), (max-height: 500px) {
		.compass {
			display: none;
		}
	}
	@media (max-width: 519px) and (orientation: portrait) {
		.panel.k-pod dl {
			grid-template-columns: 1fr;
		}
		.panel.k-pod dl div {
			min-height: 2.1rem;
			padding: 0.15rem 0;
		}
	}
	/* small screens either way up: compact bars and type */
	@media (max-width: 699px), (max-height: 500px) {
		.top {
			padding: 0.7rem 0.8rem;
		}
		.where {
			margin-left: 0.35rem;
		}
		.hint {
			bottom: max(1.2rem, env(safe-area-inset-bottom));
		}
		.filters {
			top: 3.9rem;
		}
		.about {
			top: 3.9rem;
			right: 0.8rem;
		}
		.panel h2 {
			font-size: 1.15rem;
		}
		.anchor span {
			font-size: 0.75rem;
		}
		.anchor small {
			font-size: 0.625rem;
		}
		.anchor::before {
			inset: -5px -10px;
		}
		.threshold {
			padding-bottom: max(6vh, 1.25rem);
		}
		.t-title {
			font-size: 1.45rem;
		}
	}
	@media (max-width: 699px) {
		.panel .text {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		.facets {
			padding-bottom: 0;
		}
		.facets-foot {
			position: sticky;
			bottom: 0;
			padding-bottom: 0.9rem;
			background: rgb(14, 12, 20);
			box-shadow: 0 -16px 14px -8px rgb(14, 12, 20);
		}
		.label {
			padding: 0.25rem 0.3rem;
		}
		.label .name {
			font-size: 0.8rem;
			letter-spacing: 0.18em;
			margin-right: -0.18em;
		}
		.label:not(.below) .sub,
		.label:not(.below) .name::after {
			display: none;
		}
		.label::before {
			inset: -10px -18px;
		}
		.bar {
			flex-wrap: wrap;
		}
		.search {
			flex: 1 1 100%;
		}
		.seg {
			flex: 1;
		}
		.seg button {
			flex: 1;
			padding: 0 0.4rem;
		}
		.sort-sheet select {
			width: 100%;
		}
		.facets {
			max-height: calc(100dvh - 12.25rem);
			overflow-y: auto;
			padding: 0.9rem;
		}
		.facet {
			grid-template-columns: 1fr;
			gap: 0.4rem;
		}
	}
	/* a short screen on its side: the panel stands at the right under the top bar, and everything must fit the height */
	@media (max-height: 500px) {
		.hint {
			display: none;
		}
		.facets {
			max-height: calc(100dvh - 9rem);
			overflow-y: auto;
			padding: 0.8rem 1rem 0;
			gap: 0.6rem;
		}
		/* the sheet scrolls: its foot stays in view and shades the rows that pass under it */
		.facets-foot {
			position: sticky;
			bottom: 0;
			padding-bottom: 0.8rem;
			background: rgb(14, 12, 20);
			box-shadow: 0 -16px 14px -8px rgb(14, 12, 20);
		}
		.panel dl {
			display: grid;
			grid-template-columns: 1fr 1fr;
			grid-auto-flow: dense;
			column-gap: 1rem;
		}
		.panel dl div.wide {
			grid-column: 1 / -1;
		}
		.panel dt {
			white-space: nowrap;
		}
		.panel dd :global(.cost) {
			font-size: 0.9rem;
		}
		.filters.covered {
			display: none;
		}
		.panel.k-pod {
			width: min(21.25rem, 44vw);
		}
		.panel.k-pod dl {
			display: grid;
			grid-template-columns: 1fr 1fr;
			column-gap: 1rem;
		}
		/* two matchups a row: the names on one line, the bar and its number under them */
		.panel.k-pod dl div {
			grid-template-columns: 1fr auto;
			grid-template-areas: "dt dt" "meter dd";
			column-gap: 0.6rem;
		}
		.panel.k-pod dt {
			grid-area: dt;
			overflow: hidden;
			white-space: nowrap;
			text-overflow: ellipsis;
		}
		.panel.k-pod dd {
			grid-area: dd;
			font-size: 0.875rem;
		}
		.panel.k-pod .meter {
			grid-area: meter;
			align-self: center;
			margin: 0;
		}
		.panel {
			right: 0.75rem;
			top: 3.9rem;
			width: min(20rem, 42vw);
			max-height: calc(100dvh - 4.6rem);
			padding: 0.85rem 1rem 0.8rem;
			transform: translate(14px, 0);
		}
		.panel.open {
			transform: none;
		}
		.panel dl {
			margin-top: 0.5rem;
		}
		.panel dl div {
			min-height: 2rem;
			padding: 0.15rem 0;
		}
		.actions {
			margin-top: 0.7rem;
		}
		.note {
			margin-top: 0.5rem;
		}
		.threshold {
			min-height: 70vh;
		}
		.t-title {
			margin-top: 0.8rem !important;
		}
		.t-actions {
			margin-top: 0.8rem;
		}
	}
	/* an open deck where the panel is low or a sheet */
	@media (max-height: 500px) {
		.panel.k-deckopen {
			height: calc(100dvh - 4.6rem);
		}
		.panel.k-deckopen .d-sum,
		.panel.k-deckopen .d-foot {
			display: none;
		}
		/* a long name keeps to two lines here, so the tab under it has room */
		.panel.k-deckopen h2 {
			display: -webkit-box;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			overflow: hidden;
		}
		.d-tabs {
			margin-top: 0.2rem;
		}
		.d-view {
			margin-top: 0.6rem;
		}
		.b-plot {
			height: 5.5rem;
		}
		.s-plot {
			height: 6rem;
		}
	}
	@media (max-width: 899px) and (orientation: portrait) {
		/* the Cards tab keeps its low sheet; the tabs that are read get a taller one. The tabs stand at the sheet's
		   foot, so they keep their place under the finger while the sheet changes its height */
		.panel.k-deckopen {
			height: auto;
		}
		.panel.k-deckopen.reading {
			height: min(27rem, 54dvh);
			max-height: none;
		}
		.panel.k-deckopen .d-tabs {
			order: 5;
			margin-top: 0.5rem;
			border-bottom: 0;
			border-top: 1px solid var(--line);
		}
		.panel.k-deckopen .d-tabs button.on::after {
			top: -1px;
			bottom: auto;
		}
		.panel.k-deckopen {
			padding-bottom: 0.3rem;
		}
		.panel.k-deckopen.reading .d-view {
			margin-top: 0.9rem;
		}
		.v-cards .d-scroll {
			overflow: visible;
			margin: 0;
			padding: 0;
			mask-image: none;
		}
	}
	.world.coarse .g-index button {
		min-height: 2.75rem;
		padding: 0 0.7rem;
	}
	.world.coarse .g-chip {
		padding: 0.2rem 0.25rem;
	}
	.world.coarse .g-body {
		line-height: 1.85;
	}
	/* the mana curve's columns are eight in a row: on a phone they reach into the sheet's margin and take a hit slop, so
	   each is 44 px wide where the sheet is wide enough for it (the bars stay as wide as they were) */
	.world.coarse .b-curve {
		margin-inline: -0.25rem -0.9rem;
	}
	.world.coarse .b-plot {
		padding: 0 3px;
	}
	.world.coarse .b-col {
		position: relative;
	}
	.world.coarse .b-col::after {
		content: "";
		position: absolute;
		inset: 0 -1px;
	}
	/* interface motion only: the scene keeps moving */
	@media (prefers-reduced-motion: reduce) {
		.world :global(*),
		.world :global(*::before),
		.world :global(*::after) {
			transition-duration: 0.01ms !important;
			transition-delay: 0s !important;
			animation-duration: 0.01ms !important;
			animation-delay: 0s !important;
		}
	}
</style>
