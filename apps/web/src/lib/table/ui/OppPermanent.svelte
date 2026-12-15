<script lang="ts">
import { onMount } from "svelte";
import { scryfallImage } from "$lib/cards";
import type { BoardCtx } from "./board.svelte";
import { type CardView, cardName, changedPT, counterBadges } from "./model";

/** An opponent's permanent as a compact, readable row: art crop, name, state. Tap: target, block or zoom. */
let {
  ctx,
  card,
  count = 1,
  compact = false,
}: { ctx: BoardCtx; card: CardView; count?: number; compact?: boolean } = $props();

const info = $derived(ctx.infoOf(card));
const name = $derived(cardName(card));
const mark = $derived(ctx.markOf(card));
const badges = $derived(counterBadges(card.counters));
const pt = $derived(info?.pow !== undefined && info?.tou !== undefined ? `${info.pow}/${info.tou}` : "");
const nowPt = $derived(changedPT(card, info));
/** The art crop of the same Scryfall image (the CDN serves every version under the same path). */
const art = $derived.by(() => {
  if (!card.face) return "";
  const img = info?.img ?? "";
  if (img.includes("/normal/")) return img.replace("/normal/", "/art_crop/");
  return `${scryfallImage(name).replace("version=normal", "version=art_crop")}`;
});
let failed = $state("");
let thumb = $state<HTMLImageElement>();
// An image that failed before the page woke up never fires onerror here: the placeholder letter takes over.
onMount(() => {
  if (thumb?.complete && thumb.naturalWidth === 0) failed = art;
});
const MARKS: Record<string, string> = {
  target: "can be targeted",
  picked: "chosen as target",
  attacker: "attacking",
  blocker: "blocking",
  selected: "selected",
};
const label = $derived(
  [
    count > 1 ? `${count} ${name}` : name,
    card.tapped ? "tapped" : "",
    card.token ? "token" : "",
    pt,
    ...badges.map((b) => `${b.kind} counters ${card.counters[b.kind]}`),
    mark ? (MARKS[mark] ?? "") : "",
  ]
    .filter(Boolean)
    .join(", "),
);
</script>

<button type="button" class="perm {mark ?? ''}" class:compact class:tapped={card.tapped} data-card={card.id} data-testid="opp-card" title={name} onclick={() => ctx.tapCard(card)}
	oncontextmenu={(e) => {
		e.preventDefault();
		ctx.zoom = { card, info, name };
	}}>
	<span class="sr">{label}</span>
	{#if !compact}
	<span class="art" aria-hidden="true">
		{#if art && failed !== art}<img bind:this={thumb} src={art} alt="" loading="lazy" onerror={() => (failed = art)} />{:else}<span class="ph">{name.slice(0, 1)}</span>{/if}
	</span>
	{/if}
	<span class="txt" aria-hidden="true">
		<span class="name">{count > 1 ? `${count}× ` : ""}{name}{#if compact && card.tapped}<span class="tapnote"> tapped</span>{/if}</span>
		<span class="meta" class:none={compact && !card.token && !badges.length}>
			{#if card.tapped && !compact}<span class="b tap">Tapped</span>{/if}
			{#if card.token}<span class="b">Token</span>{/if}
			{#each badges as b (b.kind)}<span class="b ctr">{b.text}</span>{/each}
			{#if nowPt}<span class="b pt">{nowPt}</span>{:else if pt && !compact}<span class="b pt">{pt}</span>{/if}
		</span>
	</span>
</button>

<style>
	.perm {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		width: 100%;
		min-height: 2.75rem;
		height: 2.75rem;
		padding: 0.2rem 0.45rem 0.2rem 0.2rem;
		font: inherit;
		text-align: left;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.perm:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.art {
		flex: none;
		width: 3.1rem;
		height: 2.3rem;
		border-radius: 0.3rem;
		overflow: hidden;
		background: var(--surface-3);
		display: grid;
		place-items: center;
	}
	.art img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	/* A land pile: one chip, "8× Forest", no art. */
	.perm.compact {
		display: inline-flex;
		width: auto;
		max-width: 100%;
		height: auto;
		min-height: 2.25rem;
		padding: 0.15rem 0.6rem;
	}
	.perm.compact.tapped {
		background: color-mix(in srgb, var(--warn) 14%, var(--surface-2));
	}
	.tapnote {
		margin-left: 0.3em;
		font-weight: 500;
		color: var(--muted);
	}
	.meta.none {
		display: none;
	}
	.tapped .art {
		opacity: 0.5;
		filter: grayscale(0.5);
	}
	.ph {
		font-family: var(--font-display);
		font-weight: 600;
		color: var(--muted);
	}
	.txt {
		display: grid;
		min-width: 0;
		gap: 0.1rem;
	}
	.name {
		font-size: 0.8rem;
		font-weight: 650;
		line-height: 1.2;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meta {
		display: flex;
		flex-wrap: nowrap;
		overflow: hidden;
		gap: 0.2rem;
	}
	.b {
		font-size: 0.75rem;
		line-height: 1;
		padding: 0.15rem 0.3rem;
		border-radius: 0.3rem;
		background: var(--surface-3);
		color: var(--text);
		font-variant-numeric: tabular-nums;
	}
	.b.tap {
		background: color-mix(in srgb, var(--warn) 22%, var(--surface-3));
	}
	.b.ctr {
		background: color-mix(in srgb, var(--success) 22%, var(--surface-3));
	}
	.b.pt {
		font-weight: 700;
	}
	.perm.target {
		border: 2px dashed var(--info);
	}
	.perm.picked,
	.perm.attacker,
	.perm.selected {
		border: 2px solid var(--accent);
		box-shadow: 0 0 12px -2px color-mix(in srgb, var(--accent) 60%, transparent);
	}
	.perm.blocker {
		border: 2px solid var(--info);
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
