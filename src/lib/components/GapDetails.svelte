<script lang="ts">
	import ResultBar from '#lib/components/ResultBar.svelte';
	import type { Gap } from '#lib/gaps.ts';

	let { gap }: { gap: Gap } = $props();

	const or = new Intl.ListFormat('en', { type: 'disjunction' });
	const number = new Intl.NumberFormat('en');
	const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });
	const results = {
		won: { text: 'Won', color: 'text-green-300' },
		lost: { text: 'Lost', color: 'text-red-300' },
		drew: { text: 'Draw', color: 'text-white/40' }
	};

	const summary = $derived.by(() => {
		const { expected, move, side } = gap;
		const moves = or.format(expected.map(({ move }) => move.san));
		if (expected.length === 0) return 'Your line ends here, so nothing is prepared after this.';
		return move.color === side
			? `You played this yourself. Your repertoire has ${moves}.`
			: `Your repertoire only covers ${moves} here.`;
	});
</script>

<section
	aria-label="About this move"
	class="shrink-0 border-[0.5px] border-white/25 text-sm text-white/70"
>
	<div class="p-3">
		<p class="flex items-baseline justify-between gap-2">
			<span class="text-white">{gap.move.label}</span>
			<span class="text-xs text-white/40 tabular-nums">
				{number.format(gap.count)}
				{gap.count === 1 ? 'game' : 'games'}
			</span>
		</p>
		<p class="mt-1 mb-3">{summary}</p>
		<ResultBar results={gap.results} />
	</div>
	<h3 class="border-t-[0.5px] border-white/25 px-3 pt-3 pb-1 text-xs text-white/40">
		Latest games
	</h3>
	<ul class="pb-2 text-xs">
		{#each gap.games as { url, opponent, result, endedAt } (url)}
			<li>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- It's on Chess.com. -->
				<a
					href={url}
					target="_blank"
					rel="external noopener"
					title="Open on Chess.com"
					class="flex gap-2 px-3 py-1 hover:bg-white/5 hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60"
				>
					<span class={['w-7 shrink-0', results[result].color]}>{results[result].text}</span>
					<span class="truncate">{opponent}</span>
					<span class="ml-auto shrink-0 text-white/40">{date.format(endedAt)}</span>
				</a>
			</li>
		{/each}
	</ul>
</section>
