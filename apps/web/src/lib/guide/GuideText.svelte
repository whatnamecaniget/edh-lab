<script lang="ts">
import CardRef from "./CardRef.svelte";
import { splitCardRefs } from "./model";

/** Text with `[[Card Name]]` references shown as hover/tap card images. */
let { text, images }: { text: string; images: ReadonlyMap<string, string> } = $props();
const segments = $derived(splitCardRefs(text));
const imageOf = (name: string): string | undefined =>
  images.get(name) ?? images.get(name.split(" // ")[0] ?? name);
</script>

{#each segments as s}{#if s.kind === "card"}<CardRef name={s.name} src={imageOf(s.name)} />{:else}{s.text}{/if}{/each}
