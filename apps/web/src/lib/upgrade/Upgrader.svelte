<script lang="ts">
import {
  type BuiltDeck,
  type ComboInput,
  type CompactCard,
  deckBracket,
  EASE_FROM_EUR,
  type EdhrecExpensiveInput,
  expensiveWeightFor,
  planUpgrades,
  toCardmarketWants,
  toCsv,
  type UpgradeSuggestion,
} from "@edh-lab/core";
import { onMount } from "svelte";
import { base } from "$app/paths";
import { CollectionStore } from "$lib/collection/store";
import { pipsOf } from "$lib/collection-view/pipeline";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Chip from "$lib/components/Chip.svelte";
import EmptyState from "$lib/components/EmptyState.svelte";
import Field from "$lib/components/Field.svelte";
import ManaCost from "$lib/components/ManaCost.svelte";
import Panel from "$lib/components/Panel.svelte";
import Skeleton from "$lib/components/Skeleton.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import { type BuildData, getBuildData, getCombos, getExpensive } from "$lib/deckbuild/data";
import { BRACKET_OPTIONS, eur, toBracket } from "$lib/deckbuild/model";
import { restoreDeck } from "$lib/deckbuild/session";
import { DeckStore, type SavedDeck } from "$lib/deckbuild/store";
import {
  BUDGET_STOPS,
  bracketsFor,
  budgetAt,
  MAX_BUDGET,
  normaliseBudget,
  normaliseCap,
  PREFS_KEY,
  parsePrefs,
  serialisePrefs,
  slug,
  stopIndex,
} from "./model";

let ready = $state(false);
let loadError = $state("");
let notice = $state("");
let saved = $state.raw<SavedDeck[]>([]);
let owned = $state.raw<ReadonlyMap<string, number>>(new Map());
let data = $state.raw<BuildData | null>(null);
/** Spellbook combos, loaded after the page is ready; the plan is worked out again when they arrive. */
let combos = $state.raw<readonly ComboInput[] | null>(null);
/**
 * What the most expensive decks play (T-154, about 2.4 MB), loaded once the budget goes above EASE_FROM_EUR
 * (below that it changes nothing). Until it arrives the plan is made without it, then made again.
 */
let expensive = $state.raw<EdhrecExpensiveInput | null>(null);
let expensiveLoad: Promise<void> | null = null;

let deckId = $state<string>("");
let budget = $state(25);
/** Bracket picked for the upgrades; "auto": the deck's own, at least 3 (T-173). */
let bracketChoice = $state("auto");
let capText = $state("");
const CAP_DELAY_MS = 400;
let copied = $state(false);

const cardMap = $derived(new Map(cardData.cards.map((c) => [c.oid, c])));
const savedDeck = $derived(saved.find((s) => s.id === deckId));
const deck = $derived.by((): BuiltDeck | null => {
  if (!savedDeck || !data) return null;
  return restoreDeck(savedDeck, {
    cards: cardMap,
    owned: [...owned].map(([oid, qty]) => ({ oid, qty })),
    edhrec: data.edhrec,
    roles: data.roles,
  });
});
// Each new card limit rebuilds the plan, so it applies once typing stops.
let cap = $state<number | null>(null);
$effect(() => {
  const next = normaliseCap(capText);
  if (next === cap) return;
  const t = setTimeout(() => {
    cap = next;
  }, CAP_DELAY_MS);
  return () => clearTimeout(t);
});
/**
 * How much the expensive view counts: as the builder weighs it (expensiveWeightFor: it rises up to 500 EUR, then
 * holds), in steps of 0.05. Each new weight makes a new plan, so it applies once the slider rests (like the
 * per-card limit); until then the last plan answers for the new budget.
 * Rounded so, the weight from 500 EUR up is 0.55 (the builder's 0.54): the same at 500 and above, so the cap holds.
 */
