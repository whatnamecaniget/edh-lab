<script lang="ts">
import type { Evidence } from "@edh-lab/core";
import { base } from "$app/paths";
import Chip from "$lib/components/Chip.svelte";

let {
  text,
  evidence,
  badge,
  name,
  art,
  label,
}: {
  text: string;
  evidence: Evidence[];
  badge?: { label: string; tone: "neutral" | "accent" | "info" | "success" | "warn" | "danger" } | undefined;
  /** Opponent display name, shown above the text. */
  name?: string | undefined;
  /** Opponent commander image (Scryfall CDN, unaltered). */
  art?: string | undefined;
  /** Turns a deck id into a name. */
  label: (id: string) => string;
} = $props();

let artFailed = $state(false);
const pct = (x: number): string => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;
const range = (iv: [number, number]): string => `${pct(iv[0])} to ${pct(iv[1])}`;
const POD_LIST = 12;

function lines(e: Evidence): string[] {
  const out: string[] = [];
  const who = e.deck ? label(e.deck) : "";
  if (e.kind === "feature") {
    out.push(
      `Model term: ${e.feature ?? "unknown"}${who ? ` for ${who}` : ""}. From the matchup model, not from games.`,
    );
    return out;
  }
  if (e.games !== undefined) {
    const winner = e.winsOf ? (e.winsOf === "opponents" ? "other decks" : label(e.winsOf)) : "";
    const head = e.kind === "stats" ? "Forge" : "Pods";
    const share = e.wins !== undefined && e.games > 0 ? ` (${pct(e.wins / e.games)})` : "";
    out.push(
      `${head}${who && e.kind === "stats" ? ` against ${who}` : ""}: ${e.wins ?? 0} wins${winner ? ` by ${winner}` : ""} in ${e.games} games${share}.`,
    );
  }
  if (e.interval) out.push(`95% interval ${range(e.interval)}.`);
  if (e.baseline !== undefined) out.push(`Fair share ${pct(e.baseline)}.`);
  if (e.meanTurn !== undefined) {
    out.push(
      `Mean winning turn ${e.meanTurn.toFixed(1)}${e.turnInterval ? ` (95% interval ${e.turnInterval[0].toFixed(1)} to ${e.turnInterval[1].toFixed(1)})` : ""}.`,
    );
  }
  return out;
}

/** Pod ids shown (the rest are counted); each links to its replay, which exists only for sampled games. */
const shown = (ids: string[]): string[] => ids.slice(0, POD_LIST);
const more = (ids: string[]): number => Math.max(0, ids.length - POD_LIST);
const replayHref = (id: string): string => `${base}/lab/replay/?id=${encodeURIComponent(id)}`;
</script>

{#snippet pods(title: string, ids: string[])}
	<span class="l pods" data-testid="pod-links">{title}:
		{#each shown(ids) as id, k (id)}<a href={replayHref(id)}>{id}</a>{k < shown(ids).length - 1 ? ", " : ""}{/each}{#if more(ids) > 0} and {more(ids)} more{/if}.</span>
{/snippet}

<li class="claim" data-testid="claim">
	<div class="top">
		{#if name !== undefined}
			<span class="art" aria-hidden="true">
				{#if art && !artFailed}
					<img src={art} alt="" loading="lazy" onerror={() => (artFailed = true)} />
				{:else}
					<span class="ph">{name.slice(0, 1)}</span>
				{/if}
			</span>
		{/if}
		<div class="main">
			{#if name !== undefined}<p class="opp">{name}</p>{/if}
			<p class="text">{text}</p>
			{#if badge}<p class="badges"><Chip tone={badge.tone}>{badge.label}</Chip></p>{/if}
		</div>
	</div>
	<details class="ev">
		<summary>Evidence</summary>
		<ul>
			{#each evidence as e, i (i)}
				<li>
					{#each lines(e) as l (l)}<span class="l">{l}</span>{/each}
					{#if e.wonPodIds && e.wonPodIds.length > 0}{@render pods("Won pods", e.wonPodIds)}
					{:else if e.podIds && e.podIds.length > 0}{@render pods("Pods", e.podIds)}{/if}
				</li>
			{/each}
		</ul>
	</details>
</li>

<style>
	.claim { display: grid; gap: var(--space-2); padding: var(--space-3) 0; border-top: 1px solid var(--line); }
	.claim:first-child { border-top: 0; padding-top: 0; }
	.top { display: flex; gap: var(--space-3); align-items: flex-start; }
	.art { flex: none; width: 3rem; height: 3rem; border-radius: var(--radius-md); overflow: hidden; background: var(--surface-3); border: 1px solid var(--line-strong); display: grid; place-items: center; }
	.art img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 20%; transform: scale(1.9); transform-origin: 50% 24%; }
	.ph { font-family: var(--font-display); font-weight: 600; color: var(--muted); }
	.main { display: grid; gap: 0.2rem; min-width: 0; }
	.opp { margin: 0; font-weight: 650; overflow-wrap: anywhere; }
	.text { margin: 0; overflow-wrap: anywhere; }
	.badges { margin: 0.15rem 0 0; display: flex; gap: var(--space-2); flex-wrap: wrap; }
	.ev summary { cursor: pointer; font-size: var(--text-sm); color: var(--accent-strong); font-weight: 600; width: max-content; }
	.ev ul { list-style: none; margin: var(--space-2) 0 0; padding: var(--space-3); display: grid; gap: var(--space-2); background: var(--surface-2); border-radius: var(--radius-md); font-size: var(--text-sm); color: var(--muted); }
	.ev li { display: flex; flex-wrap: wrap; gap: 0 0.4rem; }
	.pods a { color: var(--accent-strong); text-decoration: underline; }
	.pods { overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
</style>
