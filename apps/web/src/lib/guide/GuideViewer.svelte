<script lang="ts">
import { onMount } from "svelte";
import { replaceState } from "$app/navigation";
import { base } from "$app/paths";
import { fetchJson } from "$lib/commanders/feeds";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Chip from "$lib/components/Chip.svelte";
import Field from "$lib/components/Field.svelte";
import Panel from "$lib/components/Panel.svelte";
import Skeleton from "$lib/components/Skeleton.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import { DeckStore, type SavedDeck } from "$lib/deckbuild/store";
import { actionsDispatchUrl, buildRequest } from "$lib/forge/request";
import GuideText from "./GuideText.svelte";
import { type GuideFile, guideKeyFor, parseGuideFile, SECTION_TITLES } from "./model";

const REPO = "whatnamecaniget/edh-lab";

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error"; message: string }
  | { status: "ready"; file: GuideFile };

let saved = $state.raw<SavedDeck[]>([]);
let storeError = $state("");
let mounted = $state(false);
let deckId = $state("");
let load = $state.raw<State>({ status: "idle" });
let copyState = $state<"idle" | "done" | "failed">("idle");
type Check =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "missing" }
  | { status: "error"; message: string };
let check = $state.raw<Check>({ status: "idle" });

const cardMap = $derived(new Map(cardData.cards.map((c) => [c.oid, c])));
const images = $derived.by(() => {
  const m = new Map<string, string>();
  for (const c of cardData.cards) {
    if (!c.img) continue;
    m.set(c.name, c.img);
    const front = c.name.split(" // ")[0];
    if (front && !m.has(front)) m.set(front, c.img);
  }
  return m;
});
const deck = $derived(saved.find((d) => d.id === deckId));
const key = $derived(deck ? guideKeyFor(deck, cardMap) : null);
const options = $derived(saved.map((d) => ({ value: d.id, label: d.name || "Untitled deck" })));
const request = $derived(
  deck ? buildRequest([deck], { games: 1000, opponents: "archetypes", cards: cardMap }) : null,
);

onMount(() => {
  let store: DeckStore | null = null;
  void (async () => {
    try {
      store = new DeckStore();
      saved = await store.all();
    } catch {
      storeError = "This browser would not open its local storage, so saved decks are not available.";
    }
    const wanted = new URLSearchParams(location.search).get("deck");
    deckId = saved.find((d) => d.id === wanted)?.id ?? saved[0]?.id ?? "";
    mounted = true;
  })();
  return () => store?.close();
});

let token = 0;

/** The guide is published by a deploy that can land minutes after the run, so every check must reach the network. */
const freshFetch: typeof fetch = (input, init) => {
  const url = new URL(String(input), location.href);
  url.searchParams.set("t", String(Date.now()));
  return fetch(url, { ...init, cache: "no-store" });
};

