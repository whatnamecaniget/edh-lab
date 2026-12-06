<script lang="ts">
import { type BuildStats, COLOUR_ORDER, CURVE_MAX } from "@edh-lab/core";
import { onMount } from "svelte";
import Panel from "$lib/components/Panel.svelte";
import { loadChunk } from "$lib/stale";

let { stats, identity }: { stats: BuildStats; identity: string } = $props();

const NAMES = { W: "White", U: "Blue", B: "Black", R: "Red", G: "Green" } as const;
const curveLabels = Array.from({ length: CURVE_MAX + 1 }, (_, i) => (i === CURVE_MAX ? `${i}+` : String(i)));

const colours = $derived(COLOUR_ORDER.filter((c) => identity.includes(c)));
const curveText = $derived(
  `Mana curve of ${stats.nonlands} spells: ${stats.curve.map((n, i) => `${n} at ${curveLabels[i]}`).join(", ")}.`,
);
const sourcesText = $derived(
  colours.length === 0
    ? "Colourless deck: no coloured mana is needed."
    : `Coloured mana sources: ${colours.map((c) => `${NAMES[c]} ${stats.colourSources[c]} lands, ${stats.pips[c]} symbols`).join("; ")}.`,
);

let curveEl: HTMLDivElement | undefined = $state();
let sourcesEl: HTMLDivElement | undefined = $state();
let curveW = $state(320);
let sourcesW = $state(320);
let themeTick = $state(0);

// Plot builds real SVG, so it loads in the browser only and on first render of a deck.
type PlotModule = typeof import("@observablehq/plot");
let plot = $state.raw<PlotModule | null>(null);

onMount(() => {
  void loadChunk(() => import("@observablehq/plot"))
    .then((m) => {
      plot = m;
    })
    .catch(() => {});
  // The colours are CSS variables, so a theme switch needs no redraw; this only covers the mana colours.
  const mo = new MutationObserver(() => themeTick++);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => mo.disconnect();
});

/** The wrapper carries the text alternative; Plot's own group labels are noise inside role="img". */
const plain = <T extends Element>(chart: T): T => {
  for (const el of chart.querySelectorAll("[aria-label]")) el.removeAttribute("aria-label");
  chart.setAttribute("aria-hidden", "true");
  return chart;
};

const css = (name: string, fallback: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

$effect(() => {
  if (!plot || !curveEl) return;
  const rows = stats.curve.map((n, i) => ({ mv: curveLabels[i] as string, n }));
  const chart = plot.plot({
    width: curveW,
    height: 190,
    marginLeft: 30,
    marginBottom: 32,
    style: { background: "transparent", color: "var(--muted)", fontSize: "12px" },
    x: { domain: curveLabels, label: "Mana value", labelAnchor: "center", tickSize: 0 },
    y: { label: null, grid: true, tickSize: 0, ticks: 4 },
    marks: [
      plot.barY(rows, { x: "mv", y: "n", fill: "var(--accent)", rx: 3 }),
      plot.text(rows, {
        x: "mv",
        y: "n",
        text: (d: { n: number }) => (d.n ? String(d.n) : ""),
        dy: -8,
        fill: "var(--text)",
      }),
      plot.ruleY([0], { stroke: "var(--line-strong)" }),
    ],
  });
  curveEl.replaceChildren(plain(chart));
});

$effect(() => {
  void themeTick;
  if (!plot || !sourcesEl || colours.length === 0) {
    sourcesEl?.replaceChildren();
    return;
  }
  const fills: Record<string, string> = {
    W: css("--mana-w", "#f8f5d9"),
    U: css("--mana-u", "#3a8fd6"),
    B: css("--mana-b", "#5b4a52"),
    R: css("--mana-r", "#d8453a"),
    G: css("--mana-g", "#1f9a5b"),
  };
  const rows = colours.map((c) => ({ c: NAMES[c], key: c, n: stats.colourSources[c], pips: stats.pips[c] }));
  const chart = plot.plot({
    width: sourcesW,
    height: 190,
    marginLeft: 30,
    marginBottom: 32,
    style: { background: "transparent", color: "var(--muted)", fontSize: "12px" },
    x: { domain: rows.map((r) => r.c), label: null, tickSize: 0 },
    y: { label: null, grid: true, tickSize: 0, ticks: 4 },
    marks: [
      plot.barY(rows, {
        x: "c",
        y: "n",
        fill: (d: { key: string }) => fills[d.key],
        stroke: "var(--line-strong)",
        rx: 3,
      }),
      plot.text(rows, { x: "c", y: "n", text: "n", dy: -8, fill: "var(--text)" }),
      plot.ruleY([0], { stroke: "var(--line-strong)" }),
    ],
  });
  sourcesEl.replaceChildren(plain(chart));
});
</script>

<div class="charts" data-testid="charts">
	<Panel as="section" aria-labelledby="curve-h">
		<h3 id="curve-h">Mana curve</h3>
		<p class="sub">Spells by mana value. Average {stats.averageMv.toFixed(2)}.</p>
		<div class="plot" role="img" aria-label={curveText} bind:clientWidth={curveW}>
			<div bind:this={curveEl} class="inner"></div>
		</div>
	</Panel>
	<Panel as="section" aria-labelledby="src-h">
		<h3 id="src-h">Colour sources</h3>
		{#if colours.length === 0}
			<p class="sub">This deck is colourless, so no coloured mana is needed.</p>
		{:else}
			<p class="sub">Lands that make each colour. Symbols in spell costs: {colours.map((c) => `${NAMES[c]} ${stats.pips[c]}`).join(', ')}.</p>
		{/if}
		<div class="plot" role="img" aria-label={sourcesText} bind:clientWidth={sourcesW}>
			<div bind:this={sourcesEl} class="inner"></div>
		</div>
	</Panel>
</div>

<style>
	.charts { display: grid; gap: var(--space-5); grid-template-columns: 1fr; }
	h3 { margin: 0; font-size: var(--text-lg); font-family: var(--font-display); }
	.sub { margin: 0.2rem 0 var(--space-3); font-size: var(--text-sm); color: var(--muted); }
	.plot { min-height: 190px; }
	.inner :global(svg) { display: block; max-width: 100%; }
	@media (min-width: 768px) {
		.charts { grid-template-columns: 1fr 1fr; }
	}
</style>
