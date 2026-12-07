<script lang="ts">
import { buildGauntlet, CURVE_MAX } from "@edh-lab/core";
import { onMount } from "svelte";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Chip from "$lib/components/Chip.svelte";
import EmptyState from "$lib/components/EmptyState.svelte";
import Field from "$lib/components/Field.svelte";
import ManaCost from "$lib/components/ManaCost.svelte";
import Panel from "$lib/components/Panel.svelte";
import Stat from "$lib/components/Stat.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import { ArchidektError, fetchArchidekt } from "./archidekt";
import { evaluate, type PodDeckView, toGauntletSources } from "./evaluate";
import { decodePod, encodePod } from "./share";
import { newId, type PodRecord, PodStore } from "./store";

let store: PodStore | null = null;
let records = $state.raw<PodRecord[]>([]);
let loaded = $state(false);
let storeError = $state("");

let name = $state("");
let url = $state("");
let text = $state("");
let fetching = $state(false);
let fetchError = $state("");
let addError = $state("");
let fetchedFrom = $state<{ url: string; name: string } | null>(null);
let copied = $state(false);
let shareFailed = $state(false);
let imported = $state(0);

const views = $derived.by((): PodDeckView[] => {
  const index = cardData.index;
  return index ? records.map((r) => evaluate(r, index)) : [];
});
const ready = $derived(views.filter((v) => v.status === "legal").length);

const curveLabels = Array.from({ length: CURVE_MAX + 1 }, (_, i) => (i === CURVE_MAX ? `${i}+` : String(i)));
const pips = (ci: string): string => (ci === "" ? "{C}" : [...ci].map((c) => `{${c}}`).join(""));

const refreshHash = async (list: readonly PodRecord[]): Promise<void> => {
  try {
    if (list.length === 0) {
      history.replaceState(history.state, "", location.pathname + location.search);
      return;
    }
    const hash = await encodePod(
      list.map((r) => ({ n: r.name, t: r.text, ...(r.picks.length ? { c: r.picks } : {}) })),
    );
    history.replaceState(history.state, "", `#${hash}`);
  } catch {
    // The pod still works without a shareable link.
  }
};

const commit = async (next: PodRecord[]): Promise<void> => {
  records = next;
  copied = false;
  await refreshHash(next);
};

onMount(() => {
  void (async () => {
    try {
      store = new PodStore();
      let list = await store.all();
      const shared = await decodePod(location.hash);
      if (shared) {
        const have = new Set(list.map((r) => `${r.name}\n${r.text}`));
        const fresh: PodRecord[] = shared
          .filter((d) => !have.has(`${d.n}\n${d.t}`))
          .map((d, i) => ({
            id: newId(),
            name: d.n || "Friend's deck",
            text: d.t,
            source: "paste" as const,
            picks: d.c ?? [],
            addedAt: Date.now() + i,
          }));
        if (fresh.length) {
          await store.putMany(fresh);
          list = [...list, ...fresh];
          imported = fresh.length;
        }
      }
      records = list;
      await refreshHash(list);
    } catch {
      storeError =
        "This browser would not open its local storage, so the pod will not be kept after you leave.";
    } finally {
      loaded = true;
    }
  })();
  return () => store?.close();
});

const persist = async (fn: (s: PodStore) => Promise<void>): Promise<void> => {
  try {
    if (store) await fn(store);
  } catch {
    storeError = "Could not save the pod on this device.";
  }
};

const fetchDeck = async (): Promise<void> => {
  fetchError = "";
  fetching = true;
  try {
    const d = await fetchArchidekt(url);
    text = d.text;
    if (name.trim() === "") name = d.name;
    fetchedFrom = { url: url.trim(), name: d.name };
  } catch (err) {
    fetchedFrom = null;
    fetchError =
      err instanceof ArchidektError
        ? err.message
        : "Could not fetch that deck. Paste its list below instead.";
  } finally {
    fetching = false;
  }
};

const add = async (): Promise<void> => {
  addError = "";
  const index = cardData.index;
  if (!index || text.trim() === "") return;
  const rec: PodRecord = {
    id: newId(),
    name: name.trim() || `Deck ${records.length + 1}`,
    text,
    source: fetchedFrom ? "archidekt" : "paste",
    ...(fetchedFrom ? { url: fetchedFrom.url } : {}),
    picks: [],
    addedAt: Date.now(),
  };
  const v = evaluate(rec, index);
  if (v.check.main.length === 0 && v.check.commanders.length === 0) {
    addError = "No cards in this list matched the card data. Check the list and try again.";
    return;
  }
  // Clear the form before the first await: what is typed while saving is kept, and a second click of a
  // double click finds an empty list.
  name = "";
  url = "";
  text = "";
  fetchedFrom = null;
  fetchError = "";
  await persist((s) => s.put(rec));
  await commit([...records, rec]);
};

