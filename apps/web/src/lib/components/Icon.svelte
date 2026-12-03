<script lang="ts">
type Name =
	| "collection"
	| "commanders"
	| "decks"
	| "pod"
	| "lab"
	| "home"
	| "sun"
	| "moon";
let { name, size = 22 }: { name: Name; size?: number } = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.7"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	{#if name === 'collection'}
		<rect x="4" y="6.5" width="11" height="14" rx="2" />
		<path d="M8 3.5h9.5a2 2 0 0 1 2 2V16" />
		<path d="M7.5 11h4M7.5 14h2.5" />
	{:else if name === 'commanders'}
		<path d="M4 8l3.6 3.2L12 5l4.4 6.2L20 8l-1.6 10H5.6z" />
		<path d="M6 21h12" />
	{:else if name === 'decks'}
		<rect x="3.5" y="8" width="10" height="13" rx="2" transform="rotate(-8 8.5 14.5)" />
		<rect x="10.5" y="3.5" width="10" height="13" rx="2" transform="rotate(8 15.5 10)" />
	{:else if name === 'pod'}
		<circle cx="12" cy="12" r="3" />
		<circle cx="12" cy="4.2" r="1.7" />
		<circle cx="12" cy="19.8" r="1.7" />
		<circle cx="4.2" cy="12" r="1.7" />
		<circle cx="19.8" cy="12" r="1.7" />
	{:else if name === 'lab'}
		<path d="M9.5 3.5h5M10.5 3.5v6L5 19a1.5 1.5 0 0 0 1.3 2.2h11.4A1.5 1.5 0 0 0 19 19l-5.5-9.5v-6" />
		<path d="M7.8 15h8.4" />
	{:else if name === 'home'}
		<path d="M4 11l8-6.5L20 11v8.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
	{:else if name === 'sun'}
		<circle cx="12" cy="12" r="4" />
		<path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
	{:else if name === 'moon'}
		<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />
	{/if}
</svg>
