<script lang="ts">
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Dialog from "$lib/components/Dialog.svelte";
import ActionBar from "./ActionBar.svelte";
import Battlefield from "./Battlefield.svelte";
import type { BoardCtx } from "./board.svelte";
import CardSheet from "./CardSheet.svelte";
import type { ClientState } from "./client";
import DecisionDialog from "./DecisionDialog.svelte";
import HandTray from "./HandTray.svelte";
import LogChat from "./LogChat.svelte";
import ManualWindow from "./ManualWindow.svelte";
import { commanderDamageTaken, commanderTax, LEFT_TEXT, rowOf, seatName } from "./model";
import OpponentSeat from "./OpponentSeat.svelte";
import Refusal from "./Refusal.svelte";
import { refusalInfo } from "./refusals";
import SetupPanel from "./SetupPanel.svelte";
import StackPanel from "./StackPanel.svelte";
import TableCard from "./TableCard.svelte";
import TurnBar from "./TurnBar.svelte";
import ZoneDialog, { type ZoneOpen } from "./ZoneDialog.svelte";
import ZoomView from "./ZoomView.svelte";

let { ctx, cs, onleave }: { ctx: BoardCtx; cs: ClientState; onleave: () => void } = $props();

/** During a game the table takes the whole phone screen: no bottom nav, a header that scrolls away. */
$effect(() => {
  const root = document.documentElement;
  root.classList.add("table-game");
  return () => {
    root.classList.remove("table-game");
    root.style.removeProperty("--sheet-h");
  };
});
let sheetH = $state(0);
$effect(() => {
  document.documentElement.style.setProperty("--sheet-h", `${sheetH}px`);
});
let narrow = $state(false);
$effect(() => {
  const q = matchMedia("(max-width: 767px)");
  narrow = q.matches;
  const on = () => (narrow = q.matches);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
});
/** Desktop: the board and the side column sit next to each other. */
let wide = $state(false);
$effect(() => {
  const q = matchMedia("(min-width: 1100px)");
  wide = q.matches;
  const on = () => (wide = q.matches);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
});
/** Phone: opponents fold into one summary row; tapping one opens its board (no sideways scrolling). */
let focusSeat = $state<number | null>(null);
/** Something of this seat (the player or a permanent) is a legal target right now. */
const seatHasTarget = (seat: number): boolean =>
  ctx.candidates.has(`p${seat}`) ||
  [...ctx.candidates.keys()].some(
    (k) => k.startsWith("c") && ctx.byId.get(Number(k.slice(1)))?.card.controller === seat,
  );
// Entering the game (or a reload) starts at the top, not at the lobby's scroll position.
$effect(() => {
  window.scrollTo(0, 0);
});

const view = $derived(ctx.view);
const me = $derived(ctx.me);
const you = $derived(view?.you ?? -1);
/** Opponents in turn order after you, as they sit around a table. */
const others = $derived.by(() => {
  if (!view) return [];
  const n = view.table.players.length;
  return Array.from({ length: n - 1 }, (_, i) => view.table.players[(you + 1 + i) % n]).filter(
    (p) => p !== undefined,
  );
});
const seats = $derived(cs.room?.seats ?? []);
const shownOpp = $derived(others.find((p) => p.seat === focusSeat));

/** Your cards grow when there are few of them, so the table never looks half empty. */
const nonLands = $derived(me?.battlefield.filter((c) => rowOf(ctx.infoOf(c)) !== "lands").length ?? 0);
const landCount = $derived((me?.battlefield.length ?? 0) - nonLands);
const fieldW = $derived(
  narrow ? 5.6 : (nonLands <= 3 ? 7.6 : nonLands <= 5 ? 6.8 : nonLands <= 8 ? 6 : 5.4) - (wide ? 0 : 0.4),
);
const landScale = $derived(narrow ? 0.85 : landCount <= 7 ? 0.78 : 0.68);

/**
 * Choosing targets: the first one that can be chosen comes into view above the bottom sheet (on a phone the
 * sheet would otherwise cover the lower half of it).
 */
