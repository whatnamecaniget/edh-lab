<script lang="ts">
let { title, lede }: { title: string; lede: string } = $props();
</script>

<svelte:head><title>{title} | EDH Lab</title></svelte:head>
<h1 class="page-title">{title}</h1>
<p class="page-lede">{lede}</p>
