
<script lang="ts">
import type { ComboExtra, ComboMatch, CompactCard, RankedCommander } from "@edh-lab/core";
import { base } from "$app/paths";
import { formatEur, pipsOf } from "$lib/collection-view/pipeline";
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Chip from "$lib/components/Chip.svelte";
import { builderHrefFor, colourWord, isPlayable, lowColourHints, uncoveredMessage } from "./view";

let {
  r,
  cards,
  open = $bindable(false),
}: { r: RankedCommander | null; cards: (CompactCard | undefined)[]; open?: boolean } = $props();

let el: HTMLDialogElement | undefined = $state();
const uid = $props.id();

$effect(() => {
  if (!el) return;
  if (open && !el.open) {
    el.showModal();
    el.scrollTop = 0;
  } else if (!open && el.open) el.close();
});

const parts = [
  { key: "staples", label: "Owned staples", hint: "Share of the commonly played cards you own" },
  { key: "synergy", label: "Synergy", hint: "Owned cards that suit this commander in particular" },
  { key: "combos", label: "Combos", hint: "Combos you can already assemble, or nearly" },
  { key: "cost", label: "Cheap to finish", hint: "Low cost for the best cards you are missing" },
  { key: "viability", label: "Enough cards", hint: "Playable cards and roles in these colours" },
] as const;

const pct = (n: number) => `${Math.round(n * 100)}%`;
const eur = (n: number | null) => (n === null ? "no price" : formatEur(n));
const incl = (n: number) => `${Math.round(n)}%`;
const b = $derived(r?.breakdown);

/** What "About X to finish" counts, in the owner's words (T-147): a yardstick, not the builder's list. */
function buyExplain(rc: RankedCommander): string {
  const c = rc.breakdown.cost;
  const commander = rc.commander.owned
    ? ""
    : rc.pair
      ? ", plus the commanders you do not own"
      : ", plus the commander";
  return `Counts up to ${c.maxPriced} of the most played cards on this commander's page that you do not own (in ${c.minInclusion}% of decks or more)${commander}. It is not what the deck builder would buy.`;
}

/** Short chip text for a combo that is not ready to play. */
function notReady(c: ComboMatch): string {
  const parts: string[] = [];
  if (c.commanderToBuy.length) parts.push("Commander not owned");
  if (c.missing.length) parts.push(`${c.missing.length} ${c.missing.length === 1 ? "card" : "cards"} to buy`);
  if (c.extras.length)
    parts.push(`${c.extras.length} extra ${c.extras.length === 1 ? "requirement" : "requirements"}`);
  return parts.join(" · ") || "Not ready";
}

/** Everything to buy for one combo: missing pieces, then the commander. Total null if a price is unknown. */
function toBuy(c: ComboMatch): { list: string; total: number | null } {
  const items = [
    ...c.missing.map((m) => ({ ...m, cmd: false })),
    ...c.commanderToBuy.map((m) => ({ ...m, cmd: true })),
  ];
  const list = items.map((m) => `${m.name}${m.cmd ? " (your commander)" : ""} ${eur(m.eur)}`).join(", ");
  const total = items.some((m) => m.eur === null) ? null : items.reduce((s, m) => s + (m.eur ?? 0), 0);
  return { list, total };
}

function extraText(e: ComboExtra): string {
  if (e.kind === "copies") return `${e.qty} copies of ${e.name} (a Commander deck allows one)`;
  if (e.commander) return `your commander must be: ${e.name}`;
  return e.qty > 1 ? `${e.qty} cards that fit: ${e.name}` : `a card that fits: ${e.name}`;
}
</script>

