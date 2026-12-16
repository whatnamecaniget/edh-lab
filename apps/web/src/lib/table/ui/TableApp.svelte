<script lang="ts">
import { onMount } from "svelte";
import { replaceState } from "$app/navigation";
import { base } from "$app/paths";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Panel from "$lib/components/Panel.svelte";
import Skeleton from "$lib/components/Skeleton.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import { DeckStore, type SavedDeck } from "$lib/deckbuild/store";
import { engineDeckChecker, engineGame } from "../engine";
import { createRoom, inviteHash, parseInviteHash, parseInviteHostKey, parseInviteTurn } from "../net/room";
import type { RoomKey } from "../net/transport";
import { browserAccepts, loadTurn, type TurnServer } from "../net/turn";
import { createGuestSession, seatTokenKey } from "../session/guest";
import { createHostSession, type Scheduler, type SessionTransport } from "../session/host";
import type { DenyReason } from "../session/protocol";
import { DexieHostStore } from "../session/store";
import { BoardCtx } from "./board.svelte";
import { type ClientState, guestClient, hostClient, type TableClient } from "./client";
import GameBoard from "./GameBoard.svelte";
import Lobby from "./Lobby.svelte";
import type { GameView } from "./model";
import RelayPanel from "./RelayPanel.svelte";

const NAME_KEY = "edh-lab-table-name";
/** This tab created the room: a reload reopens it as host and restores the game from IndexedDB. */
const hostMark = (room: RoomKey) => `edh-lab-table-host:${room.roomId}`;

let ready = $state(false);
let invite = $state<RoomKey | null>(null);
let hostKey = $state<string | null>(null);
let brokenLink = $state(false);
let hosting = $state(false);
let entering = $state(false);
let loadFailed = $state(false);
let name = $state("");
let link = $state("");
let savedTurn = $state.raw<TurnServer[]>([]);
let linkTurn = $state.raw<TurnServer[]>([]);
let saved = $state.raw<SavedDeck[]>([]);
let client = $state.raw<TableClient | null>(null);
let cs = $state.raw<ClientState | null>(null);
let ctx = $state.raw<BoardCtx | null>(null);
let off: (() => void) | null = null;

const guest = $derived(invite !== null && !hosting);
const invitedTurn = $derived(guest ? linkTurn : []);
const turn = $derived(invitedTurn.length ? invitedTurn : savedTurn);
const sharedTurn = $derived(guest ? linkTurn : savedTurn);
const turnRejected = $derived(turn.length > 0 && !browserAccepts(turn));
const usedTurn = $derived(turnRejected ? [] : turn);
const cards = $derived(new Map(cardData.cards.map((c) => [c.oid, c])));

type TestWindow = Window & {
  __podTableTransport?: () => SessionTransport;
  __podTableBotSpeed?: number;
  /** Every view passes through this before it is drawn (a prepared board for the layout and motion tests). */
  __podTableView?: (view: GameView) => GameView;
  /** Draws the latest view again, through `__podTableView`. */
  __podTableRedraw?: () => void;
};

/** The e2e tests define these globals before the page loads; neither a link nor a peer can. */
async function loadTransport(): Promise<SessionTransport> {
  const fake = (window as TestWindow).__podTableTransport;
  if (fake) return fake();
  return (await import("../net/trystero")).createTrysteroTransport();
}
function scheduler(): Scheduler | undefined {
  const speed = (window as TestWindow).__podTableBotSpeed;
  if (typeof speed !== "number") return undefined;
  return (fn, ms) => {
    const id = setTimeout(fn, ms * speed);
    return () => clearTimeout(id);
  };
}

function readHash(): void {
  const room = parseInviteHash(location.hash);
  brokenLink = !room && location.hash.startsWith("#r=");
  if (!room) return;
  linkTurn = parseInviteTurn(location.hash);
  hosting = sessionStorage.getItem(hostMark(room)) === "1";
  hostKey = parseInviteHostKey(location.hash);
  if (!hosting && !hostKey) brokenLink = true;
  invite = room;
}

