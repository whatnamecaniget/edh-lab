<script lang="ts">
import {
  type Accumulator,
  type CompiledDeck,
  compileDeck,
  type Estimate,
  type GoldfishReport,
  OUT_OF_SCOPE,
  toReport,
} from "@edh-lab/core";
import { onDestroy, onMount } from "svelte";
import { replaceState } from "$app/navigation";
import { base } from "$app/paths";
import { type Feeds, fetchJson, loadFeeds } from "$lib/commanders/feeds";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Chip from "$lib/components/Chip.svelte";
import EmptyState from "$lib/components/EmptyState.svelte";
import Field from "$lib/components/Field.svelte";
import Panel from "$lib/components/Panel.svelte";
import Stat from "$lib/components/Stat.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import { DeckStore, type SavedDeck } from "$lib/deckbuild/store";
import { loadChunk, staleMessage } from "$lib/stale";
import Charts from "./Charts.svelte";
import {
  type ChartData,
  chartData,
  clampForm,
  commanderNames,
  DEFAULT_FORM,
  type DeckSource,
  fromPastedList,
  fromSavedDeck,
  GAMES_MAX,
  GAMES_MIN,
  headlines,
  intervalText,
  killCauses,
  MULLIGAN_CHOICES,
  type OptionsForm,
  pct,
  TURNS_MAX,
  TURNS_MIN,
  toOptions,
  topCombos,
} from "./deck-source";
import { type PolicyInfo, parsePolicyFile, policyKeyFor } from "./policy-file";
import type { GoldfishRunner } from "./runner";

const PASTE = "paste";

let store: DeckStore | null = null;
let saved = $state.raw<SavedDeck[]>([]);
let storeError = $state("");
let notice = $state("");
let sourceId = $state(PASTE);
let text = $state("");
let pick = $state("");
let form = $state<OptionsForm>({ ...DEFAULT_FORM });

let feeds: Feeds | null = null;
let feedNote = $state("");

type Status = "idle" | "running" | "done" | "cancelled" | "error";
let status = $state<Status>("idle");
let runError = $state("");
let progress = $state({ games: 0, total: 0, perMin: 0 });
let finalSeconds = $state(0);
let report = $state.raw<GoldfishReport | null>(null);
let compiled = $state.raw<CompiledDeck | null>(null);
let skipped = $state.raw<DeckSource["unmatched"]>([]);
let compileWarnings = $state.raw<string[]>([]);
/** Tuned play (T-117): the deck's policy file when the data branch has one. */
let policyInfo = $state.raw<PolicyInfo | null>(null);
let useTuned = $state(false);
/** How the results on screen were played; null before the first run. */
let ranTuned = $state<boolean | null>(null);
let policyToken = 0;
let runner: GoldfishRunner | null = null;
let lastPaint = 0;
let lastAcc: Accumulator | null = null;

const cardMap = $derived(new Map(cardData.cards.map((c) => [c.oid, c])));
const byName = $derived(cardData.index?.byName ?? new Map());
const savedDeck = $derived(saved.find((d) => d.id === sourceId));
const source = $derived.by((): DeckSource | null => {
  if (savedDeck) return fromSavedDeck(savedDeck, cardMap);
  if (text.trim() === "") return null;
  return fromPastedList(text, byName, pick ? [pick] : []);
});
const sourceOptions = $derived([
  ...saved.map((d) => ({ value: d.id, label: d.name || "Untitled deck" })),
  { value: PASTE, label: "Paste a decklist" },
]);
const pickOptions = $derived([
  { value: "", label: "Choose a commander" },
  ...(source?.candidates ?? []).map((c) => ({ value: c.oid, label: c.name })),
]);
const mulliganOptions = MULLIGAN_CHOICES.map((m) => ({ value: m.value, label: m.label }));
const canRun = $derived(status !== "running" && !!source?.input);

const names = $derived(compiled ? commanderNames(compiled) : []);
const heads = $derived(report ? headlines(report, names) : []);
const charts = $derived(report ? chartData(report, names) : []);
const pickCharts = (ids: string[]): ChartData[] =>
  ids.map((id) => charts.find((c) => c.id === id)).filter((c): c is ChartData => c !== undefined);