const wantedWeight = $derived(expensive ? Math.round(expensiveWeightFor(budget) * 20) / 20 : 0);
let expensiveWeight = $state(0);
$effect(() => {
  const next = wantedWeight;
  if (next === expensiveWeight) return;
  const t = setTimeout(() => {
    expensiveWeight = next;
  }, CAP_DELAY_MS);
  return () => clearTimeout(t);
});
$effect(() => {
  if (!ready || budget <= EASE_FROM_EUR || expensiveLoad) return;
  expensiveLoad = getExpensive((i, init) => fetch(i, init), base).then((x) => {
    if (x) expensive = x;
    else expensiveLoad = null;
  });
});
const autoBracket = $derived(deck ? Math.max(3, deckBracket(deck, combos ?? undefined).bracket) : 3);
const bracket = $derived(
  bracketChoice === "auto" ? toBracket(String(autoBracket)) : toBracket(bracketChoice),
);
const bracketOptions = $derived([
  { value: "auto", label: `Auto: the deck's own, at least 3 (now ${autoBracket})` },
  ...BRACKET_OPTIONS,
]);
// One plan per deck, card limit, bracket and expensive weight: moving the budget reuses its work.
const plan = $derived.by(() => {
  if (!deck || !data) return null;
  return planUpgrades(
    deck,
    [...owned].map(([oid, qty]) => ({ oid, qty })),
    cardMap,
    data.edhrec,
    data.roles,
    new Map(),
    {
      lands: true,
      power: true,
      bracket,
      combos: combos ?? [],
      ...(expensive && expensiveWeight > 0 ? { expensive, expensiveWeight } : {}),
      ...(cap !== null ? { maxCardEur: cap } : {}),
    },
  );
});
const result = $derived(plan ? plan.forBudget(budget) : null);
const brackets = $derived(
  deck && result && data
    ? bracketsFor(deck, [...result.freeSwaps, ...result.buys], combos ?? undefined)
    : null,
);
const lastStop = BUDGET_STOPS.length - 1;
const sliderAt = $derived(stopIndex(budget));
const wants = $derived(result ? toCardmarketWants(result.buys) : "");
const spendPct = $derived(
  result && budget > 0 ? Math.min(100, Math.round((result.totalEur / budget) * 100)) : 0,
);
const deckOptions = $derived(
  saved.map((s) => ({
    value: s.id,
    label: `${s.name} (${cardMap.get(s.commander)?.name ?? "unknown commander"})`,
  })),
);

onMount(() => {
  let store: DeckStore | null = null;
  void (async () => {
    try {
      const coll = new CollectionStore();
      const [rows, bd] = await Promise.all([
        coll.all().finally(() => coll.close()),
        getBuildData((i, init) => fetch(i, init), base),
      ]);
      const m = new Map<string, number>();
      for (const r of rows) m.set(r.oid, (m.get(r.oid) ?? 0) + r.qty);
      owned = m;
      data = bd;
      store = new DeckStore();
      saved = await store.all();
    } catch (e) {
      loadError = e instanceof Error ? e.message : String(e);
      return;
    }
    let prefs = parsePrefs(null);
    try {
      prefs = parsePrefs(localStorage.getItem(PREFS_KEY));
    } catch {
      /* storage blocked: defaults */
    }
    budget = prefs.budgetEur;
    capText = prefs.capEur === null ? "" : String(prefs.capEur);
    cap = prefs.capEur;
    const wanted = new URLSearchParams(location.search).get("deck");
    const pickId = [wanted, prefs.deckId].find((id) => id && saved.some((s) => s.id === id));
    if (wanted && !saved.some((s) => s.id === wanted)) notice = "That deck is not saved on this device.";
    deckId = pickId ?? saved[0]?.id ?? "";
    ready = true;
    void getCombos((i, init) => fetch(i, init), base).then((c) => {
      if (c) combos = c;
    });
  })();
  return () => store?.close();
});

$effect(() => {
  if (!ready) return;
  try {
    localStorage.setItem(
      PREFS_KEY,
      serialisePrefs({ deckId: deckId || null, budgetEur: budget, capEur: cap }),
    );
  } catch {
    /* storage blocked: not remembered */
  }
});

const setBudget = (v: string): void => {
  if (v.trim() === "") return;
  budget = normaliseBudget(v, budget);
};

const detail = (s: UpgradeSuggestion): string[] =>
  s.reasons
    .filter((r) => !/^In \d+% of decks/.test(r) && !r.startsWith("€") && r !== "You own it.")
    .map((r) => r.replace(/\.$/, ""));

const colours = (c: CompactCard) => pipsOf(c.ci);

