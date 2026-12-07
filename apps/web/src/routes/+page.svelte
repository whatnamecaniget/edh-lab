<script lang="ts">
import { base } from "$app/paths";
import { showcase } from "$lib/cards";
import Button from "$lib/components/Button.svelte";
import Card from "$lib/components/Card.svelte";
import Panel from "$lib/components/Panel.svelte";
import Onboarding from "$lib/onboarding/Onboarding.svelte";

const steps = [
  {
    href: "/collection/",
    title: "Import collection",
    text: "Paste a list or upload a CSV. Nothing leaves your browser.",
  },
  {
    href: "/commanders/",
    title: "Find commanders",
    text: "See which ones you can build now and what the rest would cost.",
  },
  {
    href: "/decks/",
    title: "Build",
    text: "Fill the deck from your cards, then add the cheapest upgrades.",
  },
  {
    href: "/lab/",
    title: "Test in pod lab",
    text: "Goldfish it, then play it against three other decks.",
  },
] as const;
</script>

<svelte:head><title>EDH Lab: build Commander decks from the cards you own</title></svelte:head>

<div class="hero">
	<div>
		<h1 class="hero-title">Build Commander decks from the cards you already own.</h1>
		<p class="hero-lede">
			Track your collection, find the commanders you are closest to building, and test the deck at a
			simulated table before you sleeve a single card.
		</p>
		<div class="hero-actions">
			<Button variant="primary" href="{base}/collection/">Import your collection</Button>
			<Button href="{base}/commanders/">Browse commanders</Button>
		</div>
	</div>

	<ul class="fan" aria-label="Example commanders">
		{#each showcase as card, idx (card.name)}
			{@const i = idx - 2}
			<li class="fan-card" style="--i:{i}; --n:{idx}; --z:{10 - Math.abs(i)}">
				<Card name={card.name} type={card.type} colors={card.colors} src={card.image} priority />
			</li>
		{/each}
	</ul>
</div>

<Onboarding />

<section class="start" aria-labelledby="start-title">
	<h2 id="start-title" class="start-title">Four steps from binder to table</h2>
	<ol class="steps">
		{#each steps as s, n (s.href)}
			<li>
				<Panel class="step" padded={false} href="{base}{s.href}">
					<span class="step-num" aria-hidden="true">{n + 1}</span>
					<h3>{s.title}</h3>
					<p>{s.text}</p>
				</Panel>
			</li>
		{/each}
	</ol>
</section>

<style>
	.hero-title {
		margin: 0;
		font-size: var(--text-hero);
		font-weight: 560;
		line-height: 1.04;
		max-width: 16ch;
	}
	.hero-lede {
		margin: 1.4rem 0 2rem;
		max-width: 32rem;
		font-size: 1.08rem;
		color: var(--muted);
	}
	.hero-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
	}
	.fan {
		list-style: none;
		padding: 0;
	}
	.start {
		margin-top: clamp(3rem, 7vw, 5.5rem);
	}
	.start-title {
		margin: 0 0 1.25rem;
		font-size: 1.5rem;
		font-weight: 600;
	}
</style>
