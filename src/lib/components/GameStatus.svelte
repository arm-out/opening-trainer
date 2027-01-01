<script lang="ts">
	import EvaluationGraph from '#lib/components/EvaluationGraph.svelte';
	import type { GameReview } from '#lib/game-review.svelte.ts';

	let { review, ondone }: { review: GameReview; ondone: () => void } = $props();

	const prepLength = $derived(review.prep.moves.length);

	const buttonClass =
		'cursor-pointer text-white/70 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60';
</script>

<EvaluationGraph {review} />
<div class="mt-2 flex min-h-5 flex-wrap items-center gap-x-3 text-xs text-white/50">
	<span class="mr-auto">
		{#if review.trying}
			Trying moves
		{:else if review.error}
			<span class="text-red-300">{review.error}</span>
		{:else if !review.done}
			Reviewing… {Math.floor(review.progress * 100)}%
		{:else if review.atEnd}
			End of the game
		{:else}
			<button type="button" class={buttonClass} onclick={() => review.browse(1)}>
				<span class="pointer-coarse:hidden">Press Space for the next move</span>
				<span class="hidden pointer-coarse:inline">Next move</span>
			</button>
		{/if}
	</span>
	{#if review.trying}
		<button type="button" class={buttonClass} onclick={() => review.goTo(review.ply)}>
			Back to the game
		</button>
	{:else}
		{#if review.started}
			<button type="button" class={buttonClass} onclick={() => review.goTo(0)}>Start</button>
		{/if}
		{#if prepLength > 0 && !review.atPrepEnd}
			<button type="button" class={buttonClass} onclick={() => review.goTo(prepLength)}>
				End of prep
			</button>
		{/if}
		{#if review.nextMistake !== undefined && review.nextMistake !== review.ply}
			<button
				type="button"
				class={buttonClass}
				onclick={() => review.goTo(review.nextMistake ?? review.ply)}
			>
				Next mistake
			</button>
		{/if}
	{/if}
	<button type="button" class={buttonClass} onclick={ondone}>Done</button>
</div>
