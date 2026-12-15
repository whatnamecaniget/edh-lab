<script lang="ts">
import Card from "$lib/components/Card.svelte";
import type { BoardCtx } from "./board.svelte";
import { type CardView, cardImageSrc, cardName, changedPT, counterBadges } from "./model";

type Props = {
  ctx: BoardCtx;
  card: CardView;
  /** Card width in rem. */
  w?: number;
  attached?: CardView[];
  /** A pile of identical lands: how many. */
  count?: number;
  /** Hand cards: castable highlight, and why not. */
  hint?: "castable" | "blocked" | null;
  onactivate?: () => void;
  /** Fill the width of its grid cell instead of a fixed width (hand on a phone). */
  fluid?: boolean;
};
let {
  ctx,
  card,
  w = 5.2,
  attached = [],
  count = 1,
  hint = null,
  onactivate,
  fluid = false,
}: Props = $props();

const info = $derived(ctx.infoOf(card));
const name = $derived(cardName(card));
const mark = $derived(ctx.markOf(card));
const sick = $derived(ctx.byId.get(card.id)?.zone === "battlefield" && ctx.isSick(card));
const badges = $derived(counterBadges(card.counters));
const damage = $derived(card.counters.damage ?? 0);
const src = $derived(cardImageSrc(card, info));
/** Only a battlefield card whose counters changed its power and toughness gets a chip, over the printed box. */
const pt = $derived(ctx.byId.get(card.id)?.zone === "battlefield" ? changedPT(card, info) : "");
const MARKS: Record<string, string> = {
  target: "can be targeted",
  picked: "chosen as target",
  source: "chosen to pay",
  preview: "auto-pay taps this",
  attacker: "attacking",
  "can-attack": "can attack",
  blocker: "blocking",
  "can-block": "can block",
  selected: "selected",
};
const label = $derived(
  [
    count > 1 ? `${count} ${name}` : name,
    card.tapped ? "tapped" : "",
    sick ? "summoning sick" : "",
    pt ? `power and toughness ${pt}` : "",
    card.token ? "token" : "",
    card.commander !== null ? "commander" : "",
    ...badges.map((b) => `${b.kind} counters ${card.counters[b.kind]}`),
    damage ? `${damage} damage` : "",
    attached.length ? `with ${attached.map(cardName).join(", ")}` : "",
    mark ? MARKS[mark] : "",
    hint === "castable" ? "castable" : "",
  ]
    .filter(Boolean)
    .join(", "),
);

let timer: ReturnType<typeof setTimeout> | null = null;
let longPressed = false;
const clear = () => {
  if (timer) clearTimeout(timer);
  timer = null;
};
function down(e: PointerEvent): void {
  longPressed = false;
  clear();
  // Long-press zooms on touch; a mouse hovers instead.
  if (e.pointerType === "mouse") return;
  timer = setTimeout(() => {
    longPressed = true;
    ctx.zoom = { card, info, name };
  }, 450);
}
function enter(e: PointerEvent): void {
  // A phone-sized window shows the card on a long press or a right click instead.
  if (e.pointerType !== "mouse" || innerWidth < 768) return;
  clear();
  timer = setTimeout(() => (ctx.zoom = { card, info, name }), 350);
}
function leave(e: PointerEvent): void {
  clear();
  if (e.pointerType === "mouse" && ctx.zoom?.card?.id === card.id) ctx.zoom = null;
}
function click(): void {
  if (longPressed) {
    longPressed = false;
    return;
  }
  if (onactivate) onactivate();
  else ctx.tapCard(card);
}
</script>

<button
	type="button"
	class="tile {mark ?? ''} {hint ?? ''}"
	class:tapped={card.tapped}
	class:fluid
	style:--w={fluid ? undefined : `${w}rem`}
	data-card={card.id}
	data-testid="card"
	onclick={click}
	onpointerdown={down}
	onpointerup={clear}
	onpointercancel={clear}
	onpointerenter={enter}
	onpointerleave={leave}
	oncontextmenu={(e) => {
		e.preventDefault();
		ctx.zoom = { card, info, name };
	}}
