<script lang="ts">
import type { SeatInfo } from "../session/protocol";
import Battlefield from "./Battlefield.svelte";
import type { BoardCtx } from "./board.svelte";
import { commanderDamageTaken, commanderTax, LEFT_TEXT, type PlayerView } from "./model";

type Props = {
  ctx: BoardCtx;
  player: PlayerView;
  seatInfo: SeatInfo | undefined;
  onzone: (seat: number, zone: "graveyard" | "exile" | "command" | "library") => void;
};
let { ctx, player, seatInfo, onzone }: Props = $props();
let wide = $state(false);
$effect(() => {
  const q = matchMedia("(min-width: 1100px)");
  wide = q.matches;
  const on = () => (wide = q.matches);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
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
			<h3><bdi>{player.name}</bdi></h3>
			<p class="pres {presence}"><span class="dot" aria-hidden="true"></span>{presenceText[presence]}{seatInfo?.bot ? ` (${seatInfo.bot})` : ""}{priority ? ", has priority" : ""}{waiting ? ", deciding" : ""}</p>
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
		<button type="button" onclick={() => onzone(player.seat, "command")}>Command{tax.some((t) => t > 0) ? `, tax ${tax.join("/")}` : ""}</button>
		<button type="button" onclick={() => onzone(player.seat, "graveyard")}>Graveyard {player.graveyard.length}</button>
		<button type="button" onclick={() => onzone(player.seat, "exile")}>Exile {player.exile.length}</button>
		{#if targetable || picked}
			<button type="button" class="tgt" class:picked aria-pressed={picked} onclick={() => ctx.pick({ player: player.seat })}>{picked ? "Targeted" : "Target"}</button>
		{/if}
	</div>
	<Battlefield {ctx} {player} w={wide ? 3.7 : 3.1} />
</article>

<style>
	.opp {
		display: grid;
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
	.opp.out {
		opacity: 0.6;
	}
	header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: var(--space-2);
	}
	.who {
		min-width: 0;
	}
	h3 {
		margin: 0;
		font-size: var(--text-base);
		font-weight: 650;
		overflow-wrap: anywhere;
	}
	.pres {
		margin: 0.1rem 0 0;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.dot {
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
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.9rem;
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
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}
	.zones button {
		min-height: 2.25rem;
		padding: 0.25rem 0.6rem;
		font: inherit;
		font-size: var(--text-xs);
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-pill);
		cursor: pointer;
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
</style>
