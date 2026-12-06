<script lang="ts">
import { onMount } from "svelte";
import Panel from "$lib/components/Panel.svelte";
import { loadChunk } from "$lib/stale";
import { type ChartData, pct, readoutText } from "./deck-source";

let { charts }: { charts: ChartData[] } = $props();

/** Plot builds real SVG, so it loads in the browser only, after the first paint. */
type PlotModule = typeof import("@observablehq/plot");
let plot = $state.raw<PlotModule | null>(null);
onMount(() => {
  void loadChunk(() => import("@observablehq/plot"))
    .then((m) => {
      plot = m;
    })
    .catch(() => {});
});

const COLOURS = ["var(--accent)", "var(--info)"];
const DASH = [undefined, "6 4"] as const;
const HEIGHT = 200;
const MARGIN = { top: 12, right: 14, bottom: 36, left: 44 };

/** Selected point (index) per chart, set by pointer or keyboard. -1 = none. */
let cursors = $state<Record<string, number>>({});

const hint = (c: ChartData): string =>
  c.series.some((s) => s.interval)
    ? "Point at the chart, or focus it and use the arrow keys, to read a value with its 95% interval."
    : "Point at the chart, or focus it and use the arrow keys, to read each value.";

const label = (c: ChartData): string =>
  `${c.title}. ${c.sub} ${c.series.some((s) => s.interval) ? "Each value has a 95% interval." : ""} Use the left and right arrow keys to read each point.`;

interface Arg {
  data: ChartData;
  cursor: number;
  set: (i: number) => void;
  plot: PlotModule | null;
}

/** Draws one chart into `node`, and turns pointer and arrow-key movement into a selected point. */
function drawChart(node: HTMLElement, arg: Arg) {
  let a = arg;
  let width = 0;
  let alive = true;
  let scale: { domain: unknown[]; range: number[] } | null = null;
  const host = document.createElement("div");
  host.className = "svg-host";
  node.append(host);

  const draw = (): void => {
    const p = a.plot;
    if (!p || !alive || width < 40) return;
    const { data, cursor } = a;
    const labels = data.series[0]?.points.map((pt) => pt.x) ?? [];
    const isPct = data.unit === "pct";
    const marks: unknown[] = [];

    if (data.kind === "bars") {
      const rows = (data.series[0]?.points ?? []).map((pt, i) => ({ ...pt, i }));
      marks.push(
        p.barY(rows, {
          x: "x",
          y: "y",
          fill: "var(--accent)",
          fillOpacity: (d: { i: number }) => (cursor < 0 || d.i === cursor ? 0.95 : 0.55),
          rx: 3,
        }),
        p.ruleX(rows, { x: "x", y1: "lo", y2: "hi", stroke: "var(--text)", strokeWidth: 1.5 }),
        p.ruleY([0], { stroke: "var(--line-strong)" }),
      );
    } else {
      data.series.forEach((s, si) => {
        const colour = COLOURS[si % COLOURS.length] as string;
        const rows = s.points.map((pt) => ({ ...pt, t: Number(pt.x) }));
        if (s.interval) {
          marks.push(p.areaY(rows, { x: "t", y1: "lo", y2: "hi", fill: colour, fillOpacity: 0.18 }));
        }
        marks.push(
          p.lineY(rows, {
            x: "t",
            y: "y",
            stroke: colour,
            strokeWidth: 2.25,
            ...(DASH[si] ? { strokeDasharray: DASH[si] } : {}),
          }),
        );
        marks.push(p.dot(rows, { x: "t", y: "y", fill: colour, r: 2.5 }));
        const sel = rows[cursor];
        if (sel) marks.push(p.dot([sel], { x: "t", y: "y", fill: colour, stroke: "var(--text)", r: 5 }));
      });
      const sel = Number(labels[cursor]);
      if (cursor >= 0 && Number.isFinite(sel)) {
        marks.push(p.ruleX([sel], { stroke: "var(--line-strong)", strokeDasharray: "3 3" }));
      }
      marks.push(p.ruleY([0], { stroke: "var(--line-strong)" }));
    }

    const n = labels.length;
    const chart = p.plot({
      width,
      height: HEIGHT,
      marginTop: MARGIN.top,
      marginRight: MARGIN.right,
      marginBottom: MARGIN.bottom,
      marginLeft: MARGIN.left,
      style: { background: "transparent", color: "var(--muted)", fontSize: "12px" },
      x:
        data.kind === "bars"
          ? { domain: labels, label: data.xTitle, labelAnchor: "center", tickSize: 0 }
          : {
              type: "linear",
              domain: [1, Math.max(2, n)],
              label: data.xTitle,
              labelAnchor: "center",
              tickSize: 0,
              ticks: Array.from({ length: n }, (_, i) => i + 1).filter(
                (t) => n <= 10 || t % 2 === 0 || t === 1,
              ),
              tickFormat: "d",
            },
      y: isPct
        ? {
            domain: [0, 1],
            grid: true,
            tickSize: 0,
            ticks: 4,
            label: null,
            tickFormat: (d: number) => pct(d),
          }
        : { grid: true, tickSize: 0, ticks: 4, label: null, zero: true, nice: true },
      marks: marks as never[],
    });
    // The wrapper carries the text alternative; Plot's own group labels are noise.
    for (const el of chart.querySelectorAll("[aria-label]")) el.removeAttribute("aria-label");
    chart.setAttribute("aria-hidden", "true");
    const sc = (
      chart as unknown as { scale(name: string): { domain: unknown[]; range: number[] } | undefined }
    ).scale("x");
    scale = sc ?? null;
    host.replaceChildren(chart);
  };

  const indexAt = (clientX: number): number => {
    const svg = host.querySelector("svg");
    const n = a.data.series[0]?.points.length ?? 0;
    if (!svg || !scale || n === 0) return -1;
    const px = clientX - svg.getBoundingClientRect().left;
    const [r0, r1] = scale.range as [number, number];
    if (a.data.kind === "bars") {
      const i = Math.floor(((px - r0) / (r1 - r0)) * n);
      return Math.max(0, Math.min(n - 1, i));
    }
    const [d0, d1] = scale.domain as [number, number];
    const t = d0 + ((px - r0) / (r1 - r0)) * (d1 - d0);
    return Math.max(0, Math.min(n - 1, Math.round(t) - 1));
  };

  const onMove = (e: PointerEvent): void => {
    const i = indexAt(e.clientX);
    if (i >= 0 && i !== a.cursor) a.set(i);
  };
  const onKey = (e: KeyboardEvent): void => {
    const n = a.data.series[0]?.points.length ?? 0;
    const cur = a.cursor;
    let next = cur;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") next = Math.min(n - 1, cur + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = Math.max(0, cur < 0 ? 0 : cur - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else if (e.key === "Escape") next = -1;
    else return;
    e.preventDefault();
    if (next !== cur) a.set(next);
  };
  const onFocus = (): void => {
    if (a.cursor < 0) a.set(0);
  };

  node.addEventListener("pointermove", onMove);
  node.addEventListener("pointerdown", onMove);
  node.addEventListener("keydown", onKey);
  node.addEventListener("focus", onFocus);
  const ro = new ResizeObserver(() => {
    const w = Math.floor(node.clientWidth);
    if (w !== width) {
      width = w;
      draw();
    }
  });
  ro.observe(node);

  return {
    update(next: Arg) {
      a = next;
      draw();
    },
    destroy() {
      alive = false;
      ro.disconnect();
      node.removeEventListener("pointermove", onMove);
      node.removeEventListener("pointerdown", onMove);
      node.removeEventListener("keydown", onKey);
      node.removeEventListener("focus", onFocus);
    },
  };
}
</script>

