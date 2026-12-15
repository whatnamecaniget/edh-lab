<script lang="ts">
import { tick } from "svelte";
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Dialog from "$lib/components/Dialog.svelte";
import type { BoardCtx } from "./board.svelte";
import { isEffect } from "./decisions";
import EffectScreen from "./EffectScreen.svelte";
import {
  cardImageSrc,
  cardName,
  type Decision,
  quickAnswer,
  type TargetChoice,
  targetKey,
  targetText,
  toggleTarget,
} from "./model";
import Refusal from "./Refusal.svelte";

let { ctx, open = $bindable(false) }: { ctx: BoardCtx; open?: boolean } = $props();

const decision = $derived<Decision | undefined>(ctx.legal?.decisions.find((d) => d.kind !== "manual"));
const name = (id: number) => cardName(ctx.byId.get(id)?.card);

let picked = $state<number[]>([]);
let order = $state<string[]>([]);
let targets = $state<Record<string, TargetChoice[]>>({});
let damage = $state<Record<string, number>>({});
let shownId = "";
const effectDecision = $derived(isEffect(decision) ? decision : null);
/** The small dialog is for the older kinds; effect decisions have their own screens. */
const smallOpen = () => open && !effectDecision;
const setSmall = (v: boolean) => {
  open = v;
};
/** An answer went through: close, unless the engine already asks the next thing (the next screen stays open). */
function answered(id: string): void {
  if (decision?.id === id || !decision) open = false;
}

// Each new decision starts from a clean slate (and the engine's suggestion for damage).
$effect(() => {
  const d = decision;
  if (!d || d.id === shownId) return;
  shownId = d.id;
  // A refusal of the last question is not this question's.
  ctx.refusal = null;
  ctx.error = "";
  picked = [];
  targets = {};
  order = d.kind === "orderTriggers" ? d.triggers.map((t) => t.id) : [];
  damage = {};
  if (d.kind === "combatDamage")
    for (const a of d.attackers)
      for (const s of a.suggested)
        damage[`${a.card}:${"card" in s.target ? `c${s.target.card}` : `p${s.target.player}`}`] = s.amount;
  open = true;
});

/**
 * The player closed a screen that is still waiting for its answer (Escape, "See the table"): the focus goes to the
 * action bar's Decide button, not to the page.
 */
let wasOpen = false;
$effect(() => {
  const now = open;
  const waiting = decision !== undefined;
  if (wasOpen && !now && waiting)
    void tick().then(() =>
      document.querySelector<HTMLElement>('[data-testid="decision-pending"] button')?.focus(),
    );
  wasOpen = now;
});

async function send(answer: unknown): Promise<void> {
  const d = decision;
  if (!d) return;
  const r = await ctx.answer(d.id, answer);
  if (r.ok) answered(d.id);
}

function move(i: number, by: number): void {
  const j = i + by;
  if (j < 0 || j >= order.length) return;
  const next = [...order];
  [next[i], next[j]] = [next[j] as string, next[i] as string];
  order = next;
}

function assignments(d: Extract<Decision, { kind: "combatDamage" }>) {
  return Object.fromEntries(
    d.attackers.map((a) => [
      String(a.card),
      a.suggested.map((s) => {
        const key = `${a.card}:${"card" in s.target ? `c${s.target.card}` : `p${s.target.player}`}`;
        return { target: s.target, amount: damage[key] ?? 0 };
      }),
    ]),
  );
}
const hand = $derived(ctx.me?.hand.cards ?? []);
</script>

