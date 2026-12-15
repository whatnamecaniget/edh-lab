<script lang="ts">
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Dialog from "$lib/components/Dialog.svelte";
import type { BoardCtx } from "./board.svelte";
import { placePeek } from "./peek";
import RulesText from "./RulesText.svelte";

let { ctx }: { ctx: BoardCtx } = $props();
let wide = $state(false);
$effect(() => {
  // A mouse on a screen from tablet width up: a phone-sized window uses the dialog instead.
  const q = matchMedia("(hover: hover) and (pointer: fine) and (min-width: 768px)");
  wide = q.matches;
  const on = () => (wide = q.matches);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
});
const z = $derived(ctx.zoom);
const getOpen = () => !wide && z !== null;
let peek: HTMLElement | undefined = $state();
let pos = $state<{ left: number; top: number } | null>(null);
/** Beside the hovered card, off the turn bar and the actions. */
$effect(() => {
  pos = null;
  if (!peek) return;
  const r = peek.getBoundingClientRect();
  const id = z?.card?.id;
  const cards = id === undefined ? [] : [...document.querySelectorAll<HTMLElement>(`[data-card="${id}"]`)];
  const el = cards.find((c) => c.matches(":hover")) ?? cards[0];
  if (!el) {
    pos = { left: innerWidth - r.width - 16, top: 80 };
    return;
  }
  const boxes = (sel: string) =>
    [...document.querySelectorAll<HTMLElement>(sel)].map((e) => e.getBoundingClientRect());
  pos = placePeek(
    el.getBoundingClientRect(),
    { width: r.width, height: r.height },
    { width: innerWidth, height: innerHeight },
    boxes(".turn, [data-testid=action-bar]"),
    boxes("[data-testid=hand] ul, .s-log, .cz, .mine .plate, [data-testid=stack]"),
  );
});
const setOpen = (v: boolean) => {
  if (!v) ctx.zoom = null;
};
</script>

{#if wide && z}
	<!-- Hover preview on a desktop: beside the table, never over the pointer. -->
	<aside class="peek" aria-hidden="true" bind:this={peek} class:placed={pos !== null} style:left={pos ? `${pos.left}px` : undefined} style:top={pos ? `${pos.top}px` : undefined}>
		{#if z.card?.face}<Card name={z.name} type={z.info?.type ?? ""} src={z.info?.img || undefined} priority />{/if}
		<!-- The picture shows the rules text; the words are only spelled out when there is no picture. -->
		{#if z.info?.text && !(z.card?.face && z.info.img)}<p><RulesText text={z.info.text} /></p>{/if}
	</aside>
{/if}
<Dialog bind:open={getOpen, setOpen} title={z?.name ?? ""}>
	{#if z}
		<div class="big">
			{#if z.card?.face}<Card name={z.name} type={z.info?.type ?? ""} src={z.info?.img || undefined} priority />{/if}
			{#if z.info}<p>{z.info.type}</p><p class="text"><RulesText text={z.info.text} /></p>{/if}
		</div>
	{/if}
	{#snippet actions()}<Button onclick={() => (ctx.zoom = null)}>Close</Button>{/snippet}
</Dialog>

<style>
	.peek {
		position: fixed;
		right: 1rem;
		top: 5rem;
		z-index: 40;
		width: clamp(16rem, 30vh, 21rem);
		display: grid;
		gap: var(--space-2);
		pointer-events: none;
	}
	/* Hidden for the moment it takes to measure it and find its place. */
	.peek:not(.placed) {
		visibility: hidden;
	}
	.peek p {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		font-size: var(--text-xs);
		white-space: pre-line;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow);
	}
	.big {
		display: grid;
		gap: var(--space-2);
		justify-items: center;
		color: var(--text);
	}
	.big :global(.mtg-card) {
		width: min(18rem, 75vw);
	}
	.big p {
		margin: 0;
		font-size: var(--text-sm);
		justify-self: stretch;
	}
	.text {
		white-space: pre-line;
		color: var(--muted);
	}
</style>
