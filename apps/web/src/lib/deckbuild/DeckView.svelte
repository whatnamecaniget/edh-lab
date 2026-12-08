<script lang="ts">
import {
  type BuiltDeck,
  type ComboInput,
  type CompactCard,
  deckBracket,
  type EdhrecInput,
  edhrecPagesFor,
  type RolesInput,
} from "@edh-lab/core";
import { onMount } from "svelte";
import { base } from "$app/paths";
import { pipsOf } from "$lib/collection-view/pipeline";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Chip from "$lib/components/Chip.svelte";
import Field from "$lib/components/Field.svelte";
import ManaCost from "$lib/components/ManaCost.svelte";
import Panel from "$lib/components/Panel.svelte";
import Stat from "$lib/components/Stat.svelte";
import Charts from "./Charts.svelte";
import { eur, type GroupBy, groupPicks, ROLE_LABEL } from "./model";
import { type SwapSuggestion, suggestSwaps } from "./swaps";

let {
  deck,
  cards,
  cardMap,
  owned,
  edhrec,
  roles,
  combos = [],
  budgetEur,
  onremove,
  onadd,
  onswap,
}: {
  deck: BuiltDeck;
  cards: readonly CompactCard[];
  cardMap: ReadonlyMap<string, CompactCard>;
  owned: ReadonlyMap<string, number>;
  edhrec: EdhrecInput;
  roles: RolesInput;
  /** Spellbook combos, for the bracket's combo count. */
  combos?: readonly ComboInput[];
  budgetEur: number;
  onremove: (oid: string) => void;
  onadd: (card: CompactCard) => void;
  onswap: (s: SwapSuggestion) => void;
} = $props();

let groupBy = $state<GroupBy>("role");
let addQuery = $state("");
/** Tiles show the art; the list is one line per card, for long decks and small screens. */
let layout = $state<"tiles" | "list">("tiles");
/** On small screens only the first group starts open, so the page is not thousands of pixels long. */
let compact = $state(false);
onMount(() => {
  if (matchMedia("(max-width: 1099px)").matches) {
    layout = "list";
    compact = true;
  }
});

const noEdhrec = $derived(edhrecPagesFor(deck.commanders, edhrec).length === 0);
const bracket = $derived(deckBracket(deck, combos.length > 0 ? combos : undefined));
const bracketHint = $derived(
  [
    `${bracket.gameChangers} Game ${bracket.gameChangers === 1 ? "Changer" : "Changers"}`,
    ...(bracket.combos !== undefined
      ? [`${bracket.combos} ${bracket.combos === 1 ? "combo" : "combos"}`]
      : []),
  ].join(", "),
);
const upgrades = $derived(deck.upgrades ?? []);
const left = $derived(Math.max(0, budgetEur - deck.buys.totalEur));

const groups = $derived(groupPicks(deck, groupBy));
const count = $derived(deck.picks.reduce((n, p) => n + p.qty, 0) + deck.commanders.length);
const v = $derived(deck.validation);
const buys = $derived(
  deck.picks.filter((p) => p.source === "buy").sort((a, b) => (b.eur ?? 0) - (a.eur ?? 0)),
);
const swaps = $derived(
  suggestSwaps(deck, {
    cards: cardMap,
    owned,
    edhrec,
    roles,
    budgetLeftEur: Math.max(0, budgetEur - deck.buys.totalEur),
  }),
);

const inDeck = $derived(
  new Set([...deck.picks.map((p) => p.card.oid), ...deck.commanders.map((c) => c.oid)]),
);
const aq = $derived(addQuery.trim().toLowerCase());
const found = $derived(
  aq.length < 2
    ? []
    : cards
        .filter(
          (c) =>
            c.leg.commander === "legal" &&
            c.name.toLowerCase().includes(aq) &&
            !inDeck.has(c.oid) &&
            !/^Basic\b/.test(c.type) &&
            [...c.ci].every((x) => deck.colourIdentity.includes(x)),
        )
        .sort((a, b) => Number(owned.has(b.oid)) - Number(owned.has(a.oid)) || a.name.localeCompare(b.name))
        .slice(0, 6),
);

