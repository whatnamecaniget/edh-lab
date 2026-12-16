<script lang="ts">
/** The sign of a pile on the table (command zone, graveyard, exile), drawn next to its count. Decoration. */
let { kind }: { kind: "command" | "graveyard" | "exile" } = $props();
const PATHS = {
  command: "M2 12.5h12l1-7.2-3.6 2.9L8 3 4.6 8.2 1 5.3z",
  graveyard: "M4 13.5V7a4 4 0 018 0v6.5h1.5V15h-11v-1.5zM7.3 6v1.4H6v1.3h1.3V11h1.4V8.7H10V7.4H8.7V6z",
  exile:
    "M8 1.5a6.5 6.5 0 110 13 6.5 6.5 0 010-13zm0 1.6a4.9 4.9 0 00-3.9 7.9l6.9-6.9A4.9 4.9 0 008 3.1zm3.9 1.9L5 11.9A4.9 4.9 0 0011.9 5z",
};
</script>

<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d={PATHS[kind]} fill-rule="evenodd" /></svg>

<style>
	svg {
		flex: none;
		width: 0.95rem;
		height: 0.95rem;
		fill: currentColor;
	}
</style>
