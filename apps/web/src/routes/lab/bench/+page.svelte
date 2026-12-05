<script lang="ts">
import Button from "$lib/components/Button.svelte";
import PageHead from "$lib/components/PageHead.svelte";

const GAMES = 100_000;

let running = $state(false);
let games = $state(0);
let gamesPerMin = $state(0);
let poolSize = $state(0);
let seconds = $state(0);
let error = $state("");

async function start(): Promise<void> {
  running = true;
  error = "";
  games = 0;
  gamesPerMin = 0;
  const [
    { compileDeck, resolveOptions, syntheticBenchCombos, syntheticBenchDeck },
    { createGoldfishRunner, defaultPoolSize },
  ] = await Promise.all([import("@edh-lab/core"), import("$lib/goldfish/runner")]);
  const runner = createGoldfishRunner();
  poolSize = defaultPoolSize();
  const deck = compileDeck(syntheticBenchDeck(), { combos: syntheticBenchCombos() });
  const opts = resolveOptions({ games: GAMES, seed: 1, maxTurns: 10 });
  const t0 = performance.now();
  try {
    await runner.run(deck, opts, (p) => {
      games = p.games;
      gamesPerMin = Math.round(p.gamesPerMin);
    });
    seconds = (performance.now() - t0) / 1000;
    gamesPerMin = Math.round(GAMES / (seconds / 60));
  } catch (e) {
    error = e instanceof Error ? e.message : "Run failed";
  } finally {
    runner.dispose();
    running = false;
  }
}
</script>

<PageHead title="Goldfish benchmark" lede="Plays {GAMES.toLocaleString('en')} games of a fixed test deck to measure simulator speed." />
<div class="flex flex-col items-start gap-3">
	<Button variant="primary" loading={running} onclick={start}>Run benchmark</Button>
	<p role="status" aria-live="polite">
		<span data-testid="games">{games.toLocaleString('en')}</span> of {GAMES.toLocaleString('en')} games
		{#if poolSize}· {poolSize} workers{/if}
	</p>
	{#if !running && seconds > 0 && !error}
		<p>
			<strong data-testid="gpm">{gamesPerMin}</strong> games/min
			(<span data-testid="seconds">{seconds.toFixed(1)}</span> s)
		</p>
	{/if}
	{#if error}<p role="alert" data-testid="error">{error}</p>{/if}
</div>
