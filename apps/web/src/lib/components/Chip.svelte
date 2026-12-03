<script lang="ts">
import type { Snippet } from "svelte";

let {
  tone = "neutral",
  children,
}: { tone?: "neutral" | "accent" | "info" | "success" | "warn" | "danger"; children: Snippet } = $props();
</script>

<span class="chip {tone}">{@render children()}</span>

<style>
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.25rem 0.7rem;
		border-radius: var(--radius-pill);
		font-size: var(--text-xs);
		font-weight: 600;
		line-height: 1.3;
		color: var(--text);
		background: var(--surface-3);
		border: 1px solid var(--line-strong);
	}
	.chip::before {
		content: "";
		width: 0.45rem;
		height: 0.45rem;
		border-radius: var(--radius-pill);
		background: var(--muted);
	}
	.accent::before {
		background: var(--accent);
	}
	.info::before {
		background: var(--info);
	}
	.success::before {
		background: var(--success);
	}
	.warn::before {
		background: var(--warn);
	}
	.danger::before {
		background: var(--danger);
	}
</style>
