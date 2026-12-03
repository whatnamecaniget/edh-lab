<script lang="ts">
import type { Pip } from "$lib/cards";

let {
  title,
  line,
  core,
  cta,
}: {
  title: string;
  line: string;
  core: string;
  cta?: { href: string; label: string };
} = $props();

const order: Pip[] = ["w", "u", "b", "r", "g"];
// WUBRG pentagon, as printed on the back of every colour wheel.
const points = order.map((p, i) => {
  const a = (-90 + i * 72) * (Math.PI / 180);
  return { p, x: Math.cos(a).toFixed(3), y: Math.sin(a).toFixed(3) };
});
</script>

<section class="panel empty" aria-labelledby="empty-title">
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
	<span class="badge">Coming soon</span>
	<h2 id="empty-title">{title}</h2>
	<p>{line}</p>
	{#if cta}
		<a class="btn" href={cta.href}>{cta.label}</a>
	{/if}
</section>
