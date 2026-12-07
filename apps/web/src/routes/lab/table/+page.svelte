<script lang="ts">
import { onMount } from "svelte";
import { replaceState } from "$app/navigation";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import Panel from "$lib/components/Panel.svelte";
import { createRoom, inviteHash, parseInviteHash } from "$lib/table/net/room";
import { createSession, type Session, type TableView } from "$lib/table/net/session";
import type { RoomKey, Transport } from "$lib/table/net/transport";
import TableRoom from "./TableRoom.svelte";

let ready = $state(false);
let invite = $state<RoomKey | null>(null);
let brokenLink = $state(false);
let hosting = $state(false);
let entering = $state(false);
let loadFailed = $state(false);
let view = $state<TableView | null>(null);
let link = $state("");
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
  replaceState(inviteHash(room), {});
  link = `${location.origin}${location.pathname}${inviteHash(room)}`;
  try {
    const transport = await loadTransport();
    session = createSession({ transport, role: hosting ? "host" : "guest", room });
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
<PageHead title="Pod table" lede="An early test: can your group connect? Up to 4 players share a counter and a chat." />

{#if view}
	<TableRoom
		{view}
		{link}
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
				see your IP address, and so can the public relays and address-lookup servers (Google, Cloudflare) that introduce you.
				Share the invite link only with people you trust.
			</p>
			<Button variant="primary" disabled={!ready} loading={entering} onclick={() => void enter()}>{action}</Button>
		</Panel>
	</div>
{/if}

<style>
	.lobby {
		display: grid;
		gap: var(--space-4);
		max-width: 36rem;
	}
	.lobby :global(.panel) {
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
