<script lang="ts">
import Button from "$lib/components/Button.svelte";
import { type AnimateForm, animateIntent, EARTHBEND_FORM } from "./animated";
import type { BoardCtx } from "./board.svelte";

/**
 * T-193: "Make it a creature" in the manual window, for animate effects the engine doesn't read (Awaken, Nissa,
 * Animate Land) and for Earthbend by hand: base power and toughness, haste, +1/+1 counters, how long it lasts,
 * and Earthbend's return. The permanent keeps its other types.
 */
let { ctx, card }: { ctx: BoardCtx; card: number } = $props();

let open = $state(false);
let form = $state<AnimateForm>({ ...EARTHBEND_FORM });
</script>

<details class="animate" bind:open data-testid="animate-form">
	<summary>Make it a creature</summary>
	<div class="fields">
		<label>Power <input type="number" min="0" max="99" bind:value={form.power} /></label>
		<label>Toughness <input type="number" min="0" max="99" bind:value={form.toughness} /></label>
		<label>+1/+1 counters <input type="number" min="0" max="99" bind:value={form.counters} /></label>
		<label>Lasts
			<select bind:value={form.until}>
				<option value="leaves">Until it leaves</option>
				<option value="turn">Until end of turn</option>
			</select>
		</label>
		<label class="check"><input type="checkbox" bind:checked={form.haste} /> Haste</label>
		<label class="check"><input type="checkbox" bind:checked={form.returns} disabled={form.until === "turn"} /> Returns tapped if it dies or is exiled</label>
	</div>
	<p class="hint">It keeps its other types, so a land still taps for mana. Earthbend: 0/0, haste, returns.</p>
	<div class="btns">
		<Button disabled={ctx.busy} onclick={() => void ctx.send(animateIntent(card, form))}>Make it a creature</Button>
		<Button variant="ghost" onclick={() => (form = { ...EARTHBEND_FORM, counters: form.counters })}>Earthbend preset</Button>
	</div>
</details>

<style>
	.animate {
		display: grid;
		gap: var(--space-2);
	}
	summary {
		min-height: 2.75rem;
		display: flex;
		align-items: center;
		font-size: var(--text-sm);
		font-weight: 600;
		cursor: pointer;
		color: var(--accent-strong);
	}
	summary:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.fields {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem 0.75rem;
	}
	label {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-size: var(--text-sm);
	}
	input[type="number"],
	select {
		min-height: 2.3rem;
		padding: 0.2rem 0.5rem;
		font: inherit;
		font-size: var(--text-sm);
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
	}
	input[type="number"] {
		width: 4rem;
	}
	.check input {
		width: 1.15rem;
		height: 1.15rem;
		accent-color: var(--accent);
	}
	.hint {
		margin: 0;
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.btns {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
</style>