async function probe(k: string): Promise<State> {
  try {
    const raw = await fetchJson<unknown>({ fetch: freshFetch, base }, `guide/${k}.json`);
    return raw === undefined ? { status: "missing" } : { status: "ready", file: parseGuideFile(raw) };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

async function fetchGuide(k: string): Promise<void> {
  const mine = ++token;
  check = { status: "idle" };
  load = { status: "loading" };
  const next = await probe(k);
  if (mine === token) load = next;
}

/** "Check again" on the missing panel: a found guide replaces the panel, anything else is reported inside it. */
async function recheck(k: string): Promise<void> {
  if (check.status === "checking") return;
  const mine = ++token;
  check = { status: "checking" };
  const next = await probe(k);
  if (mine !== token) return;
  if (next.status === "ready") {
    load = next;
    check = { status: "idle" };
  } else if (next.status === "error") {
    check = { status: "error", message: next.message };
  } else {
    check = { status: "missing" };
  }
}

$effect(() => {
  if (!mounted) return;
  if (key) void fetchGuide(key);
  else load = { status: "idle" };
});

// Keep ?deck= in step with the choice.
$effect(() => {
  const id = deckId;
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

async function copyRequest(): Promise<void> {
  if (!request) return;
  try {
    await navigator.clipboard.writeText(request.json);
    copyState = "done";
  } catch {
    copyState = "failed";
  }
}

const when = (iso: string): string => (iso ? iso.slice(0, 10) : "unknown date");
</script>

<div class="guide" data-testid="guide-viewer">
	{#if storeError}<Banner tone="warn">{storeError}</Banner>{/if}

	{#if mounted && saved.length === 0}
		<Panel as="section" aria-label="No saved decks">
			<p class="sub">Save a deck in the <a href="{base}/decks/build/">deck builder</a> first. A play guide is written for a saved deck.</p>
		</Panel>
	{:else if mounted}
		<Panel as="section" aria-labelledby="guide-deck-h">
			<h2 id="guide-deck-h">Deck</h2>
			<Field label="Choose a deck" kind="select" bind:value={deckId} options={options} hint="Saved decks come from the deck builder on this device." />
		</Panel>

		{#if !key}
			<Banner tone="warn" title="This deck cannot be matched">Its commander is not in the card data, so no guide can be looked up.</Banner>
		{:else if load.status === "idle" || load.status === "loading"}
			<Panel as="section" aria-label="Loading the guide" data-testid="guide-loading">
				<p class="sub" role="status">Loading the guide…</p>
				<div class="skel"><Skeleton height="1.6rem" width="40%" /><Skeleton height="4rem" /><Skeleton height="4rem" /></div>
			</Panel>
		{:else if load.status === "error"}
			<div data-testid="guide-error">
				<Banner tone="error" title="Could not load the guide">{load.message}</Banner>
			</div>
			<div class="actions"><Button onclick={() => key && fetchGuide(key)}>Try again</Button></div>
		{:else if load.status === "missing"}
			<Panel as="section" aria-labelledby="missing-h" data-testid="guide-missing">
				<h2 id="missing-h">Not generated yet</h2>
				<p class="sub">No play guide exists for this exact list yet. Any change to the deck needs a new one. The guide is written in GitHub Actions, never in your browser.</p>
				<ol class="steps">
					<li>Copy the request for this deck.</li>
					<li>Open the <strong>guide</strong> workflow and choose Run workflow.</li>
					<li>Paste the request into the request box. Put <code>{deckId}</code> in the deck box, or leave it empty.</li>
					<li>When the run is green, wait about two minutes for the deploy that follows it, then reload this page.</li>
				</ol>
				{#if request?.message}<Banner tone="warn">{request.message}</Banner>{/if}
				<div class="actions">
					<Button variant="primary" disabled={!request || request.tooLong} onclick={copyRequest}>Copy request</Button>
					<Button href={actionsDispatchUrl(REPO, "guide.yml")}>Open Run workflow</Button>
				</div>
				<p class="visually-hidden" role="status" data-testid="copy-status">
					{#if copyState === "done"}Request copied.{:else if copyState === "failed"}Copy failed.{/if}
				</p>
				{#if copyState === "done"}<Banner tone="success">Request copied. Paste it into the request box of Run workflow.</Banner>{/if}
				{#if copyState === "failed"}<Banner tone="warn">This browser blocked copying. Select the request below and copy it by hand.</Banner>
					<Field label="Request" kind="textarea" rows={5} value={request?.json ?? ""} />{/if}
			<div class="check">
					<Button onclick={() => key && recheck(key)}>Check again</Button>
					<p role="status" data-testid="check-status">{#if check.status === "checking"}Checking for the guide…{:else if check.status === "missing"}Still not there. The deploy may not have finished. Wait a minute, then check again.{:else if check.status === "error"}Could not check: {check.message}. Try again.{/if}</p>
				</div>
			</Panel>
		{:else}
			{@const f = load.file}
			<Panel as="section" aria-labelledby="guide-h" data-testid="guide">
				<h2 id="guide-h">{f.deckName || deck?.name || "Play guide"}</h2>
				<p class="chips">
					<Chip tone="accent">{f.guide.commanders.join(" and ")}</Chip>
					<Chip>{f.guide.cardCount} cards</Chip>
					<Chip>Written {when(f.generatedAt)}</Chip>
				</p>
				<div data-testid="guide-check">
					{#if f.check.ok}
						<Banner tone="success" title="Card names verified">All {f.check.cards.length} card names in this guide were checked against the deck list.</Banner>
					{:else}
						<Banner tone="warn" title="Card names not verified">This guide did not pass the card-name check. Treat the card names with care.</Banner>
					{/if}
				</div>
				<p class="meta">Written by {f.model || "an AI model"}{f.attempts > 1 ? ` after ${f.attempts} tries` : ""}{f.sources.goldfishGames ? `, using ${f.sources.goldfishGames.toLocaleString("en")} goldfish games` : ""}{f.sources.matchupDate ? ` and the matchup results of ${f.sources.matchupDate}` : ""}.</p>
			</Panel>

			{#each SECTION_TITLES as s (s.key)}
				{@const items = f.guide[s.key]}
				{#if items.length > 0}
					<Panel as="section" aria-labelledby="sec-{s.key}" data-testid="guide-section-{s.key}">
						<h2 id="sec-{s.key}">{s.title}</h2>
						{#if s.key === "turnByTurn"}
							<ol class="turns">
								{#each f.guide.turnByTurn as t}
									<li><span class="turn">Turn {t.turn}</span><p><GuideText text={t.text} {images} /></p></li>
								{/each}
							</ol>
						{:else if s.key === "matchups"}
							<dl class="matchups">
								{#each f.guide.matchups as m}
									<dt>{m.opponent}</dt>
									<dd><GuideText text={m.text} {images} /></dd>
								{/each}
							</dl>
						{:else}
							{#each f.guide[s.key] as p}
								{#if p.heading}<h3>{p.heading}</h3>{/if}
								<p class="para"><GuideText text={p.text} {images} /></p>
							{/each}
						{/if}
					</Panel>
				{/if}
			{/each}
		{/if}
	{/if}
</div>

<style>
	.guide { display: grid; gap: var(--space-4); max-width: 52rem; }
	h2 { margin: 0 0 var(--space-3); font-size: var(--text-lg); }
	h3 { margin: var(--space-4) 0 var(--space-2); font-size: var(--text-base); }
	.sub, .meta { margin: 0 0 var(--space-3); color: var(--muted); }
	.meta { font-size: var(--text-sm); margin: var(--space-3) 0 0; }
	.chips { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: 0 0 var(--space-3); }
	.steps { margin: 0 0 var(--space-4); padding-left: 1.6rem; list-style: decimal; display: block; columns: 1; }
	.steps li { margin-bottom: var(--space-2); padding-left: var(--space-1); }
	.steps li::marker { color: var(--accent-strong); font-weight: 650; }
	.steps code { overflow-wrap: anywhere; }
	.check { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); margin-top: var(--space-4); }
	.check p { margin: 0; }
	.actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-3); }
	.skel { display: grid; gap: var(--space-3); }
	.para { margin: 0 0 var(--space-3); line-height: 1.6; max-width: 70ch; }
	.turns { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
	.turns li { display: grid; grid-template-columns: 5rem 1fr; gap: var(--space-3); align-items: baseline; }
	.turns p { margin: 0; line-height: 1.6; }
	.turn { font-weight: 650; color: var(--accent-strong); }
	.matchups { margin: 0; display: grid; gap: var(--space-2); }
	.matchups dt { font-weight: 650; margin-top: var(--space-3); }
	.matchups dd { margin: 0; line-height: 1.6; }
	.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
