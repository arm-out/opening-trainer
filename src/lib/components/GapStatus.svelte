<script lang="ts">
	import type { GapView } from '#lib/gap-view.svelte.ts';

	let { view, ondone }: { view: GapView | undefined; ondone: () => void } = $props();

	const buttonClass =
		'cursor-pointer text-white/70 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60';
</script>

<div class="flex min-h-5 flex-wrap items-center gap-x-3 text-xs text-white/50">
	<span class="mr-auto">
		{#if !view}
			Choose a move from the list
		{:else if view.atGap}
			Out of your prep. Play a move to try an answer.
		{/if}
	</span>
	{#if view && !view.atGap}
		<button type="button" class={buttonClass} onclick={() => view.restart()}>
			Back to {view.gap.move.label}
		</button>
	{/if}
	<button type="button" class={buttonClass} onclick={ondone}>Done</button>
</div>
