<script lang="ts">
import "keyrune/css/keyrune.css";

type Rarity = "common" | "uncommon" | "rare" | "mythic";

let {
  set,
  rarity,
  name,
}: { set: string; rarity?: Rarity; name?: string } = $props();
</script>

<i
	class="ss ss-{set.toLowerCase()} {rarity ? `ss-${rarity}` : ''} ss-grad"
	role="img"
	aria-label={name ? `${name} set symbol` : `${set.toUpperCase()} set symbol`}
></i>