const causes = $derived(report ? killCauses(report) : []);
const combos = $derived(report && compiled ? topCombos(report, compiled) : []);
const commanderHead = $derived(heads.find((h) => h.id === "commander-0"));
const killHead = $derived(heads.find((h) => h.id === "kill"));
const coverage = $derived(compiled?.coverage ?? null);
const policyFileKey = $derived(source?.input ? policyKeyFor(source.input, source.unmatched) : null);

$effect(() => {
  const k = policyFileKey;
  const mine = ++policyToken;
  policyInfo = null;
  useTuned = false;
  if (!mounted || !k) return;
  void (async () => {
    let info: PolicyInfo | null = null;
    try {
      const raw = await fetchJson<unknown>({ fetch: (i, init) => fetch(i, init), base }, `policy/${k}.json`);
      info = raw === undefined ? null : parsePolicyFile(raw);
    } catch {
      info = null; // a missing or unreadable policy file only means no tuned play is offered
    }
    if (mine === policyToken) policyInfo = info;
  })();
});

const signed = (x: number, d = 2): string => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(d);
const turnText = (t: number | null): string => (t === null ? "not within the turns" : `turn ${t}`);

onMount(() => {
  void (async () => {
    try {
      store = new DeckStore();
      saved = await store.all();
    } catch {
      storeError =
        "This browser would not open its local storage, so saved decks are not available. You can still paste a list.";
    }
    const wanted = new URLSearchParams(location.search).get("deck");
    if (wanted) {
      if (saved.some((d) => d.id === wanted)) sourceId = wanted;
      else notice = "That saved deck was not found, so pick another or paste a list.";
    }
    if (sourceId === PASTE && !wanted && saved[0]) sourceId = saved[0].id;
    mounted = true;
  })();
  return () => store?.close();
});

onDestroy(() => runner?.dispose());

let mounted = $state(false);
/** Keeps ?deck= in step with the chosen saved deck, so a reload or a shared link restores it. */
let shownId = "";
$effect(() => {
  const id = sourceId;
  if (!mounted) return;
  if (shownId !== "" && shownId !== id) notice = "";
  shownId = id;
  const url = new URL(location.href);
  if (id === PASTE) url.searchParams.delete("deck");
  else url.searchParams.set("deck", id);
  if (url.href === location.href) return;
  try {
    replaceState(url, {});
  } catch {
    // The router is not ready yet; the address is only a convenience.
  }
});

/** Combos and roles sharpen the result; without them the run still works and says so. */
async function ensureFeeds(): Promise<Feeds | null> {
  if (feeds) return feeds;
  try {
    feeds = await loadFeeds({ fetch: (i, init) => fetch(i, init), base });
    feedNote = "";
  } catch {
    feedNote = "Combos not loaded: combo turn not shown.";
  }
  return feeds;
}

const throttleMs = 250;
function show(acc: Accumulator, force = false): void {
  lastAcc = acc;
  const now = performance.now();
  if (!force && now - lastPaint < throttleMs) return;
  lastPaint = now;
  report = toReport(acc);
}

async function run(): Promise<void> {
  const src = source;
  if (!src?.input || status === "running") return;
  runError = "";
  const c = clampForm(form);
  form = { ...c, opponents: String(c.opponents) };
  const opts = toOptions(form);
  const f = await ensureFeeds();
  const deck = compileDeck(src.input, f ? { roles: f.roles, combos: f.combos } : {});
  compiled = deck;
  skipped = src.unmatched;
  compileWarnings = deck.warnings;
  report = null;
  lastAcc = null;
  status = "running";
  const policy = useTuned && policyInfo?.improved ? policyInfo.policy : undefined;
  ranTuned = policy !== undefined;
  progress = { games: 0, total: opts.games, perMin: 0 };
  const t0 = performance.now();
  try {
    const mod = await loadChunk(() => import("./runner"));
    runner ??= mod.createGoldfishRunner();
    const acc = await runner.run(
      deck,
      opts,
      (p) => {
        progress = { games: p.games, total: p.total, perMin: p.gamesPerMin };
        show(p.partial);
      },
      policy,
    );
    finalSeconds = (performance.now() - t0) / 1000;
    show(acc, true);
    status = "done";
  } catch (e) {
    const message = e instanceof Error ? staleMessage(e.message) : "The run failed.";
    if (message === "Run cancelled") {
      if (lastAcc) show(lastAcc, true);
      status = "cancelled";
    } else {
      runError = message;
      status = "error";
      runner?.dispose();
      runner = null;
    }
  }
}

