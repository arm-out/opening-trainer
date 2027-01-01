<script lang="ts">
	import type { GameWalk } from '#lib/game-walk.svelte.ts';

	let { walk }: { walk: GameWalk } = $props();

	const { game, check, chapters } = $derived(walk);
	const or = new Intl.ListFormat('en', { type: 'disjunction' });

	const verdict = $derived.by(() => {
		const { outcome, departure, expected } = check;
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
	{#if walk.atEnd}
		<section
			aria-label="Where you left your repertoire"
			class="shrink-0 border-[0.5px] border-white/25 p-3 text-sm"
		>
			<p class={check.outcome === 'mistake' ? 'text-red-300' : 'text-white'}>{verdict}</p>
			{#if chapters.length > 0}
				<p class="mt-1 text-xs text-white/40">Following {chapters.join(', ')}</p>
			{/if}
		</section>
	{/if}
</div>