const pips = (ci: string): string => (ci === "" ? "{C}" : [...ci].map((c) => `{${c}}`).join(""));
const statusTone = { ok: "success", short: "warn", over: "warn", "no-data": "neutral" } as const;
const statusText = (r: BuiltDeck["roles"][number]): string =>
  r.status === "ok"
    ? "On target"
    : r.status === "short"
      ? `${r.min - r.count} short`
      : r.status === "over"
        ? `${r.count - r.max} over`
        : "No role data";
</script>

{#snippet stopLine(msg: string)}
	<p class="stop" data-testid="upgrade-stop">{msg}{#if left >= 0.01 && !/is left\.$/.test(msg)}{' '}{eur(left)} of the budget is not spent.{/if}</p>
{/snippet}

<div class="view" data-testid="deck-view">
	<section class="summary" aria-label="Deck summary">
		<div data-testid="validation">
			{#if v.ok}
				<Banner tone="success" title="Legal Commander deck">{count} cards, colour identity {deck.colourIdentity || 'colourless'}. Every card passed the rules check.</Banner>
			{:else}
				<Banner tone="error" title="Not legal yet">{v.errors.length} {v.errors.length === 1 ? 'problem' : 'problems'} to fix. The deck has {count} of 100 cards.</Banner>
			{/if}
			{#if v.errors.length}
				<ul class="issues" data-testid="validation-errors">
					{#each v.errors as e, i (i)}
						<li><Chip tone="danger">{e.source === 'cr' ? `CR ${e.rule}` : e.rule}</Chip><span>{e.message}</span></li>
					{/each}
				</ul>
			{/if}
			{#if v.warnings.length}
				<ul class="issues">
					{#each v.warnings as w, i (i)}
						<li><Chip tone="warn">{w.source === 'cr' ? `CR ${w.rule}` : w.rule}</Chip><span>{w.message}</span></li>
					{/each}
				</ul>
			{/if}
		</div>

		{#if noEdhrec && Object.keys(edhrec.commanders).length > 0}
			<div data-testid="no-edhrec-commander"><Banner tone="warn" title={deck.commanders.length > 1 ? "No EDHREC data for these commanders" : "No EDHREC data for this commander"}>Picks use card popularity and role targets only, and the buy list may be empty or thin.</Banner></div>
		{/if}

		<Panel as="div">
			<div class="stats">
				<div data-testid="stat-total"><Stat label="Cards" value="{count}/100" /></div>
				<div><Stat label="Lands" value={String(deck.stats.lands)} hint="{deck.stats.nonlands} spells" /></div>
				<div><Stat label="Average mana value" value={deck.stats.averageMv.toFixed(2)} hint="spells only" /></div>
				<div data-testid="stat-buys"><Stat label="To buy" value={eur(deck.buys.totalEur)} hint="{deck.buys.count} {deck.buys.count === 1 ? 'card' : 'cards'}" /></div>
				<div data-testid="stat-bracket"><Stat label="Bracket (1 to 5)" value={String(bracket.bracket)} hint={bracketHint} /></div>
				<div>
					<Stat label="Colour identity" value={deck.colourIdentity || 'Colourless'} />
					<ManaCost cost={pips(deck.colourIdentity)} size="md" />
				</div>
			</div>
		</Panel>
		<div><Button variant="secondary" href="{base}/lab/goldfish/">Goldfish this deck</Button></div>
	</section>

	<Charts stats={deck.stats} identity={deck.colourIdentity} />

	<div class="cols">
		<!-- Reports come first in the DOM so tab order matches what a phone shows; wide screens place them on the right. -->
		<aside class="side" aria-label="Deck reports">
			<Panel as="section" aria-labelledby="roles-h" data-testid="roles">
				<h2 id="roles-h">Roles</h2>
				<table>
					<thead><tr><th scope="col">Role</th><th scope="col" class="num">Cards</th><th scope="col" class="num">Target</th><th scope="col">Status</th></tr></thead>
					<tbody>
						{#each deck.roles as r (r.role)}
							<tr>
								<th scope="row">{ROLE_LABEL[r.role]}</th>
								<td class="num" data-testid="role-count-{r.role}">{r.status === 'no-data' ? '–' : r.count}{#if r.status !== 'no-data' && r.lands > 0}{' '}<span class="landnote">+ {r.lands} {r.lands === 1 ? 'land' : 'lands'}</span>{/if}</td>
								<td class="num">{r.min}–{r.max}</td>
								<td><Chip tone={statusTone[r.status]}>{statusText(r)}</Chip></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</Panel>

			{#if deck.shortfalls.length}
				<Panel as="section" aria-labelledby="short-h" data-testid="shortfalls">
					<h2 id="short-h">What the builder could not do</h2>
					<ul class="plain">
						{#each deck.shortfalls as s, i (i)}<li>{s.message}</li>{/each}
					</ul>
				</Panel>
			{/if}

			<Panel as="section" aria-labelledby="buys-h" data-testid="buys">
				<h2 id="buys-h">Buy list</h2>
				{#if buys.length === 0}
					<p class="muted">Nothing to buy. Every card is in your collection{budgetEur > 0 ? ' or a basic land' : ''}.</p>
				{:else}
					<p class="total" data-testid="buys-total">{eur(deck.buys.totalEur)} <span class="muted">for {deck.buys.count} {deck.buys.count === 1 ? 'card' : 'cards'}{deck.buys.unpriced ? `, ${deck.buys.unpriced} without a price` : ''}</span></p>
					<ul class="plain buy">
						{#each buys as p (p.card.oid)}
							<li><span>{p.card.name}</span><span class="price">{p.eur === null ? 'No price' : eur(p.eur)}</span></li>
						{/each}
					</ul>
				{/if}
				{#if !upgrades.length && deck.upgradeStop}{@render stopLine(deck.upgradeStop)}{/if}
			</Panel>
		</aside>
		<div class="main">
			{#if upgrades.length}
				<Panel as="section" aria-labelledby="up-h" data-testid="upgrades">
					<h2 id="up-h">Upgrades</h2>
					<p class="sub">The foundation comes first: synergy, popularity and cheap cards. What the budget left went on these swaps, each clearly better than the card it replaces. The more a card costs, the clearer its gain must be, so cards above about €300 are left out on purpose.</p>
					<ul class="swaplist">
						{#each upgrades as u (u.card.oid)}
							<li class="uprow" data-testid="upgrade-row">
								<div class="swaptext">
									<p class="swapline"><strong>{u.card.name}</strong> <span class="muted">replaces</span> {u.replaces.name} <Chip tone="warn">{eur(u.eur)}</Chip></p>
									<p class="muted">{u.reasons.join(' ')}</p>
								</div>
							</li>
						{/each}
					</ul>
					{#if deck.upgradeStop}{@render stopLine(deck.upgradeStop)}{/if}
				</Panel>
			{/if}

			{#if swaps.length}
				<Panel as="section" aria-labelledby="swaps-h" data-testid="swaps">
					<h2 id="swaps-h">Swap suggestions</h2>
					<p class="sub">Cards that fit this commander better than the weakest picks. Buys stay inside your budget.</p>
					<ul class="swaplist">
						{#each swaps as s (s.card.oid)}
							<li>
								<div class="swaptext">
									<p class="swapline"><strong>{s.card.name}</strong> <span class="muted">for</span> {s.out.card.name}
										{#if s.source === 'buy'}<Chip tone="warn">Buy {s.eur === null ? '' : eur(s.eur)}</Chip>{:else}<Chip tone="success">Owned</Chip>{/if}
									</p>
									<p class="muted">{s.reason}</p>
								</div>
								<Button size="sm" onclick={() => onswap(s)}><span class="sr">Swap {s.out.card.name} for {s.card.name}</span><span aria-hidden="true">Swap</span></Button>
							</li>
						{/each}
					</ul>
				</Panel>
			{/if}

			<Panel as="section" aria-labelledby="list-h">
				<div class="listhead">
					<h2 id="list-h">Card list</h2>
					<div class="segs">
						<div class="seg" role="group" aria-label="Group cards by">
							<button type="button" aria-pressed={groupBy === 'role'} onclick={() => (groupBy = 'role')}>Role</button>
							<button type="button" aria-pressed={groupBy === 'type'} onclick={() => (groupBy = 'type')}>Type</button>
						</div>
						<div class="seg" role="group" aria-label="Card layout">
							<button type="button" aria-pressed={layout === 'tiles'} onclick={() => (layout = 'tiles')}>Tiles</button>
							<button type="button" aria-pressed={layout === 'list'} onclick={() => (layout = 'list')}>List</button>
						</div>
					</div>
				</div>

				<div class="add">
					<Field label="Add a card" kind="search" bind:value={addQuery} placeholder="Search by name" hint="Cards in this colour identity that are legal in Commander." />
					{#if found.length}
						<ul class="found" data-testid="add-results">
							{#each found as c (c.oid)}
								<li>
									<span class="nm">{c.name}</span>
									<ManaCost cost={c.mc} size="sm" />
									{#if owned.has(c.oid)}<Chip tone="success">Owned</Chip>{:else if c.eur !== null}<Chip tone="warn">Buy {eur(c.eur)}</Chip>{:else}<Chip>No price</Chip>{/if}
									<Button size="sm" onclick={() => { onadd(c); addQuery = ''; }} disabled={!owned.has(c.oid) && c.eur === null}><span class="sr">Add {c.name}</span><span aria-hidden="true">Add</span></Button>
								</li>
							{/each}
						</ul>
					{:else if aq.length >= 2}
						<p class="muted">No card matches that in this colour identity.</p>
					{/if}
				</div>

				<div class="cmdr" data-testid="commander-row">
					{#each deck.commanders as c (c.oid)}
						<div class="cmdrcard"><Card name={c.name} type={c.type} colors={pipsOf(c.ci)} src={c.img || undefined} priority /></div>
						<div>
							<p class="label">Commander</p>
							<p class="cname">{c.name}</p>
							<p class="muted">{c.type}</p>
							<ManaCost cost={c.mc} />
						</div>
					{/each}
				</div>

				{#each groups as g, gi (g.key)}
					<details class="group" open={!compact || gi === 0} data-testid="group-{g.key.replace(/\W/g, '')}">
						<summary><span class="arrow" aria-hidden="true"></span><h3>{g.label} <span class="n">{g.count}</span></h3></summary>
						{#if layout === 'list'}
						<ul class="lines">
							{#each g.picks as p (p.card.oid)}
								<li class="line" data-testid="pick">
									<span class="lname" title={p.card.name}>{#if p.qty > 1}{p.qty}× {/if}{p.card.name}</span>
										<span class="lchip">{#if p.source === 'buy'}<Chip tone="warn">Buy {p.eur === null ? '' : eur(p.eur)}</Chip>{:else if p.source === 'owned'}<Chip tone="success">Owned</Chip>{:else}<Chip>Basic</Chip>{/if}</span>
										{#if p.source === 'basic'}<button type="button" class="mini" onclick={() => onadd(p.card)}><span class="sr">Add another {p.card.name}</span><span aria-hidden="true">+</span></button>{/if}
										<button type="button" class="mini" onclick={() => onremove(p.card.oid)}><span class="sr">Remove {p.qty > 1 ? 'one ' : ''}{p.card.name}</span><span aria-hidden="true">−</span></button>
								</li>
							{/each}
						</ul>
						{:else}
						<ul class="tiles">
							{#each g.picks as p (p.card.oid)}
								<li class="tile" data-testid="pick">
									<Card name={p.card.name} type={p.card.type} colors={pipsOf(p.card.ci)} src={p.card.img || undefined} qty={p.qty > 1 ? p.qty : undefined} />
									<div class="meta">
										<p class="tname">{p.card.name}</p>
										<p class="tsub">
											{#if p.source === 'buy'}<Chip tone="warn">Buy {p.eur === null ? '' : eur(p.eur)}</Chip>{:else if p.source === 'owned'}<Chip tone="success">Owned</Chip>{:else}<Chip>Basic land</Chip>{/if}
										</p>
										<p class="why">{p.reason}</p>
										<div class="tact">
											{#if p.source === 'basic'}<Button size="sm" onclick={() => onadd(p.card)}><span class="sr">Add another {p.card.name}</span><span aria-hidden="true">+1</span></Button>{/if}
											<Button size="sm" variant="ghost" onclick={() => onremove(p.card.oid)}><span class="sr">Remove {p.qty > 1 ? 'one ' : ''}{p.card.name}</span><span aria-hidden="true">{p.source === 'basic' ? '−1' : 'Remove'}</span></Button>
										</div>
									</div>
								</li>
							{/each}
						</ul>
						{/if}
					</details>
				{/each}
			</Panel>
		</div>

	</div>
</div>

<style>
	.view { display: grid; gap: var(--space-5); }
	.summary { display: grid; gap: var(--space-4); }
	.issues { list-style: none; margin: var(--space-3) 0 0; padding: 0; display: grid; gap: var(--space-2); font-size: var(--text-sm); }
	.issues li { display: grid; grid-template-columns: auto 1fr; gap: var(--space-3); align-items: start; }
	.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr)); gap: var(--space-4); }
	h2 { margin: 0 0 var(--space-3); font-size: var(--text-lg); font-family: var(--font-display); }
	h3 { margin: 0; font-size: var(--text-base); font-family: var(--font-display); }
	.sub, .muted { margin: 0; color: var(--muted); font-size: var(--text-sm); }
	.sub { margin-bottom: var(--space-3); }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	.cols { display: grid; gap: var(--space-5); grid-template-columns: minmax(0, 1fr); align-items: start; }
	.main, .side { display: grid; gap: var(--space-5); min-width: 0; }
	.swaplist { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
	.swaplist li { display: grid; grid-template-columns: 1fr auto; gap: var(--space-3); align-items: center; padding-top: var(--space-3); border-top: 1px solid var(--line); }
	.swapline { margin: 0 0 0.2rem; display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; overflow-wrap: anywhere; }
	.swaplist li.uprow { grid-template-columns: 1fr; }
	.stop { margin: var(--space-4) 0 0; font-size: var(--text-sm); padding-left: var(--space-3); border-left: 3px solid var(--accent); overflow-wrap: anywhere; }
	.listhead { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: var(--space-3); margin-bottom: var(--space-3); }
	.listhead h2 { margin: 0; }
	.seg { display: inline-flex; border: 1px solid var(--line-strong); border-radius: var(--radius-pill); overflow: hidden; }
	.seg button { font: inherit; font-size: var(--text-sm); font-weight: 600; padding: 0.5rem 1rem; min-height: 2.5rem; border: 0; color: var(--text); background: transparent; cursor: pointer; }
	.seg button[aria-pressed='true'] { background: var(--text); color: var(--surface); }
	.add { display: grid; gap: var(--space-3); margin-bottom: var(--space-5); }
	.found { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
	.found li { display: grid; grid-template-columns: 1fr auto auto auto; gap: var(--space-3); align-items: center; padding: 0.5rem 0.75rem; background: var(--surface-2); border-radius: var(--radius-md); }
	.nm { font-weight: 600; overflow-wrap: anywhere; }
	.cmdr { display: grid; grid-template-columns: 7.5rem 1fr; gap: var(--space-4); align-items: center; margin-bottom: var(--space-5); padding-bottom: var(--space-5); border-bottom: 1px solid var(--line); }
	.label { margin: 0; font-size: var(--text-xs); color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }
	.cname { margin: 0.1rem 0; font-family: var(--font-display); font-size: var(--text-lg); overflow-wrap: anywhere; }
	.group { margin-top: var(--space-5); }
	.group > summary { cursor: pointer; padding-bottom: var(--space-2); border-bottom: 1px solid var(--line); margin-bottom: var(--space-4); list-style: none; display: flex; align-items: center; gap: var(--space-2); min-height: 2.5rem; }
	.group > summary::-webkit-details-marker { display: none; }
	.arrow::before { content: '▾'; color: var(--text); font-size: var(--text-base); }
	.group:not([open]) .arrow::before { content: '▸'; }
	.group:not([open]) > summary { margin-bottom: 0; }
	.segs { display: flex; flex-wrap: wrap; gap: var(--space-3); }
	.lines { list-style: none; margin: 0; padding: 0; display: grid; }
	.line { display: flex; flex-wrap: nowrap; align-items: center; gap: var(--space-2); height: 2.75rem; border-bottom: 1px solid var(--line); }
	.lname { flex: 1 1 0; min-width: 0; font-size: var(--text-sm); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.lchip { flex: none; white-space: nowrap; }
	.mini { flex: none; width: 2.25rem; height: 2.25rem; display: inline-grid; place-items: center; font: inherit; font-size: var(--text-lg); line-height: 1; border: 1px solid var(--line-strong); border-radius: var(--radius-md); background: var(--surface); color: var(--text); cursor: pointer; }
	.mini:hover { border-color: var(--accent); background: var(--surface-3); }
	.n { margin-left: 0.4rem; font-size: var(--text-sm); color: var(--muted); font-weight: 500; font-variant-numeric: tabular-nums; }
	.tiles { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr)); }
	.tile { display: grid; gap: var(--space-2); align-content: start; min-width: 0; }
	.meta { display: grid; gap: 0.3rem; }
	.tname { margin: 0; font-size: var(--text-sm); font-weight: 600; overflow-wrap: anywhere; line-height: 1.25; }
	.tsub { margin: 0; }
	.why { margin: 0; font-size: var(--text-xs); color: var(--muted); display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
	.tact { display: flex; gap: var(--space-2); flex-wrap: wrap; }
	table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
	th, td { text-align: left; padding: 0.45rem 0.4rem; border-bottom: 1px solid var(--line); font-weight: 500; }
	thead th { font-size: var(--text-xs); color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
	tbody th { font-weight: 600; }
	.num { text-align: right; font-variant-numeric: tabular-nums; }
	.landnote { color: var(--muted); display: block; font-size: var(--text-xs); white-space: nowrap; }
	.plain { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); font-size: var(--text-sm); }
	.buy li { display: flex; justify-content: space-between; gap: var(--space-3); padding-bottom: var(--space-2); border-bottom: 1px solid var(--line); }
	.price { font-variant-numeric: tabular-nums; color: var(--accent-strong); white-space: nowrap; }
	.total { margin: 0 0 var(--space-3); font-size: var(--text-xl); font-family: var(--font-display); }
	.total .muted { font-size: var(--text-sm); font-family: var(--font-body, inherit); }
	/* Below the two-column layout the reports (roles, buy list) come before the long card list. */
	@media (min-width: 1100px) {
		.cols { grid-template-columns: minmax(0, 1fr) 22rem; }
		.main { grid-column: 1; grid-row: 1; }
		td :global(.chip) { white-space: nowrap; }
		.side { grid-column: 2; grid-row: 1; position: sticky; top: var(--space-4); }
		.summary { grid-template-columns: 1fr; }
	}
</style>
