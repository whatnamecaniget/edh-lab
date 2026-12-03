<script lang="ts">
import { onMount } from "svelte";
import { type Pip, scryfallImage } from "$lib/cards";
import Mana from "./Mana.svelte";

type Props = {
  name: string;
  type?: string;
  colors?: Pip[];
  /** Scryfall image URL, used unaltered. Defaults to the named-card redirect. */
  src?: string;
  foil?: boolean;
  qty?: number;
  priceEur?: number;
  priority?: boolean;
  /** Force the placeholder (loading or missing image) for showcase and tests. */
  noImage?: boolean;
};

let {
  name,
  type = "",
  colors = [],
  src,
  foil = false,
  qty,
  priceEur,
  priority = false,
  noImage = false,
}: Props = $props();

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
  if (colors.length === 0) return "linear-gradient(165deg, #6d7778, #0b1210 130%)";
  const cs = colors.map((c) => colour[c]);
  if (cs.length === 1) return `linear-gradient(165deg, ${cs[0]}, #0b1210 130%)`;
  const stops = cs.map((c, i) => `${c} ${Math.round((i / (cs.length - 1)) * 100)}%`).join(", ");
  return `linear-gradient(150deg, ${stops})`;
});
const price = $derived(
  priceEur === undefined
    ? undefined
    : new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(priceEur),
);
const showImage = $derived(!noImage && !failed);
</script>

<div class="mtg-card" class:foil>
	{#if !loaded}
		<div class="placeholder" style:--ph-bg={bg} data-testid="card-placeholder" data-failed={failed}>
			<p class="placeholder-name">{name}</p>
			<div class="placeholder-art"><i class="ms ms-{colors[0] ?? 'c'} ms-cost"></i></div>
			<p class="placeholder-type">
				<span>{type.split(',')[0]}</span>
				{#if colors.length}<Mana symbols={colors} />{/if}
			</p>
		</div>
	{/if}
	{#if showImage}
		<img
			bind:this={img}
			src={src ?? scryfallImage(name)}
			alt={name}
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
	{#if foil}<span class="sheen" aria-hidden="true"></span>{/if}
	{#if qty !== undefined}<span class="qty" aria-label="Quantity {qty}">×{qty}</span>{/if}
	{#if price}<span class="price">{price}</span>{/if}
</div>

<style>
	.mtg-card {
		position: relative;
		aspect-ratio: 488 / 680;
		border-radius: 4.75% / 3.4%;
		overflow: hidden;
		background: #111;
		container-type: inline-size;
		box-shadow: 0 0 0 1px rgb(0 0 0 / 0.6), 0 24px 40px -14px rgb(0 0 0 / 0.75), 0 6px 12px -4px rgb(0 0 0 / 0.5);
	}
	img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.sheen {
		position: absolute;
		inset: 0;
		pointer-events: none;
		mix-blend-mode: color-dodge;
		opacity: 0.4;
		background: linear-gradient(115deg, transparent 20%, #ff7ad9 35%, #ffe27a 45%, #7affc8 55%, #7ab8ff 65%, transparent 80%);
		background-size: 250% 100%;
		background-position: 0% 0;
		transition: background-position 0.8s ease;
	}
	.mtg-card:hover .sheen {
		background-position: 100% 0;
	}
	.qty,
	.price {
		position: absolute;
		z-index: 2;
		font-weight: 700;
		font-size: clamp(0.65rem, 6cqw, 0.9rem);
		line-height: 1;
		padding: 0.3em 0.55em;
		color: #fff;
		background: rgb(8 14 12 / 0.88);
		border: 1px solid rgb(255 255 255 / 0.35);
		font-variant-numeric: tabular-nums;
	}
	.qty {
		top: 5%;
		right: 5%;
		border-radius: 999px;
	}
	.price {
		bottom: 5%;
		left: 5%;
		border-radius: 0.4rem;
		color: #f2d58c;
	}

	.placeholder {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		padding: 5.5%;
		color: #f4efe0;
		background: var(--ph-bg);
		container-type: inline-size;
	}
	.placeholder::before {
		content: "";
		position: absolute;
		inset: 2.5%;
		border-radius: 4% / 2.9%;
		border: 1px solid rgb(230 192 104 / 0.55);
		box-shadow: inset 0 0 0 3px rgb(0 0 0 / 0.25);
		pointer-events: none;
	}
	.placeholder-name {
		position: relative;
		margin: 0;
		padding: 6% 7% 5%;
		font-family: var(--font-display);
		font-variation-settings: "opsz" 36;
		font-weight: 620;
		font-size: clamp(0.8rem, 8.2cqw, 1.2rem);
		line-height: 1.15;
		background: linear-gradient(180deg, rgb(0 0 0 / 0.45), rgb(0 0 0 / 0.25));
		border-radius: 0.5rem;
		border: 1px solid rgb(255 255 255 / 0.14);
	}
	.placeholder-art {
		position: relative;
		flex: 1;
		display: grid;
		place-items: center;
		margin: 5% 3% 4%;
		border-radius: 0.35rem;
		background: radial-gradient(closest-side at 50% 45%, rgb(255 255 255 / 0.2), transparent 75%),
			linear-gradient(160deg, rgb(255 255 255 / 0.1), rgb(0 0 0 / 0.35));
		border: 1px solid rgb(255 255 255 / 0.14);
		font-size: clamp(2.2rem, 38cqw, 5rem);
		color: rgb(255 255 255 / 0.92);
		filter: drop-shadow(0 4px 10px rgb(0 0 0 / 0.5));
	}
	.placeholder-type {
		position: relative;
		margin: 0;
		padding: 3.5% 6%;
		font-size: clamp(0.6rem, 5.2cqw, 0.8rem);
		color: rgb(244 239 224 / 0.9);
		background: rgb(0 0 0 / 0.35);
		border-radius: 0.4rem;
		border: 1px solid rgb(255 255 255 / 0.12);
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.4rem;
	}
</style>
