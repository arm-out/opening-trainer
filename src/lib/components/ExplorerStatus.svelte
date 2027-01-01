<script lang="ts">
	import type { Explorer } from '#lib/explorer.svelte.ts';

	let { explorer, ondone }: { explorer: Explorer; ondone: () => void } = $props();

	const buttonClass =
		'cursor-pointer text-white/70 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60';
</script>

<div
	class="flex min-h-5 flex-wrap items-center justify-between gap-x-3 text-xs text-white/50 tabular-nums"
>
	<span>
		{#if explorer.options.length > 0}
			{explorer.options.length}
			{explorer.options.length === 1 ? 'move' : 'moves'} in your repertoire
		{:else if explorer.started}
			End of the line
		{:else}
			No moves from this position
		{/if}
	</span>
	<span class="flex gap-3">
		{#if explorer.started}
			<button type="button" class={buttonClass} onclick={() => explorer.restart()}>
				Back to start
			</button>
		{/if}
		<button type="button" class={buttonClass} onclick={() => explorer.flip()}>Flip board</button>
		<button type="button" class={buttonClass} onclick={ondone}>Done</button>
	</span>
</div>
