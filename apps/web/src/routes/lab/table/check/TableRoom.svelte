<script lang="ts">
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Panel from "$lib/components/Panel.svelte";
import { MAX_CHAT_CHARS } from "$lib/table/net/protocol";
import type { Problem, TableView } from "$lib/table/net/session";
import { MAX_PLAYERS } from "$lib/table/net/transport";

type Props = {
  view: TableView;
  link: string;
  /** A TURN relay is in use. */
  relayed: boolean;
  /** This browser refuses the relay that was set. */
  rejected: boolean;
  /** The invite link carries a relay login. */
  shared: boolean;
  oncount: (by: 1 | -1) => void;
  onchat: (text: string) => void;
  onretry: () => void;
  onleave: () => void;
};
let { view, link, relayed, rejected, shared, oncount, onchat, onretry, onleave }: Props = $props();

const FAILURES: Record<Problem | "timeout", string> = {
  timeout:
    "Check the host still has the table open. Some mobile and office networks block direct connections, so try another network too.",
  "peer-connect-failed":
    "The other player was found, but your two networks would not connect directly. Try another network, for example home Wi-Fi.",
  "relay-failed":
    "The public servers that introduce players could not be reached. Check your internet connection.",
  "secret-mismatch": "This link does not match the table. Ask the host for a fresh invite.",
  "room-full": `This table may already have ${MAX_PLAYERS} players.`,
  unavailable:
    "Could not start the connection in this browser. Try an up-to-date browser, then reload the page.",
};

/** Only for failures a relay can fix. */
const relayHint = $derived(
  relayed || (view.problem !== null && view.problem !== "peer-connect-failed")
    ? ""
    : rejected
      ? " This browser refuses the relay, so it was not used."
      : view.role === "host"
        ? " No relay is set. Leave the table, add one and send the new link."
        : " No relay is set. Ask the host to add one and send a new link, or leave and add your own.",
);

let draft = $state("");
let copied = $state(false);
let field = $state<HTMLInputElement>();

const live = $derived(view.status === "connected" || (view.role === "host" && view.status === "waiting"));
const summary = $derived(
  {
    connecting: "Connecting to the table. This can take half a minute.",
    waiting: "Table open. Waiting for players.",
    connected: `Connected: ${view.players} of ${MAX_PLAYERS} players.`,
    "host-left": "The host left. Waiting for them to come back.",
    failed: "Not connected.",
    full: `This table already has ${MAX_PLAYERS} players.`,
    closed: "Table closed.",
  }[view.status],
);

const seatName = (seat: number) => {
  const name = seat === 0 ? "Host" : `Player ${seat + 1}`;
  return seat === view.seat ? `${name} (you)` : name;
};

let log = $state<HTMLDivElement>();
$effect(() => {
  // Keep the newest line in view.
  if (view.chat.length && log) log.scrollTop = log.scrollHeight;
});

function send(event: SubmitEvent): void {
  event.preventDefault();
  if (!live || !draft.trim()) return;
  onchat(draft);
  draft = "";
}

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(link);
    copied = true;
  } catch {
    // Clipboard blocked: leave the link selected for a manual copy.
    field?.select();
  }
}
</script>

