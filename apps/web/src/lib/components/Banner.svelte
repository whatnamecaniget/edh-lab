<script lang="ts">
import type { Snippet } from "svelte";

let {
  tone = "info",
  title,
  children,
}: { tone?: "info" | "warn" | "error" | "success"; title?: string; children: Snippet } = $props();

const glyph = { info: "i", warn: "!", error: "×", success: "✓" } as const;
</script>

<div class="banner {tone}" role={tone === "error" || tone === "warn" ? "alert" : "status"}>
	<span class="glyph" aria-hidden="true">{glyph[tone]}</span>
	<div>
		{#if title}<p class="title">{title}</p>{/if}
		<p class="body">{@render children()}</p>
	</div>
</div>

<style>
	.banner {
		--c: var(--info);
		display: flex;
		gap: var(--space-3);
		align-items: flex-start;
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-md);
		color: var(--text);
		background: color-mix(in srgb, var(--c) 13%, var(--surface));
		border: 1px solid color-mix(in srgb, var(--c) 60%, transparent);
		border-left-width: 4px;
	}
	.warn {
		--c: var(--warn);
	}
	.error {
		--c: var(--danger);
	}
	.success {
		--c: var(--success);
	}
	.glyph {
		flex: none;
		display: grid;
		place-items: center;
		width: 1.4rem;
		height: 1.4rem;
		margin-top: 0.1rem;
		border-radius: var(--radius-pill);
		font-weight: 800;
		font-size: 0.85rem;
		line-height: 1;
		color: var(--surface);
		background: var(--c);
	}
	p {
		margin: 0;
	}
	.title {
		font-weight: 650;
	}
	.body {
		font-size: var(--text-sm);
		color: var(--text);
	}
</style>