async function enter(): Promise<void> {
  if (entering || client) return;
  const index = cardData.index;
  if (!index) return;
  entering = true;
  loadFailed = false;
  const who = name.trim() || (hosting || !invite ? "Host" : "Player");
  try {
    localStorage.setItem(NAME_KEY, name.trim());
  } catch {
    // Private mode: the name is asked again next time.
  }
  let room = invite;
  if (!room) {
    room = createRoom();
    invite = room;
    hosting = true;
    sessionStorage.setItem(hostMark(room), "1");
  }
  try {
    const transport = await loadTransport();
    let next: TableClient;
    if (hosting) {
      const schedule = scheduler();
      const session = createHostSession({
        transport,
        room,
        game: engineGame,
        checkDeck: engineDeckChecker(index),
        store: new DexieHostStore(),
        name: who,
        turn: usedTurn.length ? usedTurn : undefined,
        ...(schedule ? { schedule } : {}),
      });
      next = hostClient(session);
      attach(next);
      await session.start();
      const key = session.state().hostKey ?? undefined;
      const hash = inviteHash(room, sharedTurn, key);
      replaceState(hash, {});
      link = `${location.origin}${location.pathname}${hash}`;
    } else {
      const session = createGuestSession({
        transport,
        room,
        hostKey: hostKey ?? "",
        name: who,
        storage: localStorage,
        turn: usedTurn.length ? usedTurn : undefined,
      });
      next = guestClient(session);
      attach(next);
      link = location.href;
      await session.start();
    }
  } catch {
    loadFailed = true;
    await leave(false);
  } finally {
    entering = false;
  }
}

function attach(next: TableClient): void {
  client = next;
  const board = new BoardCtx(next, cards);
  ctx = board;
  // Only a test can define this global (before the page loads); neither a link nor a peer can.
  const through = (window as TestWindow).__podTableView;
  let latest: ClientState | null = null;
  const draw = (s: ClientState) => {
    cs = s;
    board.setView(through && s.view ? through(s.view) : s.view);
  };
  off = next.subscribe((s) => {
    latest = s;
    draw(s);
  });
  if (through)
    (window as TestWindow).__podTableRedraw = () => {
      if (latest) draw(latest);
    };
}

async function leave(forget = true): Promise<void> {
  const current = client;
  off?.();
  off = null;
  ctx?.dispose();
  client = null;
  cs = null;
  ctx = null;
  if (forget && invite && hosting) sessionStorage.removeItem(hostMark(invite));
  await current?.stop();
}

/** Leaves the screen; the link stays, so the host can reopen the table and a guest can join again. */
async function leaveTable(): Promise<void> {
  await leave(false);
}

/** After a refusal: a token the host no longer knows is dropped, so the next join asks for a new seat. */
async function forgetAndLeave(): Promise<void> {
  if (cs?.denied === "bad-token" && invite) localStorage.removeItem(seatTokenKey(invite.roomId));
  await leave(false);
}

/** Forgets this table on this tab and starts over. */
function newTable(): void {
  if (invite) sessionStorage.removeItem(hostMark(invite));
  invite = null;
  hosting = false;
  hostKey = null;
  brokenLink = false;
  link = "";
  replaceState(location.pathname, {});
}

async function retry(): Promise<void> {
  await leave(false);
  await enter();
}

onMount(() => {
  document.documentElement.classList.add("table-page");
  savedTurn = loadTurn();
  try {
    name = localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    name = "";
  }
  readHash();
  ready = true;
  void (async () => {
    try {
      saved = await new DeckStore().all();
    } catch {
      saved = [];
    }
  })();
  // A reload: the host reopens its table, a seated guest takes its seat back with the stored token.
  const back = invite && (hosting || (hostKey && localStorage.getItem(seatTokenKey(invite.roomId))));
  if (back) void enter();
  return () => {
    document.documentElement.classList.remove("table-page");
    void leave(false);
  };
});

const DENIED: Record<DenyReason, string> = {
  "bad-token": "The host no longer knows this browser's seat. Join again as a new player.",
  started: "The game started without you. Ask the host for the next one.",
  full: "This table already has four players.",
  replaced: "You opened this table in another tab or browser; that one has your seat now.",
  kicked: "The host removed you from the table.",
  left: "You left the table.",
  blocked: "The host blocked this browser.",
};
const action = $derived(!invite ? "Create a table" : hosting ? "Reopen your table" : "Join the table");
const status = $derived(cs?.status ?? null);
</script>

