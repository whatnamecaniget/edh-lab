<script lang="ts">
import { base } from "$app/paths";
import Browser from "$lib/collection-view/Browser.svelte";
import Button from "$lib/components/Button.svelte";
import DataGate from "$lib/components/DataGate.svelte";
import PageHead from "$lib/components/PageHead.svelte";
</script>

<PageHead title="Collection" lede="Every card you own, with what it is worth." />
<p class="actions"><Button variant="secondary" size="sm" href="{base}/collection/import/">Import or back up</Button></p>
<DataGate>
	<Browser />
</DataGate>

<style>
	.actions {
		margin: 0 0 var(--space-4);
	}
</style>
