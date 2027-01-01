<script lang="ts">
	import TrendLine from '#lib/components/TrendLine.svelte';
	import type { PatternView } from '#lib/pattern-view.svelte.ts';
	import { MIN_GAMES, type Trend } from '#lib/progress.ts';

	let { patterns }: { patterns: PatternView } = $props();

	const { progress, progressSpeed, progressCount } = $derived(patterns);

	const changes = {
		better: { text: '↑ Better', color: 'text-green-300' },
		worse: { text: '↓ Worse', color: 'text-red-300' },
		unclear: { text: 'No clear change', color: 'text-white/40' }
	};
	const describe = ({ name, format, earlier, recent, change }: Trend) =>
		`${name}: from ${format(earlier)} to ${format(recent)}. ${changes[change].text.replace(/^\W+/, '')}.`;
</script>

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
				<TrendLine {trend} label={describe(trend)} />
				<p class={['text-xs', changes[trend.change].color]}>{changes[trend.change].text}</p>
			</div>
		{/each}
	{:else}
		<p class="text-white/50">
			It takes {MIN_GAMES} reviewed {progressSpeed} games to tell. You have {progressCount} so far.
		</p>
	{/if}
</div>
