<script lang="ts">
import type { BoardCtx } from "./board.svelte";

/** T-196c: notes this window in the "Should be automatic" list; one small plain button. */
let { ctx, card, reason, text }: { ctx: BoardCtx; card: string; reason: string; text: string } = $props();

const entry = $derived(ctx.reportEntry(card, reason, text));
const noted = $derived(ctx.reportNoted(entry));
</script>

<button type="button" class="report" disabled={noted} onclick={() => ctx.report(entry)}>{noted ? "Noted" : "Should be automatic"}</button>

<style>
	.report {
		justify-self: start;
		padding: 0.1rem 0.5rem;
		font: inherit;
		font-size: var(--text-xs);
		color: var(--muted);
		background: transparent;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.report:disabled {
		cursor: default;
	}
	.report:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
</style>
