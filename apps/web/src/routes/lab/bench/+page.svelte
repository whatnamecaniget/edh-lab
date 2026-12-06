<script lang="ts">
import { onDestroy } from "svelte";
import Button from "$lib/components/Button.svelte";
import PageHead from "$lib/components/PageHead.svelte";
import type { RunnerHolder } from "$lib/goldfish/runner-holder";
import { createAnnouncer } from "$lib/goldfish/throttle";
import { loadChunk, staleMessage } from "$lib/stale";

const GAMES = 100_000;

let running = $state(false);
let games = $state(0);
let gamesPerMin = $state(0);
let poolSize = $state(0);
let seconds = $state(0);
let error = $state("");
/** What the live region says: throttled while running, the result at the end. */
let announcement = $state("");

const announcer = createAnnouncer<string>((text) => {
  announcement = text;
});
let holder: RunnerHolder | null = null;
let destroyed = false;
onDestroy(() => {
  destroyed = true;
  announcer.cancel();
  holder?.dispose();
});

async function start(): Promise<void> {
  running = true;
  error = "";
  games = 0;
  gamesPerMin = 0;
  announcement = "";
  let mods: [
    typeof import("@edh-lab/core"),
    typeof import("$lib/goldfish/runner"),
    typeof import("$lib/goldfish/runner-holder"),
  ];
  try {
    mods = await loadChunk(() =>
      Promise.all([
        import("@edh-lab/core"),
        import("$lib/goldfish/runner"),
        import("$lib/goldfish/runner-holder"),
      ]),
    );
  } catch (e) {
    error = e instanceof Error ? staleMessage(e.message) : "Run failed";
    running = false;
    return;
  }
  const [
    { compileDeck, resolveOptions, syntheticBenchCombos, syntheticBenchDeck },
    { createGoldfishRunner, defaultPoolSize },
    { createRunnerHolder },
  ] = mods;
  if (destroyed) return;
  holder ??= createRunnerHolder(createGoldfishRunner);
  const runner = holder.get();
  if (!runner) return;
  poolSize = defaultPoolSize();
  const deck = compileDeck(syntheticBenchDeck(), { combos: syntheticBenchCombos() });
  const opts = resolveOptions({ games: GAMES, seed: 1, maxTurns: 10 });
  const t0 = performance.now();
  try {
    await runner.run(deck, opts, (p) => {
      games = p.games;
      gamesPerMin = Math.round(p.gamesPerMin);
      announcer.push(`${p.games.toLocaleString("en")} of ${GAMES.toLocaleString("en")} games`);
    });
    seconds = (performance.now() - t0) / 1000;
    gamesPerMin = Math.round(GAMES / (seconds / 60));
    announcer.final(
      `Benchmark finished: ${GAMES.toLocaleString("en")} games, ${gamesPerMin.toLocaleString("en")} games a minute.`,
    );
  } catch (e) {
    error = e instanceof Error ? staleMessage(e.message) : "Run failed";
    if (!destroyed) announcer.final(`Benchmark failed: ${error}`);
  } finally {
    runner.dispose();
    running = false;
  }
}
</script>

<PageHead title="Goldfish benchmark" lede="Plays {GAMES.toLocaleString('en')} games of a fixed test deck to measure simulator speed." />
<div class="flex flex-col items-start gap-3">
	<Button variant="primary" loading={running} onclick={start}>Run benchmark</Button>
	<p>
		<span data-testid="games">{games.toLocaleString('en')}</span> of {GAMES.toLocaleString('en')} games
		{#if poolSize}· {poolSize} workers{/if}
	</p>
	<p class="visually-hidden" role="status" data-testid="bench-status">{announcement}</p>
	{#if !running && seconds > 0 && !error}
		<p>
			<strong data-testid="gpm">{gamesPerMin}</strong> games/min
			(<span data-testid="seconds">{seconds.toFixed(1)}</span> s)
		</p>
	{/if}
	{#if error}<p role="alert" data-testid="error">{error}</p>{/if}
</div>

<style>
	.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; margin: 0; }
</style>