<div class="room">
	<div class="top">
		<p class="status" class:on={view.status === "connected"} role="status" data-testid="table-status">{summary}</p>
		<Button size="sm" onclick={onleave}>Leave table</Button>
	</div>

	{#if view.status === "failed"}
		<div class="problem">
			<Banner tone="error" title="Could not connect">{FAILURES[view.problem ?? "timeout"]}{relayHint}</Banner>
			<Button variant="primary" onclick={onretry}>Try again</Button>
		</div>
	{:else if view.slow}
		<div class="problem">
			<Banner tone="warn" title="Nobody has connected yet">Check your friends opened the link and pressed Join. {view.problem ? FAILURES[view.problem] : ""}{relayHint}</Banner>
			<Button onclick={onretry}>Try again</Button>
		</div>
	{/if}

	<!-- A guest the host has not seated yet has nothing to share. -->
	{#if view.seat !== null && view.status !== "full"}
		<Panel as="section" class="invite" aria-label="Invite">
			<label for="invite-link">Invite link</label>
			<div class="row">
				<input id="invite-link" bind:this={field} readonly value={link} onfocus={(e) => e.currentTarget.select()} />
				<Button onclick={() => void copy()}>{copied ? "Copied" : "Copy"}</Button>
			</div>
			<p class="hint">Anyone with this link can join. Everyone at the table can see your IP address.{shared ? " The link also lets them use the relay's quota." : ""}</p>
		</Panel>

		<div class="play">
			<Panel as="section" class="shared" aria-labelledby="counter-h">
				<h2 id="counter-h">Shared counter</h2>
				<p class="count" aria-live="polite" data-testid="counter">{view.counter}</p>
				<div class="row steps">
					<Button disabled={!live} onclick={() => oncount(-1)}>Take one</Button>
					<Button variant="primary" disabled={!live} onclick={() => oncount(1)}>Add one</Button>
				</div>
				<div class="seats" aria-hidden="true">
					{#each { length: MAX_PLAYERS } as _, i (i)}
						<span class:taken={i < view.players}></span>
					{/each}
				</div>
				{#if view.seat !== null}<p class="hint">You are {view.seat === 0 ? "the host" : `player ${view.seat + 1}`}.</p>{/if}
			</Panel>

			<Panel as="section" class="talk" aria-labelledby="chat-h">
				<h2 id="chat-h">Chat</h2>
				<!-- Peer text is only ever interpolated, never rendered as HTML. -->
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<div class="log" bind:this={log} role="log" aria-label="Chat messages" tabindex="0">
					{#each view.chat as line, i (i)}
						<p><strong>{seatName(line.seat)}</strong> <bdi>{line.text}</bdi></p>
					{:else}
						<p class="hint">No messages yet.</p>
					{/each}
				</div>
				<form class="row" onsubmit={send}>
					<input aria-label="Message" placeholder="Say hello" maxlength={MAX_CHAT_CHARS} autocomplete="off" bind:value={draft} />
					<Button type="submit" disabled={!live}>Send</Button>
				</form>
			</Panel>
		</div>
	{/if}
</div>

<style>
	.room,
	.problem {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-4);
	}
	.problem {
		justify-items: start;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}
	.status {
		--c: var(--warn);
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin: 0;
		font-weight: 620;
	}
	.status::before {
		content: "";
		flex: none;
		width: 0.7rem;
		height: 0.7rem;
		border-radius: var(--radius-pill);
		background: var(--c);
	}
	.status.on {
		--c: var(--success);
	}
	.room :global(.invite),
	.room :global(.shared),
	.room :global(.talk) {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3);
		min-width: 0;
		align-content: start;
	}
	label {
		font-weight: 600;
		font-size: var(--text-sm);
	}
	.row {
		display: flex;
		gap: var(--space-2);
	}
	input {
		flex: 1;
		min-width: 0;
		min-height: 2.9rem;
		padding: 0.6rem 0.9rem;
		font: inherit;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
	}
	input::placeholder {
		color: var(--muted);
	}
	h2 {
		margin: 0;
		font-size: var(--text-xl);
	}
	.hint {
		margin: 0;
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.play {
		display: grid;
		gap: var(--space-4);
		grid-template-columns: minmax(0, 1fr);
	}
	.steps,
	.seats {
		justify-content: center;
	}
	.room :global(.shared) {
		justify-items: center;
		text-align: center;
	}
	.count {
		margin: 0;
		font-family: var(--font-display);
		font-size: 4.5rem;
		line-height: 1;
		font-variant-numeric: tabular-nums;
		color: var(--accent-strong);
	}
	.seats {
		display: flex;
		gap: var(--space-2);
		margin-top: var(--space-2);
	}
	.seats span {
		width: 1.1rem;
		height: 1.1rem;
		border-radius: var(--radius-pill);
		border: 2px solid var(--line-strong);
	}
	.seats span.taken {
		border-color: var(--accent);
		background: var(--accent);
	}
	.log {
		display: grid;
		align-content: start;
		gap: var(--space-2);
		height: 14rem;
		overflow-y: auto;
		padding: var(--space-3);
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		overflow-wrap: anywhere;
	}
	.log p {
		margin: 0;
		font-size: var(--text-sm);
	}
	@media (min-width: 768px) {
		.play {
			grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
		}
	}
</style>
