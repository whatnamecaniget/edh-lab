<script lang="ts">
import {
  type BuiltDeck,
  createPrefilter,
  PREFILTER_GAMES,
  proposeVariants,
  type ScoredVariant,
  type Variant,
} from "@edh-lab/core";
import { onMount } from "svelte";
import { replaceState } from "$app/navigation";
import { base } from "$app/paths";
import { CollectionStore } from "$lib/collection/store";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Chip from "$lib/components/Chip.svelte";
import EmptyState from "$lib/components/EmptyState.svelte";
import Field from "$lib/components/Field.svelte";
import Panel from "$lib/components/Panel.svelte";
import Skeleton from "$lib/components/Skeleton.svelte";
import Stat from "$lib/components/Stat.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import { type BuildData, getBuildData } from "$lib/deckbuild/data";
import { eur } from "$lib/deckbuild/model";
import { restoreDeck } from "$lib/deckbuild/session";
import { DeckStore, type SavedDeck } from "$lib/deckbuild/store";
import { actionsDispatchUrl, buildOptimiseRequest, REQUEST_MAX_CHARS } from "$lib/forge/request";
import {
  loadOptimiseRuns,
  loadOptimiseTotals,
  type OptimiseRun,
  type OptimiseTotalsResult,
} from "$lib/forge/results";
import { normaliseBudget } from "$lib/upgrade/model";
import {
  type ArmView,
  DEFAULT_VARIANTS,
  designFor,
  experimentId,
  goldfishHint,
  goldfishMetas,
  keptVariants,
  MAX_VARIANTS,
  NIGHT_GAMES,
  PREFILTER_CANDIDATES,
  PREFILTER_SEED,
  PREFILTER_STEP,
  pct,
  playedOf,
  plural,
  points,
  pValue,
  rangeText,
  runsOf,
  SCORE_SCALE,
  scoreDiff,
  scoreLine,
  type VariantView,
  verdictP,
  viewResults,
  withGoldfishMeta,
} from "./model";

const REPO = "whatnamecaniget/edh-lab";

let ready = $state(false);
let loadError = $state("");
let notice = $state("");
let saved = $state.raw<SavedDeck[]>([]);
let owned = $state.raw<ReadonlyMap<string, number>>(new Map());
let data = $state.raw<BuildData | null>(null);
let totalsState = $state.raw<OptimiseTotalsResult | { status: "loading" }>({ status: "loading" });
let runs = $state.raw<OptimiseRun[]>([]);

let deckId = $state("");
let budget = $state<string | number>(25);
let count = $state<string | number>(String(DEFAULT_VARIANTS));
let copyState = $state<"idle" | "done" | "failed">("idle");
let skipFilter = $state(false);

type FilterState =
  | { status: "idle" }
  | { status: "running"; done: number; total: number; candidates: number }
  | { status: "done"; scored: ScoredVariant<Variant>[] };
let filter = $state.raw<FilterState>({ status: "idle" });

const cardMap = $derived(new Map(cardData.cards.map((c) => [c.oid, c])));
const savedDeck = $derived(saved.find((s) => s.id === deckId));
const deckOptions = $derived(
  saved.map((s) => ({
    value: s.id,
    label: `${s.name || "Untitled deck"} (${cardMap.get(s.commander)?.name ?? "unknown commander"})`,
  })),
);
const countOptions = Array.from({ length: MAX_VARIANTS }, (_, i) => ({
  value: String(i + 1),
  label: `${i + 1} ${plural(i + 1, "variant")}`,
}));

const deck = $derived.by((): BuiltDeck | null => {
  if (!savedDeck || !data) return null;
  return restoreDeck(savedDeck, {
    cards: cardMap,
    owned: [...owned].map(([oid, qty]) => ({ oid, qty })),
    edhrec: data.edhrec,
    roles: data.roles,
  });
});

const want = $derived(Math.min(MAX_VARIANTS, Math.max(1, Number(count) || DEFAULT_VARIANTS)));

