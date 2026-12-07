<script lang="ts">
import { onMount } from "svelte";
import { base } from "$app/paths";
import { planImport } from "$lib/collection/plan";
import { CollectionStore } from "$lib/collection/store";
import Banner from "$lib/components/Banner.svelte";
import Button from "$lib/components/Button.svelte";
import Panel from "$lib/components/Panel.svelte";
import { cardData } from "$lib/data/cardData.svelte";
import { DeckStore } from "$lib/deckbuild/store";
import {
  COMMANDERS_KEY,
  clearDemo,
  DEMO_LIST,
  DEMO_MARKER_KEY,
  type DemoMarker,
  DISMISS_KEY,
  loadDemo,
  parseMarker,
} from "./demo";
import { type OnboardingFacts, onboardingState } from "./steps";
import { readStored, removeStored, writeStored } from "./storage";

let ready = $state(false);
let dismissed = $state(false);
let marker = $state.raw<DemoMarker | null>(null);
let facts = $state<OnboardingFacts>({ collectionLines: 0, commandersVisited: false, decks: 0 });
let busy = $state(false);
let note = $state<string | null>(null);

const view = $derived(onboardingState(facts));
const show = $derived(ready && !dismissed && !view.allDone);

const refresh = async () => {
  const collection = new CollectionStore();
  const decks = new DeckStore();
  try {
    const [totals, saved] = await Promise.all([collection.totals(), decks.all()]);
    facts = {
      collectionLines: totals.lines,
      commandersVisited: readStored(COMMANDERS_KEY) === "1",
      decks: saved.length,
    };
  } finally {
    collection.close();
    decks.close();
  }
};

onMount(() => {
  dismissed = readStored(DISMISS_KEY) === "1";
  marker = parseMarker(readStored(DEMO_MARKER_KEY));
  // IndexedDB can be blocked along with localStorage; the steps then show as not done.
  void refresh()
    .catch(() => undefined)
    .then(() => {
      ready = true;
    });
});

const dismiss = () => {
  writeStored(DISMISS_KEY, "1");
  dismissed = true;
};

const visitCommanders = () => writeStored(COMMANDERS_KEY, "1");

const useDemo = async () => {
  busy = true;
  note = null;
  const store = new CollectionStore();
  try {
    await cardData.load();
    if (!cardData.index) throw new Error("Card data is not available yet.");
    const plan = planImport(DEMO_LIST, cardData.index);
    const m = await loadDemo(store, plan.inputs);
    if (m) {
      writeStored(DEMO_MARKER_KEY, JSON.stringify(m));
      marker = m;
    } else {
      note = "You already have cards, so the demo was not loaded.";
    }
    await refresh();
  } catch (e) {
    note = e instanceof Error ? e.message : "Could not load the demo.";
  } finally {
    store.close();
    busy = false;
  }
};

const clear = async () => {
  if (!marker) return;
  busy = true;
  const store = new CollectionStore();
  try {
    await clearDemo(store, marker);
    removeStored(DEMO_MARKER_KEY);
    marker = null;
    await refresh();
  } finally {
    store.close();
    busy = false;
  }
};
</script>

{#if marker}
	<div class="demo" data-testid="demo-banner">
		<Banner tone="info" title="Demo collection">
			These are sample cards, not yours. Your own cards are never removed.
		</Banner>
		<Button size="sm" onclick={clear} loading={busy}>Clear demo</Button>
	</div>
{/if}

{#if show}
	<section class="onboard" aria-labelledby="onboard-title" data-testid="onboarding">
		<header class="head">
			<div>
				<h2 id="onboard-title">Get started</h2>
				<p class="count" data-testid="onboarding-count">{view.doneCount} of {view.steps.length} done</p>
			</div>
			<Button variant="ghost" size="sm" onclick={dismiss}>Dismiss</Button>
		</header>

		<ol class="list">
			{#each view.steps as s, n (s.id)}
				<li data-done={s.done} data-testid="onboarding-step-{s.id}">
					<Panel class="card {s.id === view.nextId ? 'next' : ''}" padded={false}>
						<span class="num" class:done={s.done}>
							{#if s.done}<span aria-hidden="true">✓</span><span class="sr">Done: step {n + 1}</span>{:else}<span aria-hidden="true">{n + 1}</span><span class="sr">Step {n + 1}</span>{/if}
						</span>
						<h3>{s.title}</h3>
						<p>{s.text}</p>
						<div class="actions">
							<Button
								size="sm"
								variant={s.id === view.nextId ? "primary" : "secondary"}
								href="{base}{s.href}"
								onclick={s.id === "commander" ? visitCommanders : undefined}
							>
								{s.done ? "Open" : "Start"}
							</Button>
							{#if s.id === "import" && !s.done}
								<Button size="sm" variant="ghost" onclick={useDemo} loading={busy}>Try a demo collection</Button>
							{/if}
						</div>
					</Panel>
				</li>
			{/each}
		</ol>
		{#if note}<p class="note" role="status">{note}</p>{/if}
	</section>
{/if}

<style>
	.demo {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		margin-top: var(--space-5);
	}
	.demo :global(.banner) {
		flex: 1 1 18rem;
	}
	.onboard {
		margin-top: clamp(2rem, 5vw, 3.5rem);
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: var(--space-3);
		margin-bottom: var(--space-4);
	}
	h2 {
		margin: 0;
		font-size: 1.5rem;
		font-weight: 600;
	}
	.count {
		margin: 0.15rem 0 0;
		color: var(--muted);
		font-size: 0.92rem;
	}
	.list {
		display: grid;
		gap: 0.9rem;
		list-style: none;
		padding: 0;
		margin: 0;
	}
	@media (min-width: 720px) {
		.list {
			grid-template-columns: repeat(3, 1fr);
		}
	}
	li {
		display: flex;
	}
	li :global(.card) {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		width: 100%;
		padding: 1.15rem 1.2rem 1.25rem;
	}
	li :global(.card.next) {
		border-color: var(--accent);
	}
	li[data-done="true"] h3 {
		color: var(--muted);
	}
	.num {
		display: inline-grid;
		place-items: center;
		width: 2.1rem;
		height: 2.1rem;
		border-radius: 999px;
		font-family: var(--font-display);
		font-weight: 650;
		color: var(--text);
		border: 1px solid var(--line-strong);
		background: var(--surface-2);
	}
	.num.done {
		color: var(--accent-ink);
		background: linear-gradient(145deg, var(--accent-strong), var(--accent));
		border-color: transparent;
	}
	:global(:root[data-theme="light"]) .num.done {
		color: #fff;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	h3 {
		margin: 0.3rem 0 0;
		font-size: 1.2rem;
		font-weight: 600;
	}
	p {
		margin: 0;
		color: var(--muted);
		font-size: 0.92rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: auto;
		padding-top: var(--space-3);
	}
	.note {
		margin-top: var(--space-3);
	}
</style>
