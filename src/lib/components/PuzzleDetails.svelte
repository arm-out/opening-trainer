<script lang="ts">
	import MoveRating from '#lib/components/MoveRating.svelte';
	import { describePurpose, explain, praise } from '#lib/explain.ts';
	import { lichess } from '#lib/lichess-account.svelte.ts';
	import { toMoveText } from '#lib/opening.ts';
	import { nameThemes } from '#lib/puzzle-set.ts';
	import type { PuzzleTrainer } from '#lib/puzzle-trainer.svelte.ts';
	import { hasBetterMove } from '#lib/review.ts';

	let { trainer }: { trainer: PuzzleTrainer } = $props();

	const { puzzle, guess, phase, solution, start, side: user } = $derived(trainer);

	const text = $derived.by(() => {
		if (!solution) return undefined;
		const { verdict, purpose, move } = solution;
		if (verdict?.merit) return praise(verdict.merit, move.color, { user });
		return purpose && `It ${describePurpose(purpose, move.color, { user })}.`;
	});
	const label = $derived.by(() => {
		const label = solution?.verdict?.label;
		return label === 'great' || label === 'brilliant' ? label : 'best';
	});
	/** It isn't said before the result, because it's a hint. */
	const origin = $derived.by(() => {
		if (!puzzle) return '';
		const isSent = lichess.username !== undefined && trainer.round === 0;
		const rated = isSent ? ' · rated' : '';
		switch (puzzle.source) {
			case 'weak':
				return `For a weak spot${isSent ? ' · unrated' : ''}`;
			case 'opening':
				return `From your ${puzzle.angle.replaceAll('_', ' ')}${rated}`;
			case 'again':
				return 'Again from your last set';
			case 'mixed':
				return `Mixed${rated}`;
		}
	});
</script>

<!-- Tall enough for most texts, so that it stays the same size from puzzle to puzzle. -->
<section aria-label="Puzzle" class="shrink-0 border-[0.5px] border-white/25 text-sm text-white/70">
	<header class="flex h-12 items-center justify-between border-b-[0.5px] border-white/25 px-3">
		<h2 class="text-white">{trainer.isOver ? 'Solution' : 'Find the best move'}</h2>
		{#if trainer.isOver && puzzle}
			<span class="text-xs text-white/40 tabular-nums">Rated {puzzle.rating}</span>
		{/if}
	</header>
	<div aria-live="polite" class="min-h-52 space-y-2 p-3">
		{#if trainer.isOver && solution && start && puzzle}
			<p class="flex h-5 items-center gap-2">
				<MoveRating move={solution.move} {label} />
			</p>
			{#if text}
				<p>{text}</p>
			{/if}
			{#if solution.line.length > 1}
				<p class="text-xs text-white/50">{toMoveText(start, solution.line)}</p>
			{/if}
			<p class="text-xs text-white/40">{nameThemes(puzzle.themes).join(' · ')}</p>
			<p class="flex items-baseline justify-between gap-3 text-xs text-white/40">
				<span>{origin}</span>
				<a
					href={`https://lichess.org/training/${puzzle.id}`}
					target="_blank"
					rel="external noopener"
					class="shrink-0 underline hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
				>
					Open on Lichess
				</a>
			</p>
		{:else if guess}
			<p class="flex h-5 items-center gap-2">
				{#if phase !== 'checking' && guess.verdict && hasBetterMove(guess.verdict.label)}
					<MoveRating move={guess.move} label={guess.verdict.label} />
				{:else}
					<span class="text-white">{guess.move.label}</span>
					<span class="text-white/40">{phase === 'checking' ? 'Checking…' : 'Not the best'}</span>
				{/if}
			</p>
			{#if phase !== 'checking'}
				{#if guess.verdict?.reason}
					<p>{explain(guess.verdict.reason, guess.move.color, { user, hint: true })}</p>
				{/if}
				<p>Try again.</p>
			{/if}
		{:else}
			<p class="text-white/40">
				A wrong move counts as a miss, even if you find the right one after it.
			</p>
		{/if}
	</div>
</section>