// With the filter the upgrader proposes up to PREFILTER_CANDIDATES variants and the goldfish keeps the best
// `want`; without it (the switch) the upgrader's first `want` are tested, as before T-121a.
const proposal = $derived.by(() => {
  if (!deck || !data) return null;
  try {
    return proposeVariants(
      deck,
      {
        collection: [...owned].map(([oid, qty]) => ({ oid, qty })),
        cards: cardMap,
        edhrec: data.edhrec,
        roles: data.roles,
        upgrade: { budgetEur: normaliseBudget(budget, 25) },
      },
      skipFilter ? want : PREFILTER_CANDIDATES,
    );
  } catch {
    return null;
  }
});
const candidates = $derived<Variant[]>(proposal?.variants ?? []);
const kept = $derived(filter.status === "done" ? keptVariants(filter.scored, want) : []);
const variants = $derived<Variant[]>(skipFilter ? candidates : kept.map((s) => s.variant));
const filtering = $derived(!skipFilter && candidates.length > 0 && filter.status !== "done");
const scoredCount = $derived(filter.status === "done" ? filter.scored.length : 0);
const filterAnnouncement = $derived(
  skipFilter || filter.status !== "done"
    ? ""
    : `Goldfish done: kept ${variants.length} of ${scoredCount} ${plural(scoredCount, "candidate")}.`,
);
const deckName = $derived(savedDeck?.name || "Untitled deck");

// The request is built first: its keys (core deckKey of each gauntlet deck as sent) name every arm, in the
// request and in the results. `unique` = the baseline plus the variants that differ from it.
const request = $derived.by(() => {
  if (!deck || !savedDeck || !proposal || variants.length === 0) return null;
  const decks = [
    {
      id: savedDeck.id,
      name: deckName,
      commanders: proposal.baseline.commanders,
      cards: proposal.baseline.cards,
    },
    ...variants.map((v, i) => ({
      id: `${savedDeck.id}-v${i + 1}`,
      name: `${deckName} v${i + 1}`,
      commanders: v.commanders,
      cards: v.cards,
    })),
  ];
  // Design first: the request plays exactly design.totalGames games, so nothing is lost to rounding.
  const keys = buildOptimiseRequest({ decks, games: 1 }).keys.map((k) => k.key);
  const totals = totalsState.status === "ready" ? totalsState.totals : null;
  const design = designFor(keys, totals);
  if (!design) return null;
  const plain = buildOptimiseRequest({ decks, games: Math.max(1, design.totalGames) });
  // The goldfish deltas ride along under each deck's meta (ignored by the runner) for later correlation.
  const built = skipFilter
    ? plain
    : withGoldfishMeta(plain, goldfishMetas(kept, scoredCount), REQUEST_MAX_CHARS);
  return { design, built, keys, totals };
});
const design = $derived(request?.design ?? null);
const keys = $derived(request?.keys ?? []);
const totals = $derived(request?.totals ?? null);
const experiment = $derived(keys.length > 1 ? experimentId(keys[0] as string, keys.slice(1)) : "");
const counted = $derived(totals && experiment ? runsOf(totals, experiment) : []);

const view = $derived.by(() => {
  if (!request || !totals || !design) return null;
  const [first, ...rest] = keys.map((key, i) => ({ key, label: i === 0 ? "Baseline" : `Variant ${i}` }));
  if (!first) return null;
  try {
    return viewResults(first, rest, totals, runs, design.requiredGamesPerArm);
  } catch {
    return null;
  }
});

onMount(() => {
  let store: DeckStore | null = null;
  void loadTotals();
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
    const wanted = new URLSearchParams(location.search).get("deck");
    if (wanted && !saved.some((s) => s.id === wanted)) notice = "That deck is not saved on this device.";
    deckId = (wanted && saved.some((s) => s.id === wanted) ? wanted : saved[0]?.id) ?? "";
    ready = true;
  })();
  return () => store?.close();
});

// Goldfish pre-filter (T-121a): plays the candidates against the deck a few hundred games at a time, so the
// page stays responsive, then keeps the best. A new deck, budget or collection starts it again.
let filterToken = 0;
$effect(() => {
  const list = candidates;
  const d = deck;
  const roles = data?.roles;
  const token = ++filterToken;
  if (skipFilter || !d || list.length === 0) {
    filter = { status: "idle" };
    return;
  }
  const pf = createPrefilter(d, list, {
    games: PREFILTER_GAMES,
    seed: PREFILTER_SEED,
    ...(roles ? { data: { roles } } : {}),
  });
  filter = { status: "running", done: 0, total: pf.total, candidates: list.length };
  void (async () => {
    // Yield first so the progress paints before the first games run.
    await new Promise((r) => setTimeout(r, 0));
    while (token === filterToken) {
      const finished = pf.step(PREFILTER_STEP);
      if (token !== filterToken) return;
      if (finished) {
        filter = { status: "done", scored: pf.result() };
        return;
      }
      filter = { status: "running", done: pf.done, total: pf.total, candidates: list.length };
      await new Promise((r) => setTimeout(r, 0));
    }
  })();
  return () => {
    filterToken++;
  };
});

