<script lang="ts">
	import ResultBar from '#lib/components/ResultBar.svelte';
	import SidebarTools from '#lib/components/SidebarTools.svelte';
	import type { GapFinder } from '#lib/gap-finder.svelte.ts';
	import type { Gap } from '#lib/gaps.ts';
	import { toMoveText } from '#lib/opening.ts';

	interface Props {
		finder: GapFinder;
		username: string;
		selected: Gap | undefined;
		onselect: (gap: Gap) => void;
		onplayer: () => void;
		onpuzzles: () => void;
		onreview: () => void;
		onclose: () => void;
	}

	let { finder, username, selected, onselect, onplayer, onpuzzles, onreview, onclose }: Props =
		$props();

	const { gaps, total, gameCount, months, loading, paused, error, missingSides } = $derived(finder);

	const empty = $derived(missingSides.length === 2);
	const number = new Intl.NumberFormat('en');
	const sides = { white: 'White', black: 'Black' };

	const iconClass =
		'grid size-8 shrink-0 cursor-pointer place-items-center text-white/50 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60 disabled:pointer-events-none disabled:not-aria-busy:opacity-40';
</script>

{#snippet icon(path: string, spinning = false)}
	<svg
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.25"
		stroke-linecap="round"
		stroke-linejoin="round"
		class={['size-4', spinning && 'animate-spin']}
		aria-hidden="true"
	>
		<path d={path} />
	</svg>
{/snippet}

<section
	aria-labelledby="gaps-heading"
	class="flex h-full min-h-48 flex-col border-[0.5px] border-white/25 text-white/70"
>
	<header class="flex items-center border-b-[0.5px] border-white/25 py-2 pr-2 pl-1">
		<button
			type="button"
			aria-label="Back to repertoire"
			title="Back to repertoire"
			class={iconClass}
			onclick={onclose}
		>
			{@render icon('m14 6-6 6 6 6')}
		</button>
		<h2 id="gaps-heading" class="mr-auto text-sm">Gaps in your prep</h2>
		<button
			type="button"
			aria-label="Download all games again"
			title="Download all games again"
			aria-busy={loading}
			disabled={loading || empty || !username}
			class={iconClass}
			onclick={() => finder.refresh()}
		>
			{@render icon(
				'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5',
				loading
			)}
		</button>
		<button
			type="button"
			aria-label="Change player"
			title="Change player"
			class={iconClass}
			onclick={onplayer}
		>
			{@render icon('M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4 21a8 8 0 0 1 16 0')}
		</button>
	</header>

	{#if error}
		<div
			class="flex items-baseline justify-between gap-3 border-b-[0.5px] border-white/25 px-3 py-2 text-xs"
		>
			<p role="alert" class="text-red-300">{error}</p>
			<button
				type="button"
				class="shrink-0 cursor-pointer underline hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
				onclick={() => finder.download()}
			>
				Continue
			</button>
		</div>
	{/if}
	{#if loading}
		<div
			class="relative flex justify-between gap-2 border-b-[0.5px] border-white/25 px-3 py-2 text-xs whitespace-nowrap text-white/50"
		>
			<span>{paused ? 'Waiting for Chess.com…' : 'Downloading…'}</span>
			{#if months.total > 0}
				<span class="tabular-nums">{months.done} / {months.total} months</span>
				<span
					class="absolute bottom-0 left-0 h-px bg-violet-500 transition-[width] motion-reduce:transition-none"
					style:width={`${(months.done / months.total) * 100}%`}
				></span>
			{/if}
		</div>
	{/if}

	<div class="min-h-0 flex-1 overflow-y-auto pb-2">
		{#if empty}
			<p class="p-3 text-sm text-white/50">
				Add a repertoire to explore its moves and find the gaps in it.
			</p>
		{:else if !username}
			<div class="p-3 text-sm text-white/50">
				<p>Lists the moves that took your Chess.com games out of your repertoire.</p>
				<button
					type="button"
					class="mt-3 cursor-pointer border-[0.5px] border-white/25 px-3 py-1.5 text-white/70 hover:border-white/60 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
					onclick={onplayer}
				>
					Add your username
				</button>
			</div>
		{:else}
			<h3 class="truncate px-3 pt-3 pb-1 text-xs text-white/40">
				{username} · {number.format(gameCount)}
				{gameCount === 1 ? 'game' : 'games'}
			</h3>
			{#if missingSides.length === 1}
				<p class="px-3 pb-1 text-xs text-white/40">
					You have no openings for {sides[missingSides[0]]}, so those games don't count.
				</p>
			{/if}
			{#if gaps.length === 0 && !loading && !error}
				<p class="px-3 py-2 text-sm text-white/50">None of your games left your repertoire.</p>
			{/if}
			<ol>
				{#each gaps as gap (gap.id)}
					<li>
						<button
							type="button"
							aria-pressed={gap.id === selected?.id}
							class="w-full cursor-pointer scroll-mb-12 px-3 py-2 text-left text-sm hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60 aria-pressed:bg-white/5 aria-pressed:text-white"
							onclick={() => onselect(gap)}
						>
							<span class="flex items-center gap-2">
								<span
									role="img"
									aria-label={`As ${sides[gap.side]}`}
									title={`You had ${sides[gap.side]}`}
									class={[
										'size-2.5 shrink-0 rounded-full border border-white/60',
										gap.side === 'white' && 'bg-white/80'
									]}
								></span>
								<span>{gap.move.label}</span>
								{#if gap.move.color === gap.side}
									<span class="text-xs text-white/40">by you</span>
								{/if}
								<span class="ml-auto text-xs text-white/50 tabular-nums">
									{number.format(gap.count)}×
								</span>
							</span>
							<span class="mt-0.5 mb-1.5 block truncate text-xs text-white/40">
								{gap.line.length > 0
									? `after ${toMoveText(gap.start, gap.line)}`
									: 'on the first move'}
							</span>
							<ResultBar results={gap.results} />
						</button>
					</li>
				{/each}
			</ol>
			{#if total > gaps.length}
				<p class="px-3 py-2 text-xs text-white/40">
					And {number.format(total - gaps.length)} that came up less often
				</p>
			{/if}
		{/if}
	</div>

	<SidebarTools current="explore" onexplore={onclose} {onpuzzles} {onreview} />
</section>
