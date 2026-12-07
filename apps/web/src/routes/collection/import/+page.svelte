<script lang="ts">
import type { ImportFormat } from "@edh-lab/core";
import { onMount } from "svelte";
import { browser } from "$app/environment";
import { base } from "$app/paths";
import { type ImportPlan, planImport } from "$lib/collection/plan";
import { BackupError, CollectionStore, type CollectionTotals } from "$lib/collection/store";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Chip from "$lib/components/Chip.svelte";
import Dialog from "$lib/components/Dialog.svelte";
import Field from "$lib/components/Field.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import Panel from "$lib/components/Panel.svelte";
import Stat from "$lib/components/Stat.svelte";
import { cardData } from "$lib/data/cardData.svelte";

const store = new CollectionStore();

// Matching by Scryfall id or set + collector number needs the printings, not just the cards.
if (browser) void cardData.loadPrints();

const formats: { value: string; label: string }[] = [
  { value: "auto", label: "Detect automatically" },
  { value: "manabox", label: "ManaBox CSV" },
  { value: "moxfield", label: "Moxfield CSV" },
  { value: "archidekt", label: "Archidekt CSV" },
  { value: "dragonshield", label: "Dragon Shield CSV" },
  { value: "delver", label: "Delver Lens CSV" },
  { value: "text", label: "Plain text list" },
];

let text = $state("");
let format = $state("auto");
let mode = $state<"merge" | "replace">("merge");
let plan = $state.raw<ImportPlan | null>(null);
let planText = $state("");
let busy = $state(false);
let confirmOpen = $state(false);
let message = $state<{ kind: "success" | "error"; text: string } | null>(null);
let totals = $state<CollectionTotals | null>(null);
let dragging = $state(false);
let fileInput: HTMLInputElement | undefined = $state();
let restoreInput: HTMLInputElement | undefined = $state();

const stale = $derived(plan !== null && planText !== text);

const refreshTotals = async () => {
  totals = await store.totals();
};

onMount(() => {
  void refreshTotals();
  return () => store.close();
});

// The form works before the card data is in (T-133): Preview waits for it if needed.
let waiting = $state(false);
const dataNote = $derived(
  cardData.status === "error" || cardData.printsStatus === "error"
    ? ""
    : !cardData.printsReady
      ? "Loading card data…"
      : cardData.stale || cardData.printsStale
        ? "Offline: using card data from your last visit."
        : "",
);

const preview = async () => {
  message = null;
  if (text.trim() === "") {
    plan = null;
    return;
  }
  if (!cardData.printsReady) {
    waiting = true;
    await cardData.loadPrints();
    waiting = false;
  }
  const index = cardData.index;
  if (!index || !cardData.printsReady) return; // the error banner says why
  plan = planImport(text, index, format === "auto" ? undefined : (format as ImportFormat));
  planText = text;
};

const readFile = async (file: File | undefined) => {
  if (!file) return;
  text = await file.text();
  await preview();
};

const onDrop = (e: DragEvent) => {
  e.preventDefault();
  dragging = false;
  void readFile(e.dataTransfer?.files[0]);
};

const requestCommit = () => {
  if (mode === "replace") confirmOpen = true;
  else void commit();
};

const commit = async () => {
  confirmOpen = false;
  if (!plan || plan.inputs.length === 0) return;
  busy = true;
  try {
    const lines = mode === "replace" ? await store.replace(plan.inputs) : await store.merge(plan.inputs);
    message = {
      kind: "success",
      text: `${mode === "replace" ? "Replaced your collection with" : "Added"} ${plan.matchedCopies} cards (${lines} lines).`,
    };
    plan = null;
    text = "";
    await refreshTotals();
  } catch (err) {
    message = { kind: "error", text: `Could not save: ${err instanceof Error ? err.message : String(err)}` };
  } finally {
    busy = false;
  }
};

