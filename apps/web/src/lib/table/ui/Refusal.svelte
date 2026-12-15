<script lang="ts">
import type { RefusalInfo } from "./refusals";

/** A refused move in words, with the rule that refuses it (T-184): the sentence, "Rule 117.1" and what it says. */
let { refusal }: { refusal: RefusalInfo | null } = $props();
</script>

{#if refusal}
	<div class="refusal" role="alert" data-testid="refusal">
		<p class="msg">{refusal.text}</p>
		{#if refusal.cr}
			<p class="rule"><span class="cr" data-testid="refusal-cr">Rule {refusal.cr}</span>{#if refusal.why}<span class="why">{refusal.why}</span>{/if}</p>
		{/if}
	</div>
{/if}

<style>
	.refusal {
		display: grid;
		gap: 0.2rem;
		margin: 0;
		color: var(--danger);
		font-size: var(--text-sm);
	}
	p {
		margin: 0;
	}
	.msg {
		font-weight: 600;
	}
	.rule {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.15rem 0.5rem;
	}
	.cr {
		font-size: var(--text-xs);
		font-weight: 700;
		letter-spacing: 0.02em;
		padding: 0.05rem 0.45rem;
		border: 1px solid currentColor;
		border-radius: var(--radius-pill);
		white-space: nowrap;
	}
	.why {
		color: var(--muted);
		font-size: var(--text-xs);
		line-height: 1.35;
	}
</style>
