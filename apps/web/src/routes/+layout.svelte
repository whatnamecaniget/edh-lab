<script lang="ts">
import "../app.css";
import "mana-font/css/mana.css";
import { onMount } from "svelte";
import { base } from "$app/paths";
import { page } from "$app/state";
import Icon from "$lib/components/Icon.svelte";
import ThemeToggle from "$lib/components/ThemeToggle.svelte";
import UpdateBanner from "$lib/components/UpdateBanner.svelte";
import { loadManaFont } from "$lib/mana-font";

let { children } = $props();

onMount(loadManaFont);

const links = [
  { href: "/collection/", label: "Collection", icon: "collection" },
  { href: "/commanders/", label: "Commanders", icon: "commanders" },
  { href: "/decks/", label: "Decks", icon: "decks" },
  { href: "/pod/", label: "Pod", icon: "pod" },
  { href: "/lab/", label: "Lab", icon: "lab" },
] as const;

const path = $derived(page.url.pathname);
const isCurrent = (href: string) => path === `${base}${href}` || path === `${base}${href.slice(0, -1)}`;
</script>

<a class="skip-link" href="#main">Skip to content</a>

<header class="site-header">
	<a class="brand" href="{base}/" aria-label="EDH Lab home">
		<span class="brand-mark" aria-hidden="true">
			<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5l2.7 6.3 6.8.6-5.2 4.5 1.6 6.7L12 17.1l-5.9 3.5 1.6-6.7L2.5 9.4l6.8-.6z" /></svg>
		</span>
		<span>EDH Lab</span>
	</a>
	<ThemeToggle />
</header>

<nav class="site-nav" aria-label="Main">
	<ul>
		{#each links as l (l.href)}
			<li>
				<a class="nav-link" href="{base}{l.href}" aria-current={isCurrent(l.href) ? 'page' : undefined}>
					<span class="nav-icon"><Icon name={l.icon} /></span>
					<span>{l.label}</span>
				</a>
			</li>
		{/each}
	</ul>
</nav>

<main id="main" class="page" tabindex="-1">
	<UpdateBanner />
	<div class="page-inner">
		{@render children()}
	</div>
</main>