{#if effectDecision}
	{#key effectDecision.id}<EffectScreen {ctx} decision={effectDecision} bind:open onanswered={answered} />{/key}
{/if}

<Dialog bind:open={smallOpen, setSmall} title={decision?.title ?? "Decision"}>
	{#if decision}
		<div class="d" data-testid="decision">
			{#if decision.cr}<p class="cr">Rule {decision.cr}</p>{/if}
			{#if decision.kind === "legend"}
				<p>Choose the one to keep. The others go to the graveyard.</p>
				<div class="opts">
					{#each decision.options as id (id)}<Button onclick={() => void send({ keep: id })}>Keep {name(id)}</Button>{/each}
				</div>
			{:else if decision.kind === "commanderZone"}
				<p>Your commander {name(decision.card)} went to the {decision.from}. Move it to the command zone?</p>
				<div class="opts">
					<Button variant="primary" onclick={() => void send({ move: true })}>Move to command zone</Button>
					<Button onclick={() => void send({ move: false })}>Leave it in the {decision.from}</Button>
				</div>
			{:else if decision.kind === "discard"}
				<p>Discard {decision.count} card{decision.count === 1 ? "" : "s"} down to your maximum hand size (CR 402.2).</p>
				<ul class="pick">
					{#each hand as c (c.id)}
						{@const info = ctx.infoOf(c)}
						{@const on = picked.includes(c.id)}
						<li>
							<label class:on>
								<input type="checkbox" checked={on} onchange={(e) => (picked = e.currentTarget.checked ? [...picked, c.id] : picked.filter((x) => x !== c.id))} />
								<span class="face"><Card name={cardName(c)} type={info?.type ?? ""} src={cardImageSrc(c, info)} /></span>
								<span class="nm" aria-hidden="true">{cardName(c)}</span>
							</label>
						</li>
					{/each}
				</ul>
				<Button variant="primary" disabled={picked.length !== decision.count} onclick={() => void send({ cards: picked })}>Discard {picked.length} of {decision.count}</Button>
			{:else if decision.kind === "orderTriggers"}
				<p>Put your triggers on the stack. The last one in this list resolves first.</p>
				<ol class="order">
					{#each order as id, i (id)}
						<li>
							<span>{decision.triggers.find((t) => t.id === id)?.name ?? id}</span>
							<Button variant="ghost" disabled={i === 0} onclick={() => move(i, -1)}>Up</Button>
							<Button variant="ghost" disabled={i === order.length - 1} onclick={() => move(i, 1)}>Down</Button>
						</li>
					{/each}
				</ol>
				<Button variant="primary" onclick={() => void send({ order })}>Put on the stack</Button>
			{:else if decision.kind === "triggerTargets"}
				{#each decision.specs as spec (spec.id)}
					<fieldset>
						<legend>{spec.text}</legend>
						<div class="opts">
							{#each spec.candidates as c (targetKey(c))}
								{@const on = (targets[spec.id] ?? []).some((t) => targetKey(t) === targetKey(c))}
								<button type="button" class="chip" class:on aria-pressed={on} onclick={() => (targets = toggleTarget(targets, spec, c))}>{ctx.view ? targetText(ctx.view, c, ctx.byId) : ""}</button>
							{/each}
						</div>
					</fieldset>
				{/each}
				<Button variant="primary" onclick={() => void send({ targets })}>Choose targets</Button>
			{:else if decision.kind === "combatDamage"}
				<p>Divide each attacker's damage. Lethal damage to each blocker in order comes first (CR 510.1c).</p>
				{#each decision.attackers as a (a.card)}
					<fieldset>
						<legend>{name(a.card)}: {a.power} damage{a.trample ? ", trample" : ""}</legend>
						{#each a.suggested as s ("card" in s.target ? `c${s.target.card}` : `p${s.target.player}`)}
							{@const key = `${a.card}:${"card" in s.target ? `c${s.target.card}` : `p${s.target.player}`}`}
							<label class="dmg">{"card" in s.target ? name(s.target.card) : ctx.view ? targetText(ctx.view, s.target, ctx.byId) : ""}
								<input type="number" min="0" max={a.power} value={damage[key] ?? 0} oninput={(e) => (damage[key] = Math.max(0, Number(e.currentTarget.value) || 0))} />
							</label>
						{/each}
					</fieldset>
				{/each}
				<div class="opts">
					<Button variant="primary" onclick={() => void send({ assignments: assignments(decision) })}>Assign damage</Button>
					<Button onclick={() => void send({ auto: true })}>Use the suggestion</Button>
				</div>
			{:else}
				{@const quick = quickAnswer(decision)}
				{#if quick}<Button variant="primary" onclick={() => void send(quick)}>Done</Button>{/if}
			{/if}
			<Refusal refusal={ctx.refusal} />
		</div>
	{/if}
	{#snippet actions()}
		<Button variant="ghost" onclick={() => (open = false)}>Look at the table first</Button>
	{/snippet}
</Dialog>

<style>
	.d {
		display: grid;
		gap: var(--space-3);
		color: var(--text);
	}
	p {
		margin: 0;
	}
	.cr {
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.opts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	ul,
	ol {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 0.3rem;
	}
	/* The choices are the cards themselves; the checkbox covers each one, so a click or a key toggles it. */
	.pick {
		grid-template-columns: repeat(auto-fill, minmax(5.2rem, 1fr));
		gap: var(--space-3);
	}
	.pick label {
		position: relative;
		display: grid;
		gap: 0.3rem;
		justify-items: center;
		cursor: pointer;
	}
	.pick input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
		z-index: 1;
	}
	.face {
		display: block;
		width: 100%;
		border-radius: 0.45rem;
		transition: transform 0.15s;
	}
	.pick input:focus-visible ~ .face {
		outline: 3px solid var(--focus);
		outline-offset: 3px;
	}
	.pick label.on .face {
		outline: 3px solid var(--accent);
		outline-offset: 2px;
		box-shadow: 0 0 18px color-mix(in srgb, var(--accent) 50%, transparent);
		transform: translateY(-0.2rem);
	}
	.nm {
		max-width: 100%;
		font-size: var(--text-xs);
		line-height: 1.25;
		text-align: center;
		color: var(--text);
	}
	.pick label.on .nm {
		font-weight: 700;
	}
	.order li {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.order li span {
		flex: 1;
	}
	fieldset {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		display: grid;
		gap: 0.35rem;
	}
	.dmg {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: var(--space-2);
	}
	.dmg input {
		width: 4.5rem;
		min-height: 2.3rem;
		padding: 0.2rem 0.5rem;
		font: inherit;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
	}
	.chip {
		min-height: 2.75rem;
		padding: 0.2rem 0.75rem;
		font: inherit;
		font-size: var(--text-sm);
		color: var(--text);
		background: var(--surface-2);
		border: 1px dashed var(--info);
		border-radius: var(--radius-pill);
		cursor: pointer;
	}
	.chip.on {
		border-style: solid;
		border-color: var(--accent);
	}
</style>
