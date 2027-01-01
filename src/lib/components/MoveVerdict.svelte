<script lang="ts">
	import type { GameReview } from '#lib/game-review.svelte.ts';
	import { LABEL_STYLES } from '#lib/labels.ts';
	import { toMoveText } from '#lib/opening.ts';
	import { formatScore, type Reason } from '#lib/review.ts';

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

	function explain(reason: Reason): string {
		const other = lastMove?.color === 'white' ? 'Black' : 'White';
		switch (reason.type) {
			case 'allows-mate':
				return `It lets ${other} force mate in ${reason.moves}.`;
			case 'misses-mate':
				return `It misses a forced mate in ${reason.moves}.`;
			case 'loses-piece':
				return `It lets ${other} take the ${reason.role} on ${reason.square}.`;
			case 'misses-piece':
				return `It misses the chance to take the ${reason.role} on ${reason.square}.`;
		}
	}
</script>

<div aria-live="polite" class="contents">
	{#if verdict && verdict.label !== 'prep' && lastMove}
		<section
			aria-label="The last move"
			class="shrink-0 border-[0.5px] border-white/25 p-3 text-sm text-white/70"
		>
			<p class="flex items-center gap-2">
				<img src={LABEL_STYLES[verdict.label].icon} alt="" class="size-5" />
				<span class="text-white">{lastMove.label}</span>
				<span style:color={LABEL_STYLES[verdict.label].color}>
					{LABEL_STYLES[verdict.label].name}
				</span>
				<span class="ml-auto text-xs whitespace-nowrap text-white/40 tabular-nums">
					{scores.join(' → ')}
				</span>
			</p>
			{#if verdict.reason}
				<p class="mt-2">{explain(verdict.reason)}</p>
			{/if}
			{#if betterText}
				<p class="mt-2">Better was <span class="text-white">{betterText}</span></p>
			{/if}
		</section>
	{/if}
</div>