async function loadTotals(): Promise<void> {
  totalsState = { status: "loading" };
  totalsState = await loadOptimiseTotals({ base });
}

// Keep ?deck= in step with the choice, so a reload or a shared link restores it.
$effect(() => {
  const id = deckId;
  if (!ready || id === "") return;
  const url = new URL(location.href);
  url.searchParams.set("deck", id);
  if (url.href === location.href) return;
  try {
    replaceState(url, {});
  } catch {
    // The router is not ready yet; the address is only a convenience.
  }
});

// Night files of this experiment: timeouts and dropped groups. The counts come from the totals.
let runToken = 0;
$effect(() => {
  const list = counted;
  const token = ++runToken;
  if (list.length === 0) {
    runs = [];
    return;
  }
  void loadOptimiseRuns({ base }, list).then((r) => {
    if (token === runToken) runs = r;
  });
});

$effect(() => {
  void request?.built.json;
  copyState = "idle";
});

async function copyRequest(): Promise<void> {
  if (!request || request.built.tooLong || request.design.totalGames === 0) return;
  try {
    await navigator.clipboard.writeText(request.built.json);
    copyState = "done";
  } catch {
    copyState = "failed";
  }
}

const n = (v: number): string => v.toLocaleString("en");
const swapCount = (v: Variant): string => `${v.swaps.length} ${plural(v.swaps.length, "swap")}`;
const nights = (d: NonNullable<typeof design>): string =>
  d.complete
    ? "Enough games"
    : d.nightsNeeded === null
      ? "Not possible"
      : `${d.nightsNeeded} ${plural(d.nightsNeeded, "night")}`;

const stateChip = (v: VariantView): { tone: "success" | "danger" | "neutral" | "info"; text: string } =>
  v.state === "better"
    ? { tone: "success", text: "Better" }
    : v.state === "worse"
      ? { tone: "danger", text: "Worse" }
      : v.state === "inconclusive"
        ? { tone: "neutral", text: "Inconclusive" }
        : { tone: "info", text: "Collecting games" };

const droppedGroups = $derived(view ? view.groups.planned - view.groups.complete : 0);
const runsMissing = $derived(view ? view.runs.counted - view.runs.read : 0);
const counts = (a: ArmView): string => `${n(a.wins)} wins in ${n(a.games)} games`;
const vsRows = (a: ArmView, b: ArmView[]) => {
  const ids = new Set([...a.opponents, ...b.flatMap((x) => x.opponents)].map((o) => o.id));
  return [...ids].sort();
};
const vs = (a: ArmView, id: string): string => {
  const o = a.opponents.find((x) => x.id === id);
  return o ? `${o.wins} of ${o.games}` : "none";
};
</script>

