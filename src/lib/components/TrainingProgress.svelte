<script lang="ts">
	import { inDays } from '#lib/schedule.svelte.ts';
	import type { Trainer } from '#lib/trainer.svelte.ts';
	import type { LineResult, Mode } from '#lib/training.ts';

	interface Props {
		trainer: Trainer;
		mode: Mode;
		/** The name of the opening. */
		name: string;
		moreToReview: boolean;
		/** Days until this opening has moves due, or undefined if it hasn't been played. */
		daysUntilDue: number | undefined;
		onadvance: () => void;
		onswitch: (mode: Mode) => void;
		onrestart: () => void;
	}

	let { trainer, mode, name, moreToReview, daysUntilDue, onadvance, onswitch, onrestart }: Props =
		$props();

	const results = $derived(trainer.results);
	const right = $derived(results.filter((result) => result === 'right').length);
	const wrong = $derived(results.filter((result) => result === 'wrong').length);

	const started = $derived(mode === 'drill' ? right + wrong > 0 : daysUntilDue !== undefined);
	const label = $derived(
		{ study: 'Line', review: `Reviewing ${name}, line`, drill: 'Drilling line' }[mode]
	);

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

{#snippet switchButton(to: Mode, text: string)}
	<button type="button" class={['text-white/70', buttonClass]} onclick={() => onswitch(to)}>
		{text}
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
			<span>
				{mode === 'drill' ? 'Restart this drill?' : "Forget this opening's reviews?"}
			</span>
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
		{:else if trainer.phase === 'finished' && mode === 'review'}
			{#if moreToReview}
				<span>{name} reviewed</span>
				{@render advanceButton()}
			{:else}
				<span>All reviews done for today</span>
				{@render switchButton('study', 'Done')}
			{/if}
		{:else if trainer.phase === 'finished' && mode === 'drill'}
			<span>All {results.length} {results.length === 1 ? 'line' : 'lines'} right</span>
			<span class="flex gap-3">
				<button type="button" class={['text-white/70', buttonClass]} onclick={onrestart}>
					Drill again
				</button>
				{@render switchButton('study', 'Back to reviews')}
			</span>
		{:else if trainer.phase === 'finished'}
			<span>
				Nothing left to play{#if daysUntilDue !== undefined}, next review {inDays(
						daysUntilDue
					)}{/if}
			</span>
			<span class="flex gap-3">
				{@render restartButton()}
				{@render switchButton('drill', 'Drill all lines')}
			</span>
		{:else}
			<span class="flex gap-3">
				<span>
					{label}
					{trainer.lineIndex + 1} of {results.length}{trainer.reviewing
						? `, ${wrong} left to fix`
						: ''}
				</span>
				{#if mode === 'review'}
					{@render switchButton('study', 'Stop')}
				{:else}
					{#if started}
						{@render restartButton()}
					{/if}
					{#if mode === 'drill'}
						{@render switchButton('study', 'Back to reviews')}
					{:else}
						{@render switchButton('drill', 'Drill all lines')}
					{/if}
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
