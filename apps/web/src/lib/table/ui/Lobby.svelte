<script lang="ts">
import type { CardIndex, CompactCard } from "@edh-lab/core";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Chip from "$lib/components/Chip.svelte";
import Panel from "$lib/components/Panel.svelte";
import type { SavedDeck } from "$lib/deckbuild/store";
import { BOT_LEVELS } from "../engine/engine-game";
import type { DeckOffer } from "../session/game";
import { MAX_SEATS } from "../session/protocol";
import type { ClientState, TableClient } from "./client";
import DeckPicker from "./DeckPicker.svelte";
import { BOT_LEVEL_TEXT, errorText, RULE_MODES } from "./model";

type Props = {
  cs: ClientState;
  client: TableClient;
  link: string;
  saved: SavedDeck[];
  cards: ReadonlyMap<string, CompactCard>;
  index: CardIndex | null;
  onleave: () => void;
};
let { cs, client, link, saved, cards, index, onleave }: Props = $props();

const room = $derived(cs.room);
const host = $derived(client.host);
const you = $derived(cs.seat ?? -1);
const mySeat = $derived(room?.seats.find((s) => s.seat === you));
let message = $state("");
let copied = $state(false);
let botLevel = $state<string>("basic");
let field = $state<HTMLInputElement>();

async function offer(o: DeckOffer): Promise<void> {
  const r = await client.chooseDeck(o);
  message = r.ok ? "" : errorText(r.error);
}
function addBot(o: DeckOffer): void {
  const r = host?.addBot(botLevel, o);
  message = r && !r.ok ? errorText(r.error) : "";
}
async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(link);
    copied = true;
  } catch {
    field?.select();
  }
}
const canStart = $derived(host && room ? host.canStart() : null);
function start(): void {
  const r = host?.startGame();
  message = r && !r.ok ? errorText(r.error) : "";
}
const STATUS = { legal: "Legal", illegal: "Not legal", "needs-commander": "Needs a commander" } as const;
const TONE = { legal: "success", illegal: "warn", "needs-commander": "danger" } as const;
const PRESENCE = { connected: "Connected", away: "Away", disconnected: "Not connected" } as const;
</script>

