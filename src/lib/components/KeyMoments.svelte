<script lang="ts">
	import type { GameReview } from '#lib/game-review.svelte.ts';
	import { LABEL_STYLES } from '#lib/labels.ts';

	let { review }: { review: GameReview } = $props();

	const moments = $derived(
		review.keyMoments.flatMap((index) => {
			const verdict = review.verdicts[index];
			if (!verdict) return [];
			const { label, color } = review.moves[index];
			const { name, icon } = LABEL_STYLES[verdict.label];
			const player = color === review.game.side ? 'you' : review.game.opponent;
			return [{ ply: index + 1, icon, title: `${label} by ${player}: ${name}` }];
		})
	);
</script>

<!-- There from the start, so that nothing moves once the review is done. -->
<section
	aria-label="Key moments"
	class="flex h-10 shrink-0 items-center gap-1 border-[0.5px] border-white/25 px-3 text-xs text-white/50"
>
	<h2 class="mr-auto whitespace-nowrap" title="Use the up and down keys to go between them">
		Key moments
	</h2>
	{#each moments as { ply, icon, title } (ply)}
		<button
			type="button"
			aria-label={title}
			{title}
			aria-current={ply === review.ply && !review.trying ? 'step' : undefined}
			class="cursor-pointer rounded-full p-0.5 opacity-70 hover:opacity-100 focus-visible:outline-1 focus-visible:outline-white/60 aria-[current]:opacity-100 aria-[current]:ring-1 aria-[current]:ring-white"
			onclick={() => review.goTo(ply)}
		>
			<img src={icon} alt="" class="size-4.5" />
		</button>
	{:else}
		<span class="text-white/40">{review.done ? 'No big turns' : '…'}</span>
	{/each}
</section>