<dialog bind:this={el} aria-labelledby="{uid}-t" onclose={() => (open = false)} onclick={(e) => e.target === el && (open = false)}>
	{#if r && b}
		<div class="sheet" data-testid="breakdown">
			<header class="head">
				<div class="art" class:pairart={cards.length > 1} data-testid="breakdown-art">
					{#each cards as c, i (c?.oid ?? i)}
						<Card name={c?.name ?? r.name} type={c?.type ?? 'Legendary Creature'} colors={pipsOf(c?.ci ?? r.colourIdentity)} src={c?.img || undefined} priority />
					{/each}
				</div>
				<div class="id">
					<p class="eyebrow">Rank {r.rank}</p>
					<h2 id="{uid}-t">{r.name}</h2>
					<p class="meta">
						{#if r.colourIdentity === ''}<i class="ms ms-c ms-cost" aria-label="Colourless"></i>{/if}
						{#each pipsOf(r.colourIdentity) as p (p)}<i class="ms ms-{p} ms-cost" aria-hidden="true"></i>{/each}
						<span>{r.edhrec.deckCount.toLocaleString('en-IE')} decks on EDHREC</span>
						{#if r.edhrec.popularityRank}<span>#{r.edhrec.popularityRank} by popularity</span>{/if}
					</p>
					{#if r.edhrec.themes.length}
						<ul class="themes" aria-label="Themes">
							{#each r.edhrec.themes.slice(0, 4) as t (t)}<li><Chip>{t}</Chip></li>{/each}
						</ul>
					{/if}
					<div class="verdict">
						<p class="score" aria-label="Score {Math.round(r.score)} out of 100"><span>{Math.round(r.score)}</span><small>/100</small></p>
						<p class="buy">
							{#if b.cost.buyEur === 0}Nothing to buy for the top cards
							{:else}About <strong data-testid="buy-total">{formatEur(b.cost.buyEur)}</strong> to finish{/if}
							{#if !r.commander.owned}<br /><span class="muted">{r.pair ? 'A commander is not owned' : 'Commander not owned'}{r.commander.eur !== null ? `, ${formatEur(r.commander.eur)}` : ''}</span>{/if}
						</p>
						<p class="muted buyhow" data-testid="buy-explain">{buyExplain(r)}</p>
					</div>
				</div>
			</header>

			<section aria-labelledby="{uid}-score">
				<h3 id="{uid}-score">Score parts</h3>
				<ul class="parts">
					{#each parts as p (p.key)}
						{@const v = r.components[p.key]}
						<li>
							<span class="pl">{p.label}</span>
							<span class="bar" aria-hidden="true"><i style:width="{Math.round(v * 100)}%"></i></span>
							<span class="pv">{pct(v)}</span>
							<span class="ph">{p.hint}</span>
						</li>
					{/each}
				</ul>
				{#if b.gate < 1}
					<p class="muted note">Cheap to finish and Enough cards count in full once you own about a quarter of the staples.</p>
				{/if}
			</section>

			{#if b.coverage}
				<section aria-labelledby="{uid}-cov" data-testid="coverage">
					<h3 id="{uid}-cov">Colour coverage</h3>
					{#if b.coverage.uncovered}
						<p class="sub"><Chip tone="warn">{uncoveredMessage(b.coverage.uncovered)}</Chip></p>
					{:else if b.coverage.colours.length === 0}
						<p class="sub">A colourless commander needs no colour cards.</p>
					{:else}
						<p class="sub">You own cards in every colour of this commander.</p>
					{/if}
					{#if b.coverage.colours.length}
						<ul class="rows covrows">
							{#each b.coverage.colours as c (c.colour)}
								<li>
									<span class="nm"><i class="ms ms-{c.colour.toLowerCase()} ms-cost" aria-hidden="true"></i> {colourWord(c.colour)[0]?.toUpperCase()}{colourWord(c.colour).slice(1)}</span>
									<span class="num">{c.owned} {c.owned === 1 ? "card" : "cards"} owned</span>
								</li>
							{/each}
						</ul>
					{/if}
					{#each lowColourHints(b.coverage) as h (h)}<p class="muted note" data-testid="colour-hint">{h}. About {b.coverage.minColourCards} give full coverage.</p>{/each}
				</section>
			{/if}

			<div class="cols">
				<section aria-labelledby="{uid}-own">
					<p class="kicker">You have these</p>
					<h3 id="{uid}-own">Owned staples</h3>
					<p class="sub"><strong>{b.staples.owned}</strong> of {b.staples.listed} listed cards owned</p>
					{#if b.staples.cards.length}
						<ul class="rows" data-testid="owned-list">
							{#each b.staples.cards.slice(0, 10) as c (c.oid)}
								<li><span class="nm">{c.name}</span><span class="num">{incl(c.inclusion)} of decks</span></li>
							{/each}
						</ul>
					{:else}
						<p class="muted">None of this commander's usual cards are in your collection yet.</p>
					{/if}
				</section>

				<section aria-labelledby="{uid}-mis">
					<p class="kicker">You would need to buy</p>
					<h3 id="{uid}-mis">Missing staples</h3>
					<p class="sub">
						<strong>{formatEur(b.cost.buyEur)}</strong> for the {b.cost.missingCount} most played cards you lack{r.commander.owned ? '' : r.pair ? ' and the commanders you do not own' : ' and the commander'}
					</p>
					{#if b.cost.cards.length || (!r.commander.owned && !r.pair)}
						<ul class="rows" data-testid="missing-list">
							{#if !r.commander.owned && !r.pair}
								<li><span class="nm">{r.name} <span class="tag">commander</span></span><span class="num">{eur(r.commander.eur)}</span></li>
							{/if}
							{#each b.cost.cards.slice(0, 10) as c (c.oid)}
								<li><span class="nm">{c.name}</span><span class="num">{eur(c.eur)}</span></li>
							{/each}
						</ul>
					{:else}
						<p class="muted">You own every popular card for this commander.</p>
					{/if}
					{#if b.cost.unpricedCount > 0}
						<p class="muted note">{b.cost.unpricedCount} {b.cost.unpricedCount === 1 ? 'card has' : 'cards have'} no price, so the total uses an estimate.</p>
					{/if}
				</section>


				<section class="wide" aria-labelledby="{uid}-cmb">
					<h3 id="{uid}-cmb">Combos</h3>
					<p class="sub"><strong>{b.combos.readyCount}</strong> ready to play · {b.combos.completeCount - b.combos.readyCount + b.combos.nearCount} need more</p>
					{#if b.combos.complete.length + b.combos.near.length}
						<ul class="combos" data-testid="combo-list">
							{#each [...b.combos.complete, ...b.combos.near].slice(0, 6) as c (c.id)}
								<li>
									<p class="cp">{c.pieces.join(' + ')}</p>
									{#if c.produces.length}<p class="muted">{c.produces.slice(0, 2).join(', ')}</p>{/if}
									<p class="cm">
										{#if c.ready}<Chip tone="success">Ready to play</Chip>
										{:else}<Chip tone="warn">{notReady(c)}</Chip>{/if}
									</p>
									{#if !c.ready}
										{@const buy = toBuy(c)}
										<dl class="split" data-testid="combo-split">
											{#if c.have.length}<div><dt>You have</dt><dd>{c.have.join(', ')}</dd></div>{/if}
											{#if buy.list}<div><dt>You would need to buy</dt><dd>{buy.list}{buy.total !== null && c.missing.length + c.commanderToBuy.length > 1 ? ` · ${formatEur(buy.total)} in all` : ''}</dd></div>{/if}
											{#if c.extras.length}<div><dt>Also needs</dt><dd>{c.extras.map(extraText).join('; ')}</dd></div>{/if}
										</dl>
									{/if}
								</li>
							{/each}
						</ul>
					{:else}
						<p class="muted">No Commander Spellbook combos are in reach for this commander.</p>
					{/if}
				</section>

				<section class="wide" aria-labelledby="{uid}-fit">
					<h3 id="{uid}-fit">Cards you can play</h3>
					<p class="sub">
						<strong>{b.viability.nonlandPlayables}</strong> of {b.viability.minNonlandPlayables} nonland cards needed
						{#if r && isPlayable(r)}<Chip tone="success">Playable now</Chip>{:else if b.viability.viable}<Chip tone="warn">Missing a colour</Chip>{:else}<Chip tone="warn">Short on cards</Chip>{/if}
					</p>
					{#if b.viability.roles.length}
						<ul class="rows">
							{#each b.viability.roles as ro (ro.role)}
								<li><span class="nm">{ro.role}</span><span class="num">{ro.owned} / {ro.target}</span></li>
							{/each}
						</ul>
					{/if}
				</section>
			</div>

			<footer class="foot">
				<Button variant="primary" href={builderHrefFor(base, r)}>Build this deck</Button>
				<Button variant="secondary" onclick={() => (open = false)}>Close</Button>
			</footer>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		margin: auto;
		width: min(58rem, calc(100vw - 1.5rem));
		max-height: calc(100dvh - 1.5rem);
		padding: 0;
		overflow: auto;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-lg);
		color: var(--text);
		background: var(--surface);
		box-shadow: 0 30px 80px -20px rgb(0 0 0 / 0.7);
	}
	dialog::backdrop {
		background: rgb(4 10 8 / 0.62);
		backdrop-filter: blur(3px);
	}
	.sheet {
		display: grid;
		gap: var(--space-5);
		padding: var(--space-5);
	}
	/* Narrow: the card art sits above the text, centred. */
	.head {
		display: grid;
		grid-template-columns: 1fr;
		gap: var(--space-4);
		justify-items: center;
	}
	.head .art {
		width: min(11rem, 60%);
	}
	.head .art.pairart {
		display: flex;
		gap: var(--space-2);
		width: min(20rem, 100%);
	}
	.head .art.pairart > :global(*) {
		flex: 1 1 0;
		min-width: 0;
	}
	.id {
		justify-self: stretch;
	}
	@media (min-width: 640px) {
		.head {
			grid-template-columns: 10rem 1fr;
			gap: var(--space-5);
			justify-items: stretch;
			align-items: start;
		}
		.head .art {
			width: auto;
		}
		.head:has(.pairart) {
			grid-template-columns: 17rem 1fr;
		}
	}
	.eyebrow {
		margin: 0;
		font-size: var(--text-xs);
		font-weight: 650;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--accent);
	}
	h2 {
		margin: var(--space-1) 0 var(--space-2);
		font-family: var(--font-display);
		font-size: var(--text-xl);
		font-weight: 600;
		line-height: 1.15;
	}
	h3 {
		margin: 0 0 var(--space-2);
		font-size: var(--text-lg);
		font-weight: 600;
	}
	.meta {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.4rem;
		align-items: center;
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.meta span {
		margin-left: var(--space-2);
	}
	.themes {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin: var(--space-3) 0 0;
		padding: 0;
		list-style: none;
	}
	.verdict {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3) var(--space-5);
		margin-top: var(--space-4);
	}
	.score {
		margin: 0;
		display: flex;
		align-items: baseline;
		gap: 0.2rem;
		font-family: var(--font-display);
		font-size: 2.6rem;
		font-weight: 650;
		line-height: 1;
		color: var(--accent-strong);
		font-variant-numeric: tabular-nums;
	}
	:global([data-theme='light']) .score {
		color: var(--accent);
	}
	.score small {
		font-size: var(--text-sm);
		color: var(--muted);
		font-family: var(--font-body);
	}
	.buy {
		margin: 0;
		font-size: var(--text-sm);
	}
	.muted {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.note {
		margin-top: var(--space-3);
		font-size: var(--text-xs);
	}
	.parts {
		display: grid;
		gap: var(--space-3) var(--space-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.parts li {
		display: grid;
		grid-template-columns: 8.5rem 1fr 3rem;
		gap: 0 var(--space-3);
		align-items: center;
	}
	.pl {
		font-weight: 600;
		font-size: var(--text-sm);
	}
	.bar {
		height: 0.6rem;
		border-radius: var(--radius-pill);
		background: var(--surface-3);
		border: 1px solid var(--line);
		overflow: hidden;
	}
	.bar i {
		display: block;
		height: 100%;
		background: linear-gradient(90deg, var(--gold-bottom), var(--gold-top));
	}
	:global([data-theme='light']) .bar i {
		background: var(--accent);
	}
	.pv {
		text-align: right;
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
	}
	.ph {
		grid-column: 1 / -1;
		font-size: var(--text-xs);
		color: var(--muted);
		margin-top: 0.15rem;
	}
	.cols {
		display: grid;
		gap: var(--space-5);
	}
	@media (min-width: 760px) {
		.cols {
			grid-template-columns: 1fr 1fr;
		}
	}
	.cols section {
		padding: var(--space-4);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: var(--surface-2);
	}
	.sub {
		margin: 0 0 var(--space-3);
		font-size: var(--text-sm);
		color: var(--muted);
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}
	.sub strong {
		color: var(--text);
	}
	.rows,
	.combos {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 0;
	}
	.rows li {
		display: flex;
		justify-content: space-between;
		gap: var(--space-3);
		padding: 0.4rem 0;
		border-top: 1px solid var(--line);
		font-size: var(--text-sm);
	}
	.rows li:first-child {
		border-top: 0;
	}
	.nm {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.num {
		flex: none;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.combos li {
		display: grid;
		align-content: start;
		gap: 0.2rem;
		padding: var(--space-3) 0;
		border-top: 1px solid var(--line);
	}
	.combos li:first-child {
		border-top: 0;
		padding-top: 0;
	}
	.cp {
		margin: 0;
		font-size: var(--text-sm);
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.cm {
		margin: 0.15rem 0 0;
	}
	.kicker {
		margin: 0 0 var(--space-1);
		font-size: var(--text-xs);
		font-weight: 650;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--accent);
	}
	.buyhow {
		flex-basis: 100%;
		max-width: 38rem;
		font-size: var(--text-xs);
	}
	.tag {
		margin-left: var(--space-1);
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.split {
		display: grid;
		gap: 0.2rem;
		margin: var(--space-2) 0 0;
		font-size: var(--text-sm);
	}
	.split dt {
		font-size: var(--text-xs);
	}
	.cols .wide {
		grid-column: 1 / -1;
	}
	@media (min-width: 1024px) {
		.combos {
			grid-template-columns: 1fr 1fr;
			gap: 0 var(--space-5);
		}
		.combos li:nth-child(2) {
			border-top: 0;
			padding-top: 0;
		}
	}
	.split dt {
		color: var(--muted);
	}
	.split dd {
		margin: 0;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		justify-content: flex-end;
	}
	.covrows .nm {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.ms {
		font-size: 1.15rem;
	}
</style>
