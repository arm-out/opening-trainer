<script lang="ts">
	import { inDays } from '#lib/schedule.svelte.ts';
	import type { Trainer } from '#lib/trainer.svelte.ts';
	import type { LineResult } from '#lib/training.ts';

	interface Props {
		trainer: Trainer;
		/** The name of the opening, if this is part of a review of every opening. */
		reviewing: string | undefined;
		moreToReview: boolean;
		/** Days until this opening has moves due, or undefined if it hasn't been played. */
		daysUntilDue: number | undefined;
		onadvance: () => void;
		onstop: () => void;
		onrestart: () => void;
	}

	let { trainer, reviewing, moreToReview, daysUntilDue, onadvance, onstop, onrestart }: Props =
		$props();

	const results = $derived(trainer.results);
	const right = $derived(results.filter((result) => result === 'right').length);
	const wrong = $derived(results.filter((result) => result === 'wrong').length);

	let confirmingRestart = $state(false);

	const next = $derived.by(() => {
		if (trainer.phase === 'finished') return 'next opening';
		return results.includes('untrained') ? 'next line' : 'next mistake';
	});

	const colors: Record<LineResult, string> = {
		untrained: 'bg-white/20',
		right: 'bg-green-500',
		wrong: 'bg-red-500'
	};

	const buttonClass =
		'cursor-pointer hover:text-white focus-visible:outline-1 focus-visible:outline-white/60';
</script>

{#snippet advanceButton()}
	<button type="button" class={['text-white/70', buttonClass]} onclick={onadvance}>
		<span class="pointer-coarse:hidden">Press Space or click for the {next}</span>
		<span class="hidden pointer-coarse:inline">Tap for the {next}</span>
	</button>
{/snippet}

{#snippet restartButton()}
	<button
		type="button"
		class={['text-white/70', buttonClass]}
		onclick={() => (confirmingRestart = true)}
	>
		Restart
	</button>
{/snippet}

<div class="flex flex-col gap-2 text-xs text-white/50">
	<!-- Gaps between lines would swallow the bar once there are a lot of them. -->
	<div
		role="img"
		aria-label={`${right} right, ${wrong} wrong, ${results.length - right - wrong} untrained`}
		class={['flex h-1.5', results.length <= 60 && 'gap-0.5']}
	>
		{#each results as result, index (index)}
			<div class={['flex-1 transition-colors', colors[result]]}></div>
		{/each}
	</div>

	<div class="flex min-h-5 flex-wrap items-center justify-between gap-x-3 tabular-nums">
		{#if confirmingRestart}
			<span>Forget this opening's reviews?</span>
			<span class="flex gap-3">
				<button
					type="button"
					class={['text-white/70', buttonClass]}
					onclick={() => (confirmingRestart = false)}
				>
					Cancel
				</button>
				<button type="button" class={['text-red-300', buttonClass]} onclick={onrestart}>
					Restart
				</button>
			</span>
		{:else if reviewing !== undefined && trainer.phase === 'finished'}
			{#if moreToReview}
				<span>{reviewing} reviewed</span>
				{@render advanceButton()}
			{:else}
				<span>All reviews done for today</span>
				<button type="button" class={['text-white/70', buttonClass]} onclick={onstop}>
					Done
				</button>
			{/if}
		{:else if trainer.phase === 'finished'}
			<span>
				Nothing left to play{#if daysUntilDue !== undefined}, next review {inDays(
						daysUntilDue
					)}{/if}
			</span>
			{@render restartButton()}
		{:else}
			<span class="flex gap-3">
				<span>
					{#if reviewing !== undefined}Reviewing {reviewing},{/if}
					{reviewing === undefined ? 'Line' : 'line'}
					{trainer.lineIndex + 1} of {results.length}{trainer.reviewing
						? `, ${wrong} left to fix`
						: ''}
				</span>
				{#if reviewing !== undefined}
					<button type="button" class={['text-white/70', buttonClass]} onclick={onstop}>
						Stop
					</button>
				{:else if daysUntilDue !== undefined}
					{@render restartButton()}
				{/if}
			</span>
			{#if trainer.phase === 'line-end'}
				{@render advanceButton()}
			{:else if trainer.browsing}
				<span>Press → to go back to the current move</span>
			{:else if trainer.mistakes > 0 && !trainer.hinting}
				<span class="text-red-300">Not that move, try again</span>
			{:else if trainer.showingMove}
				<span>Play the move shown</span>
			{/if}
		{/if}
	</div>
</div>