const downloadBackup = async () => {
  const b = await store.backup();
  const blob = new Blob([JSON.stringify(b)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `edh-lab-collection-${b.exportedAt.slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};

const restore = async (e: Event) => {
  const input = e.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const lines = await store.restore(await file.text());
    message = { kind: "success", text: `Restored ${lines} lines from backup.` };
    await refreshTotals();
  } catch (err) {
    message = {
      kind: "error",
      text: err instanceof BackupError ? err.message : `Could not restore: ${String(err)}`,
    };
  } finally {
    input.value = "";
  }
};
</script>

<PageHead title="Import collection" lede="Paste a list or drop a CSV. Everything stays in this browser." />

<div class="stack">
	<p class="back"><a href="{base}/collection/">&larr; Back to collection</a></p>

	{#if message}
		<div data-testid="import-message"><Banner tone={message.kind}>{message.text}</Banner></div>
	{/if}

	<Panel as="section" aria-labelledby="have-title">
		<div class="head">
			<h2 id="have-title">In your collection</h2>
			<div data-testid="totals" class="totals">
				{#if totals}
					<Stat label="Cards" value={String(totals.cards)} hint="{totals.unique} unique" />
				{:else}
					<p class="muted">Counting…</p>
				{/if}
			</div>
		</div>
	</Panel>

	<Panel as="section" aria-labelledby="paste-title">
		<h2 id="paste-title">Add cards</h2>
		<div
			role="group"
			aria-label="Drop a file here"
			class="drop"
			class:dragging
			ondragover={(e) => { e.preventDefault(); dragging = true; }}
			ondragleave={() => (dragging = false)}
			ondrop={onDrop}
		>
			<p class="drop-title">Drop a file here</p>
			<p class="muted">CSV or text from ManaBox, Moxfield, Archidekt, Dragon Shield or Delver Lens.</p>
			<Button size="sm" onclick={() => fileInput?.click()}>Browse files</Button>
			<input
				bind:this={fileInput}
				type="file"
				hidden
				aria-label="Choose a collection file"
				accept=".csv,.txt,text/csv,text/plain"
				onchange={(e) => readFile(e.currentTarget.files?.[0])}
			/>
		</div>
		<p class="or">or paste below</p>
		<div class="fields">
			<Field label="Paste a list or CSV" kind="textarea" rows={8} bind:value={text} placeholder={"1 Sol Ring\n4 Llanowar Elves"} />
			<Field label="Format" kind="select" bind:value={format} options={formats} />
		</div>
		<div class="actions">
			<Button variant="primary" onclick={preview} loading={waiting} disabled={text.trim() === ''}>Preview</Button>
		</div>
		<!-- Always rendered (one line), so the page does not jump when the card data arrives. -->
		<p class="muted note" role="status" data-testid="data-note">{dataNote}</p>
	</Panel>

	{#if cardData.status === 'error' || cardData.printsStatus === 'error'}
		<!-- Matching by Scryfall id or set + number needs the printings, so either failure stops Preview. -->
		<div data-testid="data-error">
			<Banner tone="error" title="Card data did not load">{cardData.error ?? cardData.printsError}</Banner>
			<div class="retry"><Button onclick={() => cardData.loadPrints()}>Try again</Button></div>
		</div>
	{/if}

	{#if plan}
		<Panel as="section" aria-labelledby="preview-title" data-testid="preview">
			<div class="head">
				<h2 id="preview-title">Preview</h2>
				<Chip tone="accent">{plan.format}</Chip>
			</div>
			<div class="stats">
				<div data-testid="matched-count"><Stat label="Matched" value={String(plan.match.matched.length)} hint="{plan.matchedCopies} copies" /></div>
				<div data-testid="unmatched-count"><Stat label="Not matched" value={String(plan.match.unmatched.length)} hint="{plan.unmatchedCopies} copies" /></div>
			</div>
			{#if stale}
				<Banner tone="info">The list changed. Press Preview again before adding.</Banner>
			{/if}
			{#if plan.warnings.length}
				<div data-testid="warnings">
					<Banner tone="warn" title="Warnings">
						{#each plan.warnings as w, i (i)}<span class="line">{w}</span>{/each}
					</Banner>
				</div>
			{/if}
			{#if plan.match.unmatched.length}
				<Banner tone="warn" title="{plan.unmatchedCopies} copies not matched. They will not be added.">
					Check the spelling, or add them later from the collection page.
				</Banner>
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<div class="unmatched" role="region" tabindex="0" aria-label="Unmatched rows" data-testid="unmatched-list"><ul>
					{#each plan.match.unmatched as u, i (i)}
						<li><span class="qty">{u.row.qty}</span><span class="nm">{u.row.name || "(no name)"}</span><span class="why">{u.reason}</span></li>
					{/each}
				</ul></div>
			{/if}

			<fieldset class="modes">
				<legend>How to add</legend>
				<label class="mode" class:on={mode === 'merge'}>
					<input type="radio" name="mode" value="merge" bind:group={mode} />
					<span><strong>Merge</strong><small>Add these cards to what you already have.</small></span>
				</label>
				<label class="mode danger" class:on={mode === 'replace'}>
					<input type="radio" name="mode" value="replace" bind:group={mode} />
					<span><strong>Replace</strong><small>Delete your whole collection first, then add these.</small></span>
				</label>
			</fieldset>
			{#if mode === 'replace'}
				<Banner tone="warn" title="Replace deletes your current collection">Download a backup first if you might want it back.</Banner>
			{/if}
			<div class="actions">
				<Button
					variant={mode === 'replace' ? 'danger' : 'primary'}
					onclick={requestCommit}
					disabled={busy || stale || plan.inputs.length === 0}
				>
					{mode === 'replace' ? 'Replace collection' : 'Add to collection'}
				</Button>
			</div>
		</Panel>
	{/if}

	<Panel as="section" aria-labelledby="backup-title">
		<h2 id="backup-title">Backup</h2>
		<p class="muted">Download your collection as a file, or restore one. Restoring replaces what is here.</p>
		<div class="actions">
			<Button onclick={downloadBackup}>Download backup</Button>
			<Button variant="ghost" onclick={() => restoreInput?.click()}>Restore from backup</Button>
			<input
				bind:this={restoreInput}
				type="file"
				hidden
				aria-label="Restore from backup"
				accept="application/json,.json"
				onchange={restore}
			/>
		</div>
	</Panel>
</div>

<Dialog bind:open={confirmOpen} title="Replace your collection?">
	<p>This deletes every card you have saved here and adds {plan?.matchedCopies ?? 0} from this list. It cannot be undone.</p>
	{#snippet actions()}
		<Button variant="ghost" onclick={() => (confirmOpen = false)}>Keep my collection</Button>
		<Button variant="danger" onclick={commit}>Replace collection</Button>
	{/snippet}
</Dialog>

<style>
	.stack { display: grid; gap: var(--space-5); padding-bottom: var(--space-6); }
	.back { margin: 0; }
	h2 { margin: 0 0 var(--space-3); font-size: var(--text-lg); }
	.head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap; }
	.head h2 { margin: 0; }
	.muted { color: var(--muted); font-size: var(--text-sm); margin: 0; }
	.drop {
		display: grid; justify-items: center; gap: var(--space-2); text-align: center;
		padding: var(--space-5) var(--space-4);
		border: 2px dashed var(--line-strong); border-radius: var(--radius-lg);
		background: var(--surface-2);
	}
	.drop.dragging { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--surface-2)); }
	.drop-title { margin: 0; font-weight: 650; font-size: var(--text-base); }
	.or { margin: var(--space-4) 0; text-align: center; color: var(--muted); font-size: var(--text-sm); }
	.fields { display: grid; gap: var(--space-4); }
	.actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-4); }
	.note { min-height: 1.5em; margin-top: var(--space-3); }
	.retry { margin-top: var(--space-3); }
	.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: var(--space-4); margin: var(--space-4) 0; }
	.line { display: block; }
	.unmatched {
		margin: var(--space-3) 0 0;
		max-height: 16rem; overflow: auto;
		border: 1px solid var(--line-strong); border-radius: var(--radius-md); background: var(--surface-2);
	}
	.unmatched ul { list-style: none; margin: 0; padding: 0; }
	.unmatched li {display: grid; grid-template-columns: 2.5rem 1fr; gap: 0 var(--space-3); padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--line); font-size: var(--text-sm); }
	.unmatched li:last-child { border-bottom: 0; }
	.qty { color: var(--muted); font-variant-numeric: tabular-nums; text-align: right; }
	.nm { font-weight: 600; overflow-wrap: anywhere; }
	.why { grid-column: 2; color: var(--muted); font-size: var(--text-xs); overflow-wrap: anywhere; }
	.unmatched:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	.modes { border: 0; padding: 0; margin: var(--space-5) 0 var(--space-3); display: grid; gap: var(--space-3); }
	.modes legend { font-weight: 650; font-size: var(--text-sm); padding: 0; margin-bottom: var(--space-2); }
	.mode { display: flex; gap: var(--space-3); align-items: flex-start; padding: var(--space-3) var(--space-4); border: 1px solid var(--line-strong); border-radius: var(--radius-md); cursor: pointer; background: var(--surface-2); }
	.mode.on { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, var(--surface-2)); }
	.mode.danger.on { border-color: var(--danger); background: color-mix(in srgb, var(--danger) 10%, var(--surface-2)); }
	.mode input { margin-top: 0.3rem; accent-color: var(--accent); }
	.mode span { display: grid; gap: 0.1rem; }
	.mode small { color: var(--muted); font-size: var(--text-sm); }
	@media (min-width: 768px) {
		.fields { grid-template-columns: 2fr 1fr; align-items: start; }
	}
</style>
