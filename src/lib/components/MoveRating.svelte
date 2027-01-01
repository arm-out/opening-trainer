<script lang="ts">
	import { LABEL_STYLES } from '#lib/labels.ts';
	import type { OpeningMove } from '#lib/opening.ts';
	import type { Label } from '#lib/review.ts';

	let { move, label }: { move: OpeningMove; label: Label } = $props();

	const { name, color, icon } = $derived(LABEL_STYLES[label]);
</script>

<img src={icon} alt="" class="size-5" />
<span class="text-white">{move.label}</span>
<span style:color>{name}</span>
