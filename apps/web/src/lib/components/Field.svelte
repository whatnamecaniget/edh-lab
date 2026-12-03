<script lang="ts">
/** Labelled form control. kind: text | search | number | textarea | select | checkbox. */
type Option = { value: string; label: string };
type Props = {
  label: string;
  kind?: "text" | "search" | "number" | "textarea" | "select" | "checkbox";
  value?: string | number;
  checked?: boolean;
  options?: Option[];
  placeholder?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  rows?: number;
};

let {
  label,
  kind = "text",
  value = $bindable(""),
  checked = $bindable(false),
  options = [],
  placeholder,
  hint,
  error,
  disabled = false,
  rows = 4,
}: Props = $props();

const id = $props.id();
const describedby = $derived(
  [hint ? `${id}-h` : "", error ? `${id}-e` : ""].filter(Boolean).join(" ") || undefined,
);
</script>

{#if kind === 'checkbox'}
	<label class="check" for={id}>
		<input {id} type="checkbox" bind:checked {disabled} aria-describedby={describedby} />
		<span>{label}</span>
	</label>
{:else}
	<div class="field">
		<label for={id}>{label}</label>
		{#if kind === 'textarea'}
			<textarea {id} {rows} {placeholder} {disabled} bind:value aria-invalid={error ? 'true' : undefined} aria-describedby={describedby}></textarea>
		{:else if kind === 'select'}
			<select {id} {disabled} bind:value aria-invalid={error ? 'true' : undefined} aria-describedby={describedby}>
				{#each options as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
			</select>
		{:else}
			<input {id} type={kind} {placeholder} {disabled} bind:value aria-invalid={error ? 'true' : undefined} aria-describedby={describedby} />
		{/if}
		{#if hint}<p id="{id}-h" class="hint">{hint}</p>{/if}
		{#if error}<p id="{id}-e" class="error">{error}</p>{/if}
	</div>
{/if}

<style>
	.field {
		display: grid;
		gap: 0.4rem;
	}
	label {
		font-size: var(--text-sm);
		font-weight: 600;
	}
	input,
	textarea,
	select {
		width: 100%;
		min-height: 2.9rem;
		padding: 0.6rem 0.9rem;
		font: inherit;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
	}
	textarea {
		resize: vertical;
	}
	input::placeholder,
	textarea::placeholder {
		color: var(--muted);
	}
	input:hover,
	textarea:hover,
	select:hover {
		border-color: var(--accent);
	}
	[aria-invalid="true"] {
		border-color: var(--danger);
	}
	input:disabled,
	textarea:disabled,
	select:disabled {
		opacity: 0.55;
		cursor: not-allowed;
	}
	.hint,
	.error {
		margin: 0;
		font-size: var(--text-xs);
	}
	.hint {
		color: var(--muted);
	}
	.error {
		color: var(--danger);
		font-weight: 600;
	}
	.check {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 2.5rem;
		font-size: var(--text-sm);
		font-weight: 550;
		cursor: pointer;
	}
	.check input {
		width: 1.25rem;
		min-height: 1.25rem;
		height: 1.25rem;
		padding: 0;
		accent-color: var(--accent);
	}
</style>
