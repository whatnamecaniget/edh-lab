<script lang="ts">
import Button from "$lib/components/Button.svelte";
import type { ChatLine } from "../session/protocol";
import { MAX_CHAT_CHARS } from "../session/protocol";
import type { BoardCtx } from "./board.svelte";
import { logPages } from "./model";
import { seatTone } from "./seats";

let { ctx, chat, names }: { ctx: BoardCtx; chat: ChatLine[]; names: string[] } = $props();

let tab = $state<"log" | "chat">("log");
let page = $state(0);
let draft = $state("");
const PAGE = 8;
const log = $derived(ctx.view?.log ?? []);
const pages = $derived(logPages(log, PAGE));
const lines = $derived(pages[Math.min(page, pages.length - 1)] ?? []);
let seenChat = $state(0);
const unread = $derived(tab === "chat" ? 0 : Math.max(0, chat.length - seenChat));
$effect(() => {
  if (tab === "chat") seenChat = chat.length;
});
/**
 * Where the log has less room than its lines (the side column), it scrolls inside. It follows the newest line
 * only while the reader is at the bottom: someone who scrolled up to read is left where they are.
 */
let list = $state<HTMLOListElement>();
let above = $state(false);
let follow = true;
$effect.pre(() => {
  void lines;
  if (list) follow = list.scrollHeight - list.scrollTop - list.clientHeight < 8;
});
$effect(() => {
  void lines;
  if (!list) return;
  if (follow) list.scrollTop = list.scrollHeight;
  above = list.scrollTop > 2;
});

async function send(e: SubmitEvent): Promise<void> {
  e.preventDefault();
  const text = draft.trim();
  if (!text) return;
  const r = await ctx.client.chat(text);
  if (r.ok) draft = "";
}
</script>

<section class="lc" aria-label="Game log and chat">
	<div class="tabs" role="tablist" aria-label="Log or chat">
		<button type="button" role="tab" id="tab-log" aria-selected={tab === "log"} aria-controls="pane-log" onclick={() => (tab = "log")}>Log</button>
		<button type="button" role="tab" id="tab-chat" aria-selected={tab === "chat"} aria-controls="pane-chat" onclick={() => (tab = "chat")}>Chat{unread ? ` (${unread})` : ""}</button>
	</div>
	{#if tab === "log"}
		<div id="pane-log" role="tabpanel" aria-labelledby="tab-log" class="pane">
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<ol class="lines" class:above bind:this={list} onscroll={() => (above = (list?.scrollTop ?? 0) > 2)} data-testid="game-log" tabindex="0" aria-label="Game log">
				{#each lines as e (e.seq)}
					<li class:ov={e.override} class:seat={e.seat !== undefined} style:--tone={e.seat !== undefined ? `var(--seat-${seatTone(e.seat)})` : undefined}>
						<span class="t">T{e.turn}</span>
						<span class="what">{e.text}{#if e.cr}<span class="cr">(CR {e.cr})</span>{/if}{#if e.override}<span class="cr">override</span>{/if}</span>
					</li>
				{:else}
					<li class="none">Nothing has happened yet.</li>
				{/each}
			</ol>
			{#if pages.length > 1}
				<div class="pager">
					<Button variant="ghost" disabled={page >= pages.length - 1} onclick={() => (page += 1)}>Older</Button>
					<span>Page {pages.length - page} of {pages.length}</span>
					<Button variant="ghost" disabled={page === 0} onclick={() => (page -= 1)}>Newer</Button>
				</div>
			{/if}
		</div>
	{:else}
		<div id="pane-chat" role="tabpanel" aria-labelledby="tab-chat" class="pane">
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<ol class="lines" data-testid="chat-lines" tabindex="0" aria-label="Chat messages">
				{#each chat.slice(-30) as c (c.n)}
					<li class="seat" style:--tone="var(--seat-{seatTone(c.seat)})"><span class="say"><strong><bdi>{names[c.seat] ?? `Seat ${c.seat + 1}`}</bdi></strong> <bdi>{c.text}</bdi></span></li>
				{:else}
					<li class="none">No messages yet.</li>
				{/each}
			</ol>
			<form onsubmit={send}>
				<input aria-label="Message" placeholder="Say something" maxlength={MAX_CHAT_CHARS} autocomplete="off" bind:value={draft} />
				<Button type="submit">Send</Button>
			</form>
		</div>
	{/if}
</section>

<style>
	.lc {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		min-height: 0;
		max-height: 100%;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--radius-lg);
		background: var(--surface);
		border: 1px solid var(--line);
		min-width: 0;
	}
	.tabs {
		display: flex;
		gap: 0.3rem;
	}
	.tabs button {
		min-height: 2.75rem;
		padding: 0.2rem 0.9rem;
		font: inherit;
		font-size: var(--text-sm);
		color: var(--muted);
		background: transparent;
		border: 1px solid transparent;
		border-radius: var(--radius-pill);
		cursor: pointer;
	}
	.tabs button[aria-selected="true"] {
		color: var(--text);
		font-weight: 650;
		background: var(--surface-2);
		border-color: var(--line-strong);
	}
	.tabs button:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.pane {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		/* Never less than about three lines of the list, however little room the column has left. */
		grid-template-rows: minmax(4.2rem, 1fr);
		grid-auto-rows: auto;
		min-height: 0;
		gap: var(--space-2);
	}
	.lines {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.3rem;
		font-size: var(--text-sm);
		overflow-wrap: anywhere;
		align-content: start;
		min-height: 0;
		overflow-y: auto;
		scrollbar-width: thin;
	}
	/* Older lines are above: they fade out at the top edge instead of being cut through. */
	.lines.above {
		-webkit-mask-image: linear-gradient(to bottom, transparent, #000 1.5rem);
		mask-image: linear-gradient(to bottom, transparent, #000 1.5rem);
	}
	.lines:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.lines li {
		display: flex;
		gap: var(--space-2);
	}
	/* Every row reserves the bar, so the turn numbers line up: it carries the seat colour of who did it. */
	.lines li {
		border-left: 3px solid transparent;
		padding-left: 0.4rem;
	}
	.lines li.seat {
		border-left-color: var(--tone);
	}
	/* An override or a move by hand: marked in words ("override") and with a tint. */
	.lines li.ov {
		background: color-mix(in srgb, var(--warn) 12%, transparent);
		border-radius: 0 0.3rem 0.3rem 0;
	}
	.cr {
		margin-left: 0.4rem;
		white-space: nowrap;
	}
	.t {
		flex: none;
		width: 2.2rem;
		font-size: var(--text-xs);
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.cr,
	.none {
		color: var(--muted);
		font-size: var(--text-xs);
	}
	.pager {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: var(--text-xs);
		color: var(--muted);
	}
	form {
		display: flex;
		gap: var(--space-2);
		min-width: 0;
	}
	input {
		flex: 1;
		min-width: 0;
		min-height: 2.4rem;
		padding: 0.3rem 0.7rem;
		font: inherit;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
	}
</style>
