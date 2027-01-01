<script lang="ts">
	import type { GameReview } from '#lib/game-review.svelte.ts';
	import { formatScore, whiteChances } from '#lib/review.ts';

	let { review }: { review: GameReview } = $props();

	const score = $derived.by(() => {
		// The starting position says nothing about the game.
		if (!review.retry && !review.started) return { chances: 50, text: '' };
		const { evaluation, position } = review.retry ?? review;
		if (!evaluation) return undefined;
		const [{ score }] = evaluation.lines;
		return {
			chances: whiteChances(score, position.turn),
			text: formatScore(score, position.turn)
		};
	});
	// Stays where it is while the engine looks at a new position.
	let last = { chances: 50, text: '' };
	const shown = $derived.by(() => {
		if (score) last = score;
		return last;
	});
	const label = $derived(shown.text ? `Evaluation: ${shown.text}` : 'Evaluation');
</script>

<div
	role="img"
	aria-label={label}
	title={label}
	class={[
		'absolute inset-y-0 right-full mr-1 flex w-2 bg-white/15',
		review.game.side === 'white' ? 'flex-col-reverse' : 'flex-col'
	]}
>
	<div
		class="bg-white/80 transition-[height] duration-500 ease-out motion-reduce:transition-none"
		style:height={`${shown.chances}%`}
	></div>
	<div class="absolute inset-x-0 top-1/2 h-px bg-violet-500"></div>
</div>
