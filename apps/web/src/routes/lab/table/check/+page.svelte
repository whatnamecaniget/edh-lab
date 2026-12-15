<script lang="ts">
import { onMount } from "svelte";
import { replaceState } from "$app/navigation";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import Panel from "$lib/components/Panel.svelte";
import { createRoom, inviteHash, parseInviteHash, parseInviteTurn } from "$lib/table/net/room";
import { createSession, type Session, type TableView } from "$lib/table/net/session";
import type { RoomKey, Transport } from "$lib/table/net/transport";
import { browserAccepts, loadTurn, type TurnServer } from "$lib/table/net/turn";
import RelayPanel from "$lib/table/ui/RelayPanel.svelte";
import TableRoom from "./TableRoom.svelte";

let ready = $state(false);
let invite = $state<RoomKey | null>(null);
let brokenLink = $state(false);
let hosting = $state(false);
let entering = $state(false);
let loadFailed = $state(false);
let view = $state<TableView | null>(null);
let link = $state("");
// Replaced, never mutated, so raw state is enough and the values stay plain objects.
let savedTurn = $state.raw<TurnServer[]>([]);
let linkTurn = $state.raw<TurnServer[]>([]);
/** A guest takes the host's relay from the link first; their own is only a fallback and is never shared. */
const guest = $derived(invite !== null && !hosting);
const invitedTurn = $derived(guest ? linkTurn : []);
const turn = $derived(invitedTurn.length ? invitedTurn : savedTurn);
const sharedTurn = $derived(guest ? linkTurn : savedTurn);
const turnRejected = $derived(turn.length > 0 && !browserAccepts(turn));
const usedTurn = $derived(turnRejected ? [] : turn);
let session: Session | null = null;

/** Remembers, for this tab only, which room it created, so a reload reopens it as host. */
const hostKey = (room: RoomKey) => `pod-table-host:${room.roomId}`;

/** The e2e tests define this global before the page loads; neither a link nor a peer can. */
async function loadTransport(): Promise<Transport> {
  const fake = (window as Window & { __podTableTransport?: () => Transport }).__podTableTransport;
  if (fake) return fake();
  return (await import("$lib/table/net/trystero")).createTrysteroTransport();
}

function readHash(): void {
  const room = parseInviteHash(location.hash);
  // Other fragments (the skip link) are not about the table.
  brokenLink = !room && location.hash.startsWith("#r=");
  if (!room && !brokenLink) return;
  linkTurn = parseInviteTurn(location.hash);
  if (room?.roomId === invite?.roomId && room?.secret === invite?.secret) return;
  void leave();
  invite = room;
  hosting = room !== null && sessionStorage.getItem(hostKey(room)) === "1";
}

async function enter(): Promise<void> {
  if (entering) return;
  entering = true;
  loadFailed = false;
  let room = invite;
  if (!room) {
    room = createRoom();
    invite = room;
    hosting = true;
    brokenLink = false;
    sessionStorage.setItem(hostKey(room), "1");
  }
  const hash = inviteHash(room, sharedTurn);
  replaceState(hash, {});
  link = `${location.origin}${location.pathname}${hash}`;
  try {
    const transport = await loadTransport();
    session = createSession({
      transport,
      role: hosting ? "host" : "guest",
      room,
      turn: usedTurn.length ? usedTurn : undefined,
    });
    session.subscribe((next) => {
      view = next;
    });
    await session.start();
  } catch {
    loadFailed = true;
  } finally {
    entering = false;
  }
}

async function leave(): Promise<void> {
  const current = session;
  session = null;
  view = null;
  loadFailed = false;
  await current?.stop();
}

onMount(() => {
  savedTurn = loadTurn();
  readHash();
  ready = true;
  addEventListener("hashchange", readHash);
  return () => {
    removeEventListener("hashchange", readHash);
    void leave();
  };
});

const action = $derived(!invite ? "Create a table" : hosting ? "Reopen your table" : "Join table");
</script>

<svelte:head><meta name="robots" content="noindex" /></svelte:head>
<PageHead title="Connection test" lede="Can your group connect? Up to 4 players share a counter and a chat. The real table is one page back." />

{#if view}
	<TableRoom
		{view}
		{link}
		relayed={usedTurn.length > 0}
		rejected={turnRejected}
		shared={sharedTurn.length > 0}
		oncount={(by) => session?.count(by)}
		onchat={(text) => session?.chat(text)}
		onretry={() => void session?.retry()}
		onleave={() => void leave()}
	/>
{:else}
	<div class="lobby">
		{#if brokenLink}
			<Banner tone="error" title="This invite link is incomplete">Ask the host to copy it again, or create your own table.</Banner>
		{/if}
		{#if loadFailed}
			<Banner tone="error" title="Could not start the connection">Check your internet connection, reload the page and try again.</Banner>
		{/if}
		<Panel>
			<h2>{!invite ? "Start a table" : hosting ? "Your table" : "You are invited to a table"}</h2>
			<p class="warning">
				<strong>Before you connect:</strong> your browser talks to the other players directly. Everyone at the table can
				see your IP address, and so can the public servers (including Google and Cloudflare) that introduce you.
				Share the invite link only with people you trust.
			</p>
			{#if usedTurn.length || sharedTurn.length}
				<p class="warning">
					<strong>With a relay:</strong> table traffic may pass through the relay provider, which also sees your IP address.
					Anyone with the invite link can use the relay's quota.
				</p>
			{/if}
			<Button variant="primary" disabled={!ready} loading={entering} onclick={() => void enter()}>{action}</Button>
		</Panel>
		{#if ready}
			<RelayPanel saved={savedTurn} invited={invitedTurn} rejected={turnRejected} onchange={(next) => (savedTurn = next)} />
		{/if}
	</div>
{/if}

<style>
	.lobby {
		display: grid;
		gap: var(--space-4);
		max-width: 36rem;
	}
	.lobby :global(.panel:not(.relay)) {
		display: grid;
		gap: var(--space-4);
		justify-items: start;
	}
	h2 {
		margin: 0;
		font-size: var(--text-xl);
	}
	.warning {
		margin: 0;
		padding-left: var(--space-4);
		border-left: 3px solid var(--warn);
	}
</style>
