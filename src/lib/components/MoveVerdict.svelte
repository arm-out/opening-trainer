<script lang="ts">
	import MoveRating from '#lib/components/MoveRating.svelte';
	import ScoreBadge from '#lib/components/ScoreBadge.svelte';
	import type { GameReview } from '#lib/game-review.svelte.ts';
	import { describePurpose, explain, praise } from '#lib/explain.ts';
	import TimeSpent from '#lib/components/TimeSpent.svelte';
	import { toMoveText } from '#lib/opening.ts';
	import { hasBetterMove, isMistake } from '#lib/review.ts';

	let { review }: { review: GameReview } = $props();

	const { verdict, better, proof, line, lastMove, ply } = $derived(review);

	const scores = $derived(
		[ply - 1, ply].map((ply) => {
			const score = review.evaluations[ply]?.lines[0].score;
			const { turn } = review.moves[ply - 1]?.after ?? review.game.opening.start;
			return { score, turn };
		})
	);
	const reason = $derived(verdict?.reason);
	/** The whole lines are only needed when there's nothing to say about them. */
	const betterText = $derived(
		// The explanation of a missed win already has the move.
		better.length > 0 && reason?.type !== 'misses' && reason?.type !== 'misses-threat'
			? toMoveText(
					review.moves[ply - 2]?.after ?? review.game.opening.start,
					better.slice(0, reason ? 1 : 5)
				)
			: ''
	);
	const purposeText = $derived(
		verdict?.purpose && lastMove
			? describePurpose(verdict.purpose, lastMove.color, { user: review.game.side })
			: ''
	);
	const replyText = $derived(proof && !reason ? toMoveText(review.position, proof.moves) : '');

	const linkClass =
		'cursor-pointer text-xs underline hover:text-white focus-visible:outline-1 focus-visible:outline-white/60';
</script>

<div aria-live="polite" class="contents">
	{#if verdict && verdict.label !== 'prep' && lastMove}
		<section
			aria-label="The last move"
			class="shrink-0 border-[0.5px] border-white/25 p-3 text-sm text-white/70"
		>
			<p class="flex flex-wrap items-center gap-x-2 gap-y-1">
				<MoveRating move={lastMove} label={verdict.label} />
				<span class="ml-auto text-xs whitespace-nowrap text-white/40 tabular-nums">
					{#if review.rechecking && hasBetterMove(verdict.label)}
						Rechecking…
					{:else}
						<ScoreBadge {...scores[0]} class="min-w-9 px-1" />
						→
						<ScoreBadge {...scores[1]} class="min-w-9 px-1" />
					{/if}
				</span>
			</p>
			{#if review.time}
				<div class="mt-1">
					<TimeSpent time={review.time} mistake={isMistake(verdict.label)} />
				</div>
			{/if}
			{#if reason}
				<p class="mt-2">{explain(reason, lastMove.color, { user: review.game.side })}</p>
			{/if}
			{#if verdict.merit}
				<p class="mt-2">{praise(verdict.merit, lastMove.color, { user: review.game.side })}</p>
			{/if}
			{#if betterText}
				<p class="mt-2">
					<span class="text-green-300">Better was</span>
					<span class="text-white">{betterText}</span>{#if purposeText}{reason
							? `, which ${purposeText}.`
							: `. It ${purposeText}.`}{/if}
				</p>
			{/if}
			{#if replyText}
				<p class="mt-2">
					<span class="text-red-300">The best reply is</span>
					<span class="text-white">{replyText}</span>
				</p>
			{/if}
			<p class="mt-2 flex gap-4 empty:hidden">
				{#if proof}
					<button type="button" class={linkClass} onclick={() => review.showProof()}>
						Play it out
					</button>
				{/if}
				{#if review.done && review.mistakes.includes(ply - 1)}
					<button type="button" class={linkClass} onclick={() => review.startRetry(ply - 1)}>
						Retry from here
					</button>
				{/if}
			</p>
		</section>
	{:else if line}
		<section
			aria-label="What happens next"
			class="shrink-0 border-[0.5px] border-white/25 p-3 text-sm text-white/40"
		>
			<h2 class="text-white/70">{line.title}</h2>
			<p class="mt-2 flex flex-wrap gap-x-1">
				{#each line.moves as move, index (index)}
					<span class={[index + 1 === line.ply && 'text-white']}>
						{index === 0 || move.color === 'white' ? move.label : move.san}
					</span>
				{/each}
			</p>
		</section>
	{/if}
</div>
