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
import FxLayer from "./FxLayer.svelte";
import HandTray from "./HandTray.svelte";
import LogChat from "./LogChat.svelte";
import ManualWindow from "./ManualWindow.svelte";
import Medallion from "./Medallion.svelte";
import { commanderDamageTaken, commanderTax, LEFT_TEXT, rowOf, seatName, shortName } from "./model";
import OpponentSeat from "./OpponentSeat.svelte";
import Refusal from "./Refusal.svelte";
import { refusalInfo } from "./refusals";
import SetupPanel from "./SetupPanel.svelte";
import StackPanel from "./StackPanel.svelte";
import { portraitSrc, seatKind, seatTone, waitingSeats } from "./seats";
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
/** Desktop: the table is the screen, all four seats on one mat, with the side column next to it. */
let wide = $state(false);
$effect(() => {
  const q = matchMedia("(min-width: 1100px)");
  wide = q.matches;
  const on = () => (wide = q.matches);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
});
/** Desktop: cards follow the screen's height (about 1 at 900 px), so the whole table fits without a scroll. */
let k = $state(1);
$effect(() => {
  const scale = () => {
    // A little under the height's share, so a busy table still ends above the screen's edge.
    k = wide ? Math.round(Math.max(0.8, Math.min(1.25, (innerHeight - 24) / 900)) * 50) / 50 : 1;
  };
  scale();
  addEventListener("resize", scale);
  return () => removeEventListener("resize", scale);
});
let boardEl = $state<HTMLDivElement>();
/** Phone and tablet: opponents fold into one summary row; tapping one opens its board (no sideways scrolling). */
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
  narrow
    ? nonLands <= 4
      ? 5.6
      : nonLands <= 6
        ? 4.8
        : 4.3
    : wide
      ? k * (nonLands <= 4 ? 6.6 : nonLands <= 6 ? 6.2 : nonLands <= 8 ? 5.8 : 5.4)
      : nonLands <= 3
        ? 7.2
        : nonLands <= 5
          ? 6.4
          : nonLands <= 8
            ? 5.6
            : 5,
);
const landScale = $derived(narrow ? 0.85 : wide ? 0.66 : landCount <= 7 ? 0.74 : 0.66);
const handW = $derived(wide ? 7.2 * k : 7);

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
const hasTop = $derived(
  cs.status === "host-lost" || cs.pending > 2 || presenceIssues.length > 0 || request !== null,
);

const seatOf = (seat: number) => seats.find((s) => s.seat === seat);
const artOf = (seat: number): string => {
  const c = view?.table.players[seat]?.commanders[0];
  return portraitSrc(c, c ? ctx.cards.get(c.oracleId)?.img : undefined);
};
const waitingOn = $derived(waitingSeats(view));
const myTurn = $derived(view?.turn?.active === you);
const myPriority = $derived(view?.turn?.priority === you);
const myTag = $derived(
  left
    ? `Out: ${LEFT_TEXT[left.reason] ?? left.reason}`
    : myTurn && myPriority
      ? "Your turn, you have priority"
      : myTurn
        ? "Your turn"
        : myPriority
          ? "You have priority"
          : "",
);
const ended = $derived(view?.phase === "ended" || cs.status === "ended");
const overText = $derived(
  winner === "You"
    ? "You won."
    : winner
      ? `${shortName(winner)} won.`
      : result
        ? "A draw."
        : "The game has ended.",
);
</script>

<div class="live" aria-live="polite" aria-atomic="true">{announce}</div>

