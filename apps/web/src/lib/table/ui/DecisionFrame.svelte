<script lang="ts">
import type { Snippet } from "svelte";
import Card from "$lib/components/Card.svelte";
import RulesText from "./RulesText.svelte";

/**
 * The frame of a decision screen (T-184): a modal sheet wider than the small dialog, with the card that asks
 * (its art, its name) and the rule at the top, a body that scrolls, and a footer that stays in reach of the
 * thumb. Closing it is "look at the table first": the decision stays open and the action bar offers it again.
 */
let {
  open = $bindable(false),
  title,
  kicker = "",
  cr = "",
  thumb = null,
  size = "md",
  testid = "effect-decision",
  children,
  footer,
}: {
  open?: boolean;
  title: string;
  kicker?: string;
  cr?: string;
  thumb?: { name: string; type: string; src: string | undefined } | null;
  size?: "sm" | "md" | "wide" | "lg";
  testid?: string;
  children: Snippet;
  footer: Snippet;
} = $props();

let el: HTMLDialogElement | undefined = $state();
/** This component closed the dialog (its `close` event comes later): that is not the player closing it. */
let closedByUs = false;
const uid = $props.id();

$effect(() => {
  if (!el) return;
  if (open && !el.open) el.showModal();
  else if (!open && el.open) {
    closedByUs = true;
    el.close();
  }
});
</script>

<dialog bind:this={el} class={size} aria-labelledby="{uid}-t" data-testid={testid} onclose={() => {
		// Closing one question to show the next must not close the next one: only the player's own close counts.
		if (closedByUs) closedByUs = false;
		else if (el?.isConnected) open = false;
	}} onclick={(e) => e.target === el && (open = false)}>
	<div class="sheet">
		<header>
			{#if thumb}<div class="thumb" aria-hidden="true"><Card name={thumb.name} type={thumb.type} src={thumb.src} /></div>{/if}
			<div class="head">
				{#if kicker || cr}
					<p class="kicker">{#if kicker}<span>{kicker}</span>{/if}{#if cr}<span class="cr" data-testid="decision-cr">Rule {cr}</span>{/if}</p>
				{/if}
				<h2 id="{uid}-t"><RulesText text={title} /></h2>
			</div>
		</header>
		<div class="body">{@render children()}</div>
		<footer>{@render footer()}</footer>
	</div>
</dialog>

<style>
	dialog {
		margin: auto;
		padding: 0;
		width: min(36rem, calc(100vw - 1rem));
		max-width: calc(100vw - 1rem);
		max-height: calc(100dvh - 1rem);
		overflow: hidden;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-lg);
		color: var(--text);
		background: var(--surface);
		box-shadow: 0 30px 80px -20px rgb(0 0 0 / 0.7);
	}
	dialog.sm {
		width: min(30rem, calc(100vw - 1rem));
	}
	dialog.wide {
		width: min(46rem, calc(100vw - 1rem));
	}
	dialog.lg {
		width: min(60rem, calc(100vw - 1rem));
	}
	dialog[open] {
		display: grid;
	}
	dialog::backdrop {
		background: rgb(4 10 8 / 0.7);
		backdrop-filter: blur(3px);
	}
	.sheet {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr) auto;
		max-height: calc(100dvh - 1rem);
		min-height: 0;
	}
	header {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-4) var(--space-4) var(--space-3);
		border-bottom: 1px solid var(--line);
		background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 9%, var(--surface-2)), var(--surface));
	}
	.thumb {
		flex: none;
		width: 3.1rem;
		transform: rotate(-3deg);
	}
	.head {
		min-width: 0;
		display: grid;
		gap: 0.15rem;
	}
	.kicker {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.15rem 0.6rem;
		align-items: center;
		font-size: var(--text-xs);
		color: var(--muted);
		letter-spacing: 0.02em;
	}
	.cr {
		padding: 0.02rem 0.5rem;
		border: 1px solid color-mix(in srgb, var(--accent) 55%, var(--line));
		border-radius: var(--radius-pill);
		color: var(--accent-strong);
		font-weight: 650;
		white-space: nowrap;
	}
	h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: clamp(1.2rem, 4.6vw, 1.55rem);
		font-weight: 600;
		line-height: 1.15;
		overflow-wrap: anywhere;
	}
	.body {
		min-height: 0;
		overflow: auto;
		padding: var(--space-4);
		display: grid;
		align-content: start;
		gap: var(--space-4);
		color: var(--text);
		overscroll-behavior: contain;
	}
	footer {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-top: 1px solid var(--line);
		background: var(--surface);
	}
	/* A phone: the main button on its own row, the others share the row under it. */
	@media (max-width: 599px) {
		footer {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
		}
		footer :global(.btn) {
			width: 100%;
			padding: 0 0.6rem;
		}
		footer :global(.btn.primary) {
			grid-column: 1 / -1;
			order: -1;
		}
	}
</style>
