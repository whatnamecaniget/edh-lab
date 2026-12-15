<script lang="ts">
import type { BoardCtx } from "./board.svelte";
import CardPick from "./CardPick.svelte";
import type { EffectDecision } from "./decisions";
import LookTop from "./LookTop.svelte";
import ManaChoice from "./ManaChoice.svelte";
import MayChoice from "./MayChoice.svelte";
import ModeChoice from "./ModeChoice.svelte";
import { cardImageSrc, seatName } from "./model";

/**
 * One effect decision of the rules engine (T-172 `effect`: scry, surveil, search, look at the top, choose,
 * mana, "you may", unless, pay, modes) on its own screen. This picks the screen by prompt type and gives it
 * the card that asks, so each one quotes what the card says.
 */
let {
  ctx,
  decision,
  open = $bindable(false),
  onanswered,
}: {
  ctx: BoardCtx;
  decision: EffectDecision;
  open?: boolean;
  /** The answer went through (the screen closes itself unless the engine already asks the next thing). */
  onanswered: (id: string) => void;
} = $props();

/** "Your spell", "Ana's ability". */
function whose(kind: "spell" | "ability", controller: number, view: NonNullable<BoardCtx["view"]>): string {
  return controller === view.you ? `Your ${kind}` : `${seatName(view, controller)}'s ${kind}`;
}

const prompt = $derived(decision.prompt);
const item = $derived(ctx.view?.stack.find((s) => s.id === decision.stack));
const source = $derived(item?.card ?? (item ? (ctx.byId.get(item.source)?.card ?? null) : null));
const info = $derived(ctx.infoOf(source));
const name = $derived(item?.name ?? "");
const frame = $derived({
  title: decision.title,
  kicker: item && ctx.view ? whose(item.kind, item.controller, ctx.view) : "",
  cr: decision.cr ?? "",
  thumb: source?.face ? { name, type: info?.type ?? "", src: cardImageSrc(source, info) } : null,
});
/** The card's own words: "~" is the card's name in oracle text. */
const quote = (text: string): string =>
  name ? text.replaceAll("~", name) : text.replaceAll("~", "this permanent");

async function send(answer: unknown): Promise<void> {
  // The id of the question this screen was answering: the next question may replace `decision` meanwhile.
  const id = decision.id;
  const r = await ctx.answer(id, answer);
  if (r.ok) onanswered(id);
}
</script>

{#if prompt.type === "scry" || prompt.type === "surveil"}
	<LookTop {ctx} {decision} {prompt} {frame} bind:open {send} />
{:else if prompt.type === "search" || prompt.type === "dig" || prompt.type === "choose"}
	<CardPick {ctx} {decision} {prompt} {frame} {quote} bind:open {send} />
{:else if prompt.type === "modes"}
	<ModeChoice {ctx} {decision} {prompt} {frame} {quote} bind:open {send} />
{:else if prompt.type === "mana"}
	<ManaChoice {ctx} {decision} {prompt} {frame} {quote} bind:open {send} />
{:else}
	<MayChoice {ctx} {decision} {prompt} {frame} {quote} bind:open {send} />
{/if}
