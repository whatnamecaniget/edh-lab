<script lang="ts">
import {
  buildMatchupReport,
  type Claim,
  type DeckFeatures,
  deckFeatures,
  type MatchupReport,
  type RolesInput,
} from "@edh-lab/core";
import { onMount } from "svelte";
import { replaceState } from "$app/navigation";
import { base } from "$app/paths";
import { fetchJson, sharedMemo } from "$lib/commanders/feeds";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Chip from "$lib/components/Chip.svelte";
import Field from "$lib/components/Field.svelte";
import Panel from "$lib/components/Panel.svelte";
import Skeleton from "$lib/components/Skeleton.svelte";
import Stat from "$lib/components/Stat.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import { DeckStore, type SavedDeck } from "$lib/deckbuild/store";
import ClaimItem from "./ClaimItem.svelte";
import { actionsDispatchUrl, buildRequest, MAX_GAMES, type Opponents, savedToSource } from "./request";
import { forgeResults } from "./store";

const REPO = "whatnamecaniget/edh-lab";
const STALE_DAYS = 7;

let saved = $state.raw<SavedDeck[]>([]);
let storeError = $state("");
let subject = $state("");
let roles = $state.raw<RolesInput | null>(null);
let mounted = $state(false);

let games = $state<string | number>(2400);
let opponents = $state<string>("both");
let includeAll = $state(false);
let copyState = $state<"idle" | "done" | "failed">("idle");

const results = $derived($forgeResults);
const cardMap = $derived(new Map(cardData.cards.map((c) => [c.oid, c])));
const byName = $derived(new Map(cardData.cards.map((c) => [c.name, c])));

onMount(() => {
  let store: DeckStore | null = null;
  void (async () => {
    void forgeResults.load();
    try {
      store = new DeckStore();
      saved = await store.all();
    } catch {
      storeError =
        "This browser would not open its local storage, so saved decks are not available. Decks from the nightly results can still be read.";
    }
    const wanted = new URLSearchParams(location.search).get("deck");
    if (wanted) subject = wanted;
    else if (saved[0]) subject = saved[0].id;
    mounted = true;
    try {
      const r = await fetchJson<RolesInput>(
        { fetch: (i, init) => fetch(i, init), base, memo: sharedMemo },
        "roles.json",
      );
      roles = r && typeof r === "object" && !Array.isArray(r) ? r : null;
    } catch {
      roles = null;
    }
  })();
  return () => store?.close();
});

// Keep ?deck= in step with the choice, so a reload or a shared link restores it.
$effect(() => {
  const id = subject;
  if (!mounted || id === "") return;
  const url = new URL(location.href);
  url.searchParams.set("deck", id);
  if (url.href === location.href) return;
  try {
    replaceState(url, {});
  } catch {
    // The router is not ready yet; the address is only a convenience.
  }
});

// Names and commanders: the results file knows every deck it ran, saved decks fill the rest.
const deckInfo = $derived.by(() => {
  const m = new Map<string, { name: string; commanders: string[] }>();
  for (const d of saved) {
    const lead = cardMap.get(d.commander)?.name;
    const partner = d.partner ? cardMap.get(d.partner)?.name : undefined;
    m.set(d.id, {
      name: d.name || "Untitled deck",
      commanders: [lead, partner].filter((x): x is string => !!x),
    });
  }
  if (results.status === "ready")
    for (const d of results.decks) m.set(d.id, { name: d.name, commanders: d.commanders });
  return m;
});
const label = (id: string): string => deckInfo.get(id)?.name ?? id;
/** Claim text names decks by id; show names instead. */
const named = $derived.by(() => {
  const ids = [...deckInfo.keys()].sort((a, b) => b.length - a.length);
  return (text: string): string => {
    let out = text;
    for (const id of ids) out = out.split(id).join(label(id));
    return out;
  };
});
const artOf = (id: string): string | undefined => {
  const first = deckInfo.get(id)?.commanders[0];
  return first ? byName.get(first)?.img || undefined : undefined;
};

const subjectOptions = $derived.by(() => {
  const opts = saved.map((d) => ({ value: d.id, label: d.name || "Untitled deck" }));
  if (results.status === "ready") {
    for (const d of results.decks)
      if (!saved.some((s) => s.id === d.id)) opts.push({ value: d.id, label: `${d.name} (from results)` });
  }
  if (subject !== "" && !opts.some((o) => o.value === subject))
    opts.push({ value: subject, label: "Unknown deck" });
  return opts;
});
const savedSubject = $derived(saved.find((d) => d.id === subject));

