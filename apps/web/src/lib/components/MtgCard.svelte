<script lang="ts">
import { onMount } from "svelte";
import { type Pip, type ShowcaseCard, scryfallImage } from "$lib/cards";
import Mana from "./Mana.svelte";

let { card, priority = false }: { card: ShowcaseCard; priority?: boolean } = $props();

let loaded = $state(false);
let failed = $state(false);
let img: HTMLImageElement | undefined = $state();

// The image may finish (or fail) before hydration attaches the handlers.
onMount(() => {
  if (img?.complete) {
    if (img.naturalWidth > 0) loaded = true;
    else failed = true;
  }
});

const colour: Record<Pip, string> = {
  w: "#a59a6a",
  u: "#1f5f99",
  b: "#3a2f3d",
  r: "#a3302a",
  g: "#1d6c43",
};
const bg = $derived.by(() => {
  const cs = card.colors.map((c) => colour[c]);
  if (cs.length === 1) return `linear-gradient(165deg, ${cs[0]}, #0b1210 130%)`;
  const stops = cs.map((c, i) => `${c} ${Math.round((i / (cs.length - 1)) * 100)}%`).join(", ");
  return `linear-gradient(150deg, ${stops})`;
});
</script>

<div class="mtg-card">
	{#if !loaded}
		<div class="placeholder" style:--ph-bg={bg} data-testid="card-placeholder" data-failed={failed}>
			<p class="placeholder-name">{card.name}</p>
			<div class="placeholder-art"><i class="ms ms-{card.colors[0]} ms-cost"></i></div>
			<p class="placeholder-type">
				<span>{card.type.split(',')[0]}</span>
				<Mana symbols={card.colors} />
			</p>
		</div>
	{/if}
	{#if !failed}
		<img
			bind:this={img}
			src={scryfallImage(card.name)}
			alt={card.name}
			width="488"
			height="680"
			loading={priority ? 'eager' : 'lazy'}
			decoding="async"
			fetchpriority="low"
			style:opacity={loaded ? 1 : 0}
			onload={() => (loaded = true)}
			onerror={() => (failed = true)}
		/>
	{/if}
</div>