const remove = async (id: string): Promise<void> => {
  await persist((s) => s.remove(id));
  await commit(records.filter((r) => r.id !== id));
};

const clearAll = async (): Promise<void> => {
  await persist((s) => s.clear());
  await commit([]);
  imported = 0;
};

const pick = async (id: string, oid: string): Promise<void> => {
  const rec = records.find((r) => r.id === id);
  if (!rec) return;
  const next = { ...rec, picks: oid === "" ? [] : [oid] };
  await persist((s) => s.put(next));
  await commit(records.map((r) => (r.id === id ? next : r)));
};

const copyLink = async (): Promise<void> => {
  shareFailed = false;
  try {
    await refreshHash(records);
    await navigator.clipboard.writeText(location.href);
    copied = true;
  } catch {
    shareFailed = true;
  }
};

const exportJson = (): void => {
  const g = buildGauntlet(toGauntletSources(views));
  const blob = new Blob([`${JSON.stringify(g, null, 2)}\n`], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "edh-lab-pod.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

const statusLabel = (v: PodDeckView): string =>
  v.status === "legal" ? "Legal" : v.status === "illegal" ? "Not legal" : "Needs a commander";
const statusTone = (v: PodDeckView) =>
  v.status === "legal" ? "success" : v.status === "illegal" ? "danger" : "warn";
const maxCurve = (v: PodDeckView): number => Math.max(1, ...(v.estimate?.curve ?? [1]));
const unmatchedCount = (v: PodDeckView): number => v.check.unmatched.reduce((n, u) => n + u.qty, 0);
const exportable = $derived(views.filter((v) => v.estimate).length);
</script>

<div class="stack">
	<Panel as="section" aria-labelledby="add-title">
		<h2 id="add-title">Add a deck</h2>
		<div class="form">
			<Field label="Deck name (optional)" bind:value={name} placeholder="Sam's Atraxa" />
			<div class="fetch">
				<Field
					label="Archidekt link (optional)"
					kind="text"
					bind:value={url}
					placeholder="https://archidekt.com/decks/123456"
					hint="Fetched in your browser. If Archidekt blocks it, paste the list instead."
					error={fetchError}
				/>
				<Button onclick={fetchDeck} loading={fetching} disabled={url.trim() === ''}>Fetch deck</Button>
			</div>
			{#if fetchedFrom}
				<Banner tone="success" title="Fetched {fetchedFrom.name}">The list is filled in below. Add it to the pod when it looks right.</Banner>
			{/if}
			<Field
				label="Paste a decklist"
				kind="textarea"
				rows={8}
				bind:value={text}
				placeholder={"Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n1 Sol Ring\n98 Forest"}
				hint="Moxfield, Archidekt or plain text. Put the commander under a Commander header, or first, alone."
				error={addError}
			/>
		</div>
		<div class="actions">
			<Button variant="primary" onclick={add} disabled={text.trim() === '' || !cardData.index}>Add to pod</Button>
		</div>
	</Panel>

	{#if storeError}<Banner tone="warn">{storeError}</Banner>{/if}
	{#if imported > 0}
		<Banner tone="info" title="Shared pod opened">{imported} {imported === 1 ? 'deck was' : 'decks were'} added from the link.</Banner>
	{/if}

	{#if !loaded}
		<section class="panel" role="status" aria-live="polite" data-testid="pod-loading">
			<h2>Loading your pod</h2>
			<p class="muted">Reading saved decks from this device.</p>
		</section>
	{:else if records.length === 0}
		<div data-testid="pod-empty">
			<EmptyState
				title="No pod yet"
				line="Add each friend's deck above. You get a legality check and a bracket estimate for every one."
				core="planeswalker"
				soon={false}
			/>
		</div>
	{:else}
		<Panel as="section" aria-labelledby="pod-title" data-testid="pod-summary">
			<div class="head">
				<div>
					<h2 id="pod-title">Your pod</h2>
					<p class="muted" data-testid="pod-count">{records.length} {records.length === 1 ? 'deck' : 'decks'}, {ready} legal</p>
				</div>
				<div class="actions tight">
					<Button onclick={copyLink}>{copied ? 'Link copied' : 'Copy share link'}</Button>
					<Button onclick={exportJson} disabled={exportable === 0}>Export for gauntlet</Button>
					<Button variant="ghost" onclick={clearAll}>Clear pod</Button>
				</div>
			</div>
			{#if shareFailed}
				<div class="gap"><Banner tone="warn">Could not copy the link. Copy it from the address bar instead.</Banner></div>
			{/if}
		</Panel>

		<ul class="decks" data-testid="pod-decks">
			{#each views as v (v.rec.id)}
				{@const vs = v.check.validation}
				<li data-testid="pod-deck" data-status={v.status}>
					<Panel as="article" aria-labelledby="d-{v.rec.id}">
						<header class="dh">
							<div class="who">
								<h3 id="d-{v.rec.id}">{v.rec.name}</h3>
								{#if v.check.commanders.length}
									<p class="cmdrs">
										{#each v.check.commanders as c (c.oid)}
											<span class="cmdr">{c.name} <ManaCost cost={c.mc} size="sm" /></span>
										{/each}
									</p>
								{/if}
							</div>
							<div class="chips">
								<span data-testid="deck-status"><Chip tone={statusTone(v)}>{statusLabel(v)}</Chip></span>
								{#if v.estimate}
									<span data-testid="deck-bracket"><Chip tone="accent">Bracket {v.estimate.bracket} · {v.estimate.name}</Chip></span>
								{/if}
							</div>
						</header>

						{#if v.status === 'needs-commander'}
							<div class="pick" data-testid="deck-picker">
								{#if v.check.candidates.length === 0}
									<Banner tone="warn" title="No legal commander in this list">Mark one with a Commander header, or add a legendary creature.</Banner>
								{:else}
									<label class="sel" for="pick-{v.rec.id}">Commander for {v.rec.name}</label>
									<select id="pick-{v.rec.id}" value={v.rec.picks[0] ?? ''} onchange={(e) => pick(v.rec.id, e.currentTarget.value)}>
										<option value="">Choose a commander</option>
										{#each v.check.candidates as c (c.oid)}<option value={c.oid}>{c.name}</option>{/each}
									</select>
								{/if}
							</div>
						{:else if v.estimate && vs}
							<div class="stats">
								<div data-testid="deck-power"><Stat label="Power" value="{v.estimate.power}/10" hint="rough estimate" /></div>
								<div data-testid="deck-gc"><Stat label="Game Changers" value={String(v.estimate.gameChangers)} /></div>
								<div data-testid="deck-tutors"><Stat label="Tutors" value={String(v.estimate.tutors)} /></div>
								<div data-testid="deck-combos"><Stat label="Combos" value={v.estimate.combos === undefined ? 'n/a' : String(v.estimate.combos)} hint={v.estimate.combos === undefined ? 'not checked, needs combo data' : ''} /></div>
								<div data-testid="deck-avgmv"><Stat label="Avg mana value" value={v.estimate.avgMv.toFixed(2)} hint="spells only" /></div>
								<div>
									<Stat label="Colour identity" value={vs.stats.colourIdentity || 'Colourless'} />
									<ManaCost cost={pips(vs.stats.colourIdentity)} size="md" />
								</div>
							</div>

							<div class="curve" role="img" aria-label="Mana curve of spells: {curveLabels.map((l, i) => `${v.estimate?.curve[i] ?? 0} at ${l}`).join(', ')}">
								{#each v.estimate.curve as n, i (i)}
									<div class="col">
										<span class="n">{n}</span>
										<span class="bar" style:height="{Math.round((n / maxCurve(v)) * 100)}%"></span>
										<span class="l">{curveLabels[i]}</span>
									</div>
								{/each}
							</div>

							{#if v.estimate.reasons.length}
								<p class="why" data-testid="deck-reasons">Bracket {v.estimate.bracket} because of {v.estimate.reasons.join(', ').toLowerCase()}.</p>
							{:else}
								<p class="why" data-testid="deck-reasons">No Game Changers, tutors or land denial found.</p>
							{/if}
							{#if v.estimate.gameChangerNames.length}
								<p class="why">Game Changers: {v.estimate.gameChangerNames.join(', ')}.</p>
							{/if}

							{#if vs.errors.length}
								<details class="errs" data-testid="deck-errors">
									<summary>{vs.errors.length} {vs.errors.length === 1 ? 'problem' : 'problems'} to fix</summary>
									<ul>
										{#each vs.errors as e, i (i)}
											<li><Chip tone="danger">{e.source === 'cr' ? `CR ${e.rule}` : e.rule}</Chip><span>{e.message}</span></li>
										{/each}
									</ul>
								</details>
							{/if}
						{/if}

						{#if unmatchedCount(v) > 0}
							<p class="warn" data-testid="deck-unmatched">
								{unmatchedCount(v)} {unmatchedCount(v) === 1 ? 'card' : 'cards'} not matched: {v.check.unmatched.map((u) => u.name).join(', ')}.
							</p>
						{/if}

						<footer class="df">
							<span class="muted">{v.rec.source === 'archidekt' ? 'From Archidekt' : 'Pasted list'}</span>
							<Button size="sm" variant="ghost" onclick={() => remove(v.rec.id)}>Remove</Button>
						</footer>
					</Panel>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.stack { display: grid; gap: var(--space-5); }
	h2 { margin: 0 0 var(--space-3); font-size: var(--text-lg); }
	h3 { margin: 0; font-family: var(--font-display); font-size: var(--text-lg); overflow-wrap: anywhere; }
	.muted { color: var(--muted); font-size: var(--text-sm); margin: 0; }
	.form { display: grid; gap: var(--space-4); }
	.sel { display: block; font-size: var(--text-sm); font-weight: 600; margin-bottom: 0.4rem; }
	select { width: 100%; padding: 0.65rem 0.8rem; border-radius: var(--radius-md); border: 1px solid var(--line-strong); background: var(--surface-2); color: var(--text); font: inherit; }
	.fetch { display: grid; gap: var(--space-3); align-items: start; }
	.actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-4); }
	.actions.tight { margin-top: 0; }
	.gap { margin-top: var(--space-3); }
	.head { display: flex; flex-wrap: wrap; gap: var(--space-4); justify-content: space-between; align-items: end; }
	.decks { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-5); grid-template-columns: 1fr; }
	.dh { display: grid; gap: var(--space-3); margin-bottom: var(--space-4); }
	.cmdrs { margin: 0.3rem 0 0; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3); color: var(--muted); font-size: var(--text-sm); }
	.cmdr { display: inline-flex; align-items: center; gap: var(--space-2); overflow-wrap: anywhere; }
	.chips { display: flex; flex-wrap: wrap; gap: var(--space-2); }
	.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(7.5rem, 1fr)); gap: var(--space-4); }
	.curve { display: grid; grid-template-columns: repeat(8, 1fr); gap: var(--space-2); height: 6.5rem; margin-top: var(--space-5); align-items: end; }
	.col { display: grid; grid-template-rows: auto 1fr auto; justify-items: center; height: 100%; gap: 0.2rem; }
	.col .bar { align-self: end; width: 100%; max-width: 1.6rem; min-height: 2px; border-radius: 0.3rem 0.3rem 0 0; background: linear-gradient(180deg, var(--accent-strong), var(--accent)); }
	.n { font-size: var(--text-xs); color: var(--muted); font-variant-numeric: tabular-nums; }
	.l { font-size: var(--text-xs); color: var(--muted); }
	.why { margin: var(--space-4) 0 0; font-size: var(--text-sm); }
	.warn { margin: var(--space-3) 0 0; font-size: var(--text-sm); color: var(--warn); overflow-wrap: anywhere; }
	.errs { margin-top: var(--space-4); border-top: 1px solid var(--line); padding-top: var(--space-3); }
	.errs summary { cursor: pointer; font-weight: 600; font-size: var(--text-sm); }
	.errs ul { list-style: none; margin: var(--space-3) 0 0; padding: 0; display: grid; gap: var(--space-3); }
	.errs li { display: grid; grid-template-columns: auto 1fr; gap: var(--space-3); font-size: var(--text-sm); align-items: start; }
	.df { display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); padding-top: var(--space-3); border-top: 1px solid var(--line); }
	@media (min-width: 768px) {
		.fetch { grid-template-columns: 1fr auto; align-items: start; }
		.fetch :global(.btn) { margin-top: 1.9rem; }
	}
	@media (min-width: 1100px) {
		.decks { grid-template-columns: 1fr 1fr; }
	}
</style>
