<script lang="ts">
	import type { Results } from '#lib/gaps.ts';

	let { results }: { results: Results } = $props();

	/** Narrower parts have no room for a number. */
	const MIN_LABELLED = 15;

	const total = $derived(results.won + results.drew + results.lost);
	const parts = $derived(
		[
			{ name: 'won', count: results.won, color: 'bg-green-300/80' },
			{ name: 'drew', count: results.drew, color: 'bg-white/40' },
			{ name: 'lost', count: results.lost, color: 'bg-red-300/80' }
		]
			.filter(({ count }) => count > 0)
			.map((part) => ({ ...part, share: (part.count / total) * 100 }))
	);
	const label = $derived(
		`You won ${results.won}, drew ${results.drew} and lost ${results.lost} of these games`
	);
</script>

<span
	role="img"
	aria-label={label}
	title={label}
	class="flex h-3.5 w-full overflow-hidden text-[10px] leading-3.5 text-black/80 tabular-nums"
>
	{#each parts as { name, color, share } (name)}
		<span class={['text-center', color]} style:width={`${share}%`}>
			{share >= MIN_LABELLED ? `${Math.round(share)}%` : ''}
		</span>
	{/each}
</span>