{#if client && cs && ctx}
	{#if status === "connecting"}
		<div class="state" role="status" data-testid="table-state">
			<p>{hosting ? "Opening your table." : "Connecting to the table. This can take half a minute."}</p>
			<Skeleton />
		</div>
	{:else if status === "failed"}
		<Banner tone="error" title="Could not connect">Check your internet connection. Some mobile and office networks block direct connections: try another network, or add a relay.</Banner>
		<div class="row"><Button variant="primary" onclick={() => void retry()}>Try again</Button><Button onclick={() => void leaveTable()}>Leave</Button></div>
	{:else if status === "denied"}
		<Banner tone="error" title="You can't take a seat">{DENIED[cs.denied ?? "left"]}</Banner>
		<div class="row"><Button onclick={() => void forgetAndLeave()}>Back</Button></div>
	{:else if status === "closed"}
		<Banner tone="info" title="Table closed">The table was closed.</Banner>
		<div class="row"><Button onclick={() => void leaveTable()}>Back</Button></div>
	{:else if status === "lobby" || (status === "host-lost" && !cs.view)}
		{#if status === "host-lost"}<Banner tone="warn" title="The host is gone">Waiting for the host to come back. Nobody else can take over the table.</Banner>{/if}
		{#if cs.restored}<Banner tone="success" title="Table restored">Your table came back from this browser's save.</Banner>{/if}
		<Lobby {cs} {client} {link} {saved} {cards} index={cardData.index} onleave={() => void leaveTable()} />
	{:else if cs.view}
		{#if cs.saveFailed}<Banner tone="warn" title="Not saved">This browser would not save the game, so a reload would lose it.</Banner>{/if}
		<GameBoard {ctx} {cs} onleave={() => void leaveTable()} />
	{:else}
		<div class="state" role="status" data-testid="table-state"><p>Loading the game.</p><Skeleton /></div>
	{/if}
{:else}
	<div class="start">
		{#if brokenLink}<Banner tone="error" title="This invite link is incomplete">Ask the host to copy it again, or create your own table.</Banner>{/if}
		{#if loadFailed}<Banner tone="error" title="Could not start the connection">Check your internet connection, reload the page and try again.</Banner>{/if}
		<Panel as="section" aria-labelledby="start-h">
			<h2 id="start-h">{!invite ? "Start a table" : hosting ? "Your table" : "You are invited to a table"}</h2>
			<p>Up to four players, people or bots. The rules engine runs on the host's device: turns, priority, the stack, mana, combat and commander rules. Cards it can't read are resolved by hand.</p>
			<label for="table-name">Your name</label>
			<input id="table-name" bind:value={name} maxlength="32" autocomplete="nickname" placeholder="Name the others see" />
			<p class="warning">
				<strong>Before you connect:</strong> your browser talks to the other players directly. Everyone at the table can see
				your IP address, and so can the public servers that introduce you. Share the invite link only with people you trust.
			</p>
			<div class="row">
				<Button variant="primary" disabled={!ready || !cardData.index || (brokenLink && !!invite)} loading={entering} onclick={() => void enter()}>{action}</Button>
				{#if invite}<Button variant="secondary" onclick={newTable}>Start a new table instead</Button>{/if}
			</div>
		</Panel>
		{#if ready}
			<RelayPanel saved={savedTurn} invited={invitedTurn} rejected={turnRejected} onchange={(next) => (savedTurn = next)} />
			<p class="hint">Not sure your group can connect? <a href="{base}/lab/table/check/">Run the connection test</a> first.</p>
		{/if}
	</div>
{/if}

<style>
	/*
	 * The felt covers the whole document, not just the first screen (also in full-page pictures): the glow moves
	 * from the viewport-high body to the page canvas.
	 */
	:global(html.table-page) {
		background:
			radial-gradient(70rem 36rem at 78% -8%, color-mix(in srgb, var(--bg-glow) 85%, transparent), transparent 70%),
			radial-gradient(48rem 30rem at 4% 108%, color-mix(in srgb, var(--bg-glow) 55%, transparent), transparent 70%),
			var(--bg);
	}
	:global(html.table-page body) {
		position: relative;
		background: none;
	}
	:global(html.table-page body::before) {
		position: absolute;
	}
	.start {
		display: grid;
		gap: var(--space-4);
		max-width: 38rem;
		align-items: start;
	}
	/* Tablet and up: the table and the relay side by side, centred. */
	@media (min-width: 768px) {
		.start {
			max-width: none;
			grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
			align-items: stretch;
		}
		.start > :global(.banner),
		.start > .hint {
			grid-column: 1 / -1;
		}
	}
	.start :global(.panel:not(.relay)) {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3);
		justify-items: start;
	}
	h2 {
		margin: 0;
		font-size: var(--text-xl);
	}
	p {
		margin: 0;
	}
	label {
		font-weight: 600;
		font-size: var(--text-sm);
	}
	input {
		justify-self: stretch;
		min-height: 2.9rem;
		padding: 0.6rem 0.9rem;
		font: inherit;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
	}
	.warning {
		padding-left: var(--space-4);
		border-left: 3px solid var(--warn);
		font-size: var(--text-sm);
	}
	.hint {
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.hint a {
		color: var(--accent-strong);
	}
	.state {
		display: grid;
		gap: var(--space-3);
		max-width: 30rem;
	}
	.row {
		display: flex;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}
</style>