$effect(() => {
  const picking = ctx.building !== null && ctx.specs.length > 0;
  void focusSeat;
  void narrow;
  if (!picking) return;
  const id = requestAnimationFrame(() => {
    document
      .querySelector<HTMLElement>(".tile.target, .perm.target, .otabs button.target")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  return () => cancelAnimationFrame(id);
});

const request = $derived(cs.request);
const myVote = $derived(request?.votes.find((v) => v.seat === you));

let decideOpen = $state(false);
let concedeOpen = $state(false);
let stopsOpen = $state(false);
let zone = $state<ZoneOpen>(null);
let overOpen = $state(false);

let overShown = false;
$effect(() => {
  // Once: after that the player can look at the final table.
  if (!overShown && (view?.phase === "ended" || cs.status === "ended")) {
    overShown = true;
    overOpen = true;
  }
});
const confirmOpen = () => ctx.confirm !== null;
const setConfirmOpen = (v: boolean) => {
  if (!v) ctx.confirm = null;
};

const result = $derived(view?.result ?? null);
const winner = $derived(result && result.winner !== null && view ? seatName(view, result.winner) : null);

/** Polite announcements: whose priority it is, and the newest log line. */
const announce = $derived.by(() => {
  if (!view) return "";
  const t = view.turn;
  const p = t?.priority;
  const last = view.log.at(-1)?.text ?? "";
  const prio = p === you ? "You have priority." : "";
  return `${prio} ${last}`.trim();
});

const stops = $derived(view?.autoPassStops ?? null);
const STOP_WORDS: {
  key: "ownMain" | "stack" | "opponentEndStep" | "attackers" | "manualOptions" | "always";
  label: string;
}[] = [
  { key: "ownMain", label: "My main phases" },
  { key: "stack", label: "When something is on the stack" },
  { key: "opponentEndStep", label: "Opponents' end steps" },
  { key: "attackers", label: "When creatures attack" },
  { key: "manualOptions", label: "When I have something to resolve by hand" },
  { key: "always", label: "Every time I could cast something" },
];
function setStop(key: string, on: boolean): void {
  void ctx.send({ type: "setAutoPass", on: view?.autoPass ?? true, stops: { [key]: on } });
}

const myCmd = $derived(view && you >= 0 ? commanderDamageTaken(view, you) : []);
const myTax = $derived(me ? commanderTax(me) : []);
const left = $derived(view && you >= 0 ? view.left[you] : null);
const presenceIssues = $derived(seats.filter((s) => s.seat !== you && !s.bot && s.presence !== "connected"));
</script>

<div class="live" aria-live="polite" aria-atomic="true">{announce}</div>

<div class="board" class:setup={view?.phase === "setup"}>
	<div class="main">
		<div class="top">
		{#if cs.status === "host-lost"}
			<Banner tone="warn" title="The host is gone">Waiting for the host to come back. The game is saved in their browser; nobody else can take over.</Banner>
		{/if}
		{#if cs.pending > 2}
			<Banner tone="warn" title="Reconnecting">Your moves are waiting to reach the host.</Banner>
		{/if}
		{#each presenceIssues as s (s.seat)}
			<p class="presence" role="status">{s.name} {s.presence === "away" ? "is away" : "lost the connection"}{cs.room?.standIn ? ": a bot plays for them" : ""}.</p>
		{/each}
		{#if request}
			<div class="vote" role="region" aria-label="Vote">
				<p><strong>{request.label}.</strong> {request.votes.filter((v) => v.yes).length} of {request.votes.length} agreed.</p>
				<div class="row">
					{#if request.by === you}
						<Button onclick={() => void ctx.client.cancelRequest(request.id)}>Withdraw</Button>
					{:else if myVote && myVote.yes === null}
						<Button variant="primary" onclick={() => void ctx.client.vote(request.id, true)}>Agree</Button>
						<Button onclick={() => void ctx.client.vote(request.id, false)}>Refuse</Button>
					{/if}
				</div>
			</div>
		{/if}

		{#if narrow}
			<!-- Phone: one row that sums up the opponents; tap one to open its board. -->
			<div class="otabs" role="group" aria-label="Opponents">
				{#each others as p (p.seat)}
					{@const open = p.seat === focusSeat}
					{@const target = seatHasTarget(p.seat)}
					<button type="button" id="otab-{p.seat}" aria-expanded={open} aria-controls="opane" title="{p.name}: {p.life} life, {p.hand.count} in hand" class:prio={view?.turn?.priority === p.seat} class:act={view?.turn?.active === p.seat} class:target onclick={() => (focusSeat = open ? null : p.seat)}>
						<span class="tn"><bdi>{p.name.replace(/ \(.*\)$/, "")}</bdi></span>
						<span class="tl">{p.life} <span class="th">{p.hand.count} in hand</span></span>
						{#if target}<span class="tt">Has targets</span>{/if}
					</button>
				{/each}
			</div>
			{#if shownOpp}
				<div id="opane" role="region" aria-labelledby="otab-{shownOpp.seat}">
					<OpponentSeat {ctx} player={shownOpp} seatInfo={seats.find((s) => s.seat === shownOpp.seat)} onzone={(seat, z) => (zone = { seat, zone: z })} />
				</div>
			{/if}
		{:else}
			<ul class="opps" aria-label="Opponents">
				{#each others as p (p.seat)}
					<li><OpponentSeat {ctx} player={p} seatInfo={seats.find((s) => s.seat === p.seat)} onzone={(seat, z) => (zone = { seat, zone: z })} /></li>
				{/each}
			</ul>
		{/if}
		</div>

		<div class="mat">
		{#if view?.phase === "setup"}
			<SetupPanel {ctx} />
		{:else}
			<section class="mine" aria-labelledby="me-h" class:priority={view?.turn?.priority === you} class:active={view?.turn?.active === you}>
				<header>
					<h2 id="me-h">{me?.name ?? "You"}</h2>
					<p class="life" aria-label="Your life {me?.life ?? 0}">{me?.life ?? 0}</p>
					<dl class="nums">
						<div><dt>Library</dt><dd>{me?.library.count ?? 0}</dd></div>
						{#if me?.counters.poison}<div class="warn"><dt>Poison</dt><dd>{me.counters.poison}</dd></div>{/if}
						{#each myCmd as c (c.from + c.name)}<div class:warn={c.amount >= 15}><dt>From {c.name}</dt><dd>{c.amount}</dd></div>{/each}
					</dl>
					<div class="zones">
						<button type="button" onclick={() => (zone = { seat: you, zone: "graveyard" })}>Graveyard {me?.graveyard.length ?? 0}</button>
						<button type="button" onclick={() => (zone = { seat: you, zone: "exile" })}>Exile {me?.exile.length ?? 0}</button>
						{#if me?.library.seen.length}<button type="button" onclick={() => (zone = { seat: you, zone: "library" })}>Looking at {me.library.seen.length}</button>{/if}
						{#if ctx.candidates.has(`p${you}`) || ctx.isPicked({ player: you })}
							<button type="button" class="tgt" aria-pressed={ctx.isPicked({ player: you })} onclick={() => ctx.pick({ player: you })}>{ctx.isPicked({ player: you }) ? "Targeted" : "Target yourself"}</button>
						{/if}
					</div>
				</header>
				{#if left}<p class="gone">You are out: {LEFT_TEXT[left.reason] ?? left.reason}. You can keep watching.</p>{/if}
				<div class="mine-body" class:nocz={!me?.command.length}>
				{#if me?.command.length}
				<div class="cz" role="group" aria-label="Your command zone">
					{#each me?.command ?? [] as c (c.id)}
						{@const castable = (ctx.casts.get(c.id) ?? []).some((h) => h.castable)}
						<div class="cmd">
							<TableCard {ctx} card={c} w={narrow ? 4.4 : 5.6} hint={castable ? "castable" : null} onactivate={() => (ctx.sheet = c.id)} />
							<span class="tax">Tax {myTax[c.commander ?? 0] ?? 0}</span>
						</div>
					{/each}
				</div>
				{/if}
				{#if me}<Battlefield {ctx} player={me} w={fieldW} {landScale} out={!!left} mine />{/if}
				</div>
			</section>
			<HandTray {ctx} />
		{/if}
		</div>
	</div>

	<aside class="side" aria-label="Turn, actions and log">
		<div class="s-turn"><TurnBar {ctx} onstops={() => (stopsOpen = true)} /></div>
		{#if view?.phase !== "setup"}<div class="sticky" bind:clientHeight={sheetH}><ActionBar {ctx} ondecide={() => (decideOpen = true)} onconcede={() => (concedeOpen = true)} /></div>{/if}
		{#if view?.phase !== "setup"}<div class="s-manual"><ManualWindow {ctx} /></div>{/if}
		<div class="s-stack"><StackPanel {ctx} /></div>
		<div class="s-log"><LogChat {ctx} chat={cs.chat} names={[...(view?.names ?? [])]} /></div>
		<div class="s-leave"><Button variant="ghost" onclick={onleave}>Leave the table</Button></div>
	</aside>
</div>
{#if view?.phase !== "setup"}<div class="sheet-fade" aria-hidden="true"></div>{/if}

<CardSheet {ctx} />
<DecisionDialog {ctx} bind:open={decideOpen} />
<ZoneDialog {ctx} bind:zone />
<ZoomView {ctx} />

<Dialog bind:open={confirmOpen, setConfirmOpen} title="The rules say no">
	{#if ctx.confirm}<Refusal refusal={refusalInfo(ctx.confirm.code, { cr: ctx.confirm.cr, message: ctx.confirm.message })} />{/if}
	<p>The table plays in assist mode, so you can do it anyway. Everyone sees it marked as an override in the log.</p>
	{#snippet actions()}
		<Button onclick={() => (ctx.confirm = null)}>Cancel</Button>
		<Button variant="primary" onclick={() => void ctx.confirmAnyway()}>Do it anyway</Button>
	{/snippet}
</Dialog>

<Dialog bind:open={concedeOpen} title="Concede the game?">
	<p>You leave the game (CR 104.3a). Your cards leave with you. You can keep watching.</p>
	{#snippet actions()}
		<Button onclick={() => (concedeOpen = false)}>Keep playing</Button>
		<Button variant="danger" onclick={() => { concedeOpen = false; void ctx.send({ type: "concede" }); }}>Concede</Button>
	{/snippet}
</Dialog>

<Dialog bind:open={stopsOpen} title="Where to stop">
	<p>The game passes for you when you have nothing to do. It stops at these points when you can act.</p>
	<label class="opt"><input type="checkbox" checked={view?.autoPass ?? true} onchange={(e) => void ctx.send({ type: "setAutoPass", on: e.currentTarget.checked })} /> Pass for me automatically</label>
	{#if stops}
		<fieldset disabled={!(view?.autoPass ?? true)}>
			<legend>Stop at</legend>
			{#each STOP_WORDS as s (s.key)}
				<label class="opt"><input type="checkbox" checked={stops[s.key]} onchange={(e) => setStop(s.key, e.currentTarget.checked)} /> {s.label}</label>
			{/each}
		</fieldset>
	{/if}
	{#snippet actions()}<Button onclick={() => (stopsOpen = false)}>Done</Button>{/snippet}
</Dialog>

<Dialog bind:open={overOpen} title="Game over">
	<div class="over" data-testid="game-over">
		<p class="big">{winner === "You" ? "You won." : winner ? `${winner} won.` : result ? "A draw." : "The game has ended."}</p>
		{#if result?.reason}<p>{result.reason}</p>{/if}
		{#if view}
			<ul>
				{#each view.table.players as p (p.seat)}
					{@const l = view.left[p.seat]}
					<li>{seatName(view, p.seat)}: {l ? `${LEFT_TEXT[l.reason] ?? l.reason}, turn ${l.turn}` : p.seat === result?.winner ? "won" : "still in"}, {p.life} life</li>
				{/each}
			</ul>
		{/if}
	</div>
	{#snippet actions()}
		<Button onclick={() => (overOpen = false)}>Look at the table</Button>
		<Button variant="primary" onclick={onleave}>Leave the table</Button>
	{/snippet}
</Dialog>

<style>
	.live {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
	.board {
		display: grid;
		gap: var(--space-4);
		grid-template-columns: minmax(0, 1fr);
	}
	.main,
	.side {
		display: contents;
	}
	.top,
	.mat {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3);
		align-content: start;
		min-width: 0;
	}
	/* Phone order: turn, opponents, stack, your side, hand, actions, log. */
	.s-turn {
		order: -1;
	}
	.top {
		order: 0;
	}
	.s-stack {
		order: 1;
	}
	.mat {
		order: 2;
	}
	.sticky {
		order: 3;
	}
	.s-log {
		order: 4;
	}
	.s-leave {
		order: 5;
	}
	/* Opening hands: your hand and its choice come first. */
	.board.setup .mat {
		order: -2;
	}
	.s-manual {
		order: -2;
		display: grid;
	}
	.s-manual:empty {
		display: none;
	}
	.s-stack:empty {
		display: none;
	}
	/* Phone and tablet: the actions are a bottom sheet over the table; the page leaves room for it. */
	.sticky {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 45;
		max-height: 60dvh;
		overflow: auto;
		padding: 0 0.5rem calc(0.5rem + env(safe-area-inset-bottom));
	}
	/* Phone: the table fades out where it passes under the sheet, so it reads as more below, not cut off. */
	.sheet-fade {
		display: none;
	}
	@media (max-width: 767px) {
		.sheet-fade {
			display: block;
			position: fixed;
			z-index: 44;
			left: 0;
			right: 0;
			bottom: calc(var(--sheet-h, 8rem) - 0.5rem);
			height: 3rem;
			pointer-events: none;
			background: linear-gradient(to bottom, transparent, color-mix(in srgb, var(--bg) 88%, transparent));
		}
	}
	.sticky :global(.bar) {
		border-radius: var(--radius-lg) var(--radius-lg) var(--radius-md) var(--radius-md);
		box-shadow: 0 -12px 30px -12px rgb(0 0 0 / 0.55);
	}
	/* In a game the board is the page: the lede goes, and on a phone the title only stays for screen readers. */
	:global(html.table-game .page-lede) {
		display: none;
	}
	:global(html.table-game .page-title) {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip: rect(0 0 0 0);
			white-space: nowrap;
	}
	@media (max-width: 1023px) {
		:global(html.table-game .site-nav) {
			display: none;
		}
		:global(html.table-game .site-header) {
			position: static;
		}
	}
	/* Phone: the page leaves room for the sheet, and a target scrolled into view stops above it. */
	@media (max-width: 767px) {
		:global(html.table-game .page) {
			padding-bottom: calc(var(--sheet-h, 8rem) + 1.5rem);
		}
		:global(html.table-game .tile),
		:global(html.table-game .perm),
		:global(html.table-game .otabs button) {
			scroll-margin-bottom: calc(var(--sheet-h, 8rem) + 1rem);
		}
	}
	/* Up to 1439 px the site's side rail gives its width to the table: the header is a plain top bar, as on a tablet. */
	@media (min-width: 1024px) and (max-width: 1439px) {
		:global(html.table-game .site-nav) {
			display: none;
		}
		:global(html.table-game .site-header) {
			position: static;
			width: auto;
			height: 3.75rem;
			padding: 0 clamp(1rem, 2vw, 2rem);
			background: var(--rail-bg);
			border-bottom: 1px solid var(--line);
		}
		:global(html.table-game .page) {
			margin-left: 0;
		}
	}
	/* In a game the board gets the width: slimmer page padding, and the background covers the whole document. */
	@media (min-width: 768px) and (max-width: 1023px) {
		:global(html.table-game .page) {
			padding-bottom: 2rem;
		}
	}
	@media (min-width: 1024px) {
		:global(html.table-game .page) {
			padding: 1.25rem clamp(1rem, 2vw, 2rem) 2rem;
		}
		:global(html.table-game .page-inner) {
			max-width: 96rem;
		}
	}
	/* The dialogs' blurred backdrop repaints the whole table when one opens (about 90 ms of the first interaction on a slow device). */
	:global(html.table-game dialog::backdrop) {
		backdrop-filter: none;
		background: rgb(4 10 8 / 0.72);
	}
	/* Ghost buttons read as buttons here (a border), and a disabled primary keeps a readable label. */
	:global(html.table-game .btn.ghost) {
		background: var(--surface-2);
		border-color: var(--line-strong);
	}
	:global(html.table-game .btn.ghost:disabled) {
		background: transparent;
		border-color: var(--line);
	}
	:global(html.table-game .btn.primary:disabled) {
		opacity: 1;
		color: var(--muted);
		background: var(--surface-3);
		border-color: var(--line-strong);
		box-shadow: none;
	}
	/* Tablet: turn bar and actions side by side on top, then the table at full width. Its own layout, not the phone's. */
	@media (min-width: 768px) and (max-width: 1099px) {
		/* Turn bar and actions share the first row; the rest is full width, in order (no empty rows, no stray gaps). */
		.board {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			align-items: start;
		}
		.board > *,
		.main > *,
		.side > * {
			grid-column: 1 / -1;
		}
		.s-manual {
			order: 1;
		}
		/* Resolving by hand: the window is a sheet at the bottom of the screen; the table stays in view above it. */
		.s-manual:has(:global(.manual)) {
			position: fixed;
			z-index: 44;
			left: 0.75rem;
			right: 0.75rem;
			bottom: 0;
			max-height: 40dvh;
			overflow: auto;
			overscroll-behavior: contain;
			border-radius: var(--radius-lg) var(--radius-lg) 0 0;
			box-shadow: 0 -12px 30px -12px rgb(0 0 0 / 0.55);
		}
		/* Compact: the groups of actions side by side under the text. */
		.s-manual :global(.manual) {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			column-gap: var(--space-5);
			border-bottom-left-radius: 0;
			border-bottom-right-radius: 0;
		}
		.s-manual :global(.manual > header),
		.s-manual :global(.manual .body > :not(.group)),
		.s-manual :global(.manual .body > .group:not(:has(.btns))) {
			grid-column: 1 / -1;
		}
		:global(html.table-game .page:has(.s-manual .manual:not(.folded))) {
			padding-bottom: calc(40dvh + 1.5rem);
		}
		.s-turn {
			grid-column: 1;
			grid-row: 1;
			order: 0;
		}
		.board.setup .s-turn {
			grid-column: 1 / -1;
			grid-row: auto;
		}
		.sticky {
			grid-column: 2;
			grid-row: 1;
			position: static;
			max-height: none;
			overflow: visible;
			padding: 0;
			order: 0;
		}
		.s-stack {
			order: 1;
		}
		.top {
			order: 2;
		}
		.mat {
			order: 3;
		}
		.s-log {
			order: 4;
		}
		.s-leave {
			order: 5;
		}
		.sticky :global(.bar) {
			box-shadow: var(--shadow);
		}
	}
	/* Tablet: the sheet scrolls inside itself; its title and Done stay at the top. */
	@media (min-width: 768px) and (max-width: 1099px) {
		.s-manual :global(.manual > header) {
			position: sticky;
			top: 0;
			z-index: 1;
			margin: calc(-1 * var(--space-3)) calc(-1 * var(--space-4)) 0;
			padding: var(--space-3) var(--space-4) var(--space-2);
			background: inherit;
			border-radius: var(--radius-lg) var(--radius-lg) 0 0;
		}
	}
	.otabs {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		gap: 0.3rem;
	}
	.otabs button {
		display: grid;
		gap: 0.05rem;
		justify-items: start;
		min-height: 3.2rem;
		padding: 0.3rem 0.6rem;
		font: inherit;
		color: var(--text);
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		cursor: pointer;
		text-align: left;
	}
	.otabs button.prio {
		box-shadow: 0 0 0 2px var(--accent);
	}
	.otabs button:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.tn {
		max-width: 100%;
		font-size: 0.8rem;
		font-weight: 650;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.th {
		font-family: var(--font-body);
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--muted);
	}
	.tt {
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--info);
	}
	.otabs button.target {
		border: 2px dashed var(--info);
	}
	.otabs button[aria-expanded="true"] {
		border-color: var(--accent);
		background: color-mix(in srgb, var(--accent) 12%, var(--surface));
	}
	.tl {
		font-family: var(--font-display);
		font-size: 1.15rem;
		font-weight: 600;
		color: var(--accent-strong);
		font-variant-numeric: tabular-nums;
	}
	.opps {
		list-style: none;
		margin: 0;
		padding: 0 0 0.3rem;
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(16.5rem, 82%);
		gap: var(--space-3);
		overflow-x: auto;
		scroll-snap-type: x mandatory;
	}
	.opps li {
		scroll-snap-align: start;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		min-width: 0;
	}
	.mine {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--radius-lg);
		/* The playmat: your side of the table. */
		background:
			radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, var(--bg-glow) 55%, transparent), transparent 70%),
			color-mix(in srgb, var(--surface) 70%, var(--bg));
		border: 1px solid var(--line-strong);
	}
	.mine.priority {
		box-shadow: 0 0 0 2px var(--accent), 0 0 30px -8px var(--accent);
	}
	.mine header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
	h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--text-lg);
		font-weight: 600;
	}
	.life {
		margin: 0;
		font-family: var(--font-display);
		font-size: 2.3rem;
		line-height: 1;
		font-weight: 600;
		color: var(--accent-strong);
		font-variant-numeric: tabular-nums;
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
	}
	.warn dd {
		color: var(--danger);
	}
	.zones {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		margin-left: auto;
	}
	.zones button {
		min-height: 2.75rem;
		padding: 0.25rem 0.7rem;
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
		border: 1px dashed var(--info);
		color: var(--info);
	}
	.mine-body {
		display: grid;
		gap: var(--space-3);
	}
	/* The command zone sits beside the battlefield at every width: the hand stays near the top of a phone. */
	.mine-body {
		grid-template-columns: auto minmax(0, 1fr);
		align-items: start;
	}
	.mine-body.nocz {
		grid-template-columns: minmax(0, 1fr);
	}
	.cz {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding-right: var(--space-3);
		border-right: 1px dashed var(--line);
	}
	.cmd {
		display: grid;
		justify-items: center;
		gap: 0.2rem;
	}
	.tax {
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.gone {
		margin: 0;
		color: var(--danger);
	}
	.presence {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		font-size: var(--text-sm);
		border-left: 3px solid var(--warn);
		background: var(--surface);
		border-radius: var(--radius-sm);
	}
	.vote {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--radius-md);
		background: var(--surface);
		border: 1px solid var(--info);
	}
	.vote p {
		margin: 0;
		font-size: var(--text-sm);
	}
	.row {
		display: flex;
		gap: var(--space-2);
	}
	.opt {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 2.75rem;
		color: var(--text);
	}
	.opt input {
		flex: none;
		width: 1.25rem;
		height: 1.25rem;
		accent-color: var(--accent);
	}
	fieldset {
		margin: var(--space-2) 0 0;
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
	}
	.over {
		display: grid;
		gap: var(--space-2);
		color: var(--text);
	}
	.over p {
		margin: 0;
	}
	.big {
		font-family: var(--font-display);
		font-size: var(--text-xl);
	}
	.over ul {
		margin: 0;
		padding-left: 1.1rem;
		font-size: var(--text-sm);
	}
	@media (min-width: 768px) {
		.opps {
			grid-auto-flow: row;
			grid-auto-columns: auto;
			grid-template-columns: repeat(auto-fit, minmax(min(13.5rem, 100%), 1fr));
			overflow: visible;
			scroll-snap-type: none;
		}
	}
	@media (min-width: 1100px) {
		.board {
			grid-template-columns: minmax(0, 1fr) 20rem;
			align-items: start;
		}
		.main,
		.side {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-3);
			align-content: start;
			min-width: 0;
		}
		.main {
			grid-column: 1;
		}
		.side {
			grid-column: 2;
			grid-row: 1;
			position: sticky;
			top: 1rem;
		}
		.sticky {
			position: static;
			max-height: none;
			overflow: visible;
			padding: 0;
		}
		.sticky :global(.bar) {
			box-shadow: var(--shadow);
		}
		/*
		 * Docked under the turn bar and the actions, beside the table (nothing you may tap is covered). The column
		 * scrolls with the page while it is open, so every action is reachable without a scroll box.
		 */
		.s-manual {
			order: 3;
		}
		/* Compact in the 20rem column, so every action fits on a 900 px high screen with the turn bar above. */
		.s-manual :global(.manual) {
			gap: var(--space-2);
		}
		.s-manual :global(.manual .btn) {
			min-height: 2.5rem;
			padding: 0 0.9rem;
		}
		.side:has(:global(.manual)) {
			position: static;
		}
	}
</style>