<div class="charts" data-testid="goldfish-charts">
	{#each charts as c (c.id)}
		{@const cur = cursors[c.id] ?? -1}
		<Panel as="section" aria-labelledby="chart-{c.id}" data-testid="chart-{c.id}">
			<h3 id="chart-{c.id}">{c.title}</h3>
			<p class="sub">{c.sub}</p>
			{#if c.series.length > 1}
				<ul class="legend" aria-label="Lines">
					{#each c.series as s, i (s.name)}
						<li><i class="swatch" class:dashed={i === 1} style:--c={COLOURS[i % COLOURS.length]}></i>{s.name}</li>
					{/each}
				</ul>
			{/if}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				class="plot"
				role="group"
				tabindex="0"
				aria-label={label(c)}
				use:drawChart={{ data: c, cursor: cur, set: (i: number) => (cursors[c.id] = i), plot }}
			></div>
			<p class="readout" aria-live="polite" data-testid="readout-{c.id}">{cur >= 0 ? readoutText(c, cur) : hint(c)}</p>
		</Panel>
	{/each}
</div>

<style>
	.charts { display: grid; gap: var(--space-5); grid-template-columns: 1fr; }
	h3 { margin: 0; font-size: var(--text-lg); font-family: var(--font-display); }
	.sub { margin: 0.2rem 0 var(--space-3); font-size: var(--text-sm); color: var(--muted); }
	.plot { min-height: 200px; border-radius: var(--radius-sm); touch-action: pan-y; }
	.plot :global(.svg-host svg) { display: block; max-width: 100%; }
	.readout {
		margin: var(--space-2) 0 0;
		min-height: 2.6em;
		font-size: var(--text-sm);
		color: var(--text);
		font-variant-numeric: tabular-nums;
	}
	.legend { display: flex; flex-wrap: wrap; gap: var(--space-4); list-style: none; margin: 0 0 var(--space-2); padding: 0; font-size: var(--text-sm); }
	.legend li { display: inline-flex; align-items: center; gap: 0.4rem; }
	.swatch { display: inline-block; width: 1.4rem; height: 0; border-top: 3px solid var(--c); }
	.swatch.dashed { border-top-style: dashed; }
	@media (min-width: 768px) {
		.charts { grid-template-columns: 1fr 1fr; }
	}
</style>
