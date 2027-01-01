<script lang="ts">
	import TrendLine from '#lib/components/TrendLine.svelte';
	import type { PatternView } from '#lib/pattern-view.svelte.ts';
	import { MIN_GAMES, type Trend } from '#lib/progress.ts';

	let { patterns }: { patterns: PatternView } = $props();

	const { progress, progressSpeed, progressCount, rating, ratingError } = $derived(patterns);

	$effect(() => patterns.loadRatings());

	const month = new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' });

	const changes = {
		better: { text: '↑ Better', color: 'text-green-300' },
		worse: { text: '↓ Worse', color: 'text-red-300' },
		unclear: { text: 'No clear change', color: 'text-white/40' }
	};
	const describe = ({ name, format, earlier, recent, change }: Trend) =>
		`${name}: from ${format(earlier)} to ${format(recent)}. ${changes[change].text.replace(/^\W+/, '')}.`;
</script>

<!-- Keeps its height while the ratings come in. -->
<div class="min-h-28 border-b-[0.5px] border-white/25 p-3">
	<p class="flex items-baseline justify-between gap-2">
		<span><span class="capitalize">{progressSpeed}</span> rating</span>
		{#if rating}
			<span class="whitespace-nowrap tabular-nums">
				<span class="text-white/40">{rating.first} →</span>
				<span class="text-white">{rating.last}</span>
			</span>
		{/if}
	</p>
	{#if rating}
		<TrendLine
			points={rating.points}
			format={String}
			range={100}
			byTime
			label={`Rating from ${rating.first} to ${rating.last}`}
		/>
		<p class="text-xs text-white/40">
			Since {month.format(rating.points[0].endedAt)} · highest {rating.highest.value} in
			{month.format(rating.highest.endedAt)}
		</p>
	{:else if ratingError}
		<p role="alert" class="mt-1 text-xs text-red-300">{ratingError}</p>
	{:else}
		<p class="mt-1 text-xs text-white/40">
			{rating === null ? 'No rated games in the last months you played.' : 'Getting your ratings…'}
		</p>
	{/if}
</div>

<div class="p-3">
	{#if progress}
		<p class="text-xs text-white/50">
			Your last {progress.recentCount}
			{progressSpeed} games against the {progress.earlierCount} before
		</p>
		{#each progress.trends as trend (trend.id)}
			<div class="mt-4">
				<p class="flex items-baseline justify-between gap-2">
					<span>{trend.name}</span>
					<span class="whitespace-nowrap tabular-nums">
						<span class="text-white/40">{trend.format(trend.earlier)} →</span>
						<span class="text-white">{trend.format(trend.recent)}</span>
					</span>
				</p>
				<TrendLine
					points={trend.points}
					format={trend.format}
					range={trend.range}
					label={describe(trend)}
				/>
				<p class={['text-xs', changes[trend.change].color]}>{changes[trend.change].text}</p>
			</div>
		{/each}
	{:else}
		<p class="text-white/50">
			It takes {MIN_GAMES} reviewed {progressSpeed} games to tell. You have {progressCount} so far.
		</p>
	{/if}
</div>
