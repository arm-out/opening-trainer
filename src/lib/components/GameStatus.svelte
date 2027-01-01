<script lang="ts">
	import type { GameWalk } from '#lib/game-walk.svelte.ts';

	let { walk, ondone }: { walk: GameWalk; ondone: () => void } = $props();

	const buttonClass =
		'cursor-pointer text-white/70 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60';
</script>

<div class="flex min-h-5 flex-wrap items-center justify-between gap-x-3 text-xs text-white/50">
	{#if walk.atEnd}
		<span>{walk.check.outcome === 'game-end' ? 'End of the game' : 'End of your repertoire'}</span>
	{:else}
		<button type="button" class={buttonClass} onclick={() => walk.browse(1)}>
			<span class="pointer-coarse:hidden">Press Space or click for the next move</span>
			<span class="hidden pointer-coarse:inline">Tap for the next move</span>
		</button>
	{/if}
	<span class="flex gap-3">
		{#if walk.started}
			<button type="button" class={buttonClass} onclick={() => walk.restart()}>
				Back to start
			</button>
		{/if}
		{#if !walk.atEnd}
			<button type="button" class={buttonClass} onclick={() => walk.skipToEnd()}>
				Skip to the end
			</button>
		{/if}
		<button type="button" class={buttonClass} onclick={ondone}>Done</button>
	</span>
</div>