<div class="lobby" class:host={!!host} class:full={(room?.seats.length ?? 0) >= MAX_SEATS} data-testid="lobby">
	{#if message}<Banner tone="error">{message}</Banner>{/if}

	{#if link}
		<Panel as="section" class="invite" aria-labelledby="inv-h">
			<h2 id="inv-h">Invite your group</h2>
			<div class="row">
				<input aria-label="Invite link" bind:this={field} readonly value={link} onfocus={(e) => e.currentTarget.select()} />
				<Button onclick={() => void copy()}>{copied ? "Copied" : "Copy link"}</Button>
			</div>
			<p class="hint">Anyone with this link can join. Everyone at the table can see your IP address.</p>
		</Panel>
	{/if}

	<Panel as="section" class="seats" aria-labelledby="seats-h">
		<h2 id="seats-h">Seats <span class="n">{room?.seats.length ?? 0} of {MAX_SEATS}</span></h2>
		<ol>
			{#each room?.seats ?? [] as s (s.seat)}
				<li data-testid="lobby-seat-{s.seat}">
					<span class="dot {s.bot ? 'bot' : s.presence}" aria-hidden="true"></span>
					<div class="who">
						<p class="name"><bdi>{s.name}</bdi>{s.seat === you ? " (you)" : ""}</p>
						<p class="sub">
							{s.host ? "Host" : s.bot ? `Bot, ${(BOT_LEVEL_TEXT[s.bot] ?? s.bot).split(":")[0]}` : PRESENCE[s.presence]}{s.deck ? `, ${s.deck.name}` : ", no deck yet"}{s.deck?.commanders.length ? ` (${s.deck.commanders.join(" and ")})` : ""}
						</p>
					</div>
					<span class="tags">
						{#if s.deck}<Chip tone={TONE[s.deck.status]}>{STATUS[s.deck.status]}</Chip>{/if}
						{#if !s.host}<Chip tone={s.ready ? "success" : "neutral"}>{s.ready ? "Ready" : "Not ready"}</Chip>{/if}
					</span>
					{#if host && s.seat !== 0}<span class="rm"><Button variant="secondary" size="sm" onclick={() => host.kick(s.seat)}>Remove</Button></span>{/if}
				</li>
			{/each}
			{#each { length: Math.max(0, MAX_SEATS - (room?.seats.length ?? 0)) } as _, i (i)}
				<li class="open"><span class="dot" aria-hidden="true"></span><p class="sub">Open seat</p></li>
			{/each}
		</ol>
		<p class="legend" aria-hidden="true">
			<span><i class="dot connected"></i>Connected</span>
			<span><i class="dot bot"></i>Bot</span>
			<span><i class="dot away"></i>Away</span>
			<span><i class="dot disconnected"></i>Not connected</span>
		</p>
	</Panel>

	<Panel as="section" class="deck" aria-labelledby="deck-h">
		<h2 id="deck-h">Your deck</h2>
		<p class="hint">The host checks every deck with the same legality check as the pod page.</p>
		<DeckPicker id="mine" {saved} {cards} {index} action="Use this deck" onoffer={(o) => void offer(o)} />
		{#if !host && mySeat}
			<Button variant={mySeat.ready ? "secondary" : "primary"} disabled={!mySeat.deck || mySeat.deck.status === "needs-commander"} onclick={() => void client.setReady(!mySeat.ready)}>
				{mySeat.ready ? "Not ready" : "I'm ready"}
			</Button>
		{/if}
	</Panel>

	{#if host && room}
		<Panel as="section" class="rules" aria-labelledby="rules-h">
			<h2 id="rules-h">Rules</h2>
			<fieldset>
				<legend>How strict the table is</legend>
				{#each RULE_MODES as m (m.value)}
					<label class="mode">
						<input type="radio" name="rule-mode" value={m.value} checked={(room.ruleMode ?? "strict") === m.value} onchange={() => host.setRules({ ruleMode: m.value })} />
						<span><strong>{m.label}</strong> {m.text}</span>
					</label>
				{/each}
			</fieldset>
			<label class="mode">
				<input type="checkbox" checked={room.allowIllegal} onchange={(e) => host.setRules({ allowIllegal: e.currentTarget.checked })} />
				<span>Let decks that fail the legality check play (house rules).</span>
			</label>
			<label class="sel">When a player is away for a minute,
				<select value={room.standIn ?? ""} onchange={(e) => host.setRules({ standIn: e.currentTarget.value || null })}>
					<option value="">wait for them</option>
					{#each BOT_LEVELS as l (l)}<option value={l}>a bot plays for them ({BOT_LEVEL_TEXT[l]?.split(":")[0]?.toLowerCase()})</option>{/each}
				</select>
			</label>
		</Panel>

		{#if room.seats.length < MAX_SEATS}
		<Panel as="section" class="bots" aria-labelledby="bots-h">
			<h2 id="bots-h">Add a bot</h2>
			<label class="sel" for="bot-level">Level</label>
			<select id="bot-level" bind:value={botLevel}>
				{#each BOT_LEVELS as l (l)}<option value={l}>{BOT_LEVEL_TEXT[l] ?? l}</option>{/each}
			</select>
			<DeckPicker id="bot" {saved} {cards} {index} action="Add bot" onoffer={addBot} />
		</Panel>
		{/if}
	{/if}

	<div class="go">
		{#if host}
			<Button variant="primary" disabled={!canStart?.ok} onclick={start}>Start the game</Button>
			{#if canStart && !canStart.ok}<p class="hint" data-testid="start-why">{errorText(canStart.error)}</p>{/if}
		{:else}
			<p class="hint">The host starts the game when everyone is ready.</p>
		{/if}
		<Button variant="secondary" onclick={onleave}>Leave the table</Button>
	</div>
</div>

<style>
	.lobby {
		display: grid;
		gap: var(--space-4);
		grid-template-columns: minmax(0, 1fr);
	}
	.lobby :global(.panel) {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3);
		align-content: start;
		min-width: 0;
	}
	h2 {
		margin: 0;
		font-size: var(--text-xl);
	}
	.n {
		font-size: var(--text-sm);
		color: var(--muted);
		font-weight: 400;
	}
	.row {
		display: flex;
		gap: var(--space-2);
	}
	input[readonly] {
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
	.hint {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}
	li {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-md);
		background: var(--surface-2);
		border: 1px solid var(--line);
	}
	/* A seat: the dot, who and their deck, the chips, and Remove on one row. */
	li:not(.open) {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		grid-template-areas: "dot who rm" "dot tags rm";
		align-items: center;
	}
	li:not(.open) .dot {
		grid-area: dot;
	}
	li:not(.open) .who {
		grid-area: who;
		min-width: 0;
	}
	li:not(.open) .tags {
		grid-area: tags;
	}
	.rm {
		grid-area: rm;
	}
	li.open {
		border-style: dashed;
		background: transparent;
	}
	.dot {
		width: 0.65rem;
		height: 0.65rem;
		border-radius: 50%;
		background: var(--line-strong);
	}
	.dot.connected {
		background: var(--success);
	}
	.dot.away {
		background: var(--warn);
	}
	.dot.disconnected {
		background: var(--danger);
	}
	.dot.bot {
		background: var(--info);
	}
	.who {
		flex: 1;
		min-width: 10rem;
	}
	.name,
	.sub {
		margin: 0;
	}
	.name {
		font-weight: 650;
	}
	.sub {
		font-size: var(--text-sm);
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	.tags {
		display: flex;
		gap: 0.3rem;
	}
	fieldset {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		display: grid;
		gap: var(--space-2);
	}
	legend {
		font-weight: 600;
		font-size: var(--text-sm);
		padding: 0 0.3rem;
	}
	.mode {
		display: flex;
		gap: var(--space-2);
		align-items: flex-start;
		font-size: var(--text-sm);
	}
	.mode input {
		margin-top: 0.25rem;
		width: 1.1rem;
		height: 1.1rem;
		accent-color: var(--accent);
	}
	.sel {
		display: grid;
		gap: var(--space-2);
		font-size: var(--text-sm);
		font-weight: 600;
	}
	select {
		min-width: 0;
		max-width: 100%;
		min-height: 2.6rem;
		padding: 0.45rem 0.8rem;
		font: inherit;
		font-weight: 400;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
	}
	.go {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem var(--space-4);
		margin: 0;
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.legend .dot {
		display: inline-block;
		width: 0.5rem;
		height: 0.5rem;
	}
	/* Radios and checkboxes you can see before they are checked. */
	.mode input {
		appearance: none;
		flex: none;
		display: grid;
		place-content: center;
		background: var(--surface-2);
		border: 2px solid var(--muted);
	}
	.mode input[type="radio"] {
		border-radius: 50%;
	}
	.mode input[type="checkbox"] {
		border-radius: 0.3rem;
	}
	.mode input:checked {
		border-color: var(--accent);
		background: color-mix(in srgb, var(--accent) 20%, var(--surface-2));
	}
	.mode input[type="radio"]:checked::before {
		content: "";
		width: 0.55rem;
		height: 0.55rem;
		border-radius: 50%;
		background: var(--accent);
	}
	.mode input[type="checkbox"]:checked::before {
		content: "";
		width: 0.65rem;
		height: 0.35rem;
		margin-top: -0.1rem;
		border-left: 2px solid var(--accent-strong);
		border-bottom: 2px solid var(--accent-strong);
		transform: rotate(-45deg);
	}
	.mode input:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.go :global(.btn.primary:disabled) {
		opacity: 1;
		color: var(--muted);
		background: var(--surface-3);
		border-color: var(--line-strong);
		box-shadow: none;
	}
	/* Phone: Start stays on screen above the bottom navigation. */
	@media (max-width: 899px) {
		.go {
			position: sticky;
			bottom: calc(var(--bar-h) + env(safe-area-inset-bottom));
			z-index: 5;
			padding: var(--space-3);
			border: 1px solid var(--line-strong);
			border-radius: var(--radius-lg);
			background: color-mix(in srgb, var(--surface) 94%, transparent);
			backdrop-filter: blur(8px);
			box-shadow: var(--shadow);
		}
	}
	/* Wide: seats and deck on the left, rules and bots on the right, so no column stands empty. */
	@media (min-width: 900px) {
		.lobby {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			grid-template-areas:
				"invite invite"
				"seats deck"
				"go go";
		}
		.lobby.host {
			grid-template-areas:
				"invite invite"
				"seats rules"
				"deck bots"
				"go go";
		}
		.lobby.host.full {
			grid-template-areas:
				"invite invite"
				"seats rules"
				"deck deck"
				"go go";
		}
		.lobby :global(.invite) {
			grid-area: invite;
		}
		.lobby :global(.seats) {
			grid-area: seats;
		}
		.lobby :global(.deck) {
			grid-area: deck;
		}
		.lobby :global(.rules) {
			grid-area: rules;
		}
		.lobby :global(.bots) {
			grid-area: bots;
		}
		.go {
			grid-area: go;
		}
	}
</style>