function cancel(): void {
  runner?.cancel();
}

const n = (v: number): string => v.toLocaleString("en");
let tipId = 0;
const nextTip = (): string => `tip-${++tipId}`;
const pctWidth = $derived(progress.total > 0 ? Math.round((progress.games / progress.total) * 100) : 0);
</script>

{#snippet est(e: Estimate, label: string)}
	{@const id = nextTip()}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<span class="est" tabindex="0" aria-describedby={id}>{label}<span class="tip" role="tooltip" {id} aria-hidden="true">{intervalText(e)}</span></span>
{/snippet}

<div class="lab" data-testid="goldfish-lab">
	<Panel as="section" aria-labelledby="deck-h" class="setup">
		<h2 id="deck-h">Deck</h2>
		{#if storeError}<Banner tone="warn">{storeError}</Banner>{/if}
		{#if notice}<Banner tone="info">{notice}</Banner>{/if}
		{#if saved.length > 0}
			<Field
				label="Choose a deck"
				kind="select"
				bind:value={sourceId}
				options={sourceOptions}
				hint="Saved decks come from the deck builder on this device."
			/>
		{/if}
		{#if sourceId === PASTE}
			<Field
				label="Paste a decklist"
				kind="textarea"
				rows={8}
				bind:value={text}
				placeholder={'Commander\n1 Atraxa, Praetors’ Voice\n\nDeck\n1 Sol Ring\n…'}
				hint="One card per line with a quantity. Moxfield, Archidekt and MTGGoldfish exports work."
			/>
			{#if source?.needsCommander}
				<Field label="Commander" kind="select" bind:value={pick} options={pickOptions} hint="The list does not say which card is the commander." />
			{/if}
		{:else if savedDeck}
			<p class="deck-line" data-testid="saved-deck">
				<Chip tone="accent">Saved deck</Chip>
				{savedDeck.picks.reduce((s, p) => s + p.qty, 0) + (savedDeck.partner ? 2 : 1)} cards
			</p>
		{/if}
		{#if source?.error && !source.needsCommander}
			<Banner tone="warn">{source.error}</Banner>
		{/if}
		{#if source && source.unmatched.length > 0}
			<div data-testid="unmatched">
				<Banner tone="warn" title="Some cards were not found">
					These are left out of the run: {source.unmatched.map((u) => `${u.qty} ${u.name}`).join(', ')}.
				</Banner>
			</div>
		{/if}
	</Panel>

	<Panel as="section" aria-labelledby="opts-h" class="setup">
		<h2 id="opts-h">Run settings</h2>
		<div class="opts">
			<Field label="Games" kind="number" bind:value={form.games} hint="{n(GAMES_MIN)} to {n(GAMES_MAX)}. More games, tighter intervals." />
			<Field label="Turns per game" kind="number" bind:value={form.maxTurns} hint="{TURNS_MIN} to {TURNS_MAX}." />
			<Field label="Mulligan rule" kind="select" bind:value={form.mulligan} options={mulliganOptions} hint="The first mulligan is free in multiplayer." />
			<Field label="Opponents" kind="select" bind:value={form.opponents} options={[{ value: '1', label: '1 opponent' }, { value: '3', label: '3 opponents' }]} hint="How many players you try to take out." />
			<Field label="Seed" kind="number" bind:value={form.seed} hint="The same seed gives the same results." />
			<div class="check"><Field label="Draw on turn 1" kind="checkbox" bind:checked={form.firstDraw} /></div>
		</div>
		<div class="actions">
			<Button variant="primary" disabled={!canRun} loading={status === 'running'} onclick={run}>Run simulation</Button>
			{#if status === 'running'}<Button onclick={cancel}>Cancel</Button>{/if}
		</div>
		{#if feedNote}
			<div data-testid="feed-note"><Banner tone="info">{feedNote}</Banner></div>
		{/if}
		{#if status === 'running' || status === 'cancelled' || status === 'done'}
			<div class="progress" data-testid="progress">
				<div class="bar" role="progressbar" aria-label="Simulation progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pctWidth}>
					<span style:width="{pctWidth}%"></span>
				</div>
				<p class="meta">
					<span data-testid="games-done">{n(progress.games)}</span> of {n(progress.total)} games
					{#if status === 'running'}· {n(Math.round(progress.perMin))} games a minute{/if}
					{#if status === 'done'}· {finalSeconds.toFixed(1)} s{/if}
				</p>
			</div>
		{/if}
		<p class="visually-hidden" role="status" data-testid="run-status">
			{#if status === 'done'}Run finished: {n(progress.games)} games.{:else if status === 'cancelled'}Run stopped at {n(progress.games)} of {n(progress.total)} games.{/if}
		</p>
		{#if status === 'cancelled'}
			<Banner tone="info" title="Run stopped">Showing the {n(progress.games)} games played so far. Intervals are wider than for a full run.</Banner>
		{/if}
		{#if status === 'error'}
			<Banner tone="error" title="The run failed">{runError}</Banner>
		{/if}
	</Panel>

	{#if policyInfo}
		{@const pi = policyInfo}
		<Panel as="section" aria-labelledby="tuned-h" class="setup" data-testid="tuned-panel">
			<h2 id="tuned-h">Tuned play</h2>
			{#if pi.improved}
				<p class="sub">A search found play decisions that beat the default for this deck. Only the whole set was checked, on {n(pi.games)} games the search never saw. No single setting is proven on its own.</p>
				<p class="sub" data-testid="tuned-checked">Checked with {pi.opponents === null ? 'the tuner’s settings' : pi.opponents === 1 ? '1 opponent' : `${pi.opponents} opponents`} over {pi.maxTurns} turns, {n(pi.games)} games each way.</p>
				<div class="tablewrap">
					<table data-testid="tuned-numbers">
						<caption>Held-out games of {pi.maxTurns} turns: default play against tuned play</caption>
						<thead><tr><th scope="col">Per game</th><th scope="col">Default</th><th scope="col">Tuned</th></tr></thead>
						<tbody>
							<tr><th scope="row">Commander out or combo online, median</th><td>{turnText(pi.before.keyTurnMedian)}</td><td>{turnText(pi.after.keyTurnMedian)}</td></tr>
							<tr><th scope="row">Commander out or combo online, mean turn</th><td>{pi.before.keyTurnMean.toFixed(2)}</td><td>{pi.after.keyTurnMean.toFixed(2)}</td></tr>
							<tr><th scope="row">Mana spent</th><td>{pi.before.manaSpent.toFixed(1)}</td><td>{pi.after.manaSpent.toFixed(1)}</td></tr>
						</tbody>
					</table>
				</div>
				<p class="sub diffs" data-testid="tuned-diffs">Tuned minus default, with 95% interval: mean turn {signed(pi.keyTurnDifference.mean)} ({signed(pi.keyTurnDifference.lo)} to {signed(pi.keyTurnDifference.hi)}); mana spent {signed(pi.manaDifference.mean)} ({signed(pi.manaDifference.lo)} to {signed(pi.manaDifference.hi)}).</p>
				{#if pi.tradeOff}<p class="trade" data-testid="tuned-tradeoff">{pi.tradeOff}</p>{/if}
				<h3>What it changes</h3>
				<ul class="plain changes" data-testid="tuned-changes">
					{#each pi.changes as c (c.key)}<li>{c.lead}: {c.value} <span class="was">(default: {c.was})</span></li>{/each}
				</ul>
				<details>
					<summary class="small">All the rules it plays by</summary>
					<ul class="plain">{#each pi.rules as r (r)}<li>{r}</li>{/each}</ul>
				</details>
				<Field label="Use tuned play" kind="checkbox" bind:checked={useTuned} hint="Off by default. It applies to the next run and replaces the mulligan rule above with the tuned one." />
			{:else}
				<p class="sub" data-testid="tuned-none">A search found no play decisions that beat the default for this deck. Default play is used.</p>
			{/if}
		</Panel>
	{/if}

	{#if report && compiled}
		<section class="results" aria-labelledby="results-h" data-testid="goldfish-results">
			<h2 id="results-h">Results{status === 'running' ? ' so far' : ''}</h2>
			{#if ranTuned !== null && policyInfo?.improved}
				<p class="played" data-testid="played-with"><Chip tone={ranTuned ? 'accent' : 'neutral'}>{ranTuned ? 'Tuned play' : 'Default play'}</Chip></p>
			{/if}
			{#if compileWarnings.length > 0}
				<Banner tone="warn" title="Check the deck">{compileWarnings.join(' ')}</Banner>
			{/if}

			<div class="tiles">
				<Panel><Stat label="Opening seven kept as drawn" value={pct(report.mulligan.keep7.p)} hint={intervalText(report.mulligan.keep7)} /></Panel>
				{#if commanderHead}
					<Panel><Stat label={commanderHead.before.replace(/ in $/, '')} value={pct(commanderHead.est.p)} hint={intervalText(commanderHead.est)} /></Panel>
				{/if}
				<Panel><Stat label="All mana used, turns 2 to 4" value={pct(report.curveOut.p)} hint={intervalText(report.curveOut)} /></Panel>
				{#if killHead}
					<Panel><Stat label={killHead.before.replace(/ in $/, '')} value={pct(killHead.est.p)} hint={intervalText(killHead.est)} /></Panel>
				{/if}
			</div>

			<Panel as="section" aria-labelledby="plain-h">
				<h3 id="plain-h">In plain words</h3>
				<p class="sub">Hover or focus a percentage to see its 95% interval.</p>
				<ul class="heads" data-testid="headlines">
					{#each heads as h (h.id)}
						<li>{h.before}{@render est(h.est, pct(h.est.p))}{h.after}</li>
					{/each}
				</ul>
			</Panel>

			<h2>Opening hand</h2>
			<Charts charts={pickCharts(['mulligans', 'opening-lands'])} />

			<h2>Lands and mana</h2>
			<Charts charts={pickCharts(['lands', 'on-curve', 'mana', 'colours'])} />

			<h2>Commander{combos.length > 0 ? ' and combos' : ''}</h2>
			<Charts charts={pickCharts(['commander', 'combo'])} />
			{#if report.commander.never.length > 0}
				<div class="tiles one">
					{#each report.commander.never as nv, i (i)}
						<Panel><Stat label="{names.length > 1 ? (names[i] ?? 'Commander') : 'Commander'} never cast" value={pct(nv.p)} hint={intervalText(nv)} /></Panel>
					{/each}
				</div>
			{/if}
			{#if combos.length > 0}
				<Panel as="section" aria-labelledby="combos-h" data-testid="top-combos">
					<h3 id="combos-h">Combos that came together most often</h3>
					<ul class="plain">
						{#each combos as c (c.id)}
							<li><span>{c.pieces}</span> {@render est(c.share, pct(c.share.p))}</li>
						{/each}
					</ul>
				</Panel>
			{/if}

			<h2>Kill turn</h2>
			<Charts charts={pickCharts(['kill'])} />
			<div class="tiles">
				{#each causes as c (c.label)}
					<Panel><Stat label="Ended by {c.label.toLowerCase()}" value={pct(c.share.p)} hint={intervalText(c.share)} /></Panel>
				{/each}
				<Panel><Stat label="Flooded: 60% or more lands drawn" value={pct(report.flood.p)} hint={intervalText(report.flood)} /></Panel>
				<Panel><Stat label="Decked" value={pct(report.decked.p)} hint={intervalText(report.decked)} /></Panel>
			</div>
		</section>
	{:else if status !== 'running'}
		<EmptyState
			title="Pick a deck and run it"
			line="Choose a saved deck or paste a list, then play thousands of solo games to see how it opens, ramps and casts its commander."
			core="instant"
			soon={false}
		/>
	{/if}

	<Panel as="section" aria-labelledby="scope-h">
		<details data-testid="unmodelled">
			<summary id="scope-h">What this does not model</summary>
			<ul class="plain scope">
				{#each OUT_OF_SCOPE as line (line)}<li>{line}</li>{/each}
			</ul>
			{#if coverage}
				<h3>Cards in this deck</h3>
				<p class="sub">{coverage.modelled} modelled by hand, {coverage.textOnly} read from card text, {coverage.unmodelled.length} not modelled.</p>
				{#if coverage.unmodelled.length > 0}
					<ul class="plain" data-testid="unmodelled-cards">
						{#each coverage.unmodelled as c (c.oid)}
							<li><span>{c.name}</span>{#if c.roles.length > 0} <span class="roles">{c.roles.join(', ')}</span>{/if}</li>
						{/each}
					</ul>
				{:else}
					<p class="sub">Every nonland card has a model or readable card text.</p>
				{/if}
				{#if skipped.length > 0}
					<p class="sub">Not found in the card data and left out: {skipped.map((u) => `${u.qty} ${u.name}`).join(', ')}.</p>
				{/if}
			{:else}
				<p class="sub">Run a deck to see which of its cards are not modelled.</p>
			{/if}
		</details>
	</Panel>
</div>

<style>
	.lab { display: grid; gap: var(--space-5); }
	h2 { margin: 0 0 var(--space-3); font-size: var(--text-xl); font-family: var(--font-display); }
	h3 { margin: 0; font-size: var(--text-lg); font-family: var(--font-display); }
	.sub { margin: 0.2rem 0 var(--space-3); font-size: var(--text-sm); color: var(--muted); }
	:global(.setup) { display: grid; gap: var(--space-4); align-content: start; }
	.opts { display: grid; gap: var(--space-4); grid-template-columns: 1fr; }
	.check { align-self: end; padding-bottom: 0.6rem; }
	.actions { display: flex; flex-wrap: wrap; gap: var(--space-3); }
	.deck-line { margin: 0; display: flex; align-items: center; gap: var(--space-3); color: var(--muted); }
	.progress { display: grid; gap: var(--space-2); }
	.bar { height: 0.6rem; border-radius: var(--radius-pill); background: var(--surface-3); border: 1px solid var(--line-strong); overflow: hidden; }
	.bar span { display: block; height: 100%; background: var(--accent); transition: width 0.2s; }
	.meta { margin: 0; font-size: var(--text-sm); color: var(--muted); font-variant-numeric: tabular-nums; }
	.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; margin: 0; }
	.results { display: grid; gap: var(--space-5); }
	.results > h2 { margin: var(--space-3) 0 0; }
	.tiles { display: grid; gap: var(--space-4); grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.tiles.one { grid-template-columns: 1fr; }
	.heads li, .plain li { position: relative; }
	.heads { margin: var(--space-3) 0 0; padding-left: 1.2rem; display: grid; gap: var(--space-2); }
	.plain { margin: var(--space-3) 0 0; padding-left: 1.2rem; display: grid; gap: var(--space-2); }
	.scope { color: var(--muted); }
	.played { margin: 0; }
	.changes { list-style: disc; padding-left: 1.1rem; gap: var(--space-1); }
	.was { color: var(--muted); }
	.trade { margin: 0; }
	.tablewrap { overflow-x: auto; }
	table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); font-variant-numeric: tabular-nums; }
	caption { text-align: left; color: var(--muted); padding-bottom: var(--space-2); }
	th, td { text-align: left; padding: 0.4rem 0.6rem; border-bottom: 1px solid var(--line); vertical-align: top; }
	thead th { color: var(--muted); font-weight: 600; }
	summary.small { font-size: var(--text-base); }
	.roles { color: var(--muted); font-size: var(--text-sm); }
	summary { cursor: pointer; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 600; }
	details[open] > summary { margin-bottom: var(--space-2); }
	.est {
		font-weight: 650;
		color: var(--accent-strong);
		text-decoration: underline dotted;
		text-underline-offset: 3px;
		cursor: help;
		border-radius: 0.25rem;
	}
	.tip {
		position: absolute;
		bottom: calc(100% + 0.2rem);
		left: 0;
		z-index: 5;
		width: max-content;
		max-width: min(15rem, 80vw);
		padding: 0.35rem 0.6rem;
		font-size: var(--text-xs);
		font-weight: 550;
		line-height: 1.35;
		color: var(--text);
		background: var(--surface-3);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-sm);
		box-shadow: var(--shadow);
		text-decoration: none;
		opacity: 0;
		pointer-events: none;
	}
	.est:hover .tip, .est:focus .tip { opacity: 1; }
	@media (min-width: 640px) {
		.opts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (min-width: 1100px) {
		.opts { grid-template-columns: repeat(3, minmax(0, 1fr)); }
		.tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); }
	}
</style>