<div class="board" class:setup={view?.phase === "setup"} class:wide style:--k={k} bind:this={boardEl}>
	<div class="main">
		{#if hasTop}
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
		</div>
		{/if}

		{#if !wide}
			<!-- Phone and tablet: one row that sums up the opponents; tap one to open its side of the table. -->
			<div class="fold">
			<div class="otabs" role="group" aria-label="Opponents">
				{#each others as p (p.seat)}
					{@const open = p.seat === focusSeat}
					{@const target = seatHasTarget(p.seat)}
					{@const gone = view?.left[p.seat] ?? null}
					<button type="button" id="otab-{p.seat}" aria-expanded={open} aria-controls="opane" title="{p.name}: {p.life} life, {p.hand.count} in hand{gone ? ', out of the game' : ''}" class:prio={view?.turn?.priority === p.seat} class:act={view?.turn?.active === p.seat} class:target class:gone={!!gone} style:--tone="var(--seat-{seatTone(p.seat)})" onclick={() => (focusSeat = open ? null : p.seat)}>
						<Medallion fx={ctx.fx} seat={p.seat} name={p.name} life={p.life} art={artOf(p.seat)} kind={seatKind(seatOf(p.seat))} size={2.5} bare active={view?.turn?.active === p.seat} priority={view?.turn?.priority === p.seat} waiting={waitingOn.has(p.seat) && !gone} out={!!gone} />
						<span class="tx">
							<span class="tn"><bdi>{shortName(p.name)}</bdi></span>
							<span class="tl"><span class="sr">{p.life} life, </span>{gone ? "Out" : `Hand ${p.hand.count}`}</span>
							{#if target}<span class="tt">Has targets</span>{/if}
						</span>
					</button>
				{/each}
			</div>
			{#if shownOpp}
				<div id="opane" class="opane" role="region" aria-labelledby="otab-{shownOpp.seat}">
					<OpponentSeat {ctx} player={shownOpp} seatInfo={seatOf(shownOpp.seat)} onzone={(seat, z) => (zone = { seat, zone: z })} />
				</div>
			{/if}
			</div>
		{/if}

		<div class="mat" class:ended>
			{#if wide}
				<ul class="opps" aria-label="Opponents">
					{#each others as p (p.seat)}
						<li><OpponentSeat {ctx} player={p} seatInfo={seatOf(p.seat)} onzone={(seat, z) => (zone = { seat, zone: z })} /></li>
					{/each}
				</ul>
			{/if}
			<!-- The middle of the table: the turn sweeps across it, and the result stays on it. -->
			<div class="mid">
				{#if ctx.fx.banner && ctx.fx.motion}{#key ctx.fx.banner.id}<p class="turn-banner" aria-hidden="true" data-testid="turn-banner">{ctx.fx.banner.text}</p>{/key}{/if}
				{#if ended}<p class="over-banner" data-testid="over-banner">Game over. {overText}</p>{/if}
			</div>
		{#if view?.phase === "setup"}
			<SetupPanel {ctx} />
		{:else}
			<section class="mine" aria-labelledby="me-h" class:priority={myPriority} class:active={myTurn} class:out={!!left} style:--tone="var(--seat-{seatTone(you)})">
				{#if left}<p class="gone">You are out: {LEFT_TEXT[left.reason] ?? left.reason}. You can keep watching.</p>{/if}
				<div class="mine-body" class:nocz={!me?.command.length}>
				{#if me?.command.length}
				<div class="cz" role="group" aria-label="Your command zone">
					{#each me?.command ?? [] as c (c.id)}
						{@const castable = (ctx.casts.get(c.id) ?? []).some((h) => h.castable)}
						<div class="cmd">
							<TableCard {ctx} card={c} w={narrow ? 4.4 : wide ? (me.command.length > 1 ? 4.3 : 5.4) * k : 5.2} hint={castable ? "castable" : null} onactivate={() => (ctx.sheet = c.id)} />
							<span class="tax">Tax {myTax[c.commander ?? 0] ?? 0}</span>
						</div>
					{/each}
				</div>
				{/if}
				{#if me}<Battlefield {ctx} player={me} w={fieldW} {landScale} out={!!left} mine single={!narrow} />{/if}
				</div>
				<header class="plate">
					<div class="who">
						<h2 id="me-h">{me?.name ?? "You"}</h2>
						<p class="tag" class:on={myPriority}>{myTag}</p>
						<dl class="nums">
							<div class="sr"><dt>Your life</dt><dd>{me?.life ?? 0}</dd></div>
							<div><dt>Hand</dt><dd>{me?.hand.count ?? 0}</dd></div>
							<div><dt>Library</dt><dd>{me?.library.count ?? 0}</dd></div>
							{#if me?.counters.poison}<div class="warn"><dt>Poison</dt><dd>{me.counters.poison}</dd></div>{/if}
							{#each myCmd as c (c.from + c.name)}<div class:warn={c.amount >= 15} title="Commander damage from {c.name}"><dt>From {c.name.split(",")[0]}</dt><dd>{c.amount}</dd></div>{/each}
						</dl>
					</div>
					{#if me}
						<Medallion fx={ctx.fx} seat={you} name={me.name} life={me.life} art={artOf(you)} kind={seatKind(seatOf(you))} size={wide ? 3.7 * k : 3.6} active={myTurn} priority={myPriority} waiting={waitingOn.has(you) && !left} out={!!left} target={ctx.candidates.has(`p${you}`) && !ctx.isPicked({ player: you })} picked={ctx.isPicked({ player: you })} />
					{/if}
					<div class="zones">
						<button type="button" onclick={() => (zone = { seat: you, zone: "graveyard" })}>Graveyard {me?.graveyard.length ?? 0}</button>
						<button type="button" onclick={() => (zone = { seat: you, zone: "exile" })}>Exile {me?.exile.length ?? 0}</button>
						{#if me?.library.seen.length}<button type="button" onclick={() => (zone = { seat: you, zone: "library" })}>Looking at {me.library.seen.length}</button>{/if}
						{#if ctx.candidates.has(`p${you}`) || ctx.isPicked({ player: you })}
							<button type="button" class="tgt" aria-pressed={ctx.isPicked({ player: you })} onclick={() => ctx.pick({ player: you })}>{ctx.isPicked({ player: you }) ? "Targeted" : "Target yourself"}</button>
						{/if}
					</div>
				</header>
			</section>
			<HandTray {ctx} fan={!narrow} w={handW} />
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
	<FxLayer {ctx} host={boardEl} />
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
					<li style:--tone="var(--seat-{seatTone(p.seat)})">{seatName(view, p.seat)}: {l ? `${LEFT_TEXT[l.reason] ?? l.reason}, turn ${l.turn}` : p.seat === result?.winner ? "won" : "still in"}, {p.life} life</li>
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
	/*
	 * The table's own colours. A seat keeps its colour for everyone at the table (the Okabe-Ito set, told apart
	 * with the common colour-vision deficiencies); gold stays for the turn and priority, blue for targets.
	 */
	:global(html.table-game) {
		--seat-0: #6cc3f5;
		--seat-1: #ff8a4c;
		--seat-2: #3fd6a6;
		--seat-3: #e58fd2;
		--attack: #ff6b4a;
		--mat-a: #123529;
		--mat-b: #06140f;
		--mat-ink: rgb(230 192 104 / 0.2);
		--mat-edge: rgb(230 192 104 / 0.45);
	}
	:global(html.table-game[data-theme="light"]) {
		--seat-0: #0b62a0;
		--seat-1: #a8410b;
		--seat-2: #0a6e4f;
		--seat-3: #8a2f80;
		--attack: #b3260f;
		--mat-a: #f1f5f0;
		--mat-b: #cfdbd2;
		--mat-ink: rgb(20 60 46 / 0.2);
		--mat-edge: rgb(82 60 4 / 0.55);
	}
	.board {
		position: relative;
		display: grid;
		gap: var(--space-3);
		grid-template-columns: minmax(0, 1fr);
	}
	.main,
	.side {
		display: contents;
	}
	.top,
	.fold {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		align-content: start;
		min-width: 0;
	}
	/* One mat for the whole table: felt and gold in the dark theme, pale stone and ink in the light one. */
	.mat {
		position: relative;
		isolation: isolate;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		align-content: start;
		min-width: 0;
		padding: var(--space-3);
		border-radius: var(--radius-lg);
		background: radial-gradient(120% 90% at 50% 42%, var(--mat-a), var(--mat-b));
		border: 1px solid var(--mat-edge);
		box-shadow: var(--shadow);
	}
	/* The stitched line inside the mat's edge. */
	.mat::after {
		content: "";
		position: absolute;
		inset: 5px;
		z-index: -1;
		border-radius: calc(var(--radius-lg) - 4px);
		border: 1px solid var(--mat-ink);
		pointer-events: none;
	}
	.mid {
		position: relative;
		display: grid;
		place-items: center;
		min-height: 0;
	}
	.turn-banner {
		position: absolute;
		left: 50%;
		top: 50%;
		z-index: 7;
		margin: 0;
		padding: 0.3rem 3rem 0.4rem;
		font-family: var(--font-display);
		font-size: clamp(1.5rem, 3vw, 2.3rem);
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
		color: #f6dc98;
		background: linear-gradient(90deg, transparent, rgb(6 14 11 / 0.9) 20% 80%, transparent);
		border-block: 1px solid rgb(230 192 104 / 0.6);
		transform: translate(-50%, -50%);
		opacity: 0;
		pointer-events: none;
	}
	.over-banner {
		position: relative;
		z-index: 5;
		margin: 0;
		padding: 0.45rem 1.6rem 0.55rem;
		font-family: var(--font-display);
		font-size: var(--text-xl);
		font-weight: 600;
		line-height: 1.25;
		text-align: center;
		color: var(--text);
		background: var(--surface);
		border: 1px solid var(--accent);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow);
	}
	/* Phone order: turn, opponents, stack, your side, hand, actions, log. */
	.s-turn {
		order: -1;
	}
	.top,
	.fold {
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
	/* Phone: the actions are a bottom sheet over the table; the page leaves room for it. */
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
	/* In a game the board is the page: the lede goes, and the title only stays for screen readers. */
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
	/* From 1024 px the site's side rail gives its width to the table: the header is a plain top bar, as on a tablet. */
	@media (min-width: 1024px) {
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
			padding: 0.75rem clamp(0.75rem, 1.5vw, 1.5rem) 2rem;
		}
		:global(html.table-game .page-inner) {
			max-width: 110rem;
		}
	}
	@media (min-width: 768px) and (max-width: 1023px) {
		:global(html.table-game .page) {
			padding-bottom: 2rem;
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
		.board > :global(*),
		.main > :global(*),
		.side > :global(*) {
			grid-column: 1 / -1;
		}
		/* Resolving by hand: the window is part of the page, above your side, so it never covers your cards. */
		.s-manual {
			order: 1;
		}
		/* Compact: the groups of actions side by side under the text. */
		.s-manual :global(.manual) {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			column-gap: var(--space-5);
		}
		.s-manual :global(.manual > header),
		.s-manual :global(.manual .body > :not(.group)),
		.s-manual :global(.manual .body > .group:not(:has(.btns))) {
			grid-column: 1 / -1;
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
		.top,
		.fold {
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
	/* The opponents' summary row: a portrait, the name, the life total on the medallion, cards in hand. */
	.otabs {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		gap: 0.35rem;
	}
	.otabs button {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
		min-height: 3.6rem;
		padding: 0.3rem 0.5rem 0.25rem;
		font: inherit;
		color: var(--text);
		text-align: left;
		background: radial-gradient(140% 120% at 50% 0%, var(--mat-a), var(--mat-b));
		border: 1px solid var(--line-strong);
		border-bottom: 3px solid var(--tone);
		border-radius: var(--radius-md);
		cursor: pointer;
	}
	.otabs button.act {
		border-color: var(--accent);
		border-bottom-color: var(--tone);
	}
	.otabs button.prio {
		box-shadow: 0 0 0 2px var(--accent);
	}
	.otabs button:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.otabs button.target {
		border: 2px dashed var(--info);
	}
	.otabs button[aria-expanded="true"] {
		background: color-mix(in srgb, var(--accent) 14%, var(--surface));
	}
	.tx {
		display: grid;
		min-width: 0;
		gap: 0.05rem;
	}
	.tn {
		max-width: 100%;
		font-size: 0.85rem;
		font-weight: 650;
		line-height: 1.2;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.otabs button.act .tn {
		color: var(--accent-strong);
	}
	/* The number is on the medallion: here it is for screen readers and for the smallest phones. */
	.tl {
		font-size: 0.75rem;
		line-height: 1.2;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tt {
		font-size: 0.75rem;
		font-weight: 700;
		line-height: 1.15;
		color: var(--info);
	}
	.opane {
		border-radius: var(--radius-lg);
		background: radial-gradient(120% 100% at 50% 0%, var(--mat-a), var(--mat-b));
		border: 1px solid var(--mat-edge);
		isolation: isolate;
	}
	.opps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		/* Nameplate, state, piles, cards: the same four rows for every seat. */
		grid-template-rows: repeat(4, auto);
		row-gap: 0.3rem;
	}
	.opps li {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: subgrid;
		grid-row: span 4;
		min-width: 0;
		padding: 0 0.2rem;
	}
	/* An engraved line between two seats. */
	.opps li + li {
		border-left: 1px solid var(--mat-ink);
	}
	.mine {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		min-width: 0;
	}
	/* Your side is lit on your turn. */
	.mine::before {
		content: "";
		position: absolute;
		inset: -0.4rem;
		z-index: -1;
		border-radius: var(--radius-md);
		background: radial-gradient(80% 90% at 50% 100%, color-mix(in srgb, var(--accent) 20%, transparent), transparent 78%);
		opacity: 0;
		pointer-events: none;
	}
	.mine.active::before {
		opacity: 1;
	}
	/* Your nameplate: who you are on the left, the medallion with your life in the middle, your piles on the right. */
	.plate {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
		align-items: center;
		gap: var(--space-3);
		padding-top: 0.45rem;
		border-top: 1px solid var(--mat-ink);
	}
	.who {
		display: grid;
		gap: 0.1rem;
		min-width: 0;
		padding-left: 0.6rem;
		border-left: 3px solid var(--tone);
	}
	h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--text-lg);
		font-weight: 600;
		line-height: 1.2;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.mine.active h2 {
		color: var(--accent-strong);
	}
	.tag {
		margin: 0;
		min-height: 1.05rem;
		font-size: var(--text-xs);
		line-height: 1.3;
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tag.on {
		color: var(--text);
		font-weight: 700;
	}
	.mine.out .tag {
		color: var(--danger);
		font-weight: 650;
	}
	.nums {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.8rem;
		font-size: var(--text-xs);
		line-height: 1.35;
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
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
	.zones {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.3rem;
	}
	.zones button {
		min-height: 2.75rem;
		padding: 0.25rem 0.7rem;
		font: inherit;
		font-size: var(--text-xs);
		color: var(--text);
		background: color-mix(in srgb, var(--surface-2) 80%, transparent);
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
		font-weight: 700;
	}
	/* The command zone sits beside the battlefield at every width: the hand stays near the top of a phone. */
	.mine-body {
		display: grid;
		gap: var(--space-3);
		grid-template-columns: auto minmax(0, 1fr);
		align-items: start;
	}
	.mine-body.nocz {
		grid-template-columns: minmax(0, 1fr);
	}
	.cz {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: 0.45rem var(--space-3) 0 0.2rem;
		border-right: 1px dashed var(--mat-ink);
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
		padding: 0;
		list-style: none;
		display: grid;
		gap: 0.25rem;
		font-size: var(--text-sm);
	}
	.over li {
		padding-left: 0.6rem;
		border-left: 3px solid var(--tone);
	}
	/* Phone: the nameplate is compact, and the piles' buttons sit under each other. */
	@media (max-width: 599px) {
		.mat {
			padding: var(--space-2);
		}
		.plate {
			gap: var(--space-2);
		}
		.zones button {
			padding: 0.25rem 0.55rem;
		}
		.tag {
			white-space: normal;
		}
	}
	/*
	 * 1100 px and wider: the table is the screen. The mat is as high as the window, the three opponents sit
	 * across the top and you at the bottom; the side column holds the turn, the stack and the log, with the
	 * actions in the bottom right corner.
	 */
	@media (min-width: 1100px) {
		:global(html.table-game .page) {
			min-height: 0;
			padding-bottom: 0.75rem;
		}
		.board {
			grid-template-columns: minmax(0, 1fr) 20rem;
			align-items: start;
		}
		/* As high as the window, and it stays in view while a longer side column (resolving by hand) scrolls. */
		.main {
			grid-column: 1;
			display: flex;
			flex-direction: column;
			gap: var(--space-2);
			min-width: 0;
			min-height: calc(100dvh - 5.25rem);
			position: sticky;
			top: 0.75rem;
		}
		.mat {
			flex: 1;
			grid-template-rows: auto minmax(1.25rem, 1fr) auto auto;
			align-content: stretch;
			gap: 0.35rem;
			padding: 0.6rem var(--space-3) 0.5rem;
		}
		/* An engraved rosette marks the middle of the table. */
		.mid::before {
			content: "";
			position: absolute;
			left: 50%;
			top: 50%;
			z-index: -1;
			width: min(24rem, 52%);
			aspect-ratio: 1;
			transform: translate(-50%, -50%);
			border-radius: 50%;
			background: repeating-conic-gradient(var(--mat-ink) 0 0.5deg, transparent 0.5deg 15deg);
			-webkit-mask-image: radial-gradient(closest-side, transparent 0 40%, #000 40.5% 41%, transparent 41.5% 52%, #000 52.5% 70%, transparent 70.5% 80%, #000 80.5% 81.5%, transparent 82%);
			mask-image: radial-gradient(closest-side, transparent 0 40%, #000 40.5% 41%, transparent 41.5% 52%, #000 52.5% 70%, transparent 70.5% 80%, #000 80.5% 81.5%, transparent 82%);
			opacity: 0.55;
			pointer-events: none;
		}
		/* Opening hands: the middle of the table is the hand itself. */
		.board.setup .mid::before {
			display: none;
		}
		.plate {
			padding-top: 0.3rem;
		}
		.zones button {
			min-height: 2.25rem;
		}
		.side {
			grid-column: 2;
			grid-row: 1;
			display: flex;
			flex-direction: column;
			gap: var(--space-2);
			min-width: 0;
			position: sticky;
			top: 0.75rem;
			align-self: start;
			height: calc(100dvh - 5.25rem);
		}
		.s-turn {
			order: 0;
		}
		.s-stack {
			order: 1;
			flex: 0 1 auto;
			min-height: 0;
			max-height: 42%;
			overflow-y: auto;
			scrollbar-width: thin;
			border-radius: var(--radius-lg);
		}
		/* The log takes the room that is left and scrolls inside it. */
		.s-log {
			order: 2;
			flex: 1 1 0;
			min-height: 5rem;
			overflow-y: auto;
			scrollbar-width: thin;
			border-radius: var(--radius-lg);
		}
		.s-log :global(.lc) {
			min-height: 100%;
			align-content: start;
		}
		.s-leave {
			order: 3;
			display: flex;
			justify-content: flex-end;
		}
		.s-leave :global(.btn) {
			min-height: 2.25rem;
			font-size: var(--text-xs);
		}
		/* The buttons you press all the time: the bottom right corner of the screen. */
		.sticky {
			order: 4;
			position: static;
			max-height: none;
			overflow: visible;
			padding: 0;
		}
		.sticky :global(.bar) {
			box-shadow: var(--shadow);
			border-color: var(--mat-edge);
		}
		/*
		 * Resolving by hand: the window is docked under the turn bar and the actions, beside the table (nothing you
		 * may tap is covered). The column scrolls with the page while it is open, so every action is reachable.
		 */
		.side:has(:global(.manual)) {
			position: static;
			height: auto;
		}
		.side:has(:global(.manual)) .sticky {
			order: 1;
		}
		.side:has(:global(.manual)) .s-manual {
			order: 2;
		}
		.side:has(:global(.manual)) .s-stack {
			order: 3;
			max-height: none;
		}
		.side:has(:global(.manual)) .s-log {
			order: 4;
			flex: none;
			overflow: visible;
		}
		.side:has(:global(.manual)) .s-leave {
			order: 5;
		}
		/* Compact in the 20rem column, so every action fits on a 900 px high screen with the turn bar above. */
		.s-manual :global(.manual) {
			gap: var(--space-2);
		}
		.s-manual :global(.manual .btn) {
			min-height: 2.5rem;
			padding: 0 0.9rem;
		}
	}
	@media (min-width: 1500px) {
		.board {
			grid-template-columns: minmax(0, 1fr) 22rem;
		}
	}
	@media (prefers-reduced-motion: no-preference) {
		.mine::before {
			transition: opacity 0.35s ease;
		}
		.turn-banner {
			animation: sweep 1.45s ease-out;
		}
		.over-banner {
			animation: arrive 0.6s cubic-bezier(0.2, 0.9, 0.3, 1.2);
		}
	}
	@keyframes sweep {
		0% {
			opacity: 0;
			transform: translate(-64%, -50%) scale(0.96);
		}
		14% {
			opacity: 1;
			transform: translate(-50%, -50%) scale(1);
		}
		72% {
			opacity: 1;
			transform: translate(-50%, -50%) scale(1);
		}
		100% {
			opacity: 0;
			transform: translate(-40%, -50%) scale(1);
		}
	}
	@keyframes arrive {
		0% {
			opacity: 0;
			transform: scale(0.7);
		}
		100% {
			opacity: 1;
			transform: scale(1);
		}
	}
</style>
