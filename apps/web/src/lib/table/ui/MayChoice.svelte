<script lang="ts">
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import type { BoardCtx } from "./board.svelte";
import DecisionFrame from "./DecisionFrame.svelte";
import {
  type EffectDecision,
  type EffectPrompt,
  type Frame,
  mayParts,
  type Send,
  yesAnswer,
} from "./decisions";
import Refusal from "./Refusal.svelte";
import RulesText from "./RulesText.svelte";

/**
 * "You may" (CR 608.2d), "unless … pays" (CR 118.12a), "pay" (CR 118.12), a yes/no question, and the commander
 * zone choice (CR 903.9b): the card's words quoted with the choice marked, and two big buttons.
 */
let {
  ctx,
  decision,
  prompt,
  frame,
  quote,
  open = $bindable(false),
  send,
}: {
  ctx: BoardCtx;
  decision: EffectDecision;
  prompt: EffectPrompt;
  frame: Frame;
  quote: (text: string) => string;
  open?: boolean;
  send: Send;
} = $props();

let busy = $state<"yes" | "no" | null>(null);
let noBtn: HTMLButtonElement | undefined = $state();

const kind = $derived(prompt.type);
const paying = $derived(kind === "unless" || kind === "pay");
const cost = $derived(prompt.cost ?? "");
const cantPay = $derived(paying && prompt.payable === false);
const text = $derived(quote(prompt.text));
const parts = $derived(kind === "optional" ? mayParts(text) : [{ text, may: false }]);

const labels = $derived.by((): { yes: string; no: string; ask: string } => {
  if (paying) return { yes: cost ? `Pay ${cost}` : "Pay", no: "Don't pay", ask: "Do you pay?" };
  if (kind === "commanderZone")
    return {
      yes: "Move to the command zone",
      no: "Leave it",
      ask: "Put your commander in the command zone instead?",
    };
  if (kind === "confirm") return { yes: "Yes", no: "No", ask: "Is it true?" };
  return { yes: "Yes, do it", no: "No, skip it", ask: "Do you want to?" };
});

// Paying costs something: when the screen opens, the keyboard starts on the safe answer, so a stray Enter pays nothing.
$effect(() => {
  if (!open || !paying || !noBtn) return;
  const t = setTimeout(() => noBtn?.focus(), 0);
  return () => clearTimeout(t);
});

async function answer(yes: boolean): Promise<void> {
  busy = yes ? "yes" : "no";
  await send(yesAnswer(yes));
  busy = null;
}
</script>

<!-- The card is on the stage below, bigger: the header keeps only its name and the rule. -->
<DecisionFrame bind:open {...frame} thumb={null} size="sm" testid="effect-decision">
	<div class="wrap" data-testid="may-choice" data-type={kind}>
		<div class="stage" class:solo={!frame.thumb}>
			{#if frame.thumb}<div class="art" aria-hidden="true"><Card name={frame.thumb.name} type={frame.thumb.type} src={frame.thumb.src} /></div>{/if}
			<blockquote class="quote" data-testid="decision-quote">
				{#each parts as p, i (i)}<span class:may={p.may}><RulesText text={p.text} /></span>{/each}
			</blockquote>
		</div>
		{#if cantPay}<p class="cant" data-testid="cant-pay">You can't pay this right now.</p>{/if}
		<p class="ask" id="ask">{labels.ask}</p>
		<div class="big" role="group" aria-labelledby="ask">
			<button type="button" class="yes" disabled={busy !== null || cantPay} data-testid="answer-yes" onclick={() => void answer(true)}><RulesText text={labels.yes} /></button>
			<button type="button" class="no" bind:this={noBtn} disabled={busy !== null} data-testid="answer-no" onclick={() => void answer(false)}>{labels.no}</button>
		</div>
		<Refusal refusal={ctx.refusal} />
	</div>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>See the table</Button>
	{/snippet}
</DecisionFrame>

<style>
	.wrap {
		display: grid;
		gap: var(--space-4);
	}
	p {
		margin: 0;
	}
	.stage {
		display: grid;
		grid-template-columns: minmax(0, 7.5rem) minmax(0, 1fr);
		gap: var(--space-4);
		align-items: start;
	}
	.stage.solo {
		grid-template-columns: minmax(0, 1fr);
	}
	@media (max-width: 420px) {
		.stage {
			grid-template-columns: minmax(0, 5.6rem) minmax(0, 1fr);
			gap: var(--space-3);
		}
	}
	.quote {
		margin: 0;
		padding: var(--space-3);
		border-left: 3px solid var(--accent);
		background: color-mix(in srgb, var(--accent) 7%, var(--surface-2));
		border-radius: 0 var(--radius-md) var(--radius-md) 0;
		font-size: var(--text-base);
		line-height: 1.6;
		color: var(--muted);
	}
	.quote .may {
		color: var(--text);
		font-weight: 650;
		background: linear-gradient(transparent 62%, color-mix(in srgb, var(--accent) 38%, transparent) 62%);
	}
	.ask {
		font-family: var(--font-display);
		font-size: var(--text-lg);
		font-weight: 600;
	}
	.cant {
		color: var(--danger);
		font-size: var(--text-sm);
		font-weight: 600;
	}
	.big {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
		gap: var(--space-3);
	}
	.big button {
		min-height: 3.8rem;
		padding: 0 var(--space-4);
		font: inherit;
		font-size: var(--text-lg);
		font-weight: 650;
		border-radius: var(--radius-md);
		border: 1px solid var(--line-strong);
		cursor: pointer;
		transition: transform 0.12s, background-color 0.15s;
	}
	.yes {
		color: var(--accent-ink);
		border-color: var(--gold-bottom);
		background: linear-gradient(180deg, var(--gold-top), var(--gold-bottom));
	}
	.yes:hover:not(:disabled) {
		background: linear-gradient(180deg, var(--gold-top-hover), var(--gold-bottom-hover));
	}
	.no {
		color: var(--text);
		background: var(--surface-2);
	}
	.no:hover:not(:disabled) {
		background: var(--surface-3);
	}
	.big button:active:not(:disabled) {
		transform: translateY(1px);
	}
	.big button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.big button:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 3px;
	}
</style>