const copy = async (): Promise<void> => {
  try {
    await navigator.clipboard.writeText(wants);
    copied = true;
  } catch {
    copied = false;
    notice = "Could not copy. Select the text and copy it by hand.";
  }
};
const save = (text: string, name: string, type: string): void => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
const fileBase = $derived(slug(savedDeck?.name ?? "deck"));
</script>

{#snippet row(s: UpgradeSuggestion, kind: 'buy' | 'free')}
	<li class="row" data-testid="{kind}-row">
		<Card name={s.card.name} type={s.card.type} colors={colours(s.card)} src={s.card.img || undefined} />
		<div class="info">
			<div class="top">
				<p class="name">{s.card.name}</p>
				<span class="price" data-testid="price">{kind === 'free' ? 'Owned' : eur(s.eur)}</span>
			</div>
			<ManaCost cost={s.card.mc} />
			{#if s.replaces}<p class="repl">Replaces <strong>{s.replaces.name}</strong></p>{/if}
			<ul class="chips" aria-label="Reasons">
				{#if s.inclusion > 0}<li><Chip tone="accent">{Math.round(s.inclusion)}% of decks</Chip></li>{/if}
				{#each detail(s) as r (r)}<li><Chip>{r}</Chip></li>{/each}
			</ul>
		</div>
	</li>
{/snippet}

<div class="stack">
	{#if loadError}
		<div data-testid="upgrade-error">
			<Banner tone="error" title="Could not load your data">{loadError}</Banner>
		</div>
	{:else if !ready}
		<section class="panel loading" role="status" aria-live="polite" data-testid="upgrade-loading">
			<h2>Getting your decks ready</h2>
			<Skeleton height="1.2rem" width="60%" />
			<Skeleton height="1.2rem" width="40%" />
		</section>
	{:else if saved.length === 0}
		<div data-testid="upgrade-empty">
			<EmptyState
				title="No saved decks yet"
				line="Build a deck and save it. Then come back here to see what to buy next."
				core="planeswalker"
				cta={{ href: `${base}/decks/build/`, label: 'Open the deck builder' }}
				soon={false}
			/>
		</div>
	{:else}
		{#if notice}<Banner tone="warn">{notice}</Banner>{/if}
		{#if data && !data.hasEdhrec}
			<div data-testid="data-notice">
				<Banner tone="info" title="EDHREC data is missing">Without it there is nothing to rank, so no upgrades can be suggested.</Banner>
			</div>
		{/if}

		<Panel as="section" aria-labelledby="set-h">
			<h2 id="set-h">Deck and budget</h2>
			<div class="controls">
				<Field label="Deck" kind="select" bind:value={deckId} options={deckOptions} />
				<div class="budget">
					<label for="budget-range">Budget (EUR)</label>
					<div class="bline">
						<input id="budget-range" class="range" type="range" min="0" max={lastStop} step="1" value={sliderAt} aria-valuetext={eur(budget)} oninput={(e) => { budget = budgetAt(Number(e.currentTarget.value)); }} style="--pct: {(sliderAt / lastStop) * 100}%" />
						<input class="num" type="number" min="0" max={MAX_BUDGET} step="0.5" inputmode="decimal" aria-label="Budget in euros" value={budget} oninput={(e) => setBudget(e.currentTarget.value)} onchange={(e) => { e.currentTarget.value = String(budget); }} />
					</div>
				</div>
				<Field label="Most for one card (EUR, optional)" kind="number" bind:value={capText} placeholder="No limit" />
				<Field label="Bracket" kind="select" bind:value={bracketChoice} options={bracketOptions} hint="Upgrades keep the deck inside it." />
			</div>
			{#if deck && result}
				<div class="spend" data-testid="spend">
					<div class="spendtext">
						<p class="big"><span data-testid="total">{eur(result.totalEur)}</span> <span class="muted">of {eur(result.budgetEur)}</span></p>
						<p class="muted">{result.buys.length} {result.buys.length === 1 ? 'card' : 'cards'} to buy · {eur(Math.max(0, result.budgetEur - result.totalEur))} left</p>
						{#if result.buys.length > 0}<p class="why" data-testid="stop-reason">{result.stop.message}</p>{/if}
						{#if brackets}
							<p class="bracket" data-testid="bracket">
								Bracket {brackets.before.bracket} ({brackets.before.name}){#if brackets.after.bracket !== brackets.before.bracket}{' '}<span aria-hidden="true">→</span><span class="sr">after these swaps:</span>{' '}<strong>{brackets.after.bracket} ({brackets.after.name})</strong>{:else}<span class="muted">, the same after these swaps</span>{/if}<span class="muted">, {brackets.after.gameChangers} Game {brackets.after.gameChangers === 1 ? 'Changer' : 'Changers'}</span>
							</p>
						{/if}
					</div>
					<div class="bar" role="progressbar" aria-label="Budget spent" aria-valuemin="0" aria-valuemax="100" aria-valuenow={spendPct}><span style="width: {spendPct}%"></span></div>
				</div>
			{/if}
		</Panel>

		{#if !deck}
			<Banner tone="warn" title="This deck could not be opened">It uses cards that are no longer in the card data. Open it in the deck builder to fix it.</Banner>
		{:else if result}
			<div class="cols">
				<Panel as="section" aria-labelledby="buy-h" class="area-buys" data-testid="buys">
					<h2 id="buy-h">Worth buying</h2>
					{#if result.buys.length === 0}
						<p class="muted" data-testid="buys-empty">{result.stop.message}</p>
					{:else}
						<ol class="list">
							{#each result.buys as s (s.card.oid)}{@render row(s, 'buy')}{/each}
						</ol>
					{/if}
				</Panel>

				<Panel as="section" aria-labelledby="wants-h" class="area-wants" data-testid="wants">
					<h2 id="wants-h">Cardmarket Wants</h2>
					{#if result.buys.length === 0}
						<p class="muted">The Wants list fills in when there is something to buy.</p>
					{:else}
						<textarea readonly rows={Math.min(10, result.buys.length + 1)} aria-label="Wants list" value={wants} data-testid="wants-text"></textarea>
						<div class="actions">
							<Button variant="primary" onclick={copy}>Copy Wants</Button>
							<Button onclick={() => save(wants, `${fileBase}-wants.txt`, 'text/plain')}>Download .txt</Button>
							<Button onclick={() => save(toCsv(result.buys), `${fileBase}-buys.csv`, 'text/csv')}>Download CSV</Button>
						</div>
						{#if copied}<p class="ok" role="status">Copied to the clipboard.</p>{/if}
					{/if}
					<p class="caveat" data-testid="wants-caveat">Cardmarket Wants format is unverified. Try one import before you rely on it.</p>
				</Panel>

				<Panel as="section" aria-labelledby="free-h" class="area-free" data-testid="free">
					<h2 id="free-h">Free swaps from your collection</h2>
					{#if result.freeSwaps.length === 0}
						<p class="muted" data-testid="free-empty">No card you own beats one in this deck.</p>
					{:else}
						<p class="sub">You own these already. Each is a better pick than the card it replaces.</p>
						<ol class="list">
							{#each result.freeSwaps as s (s.card.oid)}{@render row(s, 'free')}{/each}
						</ol>
					{/if}
				</Panel>
			</div>
		{/if}
	{/if}
</div>

<style>
	.stack { display: grid; gap: var(--space-5); }
	h2 { margin: 0 0 var(--space-3); font-size: var(--text-lg); font-family: var(--font-display); }
	.muted, .sub { margin: 0; color: var(--muted); font-size: var(--text-sm); }
	.sub { margin-bottom: var(--space-4); }
	.loading { display: grid; gap: var(--space-3); }
	.controls { display: grid; gap: var(--space-4); }
	.budget { display: grid; gap: 0.4rem; }
	.budget > label { font-size: var(--text-sm); font-weight: 600; }
	.bline { display: grid; grid-template-columns: 1fr 6.5rem; gap: var(--space-4); align-items: center; }
	.num { width: 100%; min-height: 2.9rem; padding: 0.6rem 0.9rem; font: inherit; color: var(--text); background: var(--surface-2); border: 1px solid var(--line-strong); border-radius: var(--radius-md); }
	.num:hover { border-color: var(--accent); }
	.range { appearance: none; width: 100%; height: 2.9rem; background: transparent; cursor: pointer; margin: 0; }
	.range::-webkit-slider-runnable-track { height: 0.5rem; border-radius: var(--radius-pill); background: linear-gradient(to right, var(--accent) var(--pct), var(--surface-3) var(--pct)); border: 1px solid var(--line-strong); }
	.range::-moz-range-track { height: 0.5rem; border-radius: var(--radius-pill); background: var(--surface-3); border: 1px solid var(--line-strong); }
	.range::-moz-range-progress { height: 0.5rem; border-radius: var(--radius-pill); background: var(--accent); }
	.range::-webkit-slider-thumb { appearance: none; width: 1.6rem; height: 1.6rem; margin-top: -0.65rem; border-radius: 50%; background: var(--surface); border: 3px solid var(--accent-strong); box-shadow: var(--shadow-sm, 0 1px 3px rgb(0 0 0 / 0.3)); }
	.range::-moz-range-thumb { width: 1.2rem; height: 1.2rem; border-radius: 50%; background: var(--surface); border: 3px solid var(--accent-strong); }
	.range:focus-visible { outline: 2px solid var(--accent-strong); outline-offset: 2px; border-radius: var(--radius-md); }
	.spend { margin-top: var(--space-5); padding-top: var(--space-4); border-top: 1px solid var(--line); display: grid; gap: var(--space-3); }
	.big { margin: 0; font-family: var(--font-display); font-size: var(--text-xl); font-weight: 600; font-variant-numeric: tabular-nums; }
	.big .muted { font-family: var(--font-body, inherit); font-weight: 500; }
	.why { margin: 0; font-size: var(--text-sm); color: var(--text); overflow-wrap: anywhere; }
	.bracket { margin: 0; font-size: var(--text-sm); overflow-wrap: anywhere; }
	.bracket strong { color: var(--accent-strong); font-weight: 650; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	.bar { height: 0.6rem; border-radius: var(--radius-pill); background: var(--surface-3); overflow: hidden; }
	.bar span { display: block; height: 100%; background: var(--accent); border-radius: var(--radius-pill); transition: width 0.2s ease; }
	.cols { display: grid; gap: var(--space-5); grid-template-columns: minmax(0, 1fr); align-items: start; }
	.list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); grid-template-columns: minmax(0, 1fr); }
	.row { display: grid; grid-template-columns: 5.5rem minmax(0, 1fr); gap: var(--space-4); padding-top: var(--space-4); border-top: 1px solid var(--line); align-items: start; }
	.row:first-child { border-top: 0; padding-top: 0; }
	.info { display: grid; gap: 0.4rem; min-width: 0; }
	.top { display: flex; justify-content: space-between; gap: var(--space-3); align-items: baseline; }
	.name { margin: 0; font-weight: 650; overflow-wrap: anywhere; line-height: 1.25; }
	.price { font-family: var(--font-display); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--accent-strong); }
	.repl { margin: 0; font-size: var(--text-sm); color: var(--muted); overflow-wrap: anywhere; }
	.repl strong { color: var(--text); font-weight: 600; }
	.chips { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.35rem; }
	textarea { width: 100%; font: 0.85rem/1.4 ui-monospace, monospace; color: var(--text); background: var(--surface-2); border: 1px solid var(--line-strong); border-radius: var(--radius-md); padding: 0.6rem 0.8rem; resize: vertical; }
	.actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-4); }
	.ok { margin: var(--space-3) 0 0; color: var(--success); font-size: var(--text-sm); }
	.caveat { margin: var(--space-4) 0 0; font-size: var(--text-sm); color: var(--muted); padding-left: var(--space-3); border-left: 3px solid var(--warn, var(--line-strong)); }
	@media (min-width: 768px) {
		.controls { grid-template-columns: 2fr 3fr 2fr; align-items: end; }
		.list { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-5) var(--space-6, 2rem); }
		.row:nth-child(2) { border-top: 0; padding-top: 0; }
		.row { grid-template-columns: 6.5rem minmax(0, 1fr); }
	}
	@media (min-width: 1200px) {
		.cols { grid-template-columns: minmax(0, 1fr) 24rem; grid-template-areas: "buys wants" "free wants"; }
		:global(.area-buys) { grid-area: buys; }
		:global(.area-wants) { grid-area: wants; position: sticky; top: var(--space-5); }
		:global(.area-free) { grid-area: free; }
	}
</style>
