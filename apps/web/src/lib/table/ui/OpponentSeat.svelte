<script lang="ts">
import type { SeatInfo } from "../session/protocol";
import type { BoardCtx } from "./board.svelte";
import { depart } from "./fx.svelte";
import Medallion from "./Medallion.svelte";
import {
  type CardView,
  chunkRows,
  commanderDamageTaken,
  commanderTax,
  groupBattlefield,
  LEFT_TEXT,
  type Permanent,
  type PlayerView,
  pileLandsByName,
  pileTokens,
  shortName,
} from "./model";
import OppPermanent from "./OppPermanent.svelte";
import { portraitSrc, seatKind, seatTag, seatTone, waitingSeats } from "./seats";

type Props = {
  ctx: BoardCtx;
  player: PlayerView;
  seatInfo: SeatInfo | undefined;
  onzone: (seat: number, zone: "graveyard" | "exile" | "command" | "library") => void;
};
let { ctx, player, seatInfo, onzone }: Props = $props();
const rows = $derived(groupBattlefield(player.battlefield, ctx.cards));
const apart = (c: CardView) => ctx.markOf(c) !== null;
/** A token the card data does not know (made by hand): most tokens are creatures, so it stands in front. */
const loose = (c: CardView) => c.token && !ctx.infoOf(c);
const flat = (list: readonly Permanent[]) =>
  list.flatMap((p) => [
    { card: p.card, attached: [] },
    ...p.attached.map((a) => ({ card: a, attached: [] })),
  ]);
/**
 * In front, toward the middle of the table: creatures. What attacks or can be chosen comes first, so what you
 * must answer is never under another tile. Identical tokens are one pile.
 */