// Matchup-model features for every saved deck we can read (no goldfish report here, so role-only).
const features = $derived.by((): Map<string, DeckFeatures> => {
  const m = new Map<string, DeckFeatures>();
  if (!roles || cardData.cards.length === 0) return m;
  for (const d of saved.slice(0, 40)) {
    const src = savedToSource(d, cardMap);
    if (!src) continue;
    try {
      const cards = [...src.commanders.map((c) => ({ card: c, qty: 1 })), ...src.cards].map(
        ({ card, qty }) => ({
          oid: card.oid,
          qty,
          land: card.type.includes("Land"),
        }),
      );
      m.set(d.id, deckFeatures({ deck: d.id, cards, roles, bracket: src.bracket }));
    } catch {
      // A deck the model cannot read just has no model claims.
    }
  }
  return m;
});

type Built = { ok: true; report: MatchupReport } | { ok: false; message: string };
const built = $derived.by((): Built | null => {
  if (results.status !== "ready" && results.status !== "none") return null;
  if (subject === "") return null;
  const input = {
    subject,
    stats: results.status === "ready" ? results.stats : [],
    pods: results.status === "ready" ? results.pods : [],
    features,
  };
  try {
    return { ok: true, report: buildMatchupReport(input) };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : "The report could not be built.",
    };
  }
});
const report = $derived(built?.ok ? built.report : null);
const hasResults = $derived(!!report && (report.games > 0 || report.podsUsed > 0));
const ageDays = $derived.by(() => {
  if (results.status !== "ready") return 0;
  const t = Date.parse(results.date);
  return Number.isFinite(t) ? Math.floor((Date.now() - t) / 86_400_000) : 0;
});
const stale = $derived(results.status === "ready" && ageDays > STALE_DAYS);

const pct = (x: number): string => `${(x * 100).toFixed(x < 0.1 && x > 0 ? 1 : 0)}%`;
const n = (v: number): string => v.toLocaleString("en");

const badgeOf = (c: Claim): { label: string; tone: "info" | "warn" } | undefined =>
  c.strength === "model-only"
    ? { label: "Estimate", tone: "info" }
    : c.strength === "weak"
      ? { label: "Early sign", tone: "warn" }
      : undefined;

// Request builder: the chosen deck, or every saved deck.
const requestDecks = $derived(includeAll ? saved : savedSubject ? [savedSubject] : []);
const request = $derived(
  requestDecks.length === 0 || cardData.cards.length === 0
    ? null
    : buildRequest(requestDecks, {
        games: Math.max(1, Number(games) || 1),
        opponents: opponents as Opponents,
        cards: cardMap,
      }),
);
const openBuilder = $derived(results.status === "none" || (results.status === "ready" && !hasResults));

async function copyRequest(): Promise<void> {
  if (!request || request.tooLong) return;
  try {
    await navigator.clipboard.writeText(request.json);
    copyState = "done";
  } catch {
    copyState = "failed";
  }
}
$effect(() => {
  void request?.json;
  copyState = "idle";
});
</script>

