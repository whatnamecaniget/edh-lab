<script lang="ts">
import { onMount } from "svelte";
import { base } from "$app/paths";
import ManaCost from "$lib/components/ManaCost.svelte";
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

let canvas: HTMLCanvasElement;
let world: World | null = null;
let hud = $state<Hud>({ phase: "loading", station: -1, callouts: [], panel: null, flash: null, progress: 0, wordmark: false, anchors: [] });
let muted = $state(false);
let shown = $state(560);
type Mode = "vortex" | "wall" | "curve";
let f = $state({ q: "", colors: [] as string[], types: [] as string[], mv: [] as number[], maxPrice: null as number | null, sort: "rank" as "rank" | "price" | "mv" | "name", mode: "vortex" as Mode });
const TYPES = ["Creature", "Instant", "Sorcery", "Artifact", "Enchantment", "Planeswalker", "Land"];
const MVS = ["0", "1", "2", "3", "4", "5", "6", "7+"];
const PRICES: [string, number | null][] = [["Any price", null], ["Up to 1 EUR", 1], ["Up to 5 EUR", 5], ["Up to 20 EUR", 20]];
const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
function apply() {
  if (world) shown = world.filter($state.snapshot(f));
}
const active = $derived(f.q !== "" || f.colors.length + f.types.length + f.mv.length > 0 || f.maxPrice != null);
function clearAll() {
  f.q = "";
  f.colors = [];
  f.types = [];
  f.mv = [];
  f.maxPrice = null;
  apply();
}
let error = $state("");
const NAV_STYLES = [["glass", "Glass"], ["line", "Line"], ["ring", "Ring"], ["dock", "Dock"], ["hud", "HUD"]] as const;
type NavStyle = (typeof NAV_STYLES)[number][0];
let nav = $state<NavStyle>("line");
let vw = $state(1440);
let vh = $state(860);
const dockX = (i: number) => vw / 2 + (i - 2) * Math.min(170, vw / 5.4);
const dockY = () => vh - 58;

onMount(() => {
  let alive = true;
  import("$lib/world/world").then(async ({ World }) => {
    if (!alive) return;
    try {
      world = new World(canvas, base, (h) => (hud = h));
      await world.init();
      const p = new URLSearchParams(location.search);
      if (p.has("auto")) await world.enter();
      const st = p.get("station");
      if (st) {
        await new Promise((r) => setTimeout(r, 300));
        await world.go(Number(st) - 1);
      }
    } catch (e) {
      error = String(e);
    }
  });
  const n = new URLSearchParams(location.search).get("nav");
  if (n && NAV_STYLES.some(([k]) => k === n)) nav = n as NavStyle;
  const size = () => {
    vw = window.innerWidth;
    vh = window.innerHeight;
  };
  size();
  window.addEventListener("resize", size);
  (window as unknown as { __hud: () => Hud }).__hud = () => hud;
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === "INPUT") {
      if (e.key === "Escape") (e.target as HTMLInputElement).blur();
      return;
    }
    if (world?.key(e)) e.preventDefault();
  };
  window.addEventListener("keydown", onKey);
  document.body.classList.add("world-mode");
  return () => {
    document.body.classList.remove("world-mode");
    alive = false;
    window.removeEventListener("keydown", onKey);
    world?.dispose();
  };
});

