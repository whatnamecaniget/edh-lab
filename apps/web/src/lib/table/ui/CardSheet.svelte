<script lang="ts">
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Dialog from "$lib/components/Dialog.svelte";
import ManaCost from "$lib/components/ManaCost.svelte";
import type { BoardCtx } from "./board.svelte";
import { cardImageSrc, cardName, reasonText } from "./model";
import RulesText from "./RulesText.svelte";

let { ctx }: { ctx: BoardCtx } = $props();

const getOpen = () => ctx.sheet !== null;
const setOpen = (v: boolean) => {
  if (!v) ctx.sheet = null;
};

const at = $derived(ctx.sheet !== null ? ctx.byId.get(ctx.sheet) : undefined);
const card = $derived(at?.card ?? null);
const info = $derived(ctx.infoOf(card));
const name = $derived(cardName(card));
const land = $derived(ctx.sheet !== null && ctx.lands.has(ctx.sheet));
const landHint = $derived(ctx.legal?.lands.find((l) => l.card === ctx.sheet));
const casts = $derived(ctx.sheet !== null ? (ctx.casts.get(ctx.sheet) ?? []) : []);
const abilities = $derived(ctx.sheet !== null ? (ctx.abilities.get(ctx.sheet) ?? []) : []);
const mine = $derived(!!card && card.controller === ctx.view?.you);
/** "{T}: Add {G}", "+1: Draw a card", cut to a readable length. */
const abilityLabel = (a: { cost: string; text: string; kind: string }): string => {
  const text =
    a.text.length > 48
      ? `${a.text
          .slice(0, 46)
          .replace(/\{[^}]*$/, "")
          .trimEnd()}…`
      : a.text;
  return a.cost ? `${a.cost}: ${text}` : text || (a.kind === "mana" ? "Tap for mana" : "Activate");
};
const previewNames = (ids: readonly number[]) => ids.map((id) => cardName(ctx.byId.get(id)?.card)).join(", ");

async function playLand(): Promise<void> {
  const id = ctx.sheet;
  if (id === null) return;
  ctx.sheet = null;
  await ctx.send({ type: "playLand", card: id, ...(landHint?.face ? { face: landHint.face } : {}) });
}
</script>

<Dialog bind:open={getOpen, setOpen} title={name}>
	{#if card}
		<div class="sheet" data-testid="card-sheet">
			<div class="img">
				{#if card.face}<Card {name} type={info?.type ?? ""} src={cardImageSrc(card, info)} priority />{:else}<p>A face-down card.</p>{/if}
			</div>
			<div class="side">
				{#if info}
					<p class="type">{info.type}{info.pow !== undefined ? `, ${info.pow}/${info.tou}` : ""}{info.loy ? `, loyalty ${info.loy}` : ""}</p>
					{#if info.mc}<ManaCost cost={info.mc} />{/if}
					<p class="text"><RulesText text={info.text} /></p>
				{/if}
				<div class="acts">
					{#if land}<Button variant="primary" onclick={() => void playLand()}>Play {landHint?.name ?? "land"}</Button>{/if}
					{#each casts as c (c.from + c.face)}
						<div class="act">
							<Button variant={c.castable ? "primary" : "secondary"} disabled={!c.castable || ctx.busy} onclick={() => ctx.startCast(c)}>
								Cast {c.name}{c.from === "command" ? " from the command zone" : c.from === "exile" ? " from exile (airbended)" : ""}
							</Button>
							{#if c.cost}<span class="cost"><ManaCost cost={c.cost} /></span>{/if}
							{#if c.castable && c.preview.length}
								<p class="why">Auto-pay taps {previewNames(c.preview)}.</p>
								<Button variant="ghost" onclick={() => ctx.startCast(c, true)}>Choose what to tap</Button>
							{/if}
							{#if !c.castable}<p class="why no">{reasonText(c.reasons) || "Not now."}</p>{/if}
						</div>
					{/each}
					{#each abilities as a (a.ability)}
						<div class="act">
							<Button variant={a.activatable ? "primary" : "secondary"} disabled={!a.activatable || ctx.busy} onclick={() => ctx.startAbility(a)}>
								<RulesText text={abilityLabel(a)} />
							</Button>
							{#if a.text.length > 48 || a.kind === "manual"}<p class="why"><RulesText text={`${a.cost}: ${a.text}`} />{a.kind === "manual" ? " (resolved by hand)" : ""}</p>{/if}
							{#if !a.activatable}<p class="why no">{reasonText(a.reasons) || "Not now."}</p>{/if}
						</div>
					{/each}
					{#if !land && casts.length === 0 && abilities.length === 0}
						<p class="why">{mine ? (ctx.legal?.pass ? "Nothing to do with this card right now." : "Wait for priority to use this card.") : "Not your card."}</p>
					{/if}
				</div>
			</div>
		</div>
	{/if}
	{#snippet actions()}
		<Button onclick={() => (ctx.sheet = null)}>Close</Button>
	{/snippet}
</Dialog>

<style>
	.sheet {
		display: grid;
		gap: var(--space-4);
		grid-template-columns: minmax(0, 1fr);
		color: var(--text);
	}
	.img {
		width: min(15rem, 70vw);
		justify-self: center;
	}
	.side {
		display: grid;
		gap: var(--space-2);
		align-content: start;
	}
	p {
		margin: 0;
	}
	.type {
		font-weight: 650;
		font-size: var(--text-sm);
	}
	.text {
		white-space: pre-line;
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.acts {
		display: grid;
		gap: var(--space-3);
		padding-top: var(--space-2);
	}
	.act {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.why {
		flex-basis: 100%;
		font-size: var(--text-xs);
		color: var(--muted);
	}
	.why.no {
		color: var(--warn);
	}
	@media (min-width: 640px) {
		.sheet {
			grid-template-columns: 13rem minmax(0, 1fr);
		}
		.img {
			width: 13rem;
		}
	}
</style>
