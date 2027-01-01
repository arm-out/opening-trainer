<script lang="ts">
	import MoveRating from '#lib/components/MoveRating.svelte';
	import TimeSpent from '#lib/components/TimeSpent.svelte';
	import { describeBest, explain } from '#lib/explain.ts';
	import { toMoveText } from '#lib/opening.ts';
	import type { Retry } from '#lib/retry.svelte.ts';

	/** With a title it goes through several games. */
	let { retry, title }: { retry: Retry; title?: string } = $props();

	const { phase, guess, played, better, score } = $derived(retry);

	const best = $derived(better.at(0));
	const bestText = $derived(
		played.verdict && describeBest(played.verdict, played.move.color, { user: played.move.color })
	);
	const isBest = $derived(guess?.move.san === best?.san);
	const betterText = $derived(
		// Enough to show the idea.
		toMoveText(retry.position, better.slice(0, 5))
	);
</script>

<!-- Tall enough for the longest text, so that it stays the same size from move to move. -->
<section
	aria-label="Retry your mistakes"
	class="shrink-0 border-[0.5px] border-white/25 text-sm text-white/70"
>
	<header class="flex h-12 items-center justify-between border-b-[0.5px] border-white/25 px-3">
		<h2 class="text-white">{title ?? 'Find a better move'}</h2>
		<span class="text-xs text-white/40 tabular-nums">
			{retry.repeats ? `${retry.left} left` : `${retry.number} of ${retry.total}`}
		</span>
	</header>
	<div aria-live="polite" class="min-h-32 space-y-2 p-3">
		{#if phase === 'finished'}
			<p class="text-white">
				You found {score.found} of {score.tried}{retry.repeats ? ' at the first try' : ''}.
			</p>
			<p>
				{retry.repeats
					? 'They come back after a while, sooner if you missed them.'
					: score.found === score.tried
						? "That's all of them."
						: 'You can retry them as often as you like.'}
			</p>
		{:else if phase === 'shown'}
			<p>
				The best move was <span class="text-white">{best?.label}</span>{#if bestText}, which {bestText}.{/if}
			</p>
			<p class="text-xs text-white/50">{betterText}</p>
		{:else if guess}
			<p class="flex h-5 items-center gap-2">
				{#if guess.verdict}
					<MoveRating move={guess.move} label={guess.verdict.label} />
				{:else}
					<span class="text-white">{guess.move.label}</span>
					<span class="text-white/40">Checking…</span>
				{/if}
			</p>
			{#if phase === 'found' && !isBest && best}
				<p>That works. Even better was <span class="text-white">{best.label}</span></p>
			{:else if phase === 'found'}
				<p>That's the best move here.</p>
			{:else if phase === 'finding'}
				{#if guess.verdict?.reason}
					<p>
						{explain(guess.verdict.reason, guess.move.color, {
							user: guess.move.color,
							hint: true
						})}
					</p>
				{/if}
				<p>
					{guess.repeated ? "That's what you played in the game. Try again." : 'Try again.'}
				</p>
			{/if}
		{:else}
			<p>{title ? `Against ${retry.game.opponent} you played` : 'In the game you played'}</p>
			{#if played.verdict}
				<p class="flex h-5 items-center gap-2">
					<MoveRating move={played.move} label={played.verdict.label} />
				</p>
			{/if}
			{#if retry.time}
				<TimeSpent time={retry.time} mistake />
			{/if}
			{#if retry.note}
				<p>{retry.note}</p>
			{/if}
			{#if retry.error}
				<p role="alert" class="text-red-300">{retry.error}</p>
			{/if}
		{/if}
		{#if retry.repeats && retry.missed && (phase === 'found' || phase === 'shown')}
			<p class="text-xs text-white/40">You'll get this one again at the end.</p>
		{/if}
	</div>
</section>