{#snippet builder()}
	<Panel as="section" aria-labelledby="req-h" data-testid="request-builder">
		<h2 id="req-h">Build a request</h2>
		<p class="sub">The nightly run plays whatever decks you send it. Copy the request, open the workflow, press Run workflow and paste it into the request box.</p>
		{#if savedSubject || saved.length > 0}
			<div class="opts">
				<Field label="Games" kind="number" bind:value={games} hint="1 to {n(MAX_GAMES)}." />
				<Field
					label="Opponents"
					kind="select"
					bind:value={opponents}
					options={[
						{ value: "archetypes", label: "Archetype decks" },
						{ value: "pod", label: "Your pod decks" },
						{ value: "both", label: "Both" },
					]}
					hint="Who the deck plays against."
				/>
				<div class="check"><Field label="Send all saved decks" kind="checkbox" bind:checked={includeAll} /></div>
			</div>
			{#if request?.message}<Banner tone="warn">{request.message}</Banner>{/if}
			{#if request && request.skipped.length > 0}
				<Banner tone="info">Left out because their commander is not in the card data: {request.skipped.join(", ")}.</Banner>
			{/if}
			<p class="meta">{request ? `${n(request.byteLength)} bytes, ${request.included.length} deck${request.included.length === 1 ? "" : "s"}.` : "Pick a saved deck to build a request."}</p>
			<div class="actions">
				<Button variant="primary" disabled={!request || request.tooLong} onclick={copyRequest}>Copy request</Button>
				<Button href={actionsDispatchUrl(REPO)}>Open Run workflow</Button>
			</div>
			<p class="visually-hidden" role="status" data-testid="copy-status">
				{#if copyState === "done"}Request copied.{:else if copyState === "failed"}Copy failed.{/if}
			</p>
			{#if copyState === "done"}<Banner tone="success">Request copied. Paste it into the request box of Run workflow.</Banner>{/if}
			{#if copyState === "failed"}<Banner tone="warn">This browser blocked copying. Select the request below and copy it by hand.</Banner>
				<Field label="Request" kind="textarea" rows={5} value={request?.json ?? ""} />{/if}
		{:else}
			<p class="sub">Save a deck in the <a href="{base}/decks/">deck builder</a> first. Then it can be sent here.</p>
		{/if}
	</Panel>
{/snippet}

{#snippet claims(title: string, id: string, list: Claim[], empty: string)}
	<Panel as="section" aria-labelledby={id}>
		<h3 id={id}>{title}</h3>
		{#if list.length === 0}
			<p class="sub">{empty}</p>
		{:else}
			<ul class="claims">
				{#each list as c, i (`${c.text}-${i}`)}
					<ClaimItem
						text={named(c.text)}
						evidence={c.evidence}
						badge={badgeOf(c)}
						name={c.opponent ? label(c.opponent) : undefined}
						art={c.opponent ? artOf(c.opponent) : undefined}
						{label}
					/>
				{/each}
			</ul>
		{/if}
	</Panel>
{/snippet}

<div class="lab" data-testid="matchups-lab">
	{#if storeError}<Banner tone="warn">{storeError}</Banner>{/if}

	{#if results.status === "idle" || results.status === "loading"}
		<Panel as="section" aria-label="Loading results" data-testid="loading">
			<p class="sub" role="status">Loading the latest Forge results…</p>
			<div class="skel"><Skeleton height="1.6rem" width="40%" /><Skeleton height="4rem" /><Skeleton height="4rem" /></div>
		</Panel>
	{:else if results.status === "error"}
		<div data-testid="results-error">
			<Banner tone="error" title="Could not load the results">{results.message}</Banner>
		</div>
		<div class="actions"><Button onclick={() => forgeResults.reload()}>Try again</Button></div>
	{:else}
		{#if subjectOptions.length > 0}
			<Panel as="section" aria-labelledby="deck-h" class="setup">
				<h2 id="deck-h">Deck</h2>
				<Field label="Choose a deck" kind="select" bind:value={subject} options={subjectOptions} hint="Saved decks come from the deck builder on this device." />
			</Panel>
		{/if}

		{#if results.status === "none"}
			<Panel as="section" aria-labelledby="none-h" data-testid="no-results">
				<h2 id="none-h">No results yet</h2>
				<p class="sub">Forge plays full four-player games every night on GitHub and publishes the results here. Nothing has been published yet, so there is nothing to show. Build a request below to have your decks included in the next run.</p>
			</Panel>
		{:else if stale}
			<div data-testid="stale">
				<Banner tone="warn" title="These results are old">The latest run is from {results.date}, {ageDays} days ago. Newer games may change the picture.</Banner>
			</div>
		{/if}

		{#if built && !built.ok}
			<div data-testid="report-error">
				<Banner tone="error" title="The report could not be built">{built.message} The results file may be damaged. Try again after the next nightly run.</Banner>
			</div>
		{:else if report && results.status === "ready" && !hasResults}
			<div data-testid="deck-no-results">
				<Banner tone="info" title="No games for this deck yet">Forge has not played {label(subject)}. Below is the model's estimate only. Send the deck in a request to get real games.</Banner>
			</div>
		{/if}

		{#if report && results.status === "ready" && (hasResults || report.beats.length + report.losesTo.length + report.pros.length + report.cons.length > 0)}
			<section class="report" aria-labelledby="rep-h" data-testid="matchup-report">
				<h2 id="rep-h">{label(subject)}</h2>
				{#if hasResults}
					<div class="tiles">
						<Panel><Stat label="Games" value={n(report.games)} hint={results.status === "ready" ? `Results from ${results.date}` : undefined} /></Panel>
						<Panel><Stat label="Win rate" value={pct(report.winRate.p)} hint="95% interval {pct(report.winRate.lo)} to {pct(report.winRate.hi)}" /></Panel>
						<Panel><Stat label="Fair share" value={pct(report.baseline)} hint="What an even deck wins in a four-player pod." /></Panel>
						<Panel><Stat label="No winner" value={pct(report.drawRate)} hint="Games that ended without a winner." /></Panel>
					</div>
					<p class="meta" data-testid="sample-note">
						{#if report.podsUsed < report.games}Pods and win speed use {n(report.podsUsed)} of {n(report.games)} games.{:else}All {n(report.games)} games are listed as pods.{/if}
						Compared against {report.comparisons} opponent{report.comparisons === 1 ? "" : "s"}; "strong" claims are corrected for that many tests.
					</p>
				{:else}
					<p class="meta"><Chip tone="info">Estimate only</Chip> No Forge games for this deck.</p>
				{/if}

				{#if report.model}
					<div data-testid="model-note">
						<Banner tone={report.model.source === "default" ? "warn" : "info"} title={report.model.source === "default" ? "Model not calibrated" : "Model calibrated"}>
							{report.model.note}
						</Banner>
					</div>
				{/if}

				<div class="two">
					{@render claims("Beats", "beats-h", report.beats, "No opponent stands out yet.")}
					{@render claims("Loses to", "loses-h", report.losesTo, "No opponent stands out yet.")}
				</div>
				<div class="two">
					{@render claims("Pros", "pros-h", report.pros, "Nothing clear yet.")}
					{@render claims("Cons", "cons-h", report.cons, "Nothing clear yet.")}
				</div>

				{#if report.threats.length > 0}
					<Panel as="section" aria-labelledby="threat-h">
						<h3 id="threat-h">Threats</h3>
						<p class="sub">Decks that won pods this deck was in, most wins first.</p>
						<ol class="claims threats" data-testid="threats">
							{#each report.threats as t (t.deck)}
								<ClaimItem text={named(t.text)} evidence={t.evidence} name={label(t.deck)} art={artOf(t.deck)} {label} />
							{/each}
						</ol>
					</Panel>
				{/if}

				<details class="help">
					<summary>How to read this</summary>
					<p>Every game is a four-player pod, so a head-to-head is the result of the pods two decks shared. A deck can look like it "loses to" another only because a third deck won most of the pods they shared.</p>
					<p>A claim marked "Early sign" has few games behind it and is not proven. A claim marked "Estimate" comes from the matchup model, not from games. Open Evidence under any claim to see the games, wins and interval it rests on.</p>
				</details>
			</section>
		{/if}

		{#if results.status === "ready" || results.status === "none"}
			{#if openBuilder}
				{@render builder()}
			{:else}
				<details class="more" data-testid="builder-more">
					<summary>Build a request for more decks</summary>
					{@render builder()}
				</details>
			{/if}
		{/if}
	{/if}
</div>

<style>
	.lab { display: grid; gap: var(--space-5); }
	h2 { margin: 0 0 var(--space-3); font-size: var(--text-xl); font-family: var(--font-display); overflow-wrap: anywhere; }
	h3 { margin: 0 0 var(--space-3); font-size: var(--text-lg); font-family: var(--font-display); }
	.sub { margin: 0 0 var(--space-3); font-size: var(--text-sm); color: var(--muted); }
	:global(.setup) { display: grid; gap: var(--space-4); align-content: start; }
	.skel { display: grid; gap: var(--space-3); }
	.report { display: grid; gap: var(--space-5); }
	.report > h2 { margin: var(--space-3) 0 0; }
	.tiles { display: grid; gap: var(--space-4); grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.two { display: grid; gap: var(--space-5); grid-template-columns: 1fr; align-items: start; }
	.claims { list-style: none; margin: 0; padding: 0; display: grid; }
	.meta { margin: 0; font-size: var(--text-sm); color: var(--muted); display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; }
	.opts { display: grid; gap: var(--space-4); grid-template-columns: 1fr; margin-bottom: var(--space-4); }
	.check { align-self: end; padding-bottom: 0.6rem; }
	.actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-3); }
	.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; margin: 0; }
	summary { cursor: pointer; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 600; }
	details[open] > summary { margin-bottom: var(--space-3); }
	.help { color: var(--muted); }
	.help p { margin: 0 0 var(--space-2); }
	.help summary { color: var(--text); }
	@media (min-width: 640px) { .opts { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
	@media (min-width: 900px) { .two { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
	@media (min-width: 1100px) {
		.tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); }
		.opts { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	}
</style>
