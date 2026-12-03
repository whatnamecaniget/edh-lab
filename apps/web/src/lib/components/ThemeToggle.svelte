<script lang="ts">
import { onMount } from "svelte";
import { initTheme, theme, toggleTheme } from "$lib/theme";
import Icon from "./Icon.svelte";

onMount(() => {
	initTheme();
});

const label = $derived(
	`Switch to ${$theme === "dark" ? "light" : "dark"} theme`,
);
</script>

<button type="button" class="icon-btn" aria-label={label} title={label} onclick={() => toggleTheme($theme)}>
	<Icon name={$theme === 'dark' ? 'sun' : 'moon'} size={19} />
</button>
