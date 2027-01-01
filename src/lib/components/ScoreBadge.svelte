<script lang="ts">
	import type { Score } from '#lib/engine.ts';
	import { formatScore, whiteChances } from '#lib/review.ts';
	import type { Color } from 'chessops/types';
	import type { ClassValue } from 'svelte/elements';

	interface Props {
		/** For the side to move. Missing until it's known. */
		score: Score | undefined;
		turn: Color;
		class?: ClassValue;
	}

	let { score, turn, class: className }: Props = $props();

	const text = $derived(score ? formatScore(score, turn) : '…');
	const color = $derived.by(() => {
		if (!score || text === '0.0') return 'bg-white/15 text-white';
		return whiteChances(score, turn) > 50
			? 'bg-white text-black'
			: 'bg-black text-white ring-1 ring-white/35 ring-inset';
	});
</script>

<span class={['inline-block rounded-xs text-center font-medium tabular-nums', color, className]}>
	{text}
</span>
