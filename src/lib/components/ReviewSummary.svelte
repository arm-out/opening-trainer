<script lang="ts">
	import type { GameReview } from '#lib/game-review.svelte.ts';
	import { LABEL_STYLES } from '#lib/labels.ts';
	import { LABELS } from '#lib/review.ts';

	let { review }: { review: GameReview } = $props();

	const rows = $derived(
		LABELS.filter((label) => label !== 'forced')
			.map((label) => {
				const counts = { own: 0, opponent: 0 };
				for (const [index, { color }] of review.moves.entries()) {
					if (review.verdicts[index]?.label !== label) continue;
					counts[color === review.game.side ? 'own' : 'opponent'] += 1;
				}
				return { label, ...LABEL_STYLES[label], ...counts };
			})
			.filter(({ own, opponent }) => own + opponent > 0)
	);
	const percentage = (accuracy: number | undefined) =>
		// It jumps around until every move has been judged.
		accuracy === undefined || !review.done ? '…' : `${accuracy.toFixed(1)}%`;
</script>

<section
	aria-label="Summary"
	class="shrink-0 border-[0.5px] border-white/25 p-3 text-sm text-white/70"
>
	<table class="w-full table-fixed tabular-nums">
		<thead class="text-xs text-white/40">
			<tr>
				<td class="w-2/5"></td>
				<th scope="col" class="text-right font-normal">You</th>
				<th scope="col" class="truncate pl-2 text-right font-normal" title={review.game.opponent}>
					{review.game.opponent}
				</th>
			</tr>
		</thead>
		<tbody>
			<tr class="text-white">
				<th scope="row" class="pb-2 text-left font-normal">Accuracy</th>
				<td class="pb-2 text-right">{percentage(review.accuracy.own)}</td>
				<td class="pb-2 text-right">{percentage(review.accuracy.opponent)}</td>
			</tr>
			{#each rows as { label, name, color, icon, own, opponent } (label)}
				<tr>
					<th scope="row" class="py-0.5 text-left font-normal" style:color>
						<span class="flex items-center gap-2">
							<img src={icon} alt="" class="size-5" />{name}
						</span>
					</th>
					<td class="text-right">{own}</td>
					<td class="text-right">{opponent}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</section>
