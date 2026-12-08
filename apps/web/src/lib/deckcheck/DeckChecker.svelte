<script lang="ts">
import { DECK_SIZE, type ValidationIssue } from "@edh-lab/core";
import { onMount, tick } from "svelte";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Chip from "$lib/components/Chip.svelte";
import Field from "$lib/components/Field.svelte";
import ManaCost from "$lib/components/ManaCost.svelte";
import Panel from "$lib/components/Panel.svelte";
import Stat from "$lib/components/Stat.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import { checkDeckText, type DeckCheck } from "./check";
import { decodeShare, encodeShare } from "./share";

let text = $state("");
let picks = $state<string[]>(["", ""]);
let result = $state.raw<DeckCheck | null>(null);
let checkedText = $state("");
let copied = $state(false);
let shareFailed = $state(false);

const stale = $derived(result !== null && checkedText !== text);

const pips = (ci: string): string => (ci === "" ? "{C}" : [...ci].map((c) => `{${c}}`).join(""));
const identityName = (ci: string): string => (ci === "" ? "Colourless" : ci);

/** Brings the report into view on small screens, where the form fills the first screenful. */
const showReport = async (): Promise<void> => {
  await tick();
  document.querySelector('[data-testid="report"]')?.scrollIntoView({ block: "start" });
};

const run = async (): Promise<void> => {
  const index = cardData.index;
  if (!index || text.trim() === "") {
    result = null;
    return;
  }
  const chosen = picks.filter((p) => p !== "");
  result = checkDeckText(text, index.byName, chosen);
  checkedText = text;
  void showReport();
  copied = false;
  shareFailed = false;
  try {
    const hash = await encodeShare(chosen.length > 0 ? { t: text, c: chosen } : { t: text });
    history.replaceState(history.state, "", `#${hash}`);
  } catch {
    // The check still works without a shareable link.
  }
};

onMount(() => {
  void (async () => {
    const shared = await decodeShare(location.hash);
    if (!shared) return;
    text = shared.t;
    picks = [shared.c?.[0] ?? "", shared.c?.[1] ?? ""];
    await run();
  })();
});

const copyLink = async (): Promise<void> => {
  shareFailed = false;
  try {
    await run();
    await navigator.clipboard.writeText(location.href);
    copied = true;
  } catch {
    shareFailed = true;
  }
};

const clear = (): void => {
  text = "";
  picks = ["", ""];
  result = null;
  checkedText = "";
  history.replaceState(history.state, "", location.pathname + location.search);
};

const pickOptions = (slot: 0 | 1) => [
  { value: "", label: slot === 0 ? "Choose a commander" : "No partner" },
  ...(result?.candidates ?? [])
    .filter((c) => c.oid !== picks[slot === 0 ? 1 : 0])
    .map((c) => ({ value: c.oid, label: c.name })),
];

const issueNote = (i: ValidationIssue): string | undefined =>
  i.code === "COLOUR_IDENTITY" ? "Colour identity is defined in CR 903.4." : undefined;

const v = $derived(result?.validation);
</script>

