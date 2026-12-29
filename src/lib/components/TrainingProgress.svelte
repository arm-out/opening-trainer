<script lang="ts">
	import type { Trainer } from '#lib/trainer.svelte.ts';
	import type { LineResult } from '#lib/training.ts';

	let { trainer }: { trainer: Trainer } = $props();

	const results = $derived(trainer.results);
	const right = $derived(results.filter((result) => result === 'right').length);
	const wrong = $derived(results.filter((result) => result === 'wrong').length);

	const next = $derived(results.includes('untrained') ? 'next line' : 'next mistake');

	const colors: Record<LineResult, string> = {
		untrained: 'bg-white/20',
		right: 'bg-green-500',
		wrong: 'bg-red-500'
	};

	const buttonClass =
		'cursor-pointer text-white/70 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60';
</script>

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

	<div class="flex h-5 items-center justify-between tabular-nums">
		{#if trainer.phase === 'finished'}
			<span>All {results.length} {results.length === 1 ? 'line' : 'lines'} right</span>
			<button type="button" class={buttonClass} onclick={() => trainer.restart()}>
				Train again
			</button>
		{:else}
			<span>
				Line {trainer.lineIndex + 1} of {results.length}{trainer.reviewing
					? `, ${wrong} left to fix`
					: ''}
			</span>
			{#if trainer.phase === 'line-end'}
				<button type="button" class={buttonClass} onclick={() => trainer.nextLine()}>
					<span class="pointer-coarse:hidden">Press Space or click for the {next}</span>
					<span class="hidden pointer-coarse:inline">
						Tap for the {next}
					</span>
				</button>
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