function move(e: PointerEvent) {
  const r = canvas.getBoundingClientRect();
  world?.setPointer(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
}
function toggleSound() {
  muted = !muted;
  world?.setMuted(muted);
}
const pips = (ci: string | undefined) => (ci ? ci.toLowerCase().split("") : ["c"]);
</script>

<svelte:head><title>EDH Playground (3D draft)</title></svelte:head>

<div class="world" class:station={hud.phase === "station"}>
	<canvas bind:this={canvas} onpointermove={move} onclick={() => world?.click()} onwheel={(e) => world?.wheel(e.deltaY)}></canvas>

	{#if hud.phase === "loading"}
		<div class="loading"><div class="bar" style="width:{hud.progress * 100}%"></div></div>
	{/if}

	{#if hud.phase === "gate"}
		<button class="gate" onclick={() => world?.enter()}>
			<span class="eyebrow">EDH Playground</span>
			<span class="press"><kbd>Space</kbd> to enter</span>
			<span class="small">Sound on. Tap anywhere on a phone.</span>
		</button>
	{/if}

	{#if hud.phase === "hall" || hud.phase === "station"}
		<header class="top">
			{#if hud.phase === "station"}
				<button class="brand" onclick={() => world?.home()}>
					<span class="mark-dot"></span>EDH Playground
					<span class="crumb">/ 0{hud.station + 1} {TABS[hud.station].name}</span>
				</button>
			{:else}<span></span>{/if}
			<div class="top-right">
				{#if hud.phase === "station"}<button class="ghost" onclick={() => world?.home()}><kbd>Esc</kbd> Hall</button>{/if}
				<button class="ghost" onclick={toggleSound} aria-pressed={!muted}>{muted ? "Sound off" : "Sound on"}</button>
			</div>
		</header>

		<nav class="minimap" aria-label="Areas">
			<svg viewBox="-60 -60 120 120" width="112" height="112">
				<polygon points={ANGLES.map((a) => `${Math.cos(a) * 42},${-Math.sin(a) * 42}`).join(" ")} class="pent" />
				<polygon points={[0, 2, 4, 1, 3].map((i) => `${Math.cos(ANGLES[i]) * 42},${-Math.sin(ANGLES[i]) * 42}`).join(" ")} class="star" />
				{#each ANGLES as a, i}
					<g class="node" class:on={hud.station === i} onclick={() => world?.go(i)} role="button" tabindex="0" aria-label={TABS[i].name} onkeydown={(e) => e.key === "Enter" && world?.go(i)}>
						<circle cx={Math.cos(a) * 42} cy={-Math.sin(a) * 42} r={hud.station === i ? 7 : 4.5} fill={ORB_COLORS[i]} />
						{#if hud.station === i}<circle cx={Math.cos(a) * 42} cy={-Math.sin(a) * 42} r="11" class="ring" />{/if}
					</g>
				{/each}
				<circle r="5" class="core" class:on={hud.phase === "hall"} onclick={() => world?.home()} role="button" tabindex="0" aria-label="Hall" onkeydown={(e) => e.key === "Enter" && world?.home()} />
			</svg>
		</nav>
	{/if}

	{#if hud.phase === "hall"}
		<div class="nav-{nav}">
		{#if nav === "glass" || nav === "line" || nav === "hud"}
			<svg class="callouts" aria-hidden="true">
				{#each hud.callouts as c (c.i)}
					{#if nav === "hud"}
						<polyline points="{c.x + c.side * 20},{c.y} {c.x + c.side * 40},{c.ly - 0} {c.lx + c.side * 46},{c.ly}" class:hover={c.hover} />
					{:else}
						<polyline points="{c.x + c.side * 18},{c.y} {c.lx},{c.ly} {c.lx + c.side * 46},{c.ly}" class:hover={c.hover} />
					{/if}
					{#if nav === "line"}<circle cx={c.x + c.side * 18} cy={c.y} r="2.6" class="dot" class:hover={c.hover} />{/if}
				{/each}
			</svg>
			{#each hud.callouts as c (c.i)}
				<button
					class="label"
					class:left={c.side < 0}
					class:hover={c.hover}
					style="left:{c.lx + c.side * 52}px; top:{c.ly}px"
					onclick={() => world?.go(c.i)}
					onpointerenter={() => world?.hoverOrb(c.i)}
					onpointerleave={() => world?.hoverOrb(-1)}
				>
					{#if nav === "hud"}<span class="br tl"></span><span class="br tr"></span><span class="br bl"></span><span class="br br2"></span>{/if}
					<span class="head"><span class="idx">0{c.i + 1}</span><span class="name">{TABS[c.i].name}</span></span>
					<span class="sub">{TABS[c.i].sub}</span>
				</button>
			{/each}
		{:else if nav === "ring"}
			<svg class="callouts rings">
				{#each hud.callouts as c (c.i)}
					{@const r = vw < 700 ? 30 : 46}
					<g class="ring-g" class:hover={c.hover} role="button" tabindex="0" aria-label={TABS[c.i].name}
						onclick={() => world?.go(c.i)} onkeydown={(e) => e.key === "Enter" && world?.go(c.i)}
						onpointerenter={() => world?.hoverOrb(c.i)} onpointerleave={() => world?.hoverOrb(-1)}>
						<circle cx={c.x} cy={c.y} r={r} class="hit" />
						<circle cx={c.x} cy={c.y} r={r - 8} class="orbit" style="transform-origin:{c.x}px {c.y}px" />
						<path id="arc{c.i}" d="M {c.x - r},{c.y} A {r},{r} 0 0 1 {c.x + r},{c.y}" fill="none" />
						<text class="arc-text"><textPath href="#arc{c.i}" startOffset="50%" text-anchor="middle">{TABS[c.i].name}</textPath></text>
						<text x={c.x} y={c.y + r + 14} class="ring-idx" text-anchor="middle">0{c.i + 1}</text>
						{#if c.hover}<text x={c.x} y={c.y + r + 30} class="ring-sub" text-anchor="middle">{TABS[c.i].sub}</text>{/if}
					</g>
				{/each}
			</svg>
		{:else if nav === "dock"}
			<svg class="callouts" aria-hidden="true">
				{#each hud.callouts as c (c.i)}
					{#if c.hover}<path d="M {dockX(c.i)},{dockY() - 26} C {dockX(c.i)},{(dockY() + c.y) / 2} {c.x},{(dockY() + c.y) / 2} {c.x},{c.y + 22}" class="hover link" />{/if}
					<text x={c.x} y={c.y - 30} class="orb-idx" class:hover={c.hover} text-anchor="middle">0{c.i + 1}</text>
				{/each}
			</svg>
			<div class="dock" role="tablist" aria-label="Areas">
				{#each TABS as t, i}
					{@const c = hud.callouts[i]}
					<button class="dock-item" class:hover={c?.hover} onclick={() => world?.go(i)} onpointerenter={() => world?.hoverOrb(i)} onpointerleave={() => world?.hoverOrb(-1)}>
						<span class="dot" style="background:{ORB_COLORS[i]}"></span>
						<span class="idx">0{i + 1}</span>
						<span class="name">{t.name}</span>
					</button>
				{/each}
			</div>
		{/if}
		</div>
		{#if nav !== "dock"}<p class="hint">Click an orb or press 1 to 5</p>{/if}
		<div class="nav-switch" role="group" aria-label="Nav style (draft)">
			<span>Nav style</span>
			{#each NAV_STYLES as [k, l]}<button class:on={nav === k} onclick={() => (nav = k)}>{l}</button>{/each}
		</div>
	{/if}

	{#if hud.phase === "station" && hud.station === 0}
		<div class="filters">
			<div class="row">
				<input class="q" bind:value={f.q} oninput={apply} placeholder="Search name or type" aria-label="Search your collection" />
				<span class="count">{shown} of 560</span>
				{#if active}<button class="clear" onclick={clearAll}>Clear</button>{/if}
				<div class="seg" role="group" aria-label="View">
					{#each [["vortex", "Vortex"], ["wall", "Wall"], ["curve", "Curve"]] as [m, label]}
						<button class:on={f.mode === m} onclick={() => { f.mode = m as Mode; apply(); }}>{label}</button>
					{/each}
				</div>
			</div>
			<div class="row chips">
				<span class="lbl">Fits</span>
				{#each ["w", "u", "b", "r", "g"] as k}
					<button class="gem gem-{k} pick" class:on={f.colors.includes(k)} aria-pressed={f.colors.includes(k)} aria-label={"Colour " + k} onclick={() => { f.colors = toggle(f.colors, k); apply(); }}><i class="ms ms-{k}"></i></button>
				{/each}
				<span class="sep"></span>
				{#each TYPES as t}
					<button class="chip" class:on={f.types.includes(t)} onclick={() => { f.types = toggle(f.types, t); apply(); }}>{t}</button>
				{/each}
			</div>
			<div class="row chips">
				<span class="lbl">Mana value</span>
				{#each MVS as m, i}
					<button class="chip num" class:on={f.mv.includes(i)} onclick={() => { f.mv = toggle(f.mv, i); apply(); }}>{m}</button>
				{/each}
				<span class="sep"></span>
				<select bind:value={f.maxPrice} onchange={apply} aria-label="Price">
					{#each PRICES as [l, v]}<option value={v}>{l}</option>{/each}
				</select>
				<select bind:value={f.sort} onchange={apply} aria-label="Sort">
					<option value="rank">Most played</option>
					<option value="price">Price, high first</option>
					<option value="mv">Mana value</option>
					<option value="name">Name</option>
				</select>
			</div>
		</div>
		{#if f.mode === "wall"}<p class="hint">Scroll to move through the wall</p>{/if}
		{#each hud.anchors as a}
			<div class="anchor" style="left:{a.x}px; top:{a.y}px"><span>{a.text}</span>{#if a.sub}<small>{a.sub}</small>{/if}</div>
		{/each}
	{/if}

	{#if hud.panel}
		{@const p = hud.panel}
		<aside class="panel">
			<h2>{p.title}</h2>
			{#if p.mc}<div class="cost"><ManaCost cost={p.mc} size="lg" /></div>{/if}
			<div class="gems" aria-label="Colour identity">
				{#each pips(p.ci) as k}<span class="gem gem-{k}"><i class="ms ms-{k}"></i></span>{/each}
			</div>
			<dl>
				{#each p.rows as [k, v]}<div><dt>{k}</dt><dd>{v}</dd></div>{/each}
			</dl>
			{#if p.text}<p class="text">{p.text}</p>{/if}
			<div class="actions">
				{#each p.actions as a, i}<button class:primary={i === 0} onclick={() => world?.panelAction(a)}>{a}</button>{/each}
			</div>
			{#if p.note}<p class="note">{p.note}</p>{/if}
		</aside>
	{/if}

	<div class="flash" class:on={!!hud.flash} style="--f:{hud.flash ?? 'transparent'}"></div>
	{#if error}<p class="error">{error}</p>{/if}
</div>

<style>
	:global(body.world-mode .site-header),
	:global(body.world-mode .site-nav),
	:global(body.world-mode .skip-link) {
		display: none !important;
	}
	.world {
		position: fixed;
		inset: 0;
		z-index: 1000;
		background: #06050a;
		color: #ece6da;
		font-family: "Inter Variable", system-ui, sans-serif;
		overflow: hidden;
		user-select: none;
	}
	canvas {
		width: 100%;
		height: 100%;
		display: block;
		touch-action: none;
	}
	button {
		font: inherit;
		color: inherit;
	}
	kbd {
		font: inherit;
		font-size: 0.7rem;
		letter-spacing: 0.08em;
		border: 1px solid rgba(255, 255, 255, 0.35);
		border-radius: 4px;
		padding: 0.1rem 0.4rem;
	}
	.loading {
		position: absolute;
		left: 50%;
		top: 50%;
		width: 220px;
		height: 1px;
		transform: translateX(-50%);
		background: rgba(255, 255, 255, 0.12);
	}
	.bar {
		height: 1px;
		background: #e8b56a;
		box-shadow: 0 0 8px #e8b56a;
		transition: width 0.4s;
	}
	.gate {
		position: absolute;
		inset: 0;
		background: none;
		border: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: flex-end;
		padding-bottom: 12vh;
		gap: 0.8rem;
		cursor: pointer;
	}
	.eyebrow {
		font-size: 0.75rem;
		letter-spacing: 0.4em;
		text-transform: uppercase;
		color: #e8b56a;
	}
	.press {
		font-size: 1.05rem;
		letter-spacing: 0.25em;
		text-transform: uppercase;
		animation: pulse 2.4s ease-in-out infinite;
	}
	.small {
		font-size: 0.72rem;
		opacity: 0.45;
		letter-spacing: 0.05em;
	}
	@keyframes pulse {
		50% {
			opacity: 0.45;
		}
	}
	.top {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 1.2rem 1.6rem;
		pointer-events: none;
	}
	.top > * {
		pointer-events: auto;
	}
	.brand {
		background: none;
		border: 0;
		font-size: 0.72rem;
		letter-spacing: 0.32em;
		text-transform: uppercase;
		display: flex;
		align-items: center;
		gap: 0.7rem;
		cursor: pointer;
	}
	.brand:disabled {
		cursor: default;
	}
	.mark-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: #ffd79a;
		box-shadow: 0 0 10px #ffb653;
	}
	.crumb {
		color: #e8b56a;
	}
	.top-right {
		display: flex;
		gap: 0.6rem;
	}
	.ghost {
		background: rgba(18, 16, 26, 0.45);
		backdrop-filter: blur(10px);
		border: 1px solid rgba(255, 255, 255, 0.12);
		border-radius: 999px;
		padding: 0.45rem 0.9rem;
		font-size: 0.72rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		cursor: pointer;
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}
	.ghost:hover {
		border-color: rgba(232, 181, 106, 0.6);
	}
	.callouts {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.callouts polyline {
		fill: none;
		stroke: rgba(255, 255, 255, 0.35);
		stroke-width: 1;
		transition: stroke 0.2s;
	}
	.callouts polyline.hover {
		stroke: #e8b56a;
	}
	.label {
		position: absolute;
		transform: translateY(-50%);
		background: rgba(8, 6, 12, 0.62);
		backdrop-filter: blur(8px);
		border: 1px solid rgba(255, 255, 255, 0.08);
		border-radius: 10px;
		text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
		text-align: left;
		cursor: pointer;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		padding: 0.45rem 0.8rem;
	}
	.label.left {
		transform: translate(-100%, -50%);
		text-align: right;
		align-items: flex-end;
	}
	.label .head {
		display: flex;
		gap: 0.5rem;
		align-items: baseline;
	}
	.label .idx {
		font-size: 0.62rem;
		color: #e8b56a;
		letter-spacing: 0.1em;
	}
	.label .name {
		font-size: 1rem;
		letter-spacing: 0.28em;
		text-transform: uppercase;
		font-weight: 450;
	}
	.label .sub {
		grid-column: 1 / -1;
		font-size: 0.7rem;
		letter-spacing: 0.06em;
		display: none;
		color: rgba(236, 230, 218, 0.7);
	}
	.label.hover,
	.label:hover {
		border-color: rgba(232, 181, 106, 0.55);
	}
	.label.hover .name,
	.label:hover .name {
		color: #f6d7a0;
	}
	.label.hover .sub,
	.label:hover .sub {
		display: block;
		margin-top: 0.2rem;
	}
	/* nav variants */
	.nav-line .label,
	.nav-hud .label {
		background: none;
		backdrop-filter: none;
		border: 0;
	}
	.nav-hud .label {
		text-shadow: 0 0 10px #000, 0 0 18px #000, 0 1px 2px #000;
	}
	.nav-line .label {
		text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
		padding: 0.35rem 0.4rem;
		isolation: isolate;
	}
	.nav-line .label::before {
		content: "";
		position: absolute;
		inset: -26px -48px;
		z-index: -1;
		background: radial-gradient(closest-side, rgba(5, 4, 9, 0.62), rgba(5, 4, 9, 0.35) 55%, transparent);
		transition: opacity 0.3s;
		pointer-events: none;
	}
	.nav-line .label.hover::before,
	.nav-line .label:hover::before {
		background: radial-gradient(closest-side, rgba(5, 4, 9, 0.72), rgba(5, 4, 9, 0.42) 55%, transparent);
	}
	.nav-line .label .name {
		font-weight: 600;
		font-size: 1.2rem;
		letter-spacing: 0.26em;
		color: #fffaf0;
	}
	.nav-line .label .idx {
		font-size: 0.72rem;
		font-weight: 600;
		color: #f0c98a;
	}
	.nav-line .label .sub {
		display: block;
		font-size: 0.78rem;
		letter-spacing: 0.08em;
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
			transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1) 0.05s,
			clip-path 0.55s cubic-bezier(0.6, 0, 0.2, 1) 0.08s;
	}
	.nav-line .label.left .sub {
		clip-path: inset(0 0 0 100%);
	}
	.nav-line .label {
		justify-content: start;
	}
	.nav-line .label.left {
		justify-content: end;
	}
	.nav-line .label.hover .sub,
	.nav-line .label:hover .sub {
		max-height: 1.6em;
		margin-top: 0.3rem;
		opacity: 1;
		transform: none;
		clip-path: inset(0 0 0 0);
	}
	.nav-line .label.hover .name,
	.nav-line .label:hover .name {
		color: #f6d7a0;
	}
	.nav-line :global(.callouts polyline) {
		stroke: rgba(255, 246, 228, 0.6);
		stroke-width: 1.2;
	}
	.nav-line .label::after {
		content: "";
		align-self: stretch;
		height: 1px;
		background: #e8b56a;
		transform: scaleX(0);
		transition: transform 0.25s;
		transform-origin: left;
	}
	.nav-line .label.left::after {
		transform-origin: right;
	}
	.nav-line .label.hover::after,
	.nav-line .label:hover::after {
		transform: scaleX(1);
	}
	.callouts .dot {
		fill: rgba(255, 246, 228, 0.85);
	}
	.callouts .dot.hover {
		fill: #e8b56a;
	}
	.nav-hud .label {
		padding: 0.55rem 0.9rem;
		font-family: ui-monospace, "SFMono-Regular", Menlo, monospace;
	}
	.nav-hud .label .name {
		font-family: "Inter Variable", system-ui, sans-serif;
	}
	.nav-hud .br {
		position: absolute;
		width: 9px;
		height: 9px;
		border-color: rgba(255, 255, 255, 0.55);
		border-style: solid;
		border-width: 0;
		transition: all 0.2s;
	}
	.nav-hud .tl { left: 0; top: 0; border-left-width: 1px; border-top-width: 1px; }
	.nav-hud .tr { right: 0; top: 0; border-right-width: 1px; border-top-width: 1px; }
	.nav-hud .bl { left: 0; bottom: 0; border-left-width: 1px; border-bottom-width: 1px; }
	.nav-hud .br2 { right: 0; bottom: 0; border-right-width: 1px; border-bottom-width: 1px; }
	.nav-hud .label.hover .br,
	.nav-hud .label:hover .br {
		border-color: #e8b56a;
		width: 14px;
		height: 14px;
	}
	.nav-hud .label.hover .tl, .nav-hud .label:hover .tl { left: -4px; top: -4px; }
	.nav-hud .label.hover .tr, .nav-hud .label:hover .tr { right: -4px; top: -4px; }
	.nav-hud .label.hover .bl, .nav-hud .label:hover .bl { left: -4px; bottom: -4px; }
	.nav-hud .label.hover .br2, .nav-hud .label:hover .br2 { right: -4px; bottom: -4px; }
	.rings {
		pointer-events: auto;
	}
	.ring-g {
		cursor: pointer;
	}
	.ring-g .hit {
		fill: transparent;
	}
	.ring-g .orbit {
		fill: none;
		stroke: rgba(255, 255, 255, 0.28);
		stroke-dasharray: 2 6;
		animation: spin 18s linear infinite;
	}
	.ring-g.hover .orbit {
		stroke: #e8b56a;
		stroke-dasharray: 14 6;
		animation-duration: 4s;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.arc-text {
		fill: #ece6da;
		font-size: 11px;
		letter-spacing: 0.32em;
		text-transform: uppercase;
		paint-order: stroke;
		stroke: rgba(0, 0, 0, 0.85);
		stroke-width: 3px;
	}
	.ring-g.hover .arc-text {
		fill: #f6d7a0;
	}
	.ring-idx,
	.orb-idx {
		fill: #e8b56a;
		font-size: 10px;
		letter-spacing: 0.15em;
		paint-order: stroke;
		stroke: rgba(0, 0, 0, 0.85);
		stroke-width: 3px;
	}
	.ring-sub {
		fill: rgba(236, 230, 218, 0.8);
		font-size: 11px;
		paint-order: stroke;
		stroke: rgba(0, 0, 0, 0.9);
		stroke-width: 3px;
	}
	.callouts .link {
		fill: none;
		stroke: #e8b56a;
		stroke-width: 1;
		stroke-dasharray: 3 4;
	}
	.dock {
		position: absolute;
		bottom: 1.4rem;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		gap: 0.25rem;
		background: rgba(14, 12, 20, 0.6);
		backdrop-filter: blur(14px);
		border: 1px solid rgba(255, 255, 255, 0.1);
		border-radius: 999px;
		padding: 0.35rem;
	}
	.dock-item {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		background: none;
		border: 0;
		border-radius: 999px;
		padding: 0.6rem 1.1rem;
		cursor: pointer;
		min-width: min(150px, 17vw);
		justify-content: center;
	}
	.dock-item .dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		box-shadow: 0 0 8px currentColor;
	}
	.dock-item .idx {
		font-size: 0.62rem;
		color: #e8b56a;
	}
	.dock-item .name {
		font-size: 0.78rem;
		letter-spacing: 0.18em;
		text-transform: uppercase;
	}
	.dock-item.hover,
	.dock-item:hover {
		background: rgba(232, 181, 106, 0.14);
	}
	.dock-item.hover .name,
	.dock-item:hover .name {
		color: #f6d7a0;
	}
	.nav-switch {
		position: absolute;
		left: 1.2rem;
		bottom: 1.2rem;
		display: flex;
		gap: 0.3rem;
		align-items: center;
		font-size: 0.62rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		background: rgba(14, 12, 20, 0.6);
		border: 1px dashed rgba(255, 255, 255, 0.2);
		border-radius: 8px;
		padding: 0.3rem 0.4rem;
	}
	.nav-switch span {
		opacity: 0.5;
		margin-right: 0.2rem;
	}
	.nav-switch button {
		background: none;
		border: 1px solid transparent;
		border-radius: 5px;
		padding: 0.2rem 0.45rem;
		cursor: pointer;
		font-size: 0.62rem;
		letter-spacing: 0.1em;
		text-transform: uppercase;
	}
	.nav-switch button.on {
		border-color: #e8b56a;
		color: #f6d7a0;
	}
	.hint {
		position: absolute;
		bottom: 1.6rem;
		left: 50%;
		transform: translateX(-50%);
		font-size: 0.7rem;
		letter-spacing: 0.3em;
		text-transform: uppercase;
		color: rgba(232, 181, 106, 0.8);
		margin: 0;
	}
	.minimap {
		position: absolute;
		right: 1.2rem;
		bottom: 1.2rem;
	}
	.pent {
		fill: none;
		stroke: rgba(232, 181, 106, 0.45);
	}
	.star {
		fill: none;
		stroke: rgba(232, 181, 106, 0.18);
	}
	.node {
		cursor: pointer;
	}
	.ring {
		fill: none;
		stroke: rgba(255, 255, 255, 0.7);
	}
	.core {
		fill: #2a2230;
		stroke: #e8b56a;
		cursor: pointer;
	}
	.core.on {
		fill: #ffd79a;
	}
	.filters {
		position: absolute;
		top: 4rem;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		align-items: center;
		width: min(920px, 94vw);
	}
	.filters .row {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		flex-wrap: wrap;
		justify-content: center;
		background: rgba(18, 16, 26, 0.5);
		backdrop-filter: blur(12px);
		border: 1px solid rgba(255, 255, 255, 0.1);
		border-radius: 999px;
		padding: 0.35rem 0.5rem 0.35rem 1rem;
	}
	.filters .chips {
		padding: 0.3rem 0.6rem;
	}
	.q {
		background: none;
		border: 0;
		outline: none;
		color: inherit;
		font: inherit;
		width: min(34vw, 300px);
		font-size: 0.9rem;
	}
	.lbl {
		font-size: 0.6rem;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		color: rgba(236, 230, 218, 0.5);
		margin-right: 0.2rem;
	}
	.sep {
		width: 1px;
		height: 18px;
		background: rgba(255, 255, 255, 0.12);
		margin: 0 0.2rem;
	}
	.chip {
		background: transparent;
		border: 1px solid rgba(255, 255, 255, 0.12);
		border-radius: 999px;
		padding: 0.25rem 0.65rem;
		font-size: 0.72rem;
		cursor: pointer;
		color: rgba(236, 230, 218, 0.8);
	}
	.chip.num {
		min-width: 2rem;
	}
	.chip:hover {
		border-color: rgba(232, 181, 106, 0.5);
	}
	.chip.on {
		background: rgba(232, 181, 106, 0.18);
		border-color: #e8b56a;
		color: #f6dcaa;
	}
	.gem.pick {
		border: 0;
		cursor: pointer;
		opacity: 0.4;
		transform: scale(0.85);
		transition: opacity 0.15s, transform 0.15s;
		width: 26px;
		height: 26px;
		padding: 0;
	}
	.gem.pick.on,
	.gem.pick:hover {
		opacity: 1;
		transform: scale(1);
	}
	.seg {
		display: flex;
		border: 1px solid rgba(255, 255, 255, 0.12);
		border-radius: 999px;
		overflow: hidden;
		margin-left: 0.3rem;
	}
	.seg button {
		background: transparent;
		border: 0;
		padding: 0.35rem 0.8rem;
		font-size: 0.68rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		cursor: pointer;
		color: rgba(236, 230, 218, 0.7);
	}
	.seg button.on {
		background: linear-gradient(180deg, #f1cd8c, #c8914a);
		color: #1a1208;
		font-weight: 600;
	}
	select {
		background: transparent;
		color: inherit;
		border: 1px solid rgba(255, 255, 255, 0.12);
		border-radius: 999px;
		padding: 0.25rem 0.6rem;
		font: inherit;
		font-size: 0.72rem;
	}
	select option {
		background: #16131e;
	}
	.clear {
		background: none;
		border: 0;
		font-size: 0.68rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: #e8b56a;
		cursor: pointer;
	}
	.anchor {
		position: absolute;
		transform: translate(-50%, 0);
		text-align: center;
		pointer-events: none;
		display: flex;
		flex-direction: column;
		align-items: center;
	}
	.anchor span {
		font-size: 0.95rem;
		letter-spacing: 0.1em;
		color: #f0c98a;
	}
	.anchor small {
		font-size: 0.62rem;
		letter-spacing: 0.14em;
		color: rgba(236, 230, 218, 0.55);
	}
	.search {
		position: absolute;
		top: 4.2rem;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 0.8rem;
		background: rgba(18, 16, 26, 0.5);
		backdrop-filter: blur(12px);
		border: 1px solid rgba(255, 255, 255, 0.12);
		border-radius: 999px;
		padding: 0.35rem 0.5rem 0.35rem 1.1rem;
	}
	.search input {
		background: none;
		border: 0;
		outline: none;
		color: inherit;
		font: inherit;
		width: min(46vw, 320px);
		font-size: 0.9rem;
	}
	.count {
		font-size: 0.68rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #e8b56a;
		padding-right: 0.6rem;
	}
	.panel {
		position: absolute;
		right: 2rem;
		top: 50%;
		transform: translateY(-50%);
		width: min(380px, 86vw);
		background: linear-gradient(160deg, rgba(36, 32, 46, 0.72), rgba(16, 14, 22, 0.82));
		backdrop-filter: blur(18px);
		border: 1px solid rgba(255, 255, 255, 0.1);
		border-radius: 18px;
		padding: 1.8rem 1.7rem 1.5rem;
		box-shadow: 0 30px 80px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.06);
		animation: rise 0.45s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translate(24px, -50%);
		}
	}
	.panel h2 {
		margin: 0;
		font-family: inherit;
		font-size: 1.45rem;
		font-weight: 500;
		letter-spacing: 0.02em;
		line-height: 1.2;
	}
	.cost {
		margin-top: 0.6rem;
	}
	.gems {
		display: flex;
		gap: 0.5rem;
		margin: 1rem 0 1.1rem;
	}
	.gem {
		width: 30px;
		height: 30px;
		display: grid;
		place-items: center;
		clip-path: polygon(30% 0, 70% 0, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0 70%, 0 30%);
		background: radial-gradient(circle at 35% 30%, rgba(255, 255, 255, 0.9), var(--g) 45%, color-mix(in srgb, var(--g) 40%, black));
		font-size: 0.85rem;
		color: rgba(0, 0, 0, 0.65);
	}
	.gem-w { --g: #f3e6c4; }
	.gem-u { --g: #3d7fe8; }
	.gem-b { --g: #6f4a96; color: rgba(255, 255, 255, 0.75); }
	.gem-r { --g: #e2452c; }
	.gem-g { --g: #2fa04a; }
	.gem-c { --g: #a9a3a0; }
	dl {
		margin: 0;
		border-top: 1px solid rgba(255, 255, 255, 0.08);
	}
	dl div {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.62rem 0;
		border-bottom: 1px solid rgba(255, 255, 255, 0.08);
	}
	dt {
		font-size: 0.66rem;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		color: rgba(236, 230, 218, 0.55);
		align-self: center;
	}
	dd {
		margin: 0;
		font-size: 0.88rem;
		color: #f0c98a;
		text-align: right;
	}
	.text {
		font-size: 0.8rem;
		line-height: 1.5;
		color: rgba(236, 230, 218, 0.72);
		margin: 1rem 0 0;
		white-space: pre-line;
		max-height: 7.5em;
		overflow: hidden;
	}
	.actions {
		display: flex;
		gap: 0.6rem;
		margin-top: 1.3rem;
	}
	.actions button {
		flex: 1;
		border-radius: 999px;
		padding: 0.7rem 1rem;
		font-size: 0.72rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		cursor: pointer;
		background: transparent;
		border: 1px solid rgba(232, 181, 106, 0.55);
	}
	.actions button.primary {
		background: linear-gradient(180deg, #f1cd8c, #c8914a);
		color: #1a1208;
		border-color: transparent;
		font-weight: 600;
	}
	.note {
		margin: 0.9rem 0 0;
		font-size: 0.7rem;
		color: rgba(236, 230, 218, 0.45);
	}
	.flash {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: radial-gradient(circle at 50% 50%, white, var(--f) 35%, black 90%);
		opacity: 0;
		transition: opacity 0.3s ease;
	}
	.flash.on {
		opacity: 1;
	}
	.error {
		position: absolute;
		bottom: 1rem;
		left: 1rem;
		color: #ff8a7a;
		font-size: 0.8rem;
	}
	@media (max-width: 700px) {
		.panel {
			right: 50%;
			top: auto;
			bottom: 1rem;
			transform: translateX(50%);
			padding: 1.2rem;
		}
		.text {
			display: none;
		}
		.label .name {
			font-size: 0.78rem;
			letter-spacing: 0.18em;
		}
		.minimap {
			display: none;
		}
	}
</style>