{#snippet armCounts(a: ArmView, id: string)}
	<li class="arm" id="counts-{id}" data-testid="counts-{id}">
		<h4>{a.label}</h4>
		<dl class="nums">
			<div><dt>Games</dt><dd>{n(a.games)}</dd></div>
			<div><dt>Wins</dt><dd>{n(a.wins)}</dd></div>
			<div><dt>Win rate</dt><dd>{pct(a.winRate.p)} <span class="iv">({pct(a.winRate.lo)} to {pct(a.winRate.hi)})</span></dd></div>
			<div><dt>Timeouts</dt><dd>{n(a.timeouts)}</dd></div>
			<div><dt>Nights</dt><dd>{n(a.nights)}</dd></div>
		</dl>
	</li>
{/snippet}

<div class="lab" data-testid="optimise-lab">
	<!-- Announced once when the goldfish filter finishes; the progress line itself stays quiet. -->
	<p class="visually-hidden" role="status" data-testid="filter-status">{filterAnnouncement}</p>
	{#if loadError}
		<div data-testid="optimise-error">
			<Banner tone="error" title="Could not load your data">{loadError}</Banner>
		</div>
	{:else if !ready}
		<Panel as="section" aria-label="Loading" data-testid="optimise-loading">
			<p class="sub" role="status">Getting your decks ready…</p>
			<div class="skel"><Skeleton height="1.4rem" width="50%" /><Skeleton height="4rem" /><Skeleton height="4rem" /></div>
		</Panel>
	{:else if saved.length === 0}
		<div data-testid="optimise-empty">
			<EmptyState
				title="No saved decks yet"
				line="Build a deck and save it. Then come back here to test swaps against it in Forge."
				core="planeswalker"
				cta={{ href: `${base}/decks/build/`, label: "Open the deck builder" }}
				soon={false}
			/>
		</div>
	{:else}
		{#if notice}<Banner tone="warn">{notice}</Banner>{/if}
		{#if data && !data.hasEdhrec}
			<div data-testid="data-notice">
				<Banner tone="info" title="EDHREC data is missing">Without it there is nothing to rank, so no variants can be proposed.</Banner>
			</div>
		{/if}

		<Panel as="section" aria-labelledby="set-h">
			<h2 id="set-h">Deck and variants</h2>
			<p class="sub">A variant is your deck with up to five cards swapped. Forge plays each variant and your deck against the same opponents, then says which is better.</p>
			<div class="controls">
				<Field label="Deck" kind="select" bind:value={deckId} options={deckOptions} />
				<Field label="Budget for buys (EUR)" kind="number" bind:value={budget} hint="Most to spend on cards you do not own, per variant." />
				<Field label="Variants to test" kind="select" bind:value={count} options={countOptions} hint="More variants need more games." />
				<div class="skip">
					<Field label="Skip goldfish filter" kind="checkbox" bind:checked={skipFilter} />
					<p class="hint">Unticked: the goldfish plays up to {PREFILTER_CANDIDATES} candidates and keeps the best. Ticked: the upgrader's top picks go straight to Forge.</p>
				</div>
			</div>
		</Panel>

		{#if !deck}
			<Banner tone="warn" title="This deck could not be opened">It uses cards that are no longer in the card data. Open it in the deck builder to fix it.</Banner>
		{:else if candidates.length === 0}
			<div data-testid="no-variants">
				<Banner tone="info" title="No swaps to test">The upgrader found no card worth swapping in at this budget. Raise the budget, or add more cards to your collection.</Banner>
			</div>
		{:else if filtering}
			{@const done = filter.status === "running" ? filter.done : 0}
			{@const total = filter.status === "running" ? Math.max(1, filter.total) : 1}
			{@const pctDone = Math.round((100 * done) / total)}
			<Panel as="section" aria-labelledby="gf-h" data-testid="goldfish-filter">
				<h2 id="gf-h">Picking variants to test</h2>
				<p class="sub">The goldfish plays {candidates.length} {plural(candidates.length, "candidate")} against your deck, {n(PREFILTER_GAMES)} games each, and keeps the {want} with the best goldfish score for Forge.</p>
				<div class="bar" role="progressbar" aria-label="Goldfish games played" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pctDone} data-testid="goldfish-progress"><span style="width: {pctDone}%"></span></div>
				<p class="meta" aria-live="off">{pctDone}% played ({n(done)} of {n(total)} games)</p>
			</Panel>
		{:else if variants.length === 0}
			<div data-testid="no-variants">
				<Banner tone="info" title="No variant could be played">The goldfish could not play any of the candidates. Turn on Skip goldfish filter to send the upgrader's picks as they are.</Banner>
			</div>
		{:else if design && request}
			<Panel as="section" aria-labelledby="var-h" data-testid="variants">
				<h2 id="var-h">Variants</h2>
				{#if !skipFilter}
					<p class="sub" data-testid="filter-note">The goldfish played {scoredCount} {plural(scoredCount, "candidate")} against your deck and kept the {variants.length} with the best goldfish score. Its numbers are estimates without opponents; Forge decides which is better.</p>
				{/if}
				<ol class="variants">
					{#each variants as v, i (v.key)}
						{@const gf = skipFilter ? undefined : kept[i]}
						<li class="variant" data-testid="variant">
							<div class="vhead">
								<h3>Variant {i + 1}</h3>
								<span class="vmeta">
									<Chip tone={v.costEur > 0 ? "accent" : "success"}>{v.costEur > 0 ? `${eur(v.costEur)} to buy` : "All owned"}</Chip>
									<span class="muted">{swapCount(v)}</span>
								</span>
							</div>
							<ul class="swaps" aria-label="Swaps in variant {i + 1}">
								{#each v.swaps as s (s.in.oid)}
									<li class="swap" data-testid="swap">
										<p class="in"><span class="tag">In</span> <strong>{s.in.name}</strong></p>
										<p class="out"><span class="tag">Out</span> {s.out.name}</p>
										<p class="price" data-testid="price">{s.owned ? "Owned" : eur(s.eur)}</p>
									</li>
								{/each}
							</ul>
							{#if gf}
								<p class="gf" data-testid="goldfish-hint"><span class="gf-label">Goldfish estimate, not a result</span> {goldfishHint(gf)}</p>
							{/if}
						</li>
					{/each}
				</ol>
			</Panel>

			<Panel as="section" aria-labelledby="exp-h" data-testid="experiment">
				<h2 id="exp-h">The experiment</h2>
				<div class="tiles">
					<Stat label="Games per deck" value={n(design.requiredGamesPerArm)} hint="Needed to detect a gain of {Math.round(design.minEffect * 100)} points." />
					<Stat label="This run" value={n(design.totalGames)} hint="{n(design.gamesPerArm)} games for each of {design.arms.length} decks." />
					<Stat label="Smallest gain it can see" value={points(design.minDetectableEffect).replace("+", "")} hint={design.score ? `After this run, with 80% power; ${scoreDiff(design.score.minDetectableEffect).replace("+", "")} in placement score.` : "After this run, with 80% power."} />
					<Stat label="Nights needed" value={nights(design)} hint={design.played > 0 ? `${n(design.played)} games per deck already played.` : `A night plays up to ${n(NIGHT_GAMES)} games.`} />
				</div>
				{#if design.warning}
					<div data-testid="design-warning"><Banner tone="warn" title="Not enough games in one night">{design.warning}</Banner></div>
				{/if}
				{#if design.complete}
					<Banner tone="success" title="Enough games are in">Every deck has played the planned number of games. The results below are final.</Banner>
				{/if}
			</Panel>

			<Panel as="section" aria-labelledby="req-h" data-testid="request-builder">
				<h2 id="req-h">Send it to Forge</h2>
				<p class="sub">Copy the request, open the workflow, press Run workflow and paste it into the request box. Games from every night add up for the same decks.</p>
				{#if request.built.message}<Banner tone="warn">{request.built.message}</Banner>{/if}
				<p class="meta">{n(request.built.byteLength)} bytes, {request.built.included.length} decks, {n(request.design.totalGames)} games.</p>
				<div class="actions">
					<Button variant="primary" disabled={request.built.tooLong || request.design.totalGames === 0} onclick={copyRequest}>Copy request</Button>
					<Button href={actionsDispatchUrl(REPO)}>Open Run workflow</Button>
				</div>
				<p class="visually-hidden" role="status" data-testid="copy-status">
					{#if copyState === "done"}Request copied.{:else if copyState === "failed"}Copy failed.{/if}
				</p>
				{#if copyState === "done"}<Banner tone="success">Request copied. Paste it into the request box of Run workflow.</Banner>{/if}
				{#if copyState === "failed"}
					<Banner tone="warn">This browser blocked copying. Select the request below and copy it by hand.</Banner>
					<Field label="Request" kind="textarea" rows={5} value={request.built.json} />
				{/if}
			</Panel>

			<section class="results" aria-labelledby="res-h" data-testid="results" data-experiment={experiment}>
				<h2 id="res-h">Results</h2>
				{#if totalsState.status === "loading"}
					<Panel><p class="sub" role="status" data-testid="results-loading">Loading the latest Forge results…</p><div class="skel"><Skeleton height="4rem" /><Skeleton height="4rem" /></div></Panel>
				{:else if totalsState.status === "error"}
					<div data-testid="results-error"><Banner tone="error" title="Could not load the results">{totalsState.message}</Banner></div>
					<div class="actions"><Button onclick={loadTotals}>Try again</Button></div>
				{:else if totalsState.status === "none"}
					<Panel data-testid="no-results"><p class="sub">No experiment has run yet. Send the request above; results appear here after the run publishes, usually the next morning.</p></Panel>
				{:else if !view}
					<div data-testid="results-error"><Banner tone="error" title="The results could not be read">The counts do not fit this experiment. Try again after the next run.</Banner></div>
				{:else if view.empty}
					<Panel data-testid="no-games"><p class="sub">Forge has not played these exact decks yet. Results are matched to the lists above: if you change the deck, the budget or your collection, the variants change and need new games.</p></Panel>
				{:else}
					<ol class="verdicts">
						{#each view.variants as v, i (v.key)}
							{@const chip = stateChip(v)}
							<li class="verdict" data-testid="verdict" data-state={v.state}>
								<div class="vhead">
									<h3>Variant {i + 1}</h3>
									<Chip tone={chip.tone}>{chip.text}</Chip>
								</div>
								{#if v.state === "collecting"}
									<p class="line" data-testid="collecting">Still collecting games ({n(v.collected)} of {n(view.required)} per deck). No verdict until every deck has {n(view.required)} games.</p>
								{:else}
									<p class="line">
										{#if v.state === "better"}Better than your deck.{:else if v.state === "worse"}Worse than your deck.{:else}Not clearly different from your deck.{/if}
										Win rate {pct(v.winRate.p)} against {pct(view.baseline.winRate.p)}, a difference of <strong>{points(v.judgement.diff)}</strong>.
									</p>
									{#if scoreLine(v, view.baseline)}
										{@const s = scoreLine(v, view.baseline)}
										<p class="line" data-testid="score">Placement score {s?.mean} against {s?.base}, a difference of <strong>{s?.diff}</strong> ({SCORE_SCALE}).</p>
									{/if}
									<p class="detail" data-testid="range">{rangeText(v)} Adjusted p-value {pValue(verdictP(v))}; below 0.05 counts as proven.</p>
								{/if}
								<p class="detail" data-testid="health">
									{n(v.timeouts)} {plural(v.timeouts, "timeout")} (no-win games).
									{#if view.runs.read > 0}
										{droppedGroups} of {n(view.groups.planned)} opponent {plural(view.groups.planned, "group")} dropped.
									{:else if view.runs.counted > 0}
										Opponent groups: run details not loaded.
									{/if}
								</p>
								<a class="more" href="#counts-v{i + 1}" data-testid="counts-link">See the counts for variant {i + 1}</a>
							</li>
						{/each}
					</ol>

					<Panel as="section" aria-labelledby="cnt-h" data-testid="counts">
						<h3 id="cnt-h">Counts behind the verdicts</h3>
						<p class="sub">
							{view.runs.counted} {plural(view.runs.counted, "run")} counted, {n(view.required)} games per deck needed.
							{#if runsMissing > 0}{runsMissing} of those {plural(runsMissing, "run")} could not be read, so timeouts and dropped groups may be incomplete.{/if}
							{#if droppedGroups > 0}{droppedGroups} opponent {plural(droppedGroups, "group")} were dropped for every deck because one pod did not finish.{/if}
						</p>
						<ul class="armlist">
							{@render armCounts({ ...view.baseline, label: `Baseline: ${deckName}` }, "base")}
							{#each view.variants as v, i (v.key)}
								{@render armCounts({ ...v, label: `Variant ${i + 1}` }, `v${i + 1}`)}
							{/each}
						</ul>
						<details class="vs">
							<summary>Wins against each opponent deck</summary>
							<ul class="vslist">
								{#each vsRows(view.baseline, view.variants) as id (id)}
									<li>
										<span class="opp">{id}</span>
										<span>Baseline {vs(view.baseline, id)}</span>
										{#each view.variants as v, i (v.key)}<span>Variant {i + 1} {vs(v, id)}</span>{/each}
									</li>
								{/each}
							</ul>
						</details>
					</Panel>
				{/if}
			</section>
		{/if}
	{/if}
</div>

<style>
	.lab { display: grid; gap: var(--space-5); }
	h2 { margin: 0 0 var(--space-3); font-size: var(--text-xl); font-family: var(--font-display); }
	h3 { margin: 0; font-size: var(--text-lg); font-family: var(--font-display); }
	h4 { margin: 0 0 var(--space-2); font-size: var(--text-base); font-weight: 650; overflow-wrap: anywhere; }
	.sub { margin: 0 0 var(--space-4); font-size: var(--text-sm); color: var(--muted); }
	.muted { color: var(--muted); font-size: var(--text-sm); }
	.skel { display: grid; gap: var(--space-3); }
	.controls { display: grid; gap: var(--space-4); grid-template-columns: minmax(0, 1fr); }
	.variants { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-5); grid-template-columns: minmax(0, 1fr); }
	.variant { display: grid; gap: var(--space-3); align-content: start; padding: var(--space-4); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface-2); }
	.vhead { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2) var(--space-3); }
	.vmeta { display: inline-flex; align-items: center; gap: var(--space-3); }
	.swaps { list-style: none; margin: 0; padding: 0; display: grid; }
	.swap { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.1rem var(--space-3); padding: var(--space-3) 0; border-top: 1px solid var(--line); }
	.swap p { margin: 0; overflow-wrap: anywhere; }
	.in { grid-column: 1; }
	.out { grid-column: 1; color: var(--muted); font-size: var(--text-sm); }
	.price { grid-column: 2; grid-row: 1 / span 2; align-self: center; font-family: var(--font-display); font-weight: 600; font-variant-numeric: tabular-nums; color: var(--accent-strong); white-space: nowrap; }
	.tag { display: inline-block; min-width: 2.2rem; font-size: var(--text-xs); font-weight: 650; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
	.skip { display: grid; gap: var(--space-1, 0.25rem); align-content: start; }
	.hint { margin: 0; font-size: var(--text-xs); color: var(--muted); }
	.bar { height: 0.6rem; margin-bottom: var(--space-2); border-radius: var(--radius-pill); background: var(--surface-3); border: 1px solid var(--line-strong); overflow: hidden; }
	.bar span { display: block; height: 100%; background: var(--accent); transition: width 0.2s; }
	.gf { margin: 0; padding-top: var(--space-3); border-top: 1px dashed var(--line-strong); font-size: var(--text-sm); }
	.gf-label { display: block; font-size: var(--text-xs); font-weight: 650; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
	.tiles { display: grid; gap: var(--space-4); grid-template-columns: repeat(2, minmax(0, 1fr)); margin-bottom: var(--space-4); }
	.meta { margin: 0; font-size: var(--text-sm); color: var(--muted); }
	.actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-3); }
	.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; margin: 0; }
	.results { display: grid; gap: var(--space-4); }
	.results > h2 { margin: var(--space-3) 0 0; }
	.verdicts { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); grid-template-columns: minmax(0, 1fr); }
	.verdict { display: grid; gap: var(--space-2); align-content: start; padding: var(--space-4); border: 1px solid var(--line-strong); border-radius: var(--radius-md); background: linear-gradient(180deg, var(--panel-top), var(--surface)); border-left-width: 4px; }
	.verdict[data-state="better"] { border-left-color: var(--success); }
	.verdict[data-state="worse"] { border-left-color: var(--danger); }
	.verdict[data-state="inconclusive"] { border-left-color: var(--muted); }
	.verdict[data-state="collecting"] { border-left-color: var(--info); }
	.line { margin: 0; }
	.detail { margin: 0; font-size: var(--text-sm); color: var(--muted); }
	.more { font-size: var(--text-sm); font-weight: 600; color: var(--accent-strong); width: max-content; }
	.armlist { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); }
	.arm { padding-top: var(--space-4); border-top: 1px solid var(--line); scroll-margin-top: var(--space-5); }
	.arm:first-child { padding-top: 0; border-top: 0; }
	.nums { margin: 0; display: grid; gap: var(--space-3) var(--space-4); grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.nums dt { font-size: var(--text-xs); color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
	.nums dd { margin: 0; font-family: var(--font-display); font-weight: 600; font-variant-numeric: tabular-nums; }
	.iv { font-family: var(--font-body, inherit); font-weight: 500; font-size: var(--text-sm); color: var(--muted); }
	.vs { margin-top: var(--space-4); }
	.vs summary { cursor: pointer; font-weight: 600; color: var(--accent-strong); font-size: var(--text-sm); width: max-content; }
	.vslist { list-style: none; margin: var(--space-3) 0 0; padding: 0; display: grid; gap: var(--space-2); font-size: var(--text-sm); }
	.vslist li { display: flex; flex-wrap: wrap; gap: 0 var(--space-4); padding: var(--space-2) 0; border-top: 1px solid var(--line); font-variant-numeric: tabular-nums; }
	.opp { font-weight: 650; flex-basis: 100%; overflow-wrap: anywhere; }
	@media (min-width: 640px) {
		.nums { grid-template-columns: repeat(5, minmax(0, 1fr)); }
	}
	@media (min-width: 768px) {
		.controls { grid-template-columns: 3fr 2fr 2fr; align-items: start; }
		.variants { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.verdicts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (min-width: 1100px) {
		.tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); }
	}
</style>