<div class="stack">
	<Panel as="section" aria-labelledby="paste-title">
		<h2 id="paste-title">Check a decklist</h2>
		<Field
			label="Paste a decklist"
			kind="textarea"
			rows={10}
			bind:value={text}
			placeholder={"Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n1 Sol Ring\n98 Forest"}
			hint="Moxfield, Archidekt or plain text. Put the commander under a Commander header, or first, alone."
		/>
		<div class="actions">
			<Button variant="primary" onclick={run} disabled={text.trim() === ''}>Check deck</Button>
			<Button onclick={copyLink} disabled={text.trim() === ''}>{copied ? 'Link copied' : 'Copy share link'}</Button>
			<Button variant="ghost" onclick={clear} disabled={text === '' && result === null}>Clear</Button>
		</div>
		{#if shareFailed}
			<div class="gap"><Banner tone="warn">Could not copy the link. Copy it from the address bar instead.</Banner></div>
		{/if}
	</Panel>

	{#if result}
		<div class="stack" data-testid="report" aria-live="polite">
			{#if stale}
				<Banner tone="info">The list changed. Press Check deck to update this report.</Banner>
			{/if}

			{#if result.needsCommander}
				<Panel as="section" aria-labelledby="pick-title" data-testid="commander-picker">
					<h2 id="pick-title">Pick your commander</h2>
					<p class="muted">The list does not say which card is the commander.</p>
					{#if result.candidates.length === 0}
						<Banner tone="warn" title="No legal commander in this list">
							Mark one with a Commander header, or add a legendary creature.
						</Banner>
					{:else}
						<div class="pick">
							<Field label="Commander" kind="select" bind:value={picks[0]} options={pickOptions(0)} />
							<Field label="Partner or background (optional)" kind="select" bind:value={picks[1]} options={pickOptions(1)} />
						</div>
						<div class="actions"><Button variant="primary" onclick={run} disabled={picks[0] === ''}>Check deck</Button></div>
					{/if}
				</Panel>
			{:else if v}
				<div data-testid={v.ok ? 'verdict-pass' : 'verdict-fail'}>
					{#if v.ok}
						<Banner tone="success" title="Legal Commander deck">
							{#if v.warnings.length}No rule errors. {v.warnings.length} {v.warnings.length === 1 ? 'warning' : 'warnings'} below.{:else}Every check passed.{/if}
						</Banner>
					{:else}
						<Banner tone="error" title="Not a legal Commander deck">
							{v.errors.length} {v.errors.length === 1 ? 'problem' : 'problems'} to fix.
						</Banner>
					{/if}
				</div>

				<Panel as="section" aria-labelledby="stats-title" data-testid="stats">
					<h2 id="stats-title">Deck</h2>
					<p class="cmdrs">
						{#each result.commanders as c (c.oid)}
							<span class="cmdr"><strong>{c.name}</strong> <ManaCost cost={c.mc} size="sm" /></span>
						{/each}
					</p>
					<div class="stats">
						<div data-testid="stat-total"><Stat label="Cards" value={String(v.stats.total)} hint="of {DECK_SIZE}" /></div>
						<div data-testid="stat-identity">
							<Stat label="Colour identity" value={identityName(v.stats.colourIdentity)} />
							<ManaCost cost={pips(v.stats.colourIdentity)} size="lg" />
						</div>
						<div data-testid="stat-lands"><Stat label="Lands" value={String(v.stats.lands)} /></div>
						<div data-testid="stat-gc"><Stat label="Game Changers" value={String(v.stats.gameChangers)} /></div>
					</div>
				</Panel>

				{#if v.errors.length}
					<Panel as="section" aria-labelledby="err-title" data-testid="errors">
						<h2 id="err-title">Errors</h2>
						<ul class="issues">
							{#each v.errors as e, i (i)}
								<li>
									<Chip tone="danger">{e.source === 'cr' ? `CR ${e.rule}` : e.rule}</Chip>
									<div>
										<p class="msg">{e.message}</p>
										{#if issueNote(e)}<p class="note">{issueNote(e)}</p>{/if}
									</div>
								</li>
							{/each}
						</ul>
					</Panel>
				{/if}

				{#if v.warnings.length}
					<Panel as="section" aria-labelledby="warn-title" data-testid="warnings">
						<h2 id="warn-title">Warnings</h2>
						<ul class="issues">
							{#each v.warnings as w, i (i)}
								<li>
									<Chip tone="warn">{w.source === 'cr' ? `CR ${w.rule}` : w.rule}</Chip>
									<p class="msg">{w.message}</p>
								</li>
							{/each}
						</ul>
					</Panel>
				{/if}
			{/if}

			{#if result.unmatched.length}
				<Panel as="section" aria-labelledby="un-title" data-testid="unmatched">
					<h2 id="un-title">Not matched</h2>
					<Banner tone="warn" title="{result.unmatched.reduce((n, u) => n + u.qty, 0)} cards were left out of the check">
						Check the spelling. These names are not in the card data.
					</Banner>
					<ul class="plain">
						{#each result.unmatched as u (u.name)}
							<li><span class="qty">{u.qty}</span><span class="nm">{u.name}</span></li>
						{/each}
					</ul>
				</Panel>
			{/if}

			{#if result.ignored > 0 || result.warnings.length}
				<p class="muted" data-testid="notes">
					{#if result.ignored > 0}{result.ignored} {result.ignored === 1 ? 'copy' : 'copies'} in the sideboard or maybeboard {result.ignored === 1 ? 'was' : 'were'} not checked. {/if}
					{#each result.warnings as w, i (i)}{w}. {/each}
				</p>
			{/if}
		</div>
	{/if}
</div>

<style>
	.stack { display: grid; gap: var(--space-5); }
	h2 { margin: 0 0 var(--space-3); font-size: var(--text-lg); }
	.muted { color: var(--muted); font-size: var(--text-sm); margin: 0 0 var(--space-3); }
	.actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-4); }
	.gap { margin-top: var(--space-3); }
	.pick { display: grid; gap: var(--space-4); }
	.cmdrs { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); margin: 0 0 var(--space-4); }
	.cmdr { display: inline-flex; align-items: center; gap: var(--space-2); overflow-wrap: anywhere; }
	.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr)); gap: var(--space-5) var(--space-4); }
	.issues, .plain { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
	.issues li { display: grid; grid-template-columns: auto 1fr; gap: var(--space-3); align-items: start; padding-bottom: var(--space-3); border-bottom: 1px solid var(--line); }
	.issues li:last-child { border-bottom: 0; padding-bottom: 0; }
	.msg { margin: 0; overflow-wrap: anywhere; }
	.note { margin: 0.2rem 0 0; color: var(--muted); font-size: var(--text-sm); }
	.plain { margin-top: var(--space-3); }
	.plain li { display: grid; grid-template-columns: 2.5rem 1fr; gap: var(--space-3); font-size: var(--text-sm); }
	.qty { color: var(--muted); text-align: right; font-variant-numeric: tabular-nums; }
	.nm { font-weight: 600; overflow-wrap: anywhere; }
	@media (min-width: 768px) {
		.pick { grid-template-columns: 1fr 1fr; align-items: start; }
	}
</style>
