<script lang="ts">
	import { lichess } from '#lib/lichess-account.svelte.ts';
	import { roundOf, ROUNDS } from '#lib/puzzle-set.ts';
	import type { PuzzleTrainer } from '#lib/puzzle-trainer.svelte.ts';
	import { puzzles } from '#lib/puzzles.svelte.ts';
	import { inDays } from '#lib/schedule.svelte.ts';

	let { trainer, ondone }: { trainer: PuzzleTrainer; ondone: () => void } = $props();

	const { phase, puzzle, seconds, target, missed } = $derived(trainer);

	const round = $derived(puzzles.current ? roundOf(puzzles.current) : undefined);
	const next = $derived.by(() => {
		if (phase === 'failed') return { hint: 'to try again', label: 'Try again' };
		if (trainer.isOver) return { hint: 'for the next puzzle', label: 'Next puzzle' };
		if (round === undefined) return { hint: 'to start', label: 'Start' };
		if (round === ROUNDS) return { hint: 'to start a new set', label: 'Start a new set' };
		return { hint: 'to go on', label: 'Go on' };
	});

	const result = $derived.by(() => {
		if (!trainer.isOver) return undefined;
		if (missed) return { text: 'Missed', color: 'text-red-300' };
		if (target !== undefined && seconds > target) {
			return { text: `Solved in ${seconds} s, over ${target} s`, color: 'text-amber-200' };
		}
		return { text: `Solved in ${Math.max(1, seconds)} s`, color: 'text-green-300' };
	});
	const change = $derived(
		puzzle && trainer.round === 0 ? lichess.changeFrom(puzzle.id) : undefined
	);

	const buttonClass =
		'cursor-pointer text-white/70 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60';
</script>

<div class="flex min-h-5 flex-wrap items-center gap-x-3 text-xs text-white/50 tabular-nums">
	{#if result}
		<span class={result.color}>{result.text}</span>
		{#if change !== undefined}
			<span class="text-white/70">
				{lichess.rating} ({change < 0 ? '−' : '+'}{Math.abs(change)})
			</span>
		{/if}
	{/if}
	{#if phase === 'failed'}
		<span role="alert" class="text-red-300">{trainer.error}</span>
	{/if}
	<span class="mr-auto">
		{#if trainer.waiting}
			<button type="button" class={buttonClass} onclick={() => trainer.advance()}>
				<span class="pointer-coarse:hidden">Press Space {next.hint}</span>
				<span class="hidden pointer-coarse:inline">{next.label}</span>
			</button>
		{:else if phase === 'loading'}
			Getting puzzles from Lichess…
		{:else if phase === 'resting'}
			Round {(round ?? 0) + 1} starts {inDays(trainer.daysToWait)}
		{:else}
			{trainer.side === 'white' ? 'White' : 'Black'} to move
			{#if target !== undefined && !missed}
				· <span class={[seconds > target && 'text-amber-200']}>{seconds} of {target} s</span>
			{/if}
		{/if}
	</span>
	{#if phase === 'resting'}
		<button type="button" class={buttonClass} onclick={() => trainer.skipBreak()}>Start now</button>
	{:else if phase === 'replying' || phase === 'solving' || phase === 'checking'}
		<button type="button" class={buttonClass} onclick={() => trainer.showAnswer()}>
			Show the answer
		</button>
	{/if}
	<button type="button" class={buttonClass} onclick={ondone}>Done</button>
</div>
