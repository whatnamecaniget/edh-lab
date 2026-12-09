<script lang="ts">
import Button from "$lib/components/Button.svelte";
import Panel from "$lib/components/Panel.svelte";
import { parseTurnPaste, removeTurn, saveTurn, type TurnServer, turnHosts } from "$lib/table/net/turn";
import { checkTurn, type TurnCheck } from "$lib/table/net/turn-check";

type Props = {
  /** The relay saved in this browser. */
  saved: TurnServer[];
  /** The relay an invite link brought; it is used, never saved. */
  invited: TurnServer[];
  /** This browser refuses the relay that would be used. */
  rejected: boolean;
  onchange: (saved: TurnServer[]) => void;
};
let { saved, invited, rejected, onchange }: Props = $props();

const RESULTS: Record<TurnCheck, string> = {
  works: "The relay works: it gave this browser a relay address.",
  refused: "The relay refused the login. Copy the array from the dashboard again.",
  "turned-away": "The relay turned this login away. Check the quota in the relay's dashboard.",
  "no-relay": "The relay gave no relay address. Check the login, or this network may block the relay.",
  timeout: "No answer from the relay in 10 seconds. This network may block it.",
  unavailable: "This browser could not run the check.",
};

let draft = $state("");
let error = $state("");
let unsaved = $state(false);
let open = $state(false);
let checking = $state(false);
let result = $state<TurnCheck | null>(null);

const inUse = $derived(invited.length ? invited : saved);

// A result belongs to the relay it checked.
$effect(() => {
  void inUse;
  result = null;
});

function save(event: SubmitEvent): void {
  event.preventDefault();
  const parsed = parseTurnPaste(draft);
  error = parsed.ok ? "" : parsed.message;
  if (!parsed.ok) return;
  unsaved = !saveTurn(parsed.servers);
  // The login does not stay on screen.
  draft = "";
  open = false;
  onchange(parsed.servers);
}

function remove(): void {
  removeTurn();
  unsaved = false;
  onchange([]);
}

async function check(): Promise<void> {
  const asked = inUse;
  checking = true;
  result = null;
  const answer = await checkTurn($state.snapshot(asked));
  checking = false;
  if (asked === inUse) result = answer;
}
</script>

<Panel as="section" class="relay" aria-labelledby="relay-h">
	<h2 id="relay-h">Relay</h2>
	<p class="state" class:on={inUse.length > 0 && !rejected} data-testid="relay-state">
		{#if rejected}
			This browser refuses the relay at {turnHosts(inUse)}, so it is not used. {invited.length ? "Ask the host to check it." : "Copy the array from the dashboard again."}
		{:else if invited.length}
			This invite brings the host's relay: {turnHosts(invited)}. {saved.length ? "Your own saved relay is kept, and not used here." : "You have nothing to set up."}
		{:else if saved.length}
			Relay set: {turnHosts(saved)}. {unsaved ? "This browser would not save it, so it lasts until you close the page." : "Saved in this browser only."}
		{:else}
			No relay set. Players on mobile data or strict networks may not connect.
		{/if}
	</p>

	{#if inUse.length || saved.length}
		<div class="actions">
			{#if inUse.length && !rejected}<Button size="sm" loading={checking} onclick={() => void check()}>Check relay</Button>{/if}
			{#if saved.length}<Button size="sm" variant="danger" onclick={remove}>Remove relay</Button>{/if}
		</div>
	{/if}
	<p class="result" role="status" data-testid="relay-check">{result ? RESULTS[result] : checking ? "Checking the relay." : ""}</p>

	{#if !invited.length}
		<details bind:open>
			<summary>{saved.length ? "Replace the relay" : "Add your relay"}</summary>
			<form onsubmit={save}>
				<ol>
					<li>In your Metered dashboard (the free plan will do), open "TURN Server &amp; SFU", then "Credentials".</li>
					<li>Press "Create Credential". Copy the array with the "ICE" button, or with "Get credential" and then "Show ICE Servers Array".</li>
					<li>Paste it here. Only the host needs to do this; the invite link carries it to the others.</li>
				</ol>
				<label for="relay-paste">Relay ICE servers</label>
				<textarea
					id="relay-paste"
					rows="6"
					bind:value={draft}
					autocomplete="off"
					autocapitalize="off"
					spellcheck="false"
					aria-invalid={error ? true : undefined}
					aria-describedby={error ? "relay-error" : undefined}
				></textarea>
				{#if error}<p class="error" id="relay-error" role="alert">{error}</p>{/if}
				<Button type="submit" variant="primary">Save relay</Button>
			</form>
		</details>
	{/if}
</Panel>

<style>
	:global(.panel.relay) {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3);
	}
	h2 {
		margin: 0;
		font-size: var(--text-xl);
	}
	p {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.state {
		--c: var(--warn);
		padding-left: var(--space-4);
		border-left: 3px solid var(--c);
	}
	.state.on {
		--c: var(--success);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.result {
		font-weight: 620;
		font-size: var(--text-sm);
	}
	.result:empty {
		/* Stays in the tree so screen readers hear the result, without taking a grid row. */
		position: absolute;
	}
	summary {
		min-height: 2.5rem;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-weight: 620;
		cursor: pointer;
		color: var(--accent-strong);
	}
	summary::before {
		content: "+";
	}
	details[open] summary::before {
		content: "−";
	}
	form {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		justify-items: start;
		gap: var(--space-3);
		padding-top: var(--space-2);
	}
	ol {
		margin: 0;
		padding-left: 1.2rem;
		list-style: decimal;
		font-size: var(--text-sm);
		color: var(--muted);
	}
	label {
		font-weight: 600;
		font-size: var(--text-sm);
	}
	textarea {
		justify-self: stretch;
		min-width: 0;
		resize: vertical;
		padding: 0.6rem 0.9rem;
		font-family: ui-monospace, monospace;
		font-size: var(--text-xs);
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
	}
	.error {
		font-size: var(--text-sm);
		color: var(--danger);
	}
</style>
