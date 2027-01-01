<script lang="ts">
	import type { GameReview } from '#lib/game-review.svelte.ts';
	import { schedule } from '#lib/schedule.svelte.ts';

	let { review }: { review: GameReview } = $props();

	const { game, prep, chapters } = $derived(review);
	const or = new Intl.ListFormat('en', { type: 'disjunction' });

	const due = $derived(review.forgotten.some((key) => schedule.isDue(key)));

	const verdict = $derived.by(() => {
		const { outcome, departure, expected } = prep;
		const moves = or.format(expected.map(({ move }) => move.san));
		switch (outcome) {
			case 'mistake':
				return `You played ${departure?.label}. Your repertoire has ${moves}.`;
			case 'surprise':
				return `${game.opponent} played ${departure?.label}, which isn't in your repertoire. It only covers ${moves}.`;
			case 'line-end':
				return `Your line ends here. The game went on with ${departure?.label}.`;
			case 'game-end':
				return 'The whole game was in your repertoire.';
			case 'no-openings':
				return `You have no openings for ${game.side === 'white' ? 'White' : 'Black'} yet.`;
		}
	});
</script>

<div aria-live="polite" class="contents">
	{#if review.showsPrepEnd}
		<section
			aria-label="Where you left your repertoire"
			class="shrink-0 border-[0.5px] border-white/25 p-3 text-sm"
		>
			<p class={prep.outcome === 'mistake' ? 'text-red-300' : 'text-white'}>{verdict}</p>
			{#if chapters.length > 0}
				<p class="mt-1 text-xs text-white/40">Following {chapters.join(', ')}</p>
			{/if}
			{#if review.forgotten.length > 0}
				<p class={['mt-2 text-xs', due ? 'text-amber-200' : 'text-white/40']}>
					{due ? 'Added to your reviews for today' : "You've reviewed this since"}
				</p>
			{/if}
		</section>
	{/if}
</div>
