<script lang="ts">
import type { Snippet } from "svelte";

let {
  open = $bindable(false),
  title,
  children,
  actions,
}: { open?: boolean; title: string; children: Snippet; actions?: Snippet } = $props();

let el: HTMLDialogElement | undefined = $state();
const uid = $props.id();

$effect(() => {
  if (!el) return;
  if (open && !el.open) el.showModal();
  else if (!open && el.open) el.close();
});
</script>

<dialog bind:this={el} aria-labelledby="{uid}-t" onclose={() => (open = false)} onclick={(e) => e.target === el && (open = false)}>
	<div class="inner">
		<h2 id="{uid}-t">{title}</h2>
		<div class="body">{@render children()}</div>
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
	</div>
</dialog>

<style>
	dialog {
		margin: auto;
		max-width: calc(100vw - 2rem);
		width: min(32rem, calc(100vw - 2rem));
		padding: 0;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-lg);
		color: var(--text);
		background: var(--surface);
		box-shadow: 0 30px 80px -20px rgb(0 0 0 / 0.7);
	}
	dialog::backdrop {
		background: rgb(4 10 8 / 0.62);
		backdrop-filter: blur(3px);
	}
	.inner {
		padding: var(--space-5);
		display: grid;
		gap: var(--space-4);
	}
	h2 {
		margin: 0;
		font-size: var(--text-xl);
		font-weight: 600;
	}
	.body {
		color: var(--muted);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: var(--space-3);
	}
</style>
