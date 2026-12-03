<script lang="ts">
import type { ImportFormat } from "@edh-lab/core";
import { onMount } from "svelte";
import { base } from "$app/paths";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import { planImport, type ImportPlan } from "$lib/collection/plan";
import { BackupError, CollectionStore, type CollectionTotals } from "$lib/collection/store";
import { cardData } from "$lib/data/cardData.svelte";

const store = new CollectionStore();

const formats: { value: ImportFormat | "auto"; label: string }[] = [
  { value: "auto", label: "Detect automatically" },
  { value: "manabox", label: "ManaBox CSV" },
  { value: "moxfield", label: "Moxfield CSV" },
  { value: "archidekt", label: "Archidekt CSV" },
  { value: "dragonshield", label: "Dragon Shield CSV" },
  { value: "delver", label: "Delver Lens CSV" },
  { value: "text", label: "Plain text list" },
];

let text = $state("");
let format = $state<ImportFormat | "auto">("auto");
let mode = $state<"merge" | "replace">("merge");
let plan = $state.raw<ImportPlan | null>(null);
let busy = $state(false);
let message = $state<{ kind: "ok" | "error"; text: string } | null>(null);
let totals = $state<CollectionTotals | null>(null);
let dragging = $state(false);

const refreshTotals = async () => {
  totals = await store.totals();
};

onMount(() => {
  void refreshTotals();
  return () => store.close();
});

const preview = () => {
  message = null;
  const index = cardData.index;
  if (!index || text.trim() === "") {
    plan = null;
    return;
  }
  plan = planImport(text, index, format === "auto" ? undefined : format);
};

const readFile = async (file: File | undefined) => {
  if (!file) return;
  text = await file.text();
  preview();
};

const onDrop = (e: DragEvent) => {
  e.preventDefault();
  dragging = false;
  void readFile(e.dataTransfer?.files[0]);
};

const commit = async () => {
  if (!plan || plan.inputs.length === 0) return;
  busy = true;
  try {
    const lines = mode === "replace" ? await store.replace(plan.inputs) : await store.merge(plan.inputs);
    const copies = plan.matchedCopies;
    message = {
      kind: "ok",
      text: `${mode === "replace" ? "Replaced your collection with" : "Added"} ${copies} cards (${lines} lines).`,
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
    message = { kind: "ok", text: `Restored ${lines} lines from backup.` };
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

<p><a href="{base}/collection/">Back to collection</a></p>

{#if message}
	<p class="panel" role={message.kind === 'error' ? 'alert' : 'status'} data-testid="import-message">{message.text}</p>
{/if}

<section class="panel" aria-labelledby="have-title">
	<h2 id="have-title">In your collection</h2>
	<p data-testid="totals">
		{#if totals}{totals.cards} cards, {totals.unique} unique{:else}Counting…{/if}
	</p>
</section>

<DataGate>
	<section class="panel" aria-labelledby="paste-title">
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
			<label for="list">Paste a list or CSV</label>
			<textarea id="list" rows="8" bind:value={text} placeholder={"1 Sol Ring\n4 Llanowar Elves"} oninput={() => (plan = null)}></textarea>
			<div class="row">
				<label for="file">Or choose a file</label>
				<input id="file" type="file" accept=".csv,.txt,text/csv,text/plain" onchange={(e) => readFile(e.currentTarget.files?.[0])} />
			</div>
			<div class="row">
				<label for="fmt">Format</label>
				<select id="fmt" bind:value={format} onchange={() => plan && preview()}>
					{#each formats as f (f.value)}<option value={f.value}>{f.label}</option>{/each}
				</select>
				<button type="button" onclick={preview} disabled={text.trim() === ''}>Preview</button>
			</div>
		</div>
	</section>

	{#if plan}
		<section class="panel" aria-labelledby="preview-title" data-testid="preview">
			<h2 id="preview-title">Preview</h2>
			<p>
				Format: <strong>{plan.format}</strong>.
				<span data-testid="matched-count">{plan.match.matched.length} cards matched ({plan.matchedCopies} copies)</span>,
				<span data-testid="unmatched-count">{plan.match.unmatched.length} not matched</span>.
			</p>
			{#if plan.warnings.length}
				<h3>Warnings</h3>
				<ul data-testid="warnings">
					{#each plan.warnings as w, i (i)}<li>{w}</li>{/each}
				</ul>
			{/if}
			{#if plan.match.unmatched.length}
				<h3>Not matched ({plan.unmatchedCopies} copies). These will not be added.</h3>
				<ul class="unmatched" data-testid="unmatched-list" aria-label="Unmatched rows">
					{#each plan.match.unmatched as u, i (i)}
						<li>{u.row.qty} {u.row.name}: {u.reason}</li>
					{/each}
				</ul>
			{/if}
			<fieldset>
				<legend>How to add</legend>
				<label><input type="radio" name="mode" value="merge" bind:group={mode} /> Merge: add to what I have</label>
				<label><input type="radio" name="mode" value="replace" bind:group={mode} /> Replace: start over with this list</label>
			</fieldset>
			<button type="button" onclick={commit} disabled={busy || plan.inputs.length === 0}>
				{mode === 'replace' ? 'Replace collection' : 'Add to collection'}
			</button>
		</section>
	{/if}
</DataGate>

<section class="panel" aria-labelledby="backup-title">
	<h2 id="backup-title">Backup</h2>
	<p>Download your collection as a file, or restore one. Restoring replaces what is here.</p>
	<div class="row">
		<button type="button" onclick={downloadBackup}>Download backup</button>
		<label for="restore">Restore from backup</label>
		<input id="restore" type="file" accept="application/json,.json" onchange={restore} />
	</div>
</section>

<style>
	.panel { margin-block: 1rem; }
	.row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; margin-top: 0.75rem; }
	textarea { width: 100%; font-family: ui-monospace, monospace; }
	.drop.dragging { outline: 2px dashed currentColor; outline-offset: 4px; }
	.unmatched { max-height: 14rem; overflow: auto; padding-left: 1.25rem; }
	fieldset { margin-block: 1rem; border: 0; padding: 0; }
	fieldset label { display: block; }
</style>