const front = $derived(
  pileTokens(flat([...rows.creatures, ...rows.other.filter((p) => loose(p.card))]), apart)
    .map((pile, i) => ({ pile, k: (pile.items[0] && ctx.markOf(pile.items[0].card) ? 0 : 1) * 1000 + i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.pile),
);
/**
 * Behind, at the player's edge: lands (one pile per name, with a count and how many are tapped), then the other
 * permanents that are not creatures.
 */
const back = $derived([
  ...pileLandsByName(rows.lands, apart),
  ...pileTokens(flat(rows.other.filter((p) => !loose(p.card))), apart).map((p) => ({ ...p, tapped: -1 })),
]);
/** The zone's width in px: a row holds as many tiles as stay recognisable when they overlap. */
let width = $state(0);
const perRow = (tile: number) =>
  width ? Math.max(3, Math.floor((width - 16 - tile) / (tile * 0.42)) + 1) : 6;
const frontRows = $derived(chunkRows(front, perRow(69)));
const backRows = $derived(chunkRows(back, perRow(56)));

const view = $derived(ctx.view);
const active = $derived(view?.turn?.active === player.seat);
const priority = $derived(view?.turn?.priority === player.seat);
const waiting = $derived(waitingSeats(view).has(player.seat));
const deciding = $derived(view?.decisions.some((d) => d.seat === player.seat) ?? false);
const left = $derived(view?.left[player.seat] ?? null);
const poison = $derived(player.counters.poison ?? 0);
const cmd = $derived(view ? commanderDamageTaken(view, player.seat) : []);
const tax = $derived(commanderTax(player));
const targetable = $derived(ctx.candidates.has(`p${player.seat}`));
const picked = $derived(ctx.isPicked({ player: player.seat }));
const presence = $derived(seatInfo?.bot ? "bot" : (seatInfo?.presence ?? "connected"));
const commander = $derived(player.commanders[0]);
const art = $derived(portraitSrc(commander, commander ? ctx.cards.get(commander.oracleId)?.img : undefined));
</script>

<article
	class="opp"
	class:active
	class:priority
	class:out={!!left}
	style:--tone="var(--seat-{seatTone(player.seat)})"
	aria-label="{player.name}{active ? ', active player' : ''}{priority ? ', has priority' : ''}"
	data-testid="seat-{player.seat}"
	bind:clientWidth={width}
>
	<header class="plate">
		<Medallion fx={ctx.fx} seat={player.seat} name={player.name} life={player.life} {art} kind={seatKind(seatInfo)} {active} {priority} waiting={waiting && !left} out={!!left} target={targetable && !picked} {picked} />
		<div class="who">
			<h2 title={player.name}><bdi>{shortName(player.name)}</bdi></h2>
			<p class="tag {presence}"><span class="dot" aria-hidden="true"></span><span class="pt">{seatTag(seatInfo, { priority, deciding })}</span></p>
			<dl class="nums">
				<div class="sr"><dt>Life</dt><dd>{player.life}</dd></div>
				<div><dt>Hand</dt><dd>{player.hand.count}</dd></div>
				<div><dt>Library</dt><dd>{player.library.count}</dd></div>
			</dl>
		</div>
	</header>
	<!-- What can end this player's game besides life: poison (CR 704.5c) and commander damage per commander (CR 704.6c). -->
	<div class="state">
		{#if left}
			<p class="gone">Out: {LEFT_TEXT[left.reason] ?? left.reason}.</p>
		{/if}
		{#if poison || cmd.length}
			<dl class="nums threats">
				{#if poison}<div class="warn"><dt>Poison</dt><dd>{poison}</dd></div>{/if}
				{#each cmd as c (c.from + c.name)}<div class:warn={c.amount >= 15} title="Commander damage from {c.name}" style:--from="var(--seat-{seatTone(c.from)})"><dt>From {c.name.split(",")[0]}</dt><dd>{c.amount}</dd></div>{/each}
			</dl>
		{/if}
	</div>
	<div class="zones">
		<button type="button" title="Command zone" onclick={() => onzone(player.seat, "command")}><span>Command</span><span class="c">{tax.some((t) => t > 0) ? `tax ${tax.join("/")}` : "no tax"}</span></button>
		<button type="button" title="Graveyard" onclick={() => onzone(player.seat, "graveyard")}><span>Graveyard</span><span class="c">{player.graveyard.length}</span></button>
		<button type="button" onclick={() => onzone(player.seat, "exile")}><span>Exile</span><span class="c">{player.exile.length}</span></button>
		{#if targetable || picked}
			<button type="button" class="tgt" class:picked aria-pressed={picked} onclick={() => ctx.pick({ player: player.seat })}>{picked ? "Targeted" : "Target this player"}</button>
		{/if}
	</div>
	<!-- Lands behind (at the player's edge), creatures and the rest in front, toward the middle of the table. -->
	<div class="field" data-testid="battlefield-{player.seat}">
		{#if player.battlefield.length === 0}
			<p class="none">{left ? "Nothing left on the table." : "No permanents yet."}</p>
		{:else}
			{#each backRows as row, r (r)}
				<ul class="row back" aria-label="{player.name}'s lands and other permanents{backRows.length > 1 ? `, row ${r + 1}` : ''}">
					{#each row as pile (pile.key)}
						{#if pile.items[0]}<li class:up={ctx.markOf(pile.items[0].card) !== null} out:depart|global={{ fx: ctx.fx, ids: pile.items.map((i) => i.card.id) }}><OppPermanent {ctx} card={pile.items[0].card} count={pile.items.length} tappedCount={pile.tapped} back /></li>{/if}
					{/each}
				</ul>
			{/each}
			{#each frontRows as row, r (r)}
				<ul class="row front" aria-label="{player.name}'s creatures{frontRows.length > 1 ? `, row ${r + 1}` : ''}">
					{#each row as pile (pile.key)}
						{#if pile.items[0]}<li class:up={ctx.markOf(pile.items[0].card) !== null} out:depart|global={{ fx: ctx.fx, ids: pile.items.map((i) => i.card.id) }}><OppPermanent {ctx} card={pile.items[0].card} count={pile.items.length} /></li>{/if}
					{/each}
				</ul>
			{/each}
		{/if}
	</div>
</article>

<style>
	.opp {
		position: relative;
		display: grid;
		/* One column as wide as the seat: a long line is cut, never wider than the seat. */
		grid-template-columns: minmax(0, 1fr);
		/* Side by side on the mat, the seats share their rows (nameplate, state, piles, cards), so they line up. */
		grid-template-rows: subgrid;
		grid-row: span 4;
		gap: 0.3rem;
		align-content: start;
		min-width: 0;
		padding: 0.3rem 0.5rem 0.4rem;
		border-radius: var(--radius-md);
	}
	/* The active player's side of the table is lit. */
	.opp::before {
		content: "";
		position: absolute;
		inset: 0;
		z-index: -1;
		border-radius: inherit;
		background: radial-gradient(90% 80% at 50% 0%, color-mix(in srgb, var(--accent) 22%, transparent), transparent 78%);
		opacity: 0;
		pointer-events: none;
	}
	.opp.active::before {
		opacity: 1;
	}
	.plate {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		--d: calc(3.5rem * var(--k, 1));
	}
	.who {
		flex: 1;
		min-width: 0;
		display: grid;
		gap: 0.1rem;
		padding-left: 0.55rem;
		border-left: 3px solid var(--tone);
	}
	/* Fixed lines, so seats side by side line up whatever the name. */
	h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--text-base);
		font-weight: 600;
		line-height: 1.25;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.opp.active h2 {
		color: var(--accent-strong);
	}
	.tag {
		margin: 0;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: var(--text-xs);
		line-height: 1.3;
		color: var(--muted);
		min-width: 0;
	}
	.pt {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dot {
		flex: none;
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background: var(--success);
	}
	.tag.away .dot {
		background: var(--warn);
	}
	.tag.disconnected .dot {
		background: var(--danger);
	}
	.tag.bot .dot {
		border-radius: 0.1rem;
		background: var(--info);
	}
	.state {
		display: grid;
		gap: 0.2rem;
		min-width: 0;
	}
	.gone {
		margin: 0;
		font-size: var(--text-sm);
		font-weight: 650;
		color: var(--danger);
	}
	.nums {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.7rem;
		font-size: var(--text-xs);
		line-height: 1.35;
	}
	.nums div {
		display: flex;
		gap: 0.3rem;
		min-width: 0;
	}
	dt {
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	dd {
		margin: 0;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.warn dd {
		color: var(--danger);
	}
	.threats {
		gap: 0.15rem 0.5rem;
	}
	.threats div {
		padding: 0 0.4rem;
		border-radius: var(--radius-pill);
		background: color-mix(in srgb, var(--surface-2) 78%, transparent);
		border: 1px solid var(--line-strong);
	}
	/* Commander damage carries the colour of the seat it came from (the commander's name says it in words). */
	.threats div[style] {
		border-left: 3px solid var(--from);
	}
	.zones {
		display: grid;
		/* "Exile" is short: the longer labels get the room. */
		grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 0.75fr);
		gap: 0.3rem;
	}
	.zones button {
		display: flex;
		justify-content: center;
		align-items: baseline;
		gap: 0.3rem;
		min-height: 1.6rem;
		padding: 0.05rem 0.3rem;
		font: inherit;
		font-size: 0.75rem;
		line-height: 1.2;
		color: var(--text);
		background: color-mix(in srgb, var(--surface-2) 78%, transparent);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-pill);
		cursor: pointer;
		min-width: 0;
	}
	.zones button span {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.zones .c {
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.zones button:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.zones .tgt {
		grid-column: 1 / -1;
		min-height: 2.25rem;
		border-color: var(--info);
		border-style: dashed;
		color: var(--info);
		font-weight: 700;
	}
	.zones .tgt.picked {
		border-style: solid;
		background: color-mix(in srgb, var(--info) 18%, var(--surface-2));
	}
	.field {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.3rem;
		--fwd: 1;
	}
	/* One line per row: past the zone's width the tiles overlap like a fanned pile; the last one stays whole. */
	.row {
		list-style: none;
		margin: 0;
		padding: 0.35rem 0 0 0.3rem;
		display: flex;
		justify-content: center;
		min-width: 0;
	}
	.row li {
		position: relative;
		flex: 0 1 calc(4.3rem * var(--k, 1) + 0.3rem);
		min-width: 0;
	}
	.row.back li {
		flex-basis: calc(3.5rem * var(--k, 1) + 0.3rem);
	}
	.row li:last-child {
		flex-shrink: 0;
		flex-basis: calc(4.3rem * var(--k, 1));
	}
	.row.back li:last-child {
		flex-basis: calc(3.5rem * var(--k, 1));
	}
	.row li.up {
		z-index: 2;
	}
	.row li:hover,
	.row li:focus-within {
		z-index: 3;
	}
	.none {
		margin: 0;
		padding: 0.4rem 0;
		font-size: var(--text-sm);
		color: var(--muted);
		text-align: center;
	}
	/* Out of the game: muted with explicit colours (never opacity, which would fail the contrast check). */
	.opp.out h2 {
		color: var(--muted);
	}
	.opp.out :global(.art img) {
		filter: grayscale(1);
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
	@media (prefers-reduced-motion: no-preference) {
		.opp::before {
			transition: opacity 0.35s ease;
		}
	}
	/* The one-screen table: while this player can be targeted, that button takes the piles' row (no jump). */
	@media (min-width: 1100px) {
		.zones:has(.tgt) button:not(.tgt) {
			display: none;
		}
		.zones .tgt {
			min-height: 1.6rem;
		}
	}
	/* Touch screens: the zone buttons are a full finger high. */
	@media (pointer: coarse) {
		.zones button {
			min-height: 2.75rem;
		}
	}
</style>
