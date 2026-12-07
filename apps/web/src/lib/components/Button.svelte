<script lang="ts">
import type { Snippet } from "svelte";

type Props = {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "md" | "sm";
  href?: string;
  type?: "button" | "submit";
  disabled?: boolean;
  loading?: boolean;
  onclick?: (e: MouseEvent) => void;
  children: Snippet;
};

let {
  variant = "secondary",
  size = "md",
  href,
  type = "button",
  disabled = false,
  loading = false,
  onclick,
  children,
}: Props = $props();
</script>

{#if href && !disabled}
	<a class="btn {variant} {size}" {href} {onclick}>{@render children()}</a>
{:else}
	<button class="btn {variant} {size}" {type} disabled={disabled || loading} aria-busy={loading || undefined} {onclick}>
		{#if loading}<span class="spin" aria-hidden="true"></span>{/if}
		{@render children()}
	</button>
{/if}

<style>
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-height: 2.9rem;
		padding: 0 1.3rem;
		border-radius: var(--radius-md);
		font: inherit;
		font-weight: 620;
		font-size: var(--text-sm);
		text-decoration: none;
		cursor: pointer;
		border: 1px solid var(--line-strong);
		color: var(--text);
		background: var(--surface);
		transition: transform 0.15s, background-color 0.15s, border-color 0.15s;
	}
	.sm {
		min-height: 2.5rem;
		padding: 0 1rem;
	}
	.btn:hover {
		background: var(--surface-3);
		border-color: var(--accent);
	}
	.btn:active {
		transform: translateY(1px);
	}
	.primary {
		background: linear-gradient(180deg, var(--gold-top), var(--gold-bottom));
		color: #1c1505;
		border-color: rgb(0 0 0 / 0.3);
		box-shadow: 0 10px 24px -12px rgb(230 192 104 / 0.7), 0 1px 0 rgb(255 255 255 / 0.5) inset;
	}
	.primary:hover {
		background: linear-gradient(180deg, var(--gold-top-hover), var(--gold-bottom-hover));
		border-color: rgb(0 0 0 / 0.4);
	}
	.ghost {
		background: transparent;
		border-color: transparent;
	}
	.ghost:hover {
		background: var(--surface-3);
		border-color: var(--line);
	}
	.danger {
		color: var(--danger);
		border-color: color-mix(in srgb, var(--danger) 60%, transparent);
	}
	.danger:hover {
		border-color: var(--danger);
		background: color-mix(in srgb, var(--danger) 14%, var(--surface));
	}
	.btn:disabled {
		opacity: 0.55;
		cursor: not-allowed;
		transform: none;
	}
	.spin {
		width: 1em;
		height: 1em;
		border-radius: 50%;
		border: 2px solid currentColor;
		border-right-color: transparent;
		animation: spin 0.7s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
