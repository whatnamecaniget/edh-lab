<script lang="ts">
import type { Snippet } from "svelte";

let {
  as = "div",
  href,
  padded = true,
  class: cls = "",
  children,
  ...rest
}: {
  as?: "div" | "section" | "article";
  href?: string;
  padded?: boolean;
  children: Snippet;
  [key: string]: unknown;
} = $props();
</script>

{#if href}
	<a class="panel link {cls}" class:padded {href} {...rest}>{@render children()}</a>
{:else}
	<svelte:element this={as} class="panel {cls}" class:padded {...rest}>{@render children()}</svelte:element>
{/if}

<style>
	.panel {
		color: inherit;
		text-decoration: none;
		background: linear-gradient(180deg, var(--panel-top), var(--surface));
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow);
	}
	.padded {
		padding: var(--space-5);
	}
	.link {
		transition: border-color 0.2s, transform 0.2s;
	}
	.link:hover {
		border-color: var(--accent);
		transform: translateY(-2px);
	}
</style>