>
	<span class="sr">{label}</span>
	<span class="face" aria-hidden="true">
		{#if card.face}
			<Card {name} type={info?.type ?? ""} {src} />
		{:else}
			<span class="back"><span class="oval"></span></span>
		{/if}
	</span>
	{#if count > 1}<span class="count" aria-hidden="true">×{count}</span>{/if}
	<span class="badges" aria-hidden="true">
		{#if sick}<span class="b sick" title="Summoning sick">zz</span>{/if}
		{#if card.commander !== null}<span class="b cmd" title="Commander">★</span>{/if}
		{#if card.token}<span class="b">token</span>{/if}
		{#each badges as b (b.kind)}<span class="b ctr" class:loyal={b.kind === 'loyalty'}>{b.text}</span>{/each}
		{#if damage}<span class="b dmg">{damage} dmg</span>{/if}
	</span>
	{#if pt && !card.faceDown}<span class="pt" aria-hidden="true">{pt}</span>{/if}
	{#if attached.length}<span class="att" aria-hidden="true">+{attached.length}</span>{/if}
</button>

<style>
	.tile {
		--ratio: 1.3934;
		position: relative;
		flex: none;
		width: var(--w);
		height: calc(var(--w) * var(--ratio));
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
		border-radius: 0.45rem;
		touch-action: manipulation;
		-webkit-touch-callout: none;
		user-select: none;
		transition: width 0.18s ease, height 0.18s ease;
	}
	.tile.tapped {
		width: calc(var(--w) * var(--ratio));
		height: var(--w);
	}
	.face {
		position: absolute;
		left: 50%;
		top: 50%;
		width: var(--w);
		transform: translate(-50%, -50%);
		transition: transform 0.18s ease;
		border-radius: 0.45rem;
	}
	.tapped .face {
		transform: translate(-50%, -50%) rotate(90deg);
	}
	/* A card without its picture: the name is small, so it stays clear of the badges under the title bar. */
	.face :global(.placeholder-name) {
		font-size: 0.62rem;
		padding: 4% 5%;
	}
	/* Without the picture the title takes two lines: the badges move down onto the art box. */
	.tile:has(:global(.placeholder)) .badges,
	.tile:has(:global(.placeholder)) .count,
	.tile:has(:global(.placeholder)) .att {
		top: 44%;
	}
	.face :global(.mtg-card) {
		box-shadow: 0 0 0 1px rgb(0 0 0 / 0.55), 0 6px 14px -6px rgb(0 0 0 / 0.7);
	}
	.tile.fluid {
		width: 100%;
		height: auto;
		aspect-ratio: 488 / 680;
	}
	.fluid .face {
		position: absolute;
		inset: 0;
		width: 100%;
		transform: none;
	}
	.tile:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 3px;
	}
	.back {
		display: grid;
		place-items: center;
		aspect-ratio: 488 / 680;
		border-radius: 0.45rem;
		background: radial-gradient(circle at 50% 50%, #6b4b2a, #2b1a0e 70%);
		border: 0.25rem solid #160d06;
	}
	.oval {
		width: 62%;
		height: 78%;
		border-radius: 50%;
		background: radial-gradient(circle, #b98a4b 0%, #5a3a1c 60%, #2b1a0e 100%);
		opacity: 0.8;
	}
	/* What the player can do with it, or what it is doing. */
	.tile::after {
		content: "";
		position: absolute;
		inset: -3px;
		border-radius: 0.6rem;
		pointer-events: none;
		border: 3px solid transparent;
	}
	.tile.castable::after,
	.tile.can-attack::after,
	.tile.can-block::after {
		border-color: color-mix(in srgb, var(--accent) 75%, transparent);
	}
	.tile.blocked {
		filter: saturate(0.55) brightness(0.8);
	}
	.tile.target::after {
		border-color: var(--info);
		border-style: dashed;
	}
	.tile.picked::after,
	.tile.attacker::after,
	.tile.selected::after {
		border-color: var(--accent-strong);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 35%, transparent), 0 0 18px color-mix(in srgb, var(--accent) 50%, transparent);
	}
	.tile.blocker::after {
		border-color: var(--info);
		box-shadow: 0 0 14px color-mix(in srgb, var(--info) 55%, transparent);
	}
	.tile.source::after,
	.tile.preview::after {
		border-color: var(--success);
		border-style: dotted;
	}
	/* Badges sit on the art, under the title bar: never over the rules text or the printed power and toughness. */
	.badges {
		position: absolute;
		left: 0.2rem;
		top: 20%;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.15rem;
		max-width: 80%;
		pointer-events: none;
	}
	.b,
	.count,
	.pt,
	.att {
		font-size: 0.75rem;
		font-weight: 700;
		line-height: 1;
		padding: 0.18rem 0.32rem;
		border-radius: 0.35rem;
		color: #fff;
		background: rgb(8 14 12 / 0.88);
		border: 1px solid rgb(255 255 255 / 0.3);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.b.cmd {
		color: #f2d58c;
	}
	.b.ctr {
		background: #12523a;
	}
	.b.loyal {
		background: #3b2d68;
	}
	.b.dmg {
		background: #8a1f17;
	}
	.count {
		position: absolute;
		top: 20%;
		right: 0.25rem;
	}
	.b.sick {
		font-style: italic;
		color: #cfe6ff;
		background: rgb(16 34 58 / 0.9);
	}
	/* Over the card's own power and toughness box, replacing what it prints. */
	.pt {
		position: absolute;
		right: 0.2rem;
		bottom: 0.3rem;
		color: #111;
		background: #f1eee4;
		border-color: #111;
	}
	.att {
		position: absolute;
		top: 20%;
		right: 0.25rem;
		background: #4e3a0d;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
	@media (prefers-reduced-motion: reduce) {
		.tile,
		.face {
			transition: none;
		}
	}
</style>
