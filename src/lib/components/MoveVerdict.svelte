<script lang="ts">
	import MoveRating from '#lib/components/MoveRating.svelte';
	import type { GameReview } from '#lib/game-review.svelte.ts';
	import { explain } from '#lib/labels.ts';
	import { toMoveText } from '#lib/opening.ts';
	import { formatScore } from '#lib/review.ts';

	let { review }: { review: GameReview } = $props();

	const { verdict, better, lastMove, ply } = $derived(review);

	const scores = $derived(
		[ply - 1, ply].map((ply) => {
			const score = review.evaluations[ply]?.lines[0].score;
			const { turn } = review.moves[ply - 1]?.after ?? review.game.opening.start;
			return score && formatScore(score, turn);
		})
	);
	const betterText = $derived(
		better.length > 0 &&
			toMoveText(
				review.moves[ply - 2]?.after ?? review.game.opening.start,
				// Enough to show the idea.
				better.slice(0, 5)
			)
	);
</script>

<div aria-live="polite" class="contents">
	{#if verdict && verdict.label !== 'prep' && lastMove}
		<section
			aria-label="The last move"
			class="shrink-0 border-[0.5px] border-white/25 p-3 text-sm text-white/70"
		>
			<p class="flex items-center gap-2">
				<MoveRating move={lastMove} label={verdict.label} />
				<span class="ml-auto text-xs whitespace-nowrap text-white/40 tabular-nums">
					{scores.join(' → ')}
				</span>
			</p>
			{#if verdict.reason}
				<p class="mt-2">{explain(verdict.reason, lastMove.color)}</p>
			{/if}
			{#if betterText}
				<p class="mt-2">Better was <span class="text-white">{betterText}</span></p>
			{/if}
			{#if review.done && review.mistakes.includes(ply - 1)}
				<button
					type="button"
					class="mt-2 cursor-pointer text-xs underline hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
					onclick={() => review.startRetry(ply - 1)}
				>
					Retry from here
				</button>
			{/if}
		</section>
	{/if}
</div>
