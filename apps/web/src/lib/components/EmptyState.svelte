<script lang="ts">
import type { Pip } from "$lib/cards";
import Button from "./Button.svelte";
import Chip from "./Chip.svelte";
import Panel from "./Panel.svelte";

let {
  title,
  line,
  core,
  cta,
  soon = true,
}: {
  title: string;
  line: string;
  core: string;
  cta?: { href: string; label: string };
  /** Show the Coming soon chip. Turn off for pages that are live. */
  soon?: boolean;
} = $props();

const order: Pip[] = ["w", "u", "b", "r", "g"];
// WUBRG pentagon, as printed on the back of every colour wheel.
const points = order.map((p, i) => {
  const a = (-90 + i * 72) * (Math.PI / 180);
  return { p, x: Math.cos(a).toFixed(3), y: Math.sin(a).toFixed(3) };
});
</script>

<Panel as="section" padded={false} class="empty" aria-labelledby="empty-title">
	<div class="sigil" aria-hidden="true">
		<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="0.6">
			<circle cx="50" cy="50" r="46" stroke-dasharray="1.5 2.5" />
			<circle cx="50" cy="50" r="30" />
			<polygon points="50,20 78.5,40.7 67.6,74.3 32.4,74.3 21.5,40.7" />
		</svg>
		{#each points as pt (pt.p)}
			<i class="ms ms-{pt.p} ms-cost" style:--x={pt.x} style:--y={pt.y}></i>
		{/each}
		<i class="ms ms-{core} core"></i>
	</div>
	{#if soon}<Chip tone="accent">Coming soon</Chip>{/if}
	<h2 id="empty-title">{title}</h2>
	<p>{line}</p>
	{#if cta}
		<Button href={cta.href}>{cta.label}</Button>
	{/if}
</Panel>
