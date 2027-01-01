<script lang="ts">
	import type { GameReview } from '#lib/game-review.svelte.ts';
	import { LABEL_STYLES } from '#lib/labels.ts';
	import { whiteChances } from '#lib/review.ts';

	let { review }: { review: GameReview } = $props();

	const length = $derived(review.moves.length);
	const ply = $derived(review.retry?.ply ?? review.ply);

	/** White's winning chances after each move, as far as they're known. */
	const chances = $derived(
		review.evaluations.map((evaluation, ply) => {
			if (!evaluation) return undefined;
			const { turn } = ply === 0 ? review.game.opening.start : review.moves[ply - 1].after;
			return whiteChances(evaluation.lines[0].score, turn);
		})
	);
	const area = $derived.by(() => {
		const points = chances.flatMap((chance, ply) =>
			chance === undefined ? [] : [`${ply},${100 - chance}`]
		);
		const last = chances.findLastIndex((chance) => chance !== undefined);
		return points.length > 1 ? `0,100 ${points.join(' ')} ${last},100` : '';
	});
	const marks = $derived(
		review.moves.flatMap(({ color, label }, index) => {
			const verdict = review.verdicts[index];
			const style = verdict && LABEL_STYLES[verdict.label];
			if (color !== review.game.side || !style?.notable) return [];
			return [{ ply: index + 1, label, style, chance: chances[index + 1] ?? 50 }];
		})
	);

	function handleClick({ currentTarget, clientX, detail }: MouseEvent) {
		// Pressed with the keyboard, which has the arrow keys instead.
		if (detail === 0) return;
		const { left, width } = (currentTarget as HTMLElement).getBoundingClientRect();
		review.goTo(Math.round(((clientX - left) / width) * length));
	}
</script>

<button
	type="button"
	tabindex="-1"
	aria-label="White's winning chances through the game. Click to go to a move."
	class="relative block h-8 w-full cursor-pointer bg-white/10"
	onclick={handleClick}
>
	<svg
		viewBox={`0 0 ${length} 100`}
		preserveAspectRatio="none"
		class="absolute inset-0 size-full"
		aria-hidden="true"
	>
		<polygon points={area} class="fill-white/60" />
		<line
			x1="0"
			x2={length}
			y1="50"
			y2="50"
			class="stroke-black/40"
			vector-effect="non-scaling-stroke"
		/>
	</svg>
	{#each marks as { ply, label, style, chance } (ply)}
		<span
			class="absolute size-2 -translate-1/2 rounded-full ring-1 ring-[#0a001d]"
			style:left={`${(ply / length) * 100}%`}
			style:top={`${Math.min(Math.max(100 - chance, 12), 88)}%`}
			style:background={style.color}
			title={`${label}: ${style.name}`}
		></span>
	{/each}
	<span
		class="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-violet-500"
		style:left={`${(ply / length) * 100}%`}
	></span>
</button>
