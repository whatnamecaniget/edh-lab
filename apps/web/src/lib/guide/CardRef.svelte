<script lang="ts">
import { scryfallImage } from "$lib/cards";

/** A card name in running text. Hover, focus or tap shows the card image (Scryfall, unaltered). */
let { name, src }: { name: string; src?: string | undefined } = $props();

const WIDTH = 224;
const HEIGHT = 312;
let open = $state(false);
let pinned = $state(false);
let pos = $state({ left: 0, top: 0 });
let btn: HTMLButtonElement | undefined = $state();
const url = $derived(src || scryfallImage(name));
const id = $props.id();

function place(): void {
  if (!btn) return;
  const r = btn.getBoundingClientRect();
  const left = Math.max(8, Math.min(r.left, window.innerWidth - WIDTH - 8));
  const below = r.bottom + 6;
  const top = below + HEIGHT > window.innerHeight ? Math.max(8, r.top - HEIGHT - 6) : below;
  pos = { left, top };
}
function show(): void {
  place();
  open = true;
}
function hide(): void {
  if (!pinned) open = false;
}
function toggle(): void {
  pinned = !pinned;
  if (pinned) show();
  else open = false;
}
function key(e: KeyboardEvent): void {
  if (e.key === "Escape") {
    pinned = false;
    open = false;
  }
}
</script>

<svelte:window onscroll={() => open && place()} onresize={() => open && place()} />

<button
	bind:this={btn}
	type="button"
	class="ref"
	data-testid="card-ref"
	data-image={url}
	aria-expanded={open}
	aria-controls={open ? id : undefined}
	onmouseenter={show}
	onmouseleave={hide}
	onfocus={show}
	onblur={() => { pinned = false; open = false; }}
	onclick={toggle}
	onkeydown={key}
>{name}</button>{#if open}<span {id} class="pop" role="tooltip" style="left:{pos.left}px;top:{pos.top}px;width:{WIDTH}px"><img src={url} alt={name} width={WIDTH} height={HEIGHT} data-testid="card-image" /></span>{/if}

<style>
	.ref {
		display: inline;
		padding: 0;
		margin: 0;
		font: inherit;
		color: var(--accent-strong);
		background: none;
		border: 0;
		border-bottom: 1px dotted currentColor;
		cursor: help;
	}
	.ref:hover {
		color: var(--text);
	}
	.pop {
		position: fixed;
		z-index: 50;
		display: block;
		border-radius: 0.7rem;
		overflow: hidden;
		background: var(--surface-3);
		border: 1px solid var(--line-strong);
		box-shadow: var(--shadow);
		pointer-events: none;
	}
	.pop img {
		display: block;
		width: 100%;
		height: auto;
		min-height: 6rem;
	}
</style>
