<script lang="ts">
let {
  width = "100%",
  height = "1rem",
  radius = "var(--radius-sm)",
}: { width?: string; height?: string; radius?: string } = $props();
</script>

<span class="skeleton" style:width style:height style:border-radius={radius} aria-hidden="true"></span>

<style>
	.skeleton {
		display: block;
		background: linear-gradient(100deg, var(--surface-3) 30%, var(--surface-2) 50%, var(--surface-3) 70%);
		background-size: 220% 100%;
		animation: shimmer 1.4s ease-in-out infinite;
	}
	@keyframes shimmer {
		from {
			background-position: 110% 0;
		}
		to {
			background-position: -110% 0;
		}
	}
</style>
