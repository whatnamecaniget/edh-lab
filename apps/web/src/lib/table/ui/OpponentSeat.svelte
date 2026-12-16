<script lang="ts">
import type { SeatInfo } from "../session/protocol";
import type { BoardCtx } from "./board.svelte";
import {
  commanderDamageTaken,
  commanderTax,
  groupBattlefield,
  LEFT_TEXT,
  type PlayerView,
  pileLands,
  shortName,
} from "./model";
import OppPermanent from "./OppPermanent.svelte";

type Props = {
  ctx: BoardCtx;
  player: PlayerView;
  seatInfo: SeatInfo | undefined;
  onzone: (seat: number, zone: "graveyard" | "exile" | "command" | "library") => void;
};
let { ctx, player, seatInfo, onzone }: Props = $props();
const rows = $derived(groupBattlefield(player.battlefield, ctx.cards, ctx.view?.animated));
/** Lands of one name and state share a row, with a count. */
const lands = $derived(pileLands(rows.lands));
/** Creatures first, and what attacks (or can be chosen) before the rest, so what you must answer is never hidden. */
const main = $derived(
  [...rows.creatures, ...rows.other]
    .flatMap((p) => [p.card, ...p.attached])
    .map((c, i) => ({ c, k: (ctx.markOf(c) ? 0 : 1) * 1000 + i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.c),
);
const grow = $derived(main.some((c) => ctx.markOf(c)));
let box = $state<HTMLDivElement>();
/** More permanents below the box's edge: a fade says so. */
let more = $state(false);
function measure(): void {
  more = !!box && box.scrollHeight - box.scrollTop - box.clientHeight > 2;
}
$effect(() => {
  void main.length;
  void grow;
  void box;
  measure();
});

const view = $derived(ctx.view);
const active = $derived(view?.turn?.active === player.seat);
const priority = $derived(view?.turn?.priority === player.seat);
const waiting = $derived(view?.decisions.some((d) => d.seat === player.seat) ?? false);
const left = $derived(view?.left[player.seat] ?? null);
const poison = $derived(player.counters.poison ?? 0);
const cmd = $derived(view ? commanderDamageTaken(view, player.seat) : []);
const tax = $derived(commanderTax(player));
const targetable = $derived(ctx.candidates.has(`p${player.seat}`));
const picked = $derived(ctx.isPicked({ player: player.seat }));
const presence = $derived(seatInfo?.bot ? "bot" : (seatInfo?.presence ?? "connected"));
const presenceText: Record<string, string> = {
  bot: "Bot",
  connected: "Connected",
  away: "Away",
  disconnected: "Reconnecting",
};
</script>

<article class="opp" class:active class:priority class:out={!!left} aria-label="{player.name}{active ? ', active player' : ''}{priority ? ', has priority' : ''}" data-testid="seat-{player.seat}">
	<header>
		<div class="who">
			<h2 title={player.name}><bdi>{shortName(player.name)}</bdi></h2>
			<p class="pres {presence}"><span class="dot" aria-hidden="true"></span><span class="pt">{presenceText[presence]}{seatInfo?.bot ? ` (${seatInfo.bot})` : ""}{priority ? ", has priority" : ""}{waiting ? ", deciding" : ""}</span></p>
		</div>
		<p class="life" aria-label="Life {player.life}"><span>{player.life}</span></p>
	</header>
	{#if left}
		<p class="gone">Out: {LEFT_TEXT[left.reason] ?? left.reason}.</p>
	{/if}
	<dl class="nums">
		<div><dt>Hand</dt><dd>{player.hand.count}</dd></div>
		<div><dt>Library</dt><dd>{player.library.count}</dd></div>
		{#if poison}<div class="warn"><dt>Poison</dt><dd>{poison}</dd></div>{/if}
		{#each cmd as c (c.from + c.name)}<div class:warn={c.amount >= 15}><dt>From {c.name}</dt><dd>{c.amount}</dd></div>{/each}
	</dl>
	<div class="zones">
		<button type="button" title="Command zone" onclick={() => onzone(player.seat, "command")}><span>Command</span><span class="c">{tax.some((t) => t > 0) ? `tax ${tax.join("/")}` : "no tax"}</span></button>
		<button type="button" title="Graveyard" onclick={() => onzone(player.seat, "graveyard")}><span>Graveyard</span><span class="c">{player.graveyard.length}</span></button>
		<button type="button" onclick={() => onzone(player.seat, "exile")}><span>Exile</span><span class="c">{player.exile.length}</span></button>
		{#if targetable || picked}
			<button type="button" class="tgt" class:picked aria-pressed={picked} onclick={() => ctx.pick({ player: player.seat })}>{picked ? "Targeted" : "Target this player"}</button>
		{/if}
	</div>
	{#if player.battlefield.length === 0}
		<p class="none">No permanents yet.</p>
	{:else}
		<!-- Capped to three whole rows (more when something attacks): a big board scrolls inside its seat, so your own side stays on the screen. -->
		{#if main.length}
			<div class="board" class:grow class:more bind:this={box} onscroll={measure}>
				<ul class="perms" aria-label="{player.name}'s permanents" data-testid="battlefield-{player.seat}">
					{#each main as c (c.id)}<li><OppPermanent {ctx} card={c} /></li>{/each}
				</ul>
			</div>
		{/if}
		{#if lands.length}
			<ul class="lands" aria-label="{player.name}'s lands">
				{#each lands as pile (pile.key)}
					{#if pile.items[0]}<li><OppPermanent {ctx} card={pile.items[0].card} count={pile.items.length} compact /></li>{/if}
				{/each}
			</ul>
		{/if}
	{/if}
</article>

<style>
	.opp {
		display: grid;
		/* One column as wide as the seat: a long line is cut, never wider than the seat. */
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		align-content: start;
		min-width: 0;
		padding: var(--space-3);
		border-radius: var(--radius-lg);
		background: color-mix(in srgb, var(--surface) 82%, transparent);
		border: 1px solid var(--line);
	}
	.opp.active {
		border-color: color-mix(in srgb, var(--accent) 60%, var(--line));
	}
	.opp.priority {
		box-shadow: 0 0 0 2px var(--accent), 0 0 24px -6px var(--accent);
	}
	/* Out of the game: muted with explicit colours (never opacity, which would fail the contrast check). */
	.opp.out {
		background: var(--surface-2);
		border-style: dashed;
	}
	.opp.out h2,
	.opp.out .life {
		color: var(--muted);
	}
	.opp.out :global(.art img) {
		filter: grayscale(1);
	}
	header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: var(--space-2);
	}
	.who {
		flex: 1;
		min-width: 0;
	}
	/* The header is two fixed lines, so seats side by side line up whatever the name. */
	h2 {
		margin: 0;
		font-size: var(--text-base);
		font-weight: 650;
		line-height: 1.3;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pres {
		margin: 0.1rem 0 0;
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
	.pres.away .dot {
		background: var(--warn);
	}
	.pres.disconnected .dot {
		background: var(--danger);
	}
	.pres.bot .dot {
		background: var(--info);
	}
	.life {
		flex: none;
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.8rem;
		line-height: 1;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--accent-strong);
	}
	.gone {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--danger);
	}
	.nums {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.8rem;
		font-size: var(--text-xs);
	}
	.nums div {
		display: flex;
		gap: 0.3rem;
	}
	dt {
		color: var(--muted);
	}
	dd {
		margin: 0;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.warn dd {
		color: var(--danger);
	}
	.zones {
		display: grid;
		/* "Exile" is short: the longer labels get the room. */
		grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 0.75fr);
		gap: 0.3rem;
	}
	.zones button {
		display: grid;
		justify-items: center;
		align-content: center;
		min-height: 2.75rem;
		padding: 0.2rem 0.1rem;
		font: inherit;
		font-size: 0.75rem;
		line-height: 1.2;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
		cursor: pointer;
		min-width: 0;
	}
	.zones button span {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.zones .c {
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.zones .tgt {
		grid-column: 1 / -1;
	}
	.zones button:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.zones .tgt {
		border-color: var(--info);
		border-style: dashed;
		color: var(--info);
		font-weight: 700;
	}
	.zones .tgt.picked {
		border-style: solid;
		background: color-mix(in srgb, var(--info) 18%, var(--surface-2));
	}
	/* Three whole rows (2.75 rem and 0.25 rem between) ; five when something attacks or can be chosen. */
	.board {
		max-height: 8.75rem;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
	}
	.board.grow {
		max-height: 14.75rem;
	}
	.board.more {
		-webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 1.6rem), transparent);
		mask-image: linear-gradient(to bottom, #000 calc(100% - 1.6rem), transparent);
	}
	.perms,
	.lands {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.25rem;
	}
	.perms {
		grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
	}
	.lands {
		display: flex;
		flex-wrap: wrap;
	}
	/* A long land name is cut, never wider than the seat. */
	.lands li {
		min-width: 0;
		max-width: 100%;
	}
	.none {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
</style>
