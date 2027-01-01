<script lang="ts">
	import type { Game } from '#lib/chesscom.ts';
	import ProgressPanel from '#lib/components/ProgressPanel.svelte';
	import { PACES } from '#lib/pace.ts';
	import type { PatternView } from '#lib/pattern-view.svelte.ts';
	import type { Found, MistakeRow, TacticRow } from '#lib/patterns.ts';
	import { MAX_POSITIONS } from '#lib/practice.svelte.ts';

	interface Props {
		patterns: PatternView;
		/** Opens a game after one of its moves. */
		onopen: (game: Game, ply: number) => void;
		onpractise: (name: string, moments: Found[]) => void;
	}

	let { patterns, onopen, onpractise }: Props = $props();

	const { bulk, count, games, speeds } = $derived(patterns);
	const { mistakes, tactics, mistakeCount, unexplained } = $derived(patterns.patterns);
	const { paces } = $derived(patterns);
	const highestRate = $derived(Math.max(...paces.map(({ rate }) => rate)));
	const left = $derived(bulk.left.length);
	const most = $derived(Math.max(...mistakes.map(({ moments }) => moments.length)));

	const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
	const outcomes = { missed: 'missed', allowed: 'allowed', found: 'found' };

	const buttonClass =
		'w-full cursor-pointer px-3 py-2 text-left hover:bg-white/5 hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60';
</script>

{#snippet bar(share: number, color: string)}
	<span class="mt-1.5 block h-1 bg-white/10">
		<span class={['block h-full rounded-r-xs', color]} style:width={`${share * 100}%`}></span>
	</span>
{/snippet}

{#snippet examples({ name, moments }: MistakeRow | TacticRow)}
	{const replayable = $derived(patterns.replayable(moments))}
	<div class="bg-white/5 pb-2 text-xs">
		{#if replayable.length > 0}
			<button
				type="button"
				class={[buttonClass, 'text-amber-200']}
				onclick={() => onpractise(name, replayable)}
			>
				Practise {replayable.length > MAX_POSITIONS
					? `${MAX_POSITIONS} of these`
					: replayable.length === 1
						? 'this'
						: 'these'}
			</button>
		{/if}
		<ul>
			{#each moments as moment (`${moment.url} ${moment.ply} ${'outcome' in moment ? moment.outcome : ''}`)}
				{const game = $derived(patterns.gameOf(moment))}
				{#if game}
					<li>
						<button
							type="button"
							class="flex w-full cursor-pointer gap-2 px-3 py-1 text-left hover:bg-white/5 hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60"
							onclick={() => onopen(game, moment.ply + 1)}
						>
							<span class="shrink-0 text-white">{game.opening.lines[0][moment.ply].label}</span>
							<span class="truncate">{game.opponent}</span>
							<span class="ml-auto shrink-0 text-white/40">
								{'outcome' in moment ? outcomes[moment.outcome] : date.format(game.endedAt)}
							</span>
						</button>
					</li>
				{/if}
			{:else}
				<li class="px-3 py-1 text-white/50">You found every one of them.</li>
			{/each}
		</ul>
	</div>
{/snippet}

<section
	aria-label="Patterns and progress"
	class="flex h-[70dvh] shrink-0 flex-col border-[0.5px] border-white/25 text-sm text-white/70 lg:h-(--board-size)"
>
	<header
		class="flex h-12 shrink-0 items-center justify-between border-b-[0.5px] border-white/25 px-3"
	>
		<div role="group" aria-label="What to show" class="flex gap-4">
			{#each ['patterns', 'progress'] as const as tab (tab)}
				<button
					type="button"
					aria-pressed={patterns.tab === tab}
					class="cursor-pointer text-white/40 capitalize hover:text-white focus-visible:outline-1 focus-visible:outline-white/60 aria-pressed:text-white"
					onclick={() => (patterns.tab = tab)}
				>
					{tab}
				</button>
			{/each}
		</div>
		<span class="text-xs text-white/40 tabular-nums">{count} {count === 1 ? 'game' : 'games'}</span>
	</header>

	{#if bulk.error}
		<p role="alert" class="border-b-[0.5px] border-white/25 px-3 py-2 text-xs text-red-300">
			{bulk.error}
		</p>
	{/if}
	{#if bulk.running}
		<div
			class="relative flex justify-between gap-2 border-b-[0.5px] border-white/25 px-3 py-2 text-xs text-white/50"
		>
			<span class="tabular-nums">Reviewing {games.length - left + 1} of {games.length}…</span>
			<button
				type="button"
				class="cursor-pointer underline hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
				onclick={() => bulk.stop()}
			>
				Stop
			</button>
			<span
				class="absolute bottom-0 left-0 h-px bg-violet-500 transition-[width] motion-reduce:transition-none"
				style:width={`${((games.length - left + bulk.progress) / games.length) * 100}%`}
			></span>
		</div>
	{:else if left > 0}
		<button
			type="button"
			class={[buttonClass, 'border-b-[0.5px] border-white/25 text-amber-200']}
			onclick={() => bulk.start()}
		>
			{left === games.length
				? `Review all ${left} games`
				: `Review the other ${left === 1 ? 'game' : `${left} games`}`}
		</button>
	{/if}

	{#if speeds.length > 1}
		<div
			role="group"
			aria-label="Speed"
			class="flex flex-wrap gap-x-3 gap-y-1 border-b-[0.5px] border-white/25 px-3 py-2 text-xs text-white/40"
		>
			{#each [undefined, ...speeds] as speed (speed)}
				<button
					type="button"
					aria-pressed={patterns.speed === speed}
					class="cursor-pointer capitalize hover:text-white focus-visible:outline-1 focus-visible:outline-white/60 aria-pressed:text-white"
					onclick={() => (patterns.speed = speed)}
				>
					{speed ?? 'All'}
				</button>
			{/each}
		</div>
	{/if}

	{#key patterns.tab}
		<div class="min-h-0 flex-1 overflow-y-auto">
			{#if patterns.tab === 'progress'}
				<ProgressPanel {patterns} />
			{:else}
				{#if games.length === 0}
					<p class="p-3 text-white/50">What your games have in common shows up here.</p>
				{:else if mistakes.length === 0 && tactics.length === 0}
					<p class="p-3 text-white/50">
						{left > 0
							? 'Nothing stands out yet. It takes more reviewed games to see what they have in common.'
							: 'Nothing came up often enough to be a pattern.'}
					</p>
				{/if}
				{#if mistakes.length > 0}
					<h3 class="px-3 pt-3 pb-1 text-xs text-white/40">What goes wrong</h3>
					<ul>
						{#each mistakes as row (row.id)}
							<li>
								<button
									type="button"
									aria-expanded={patterns.selected === row.id}
									class={[buttonClass, 'aria-expanded:bg-white/5 aria-expanded:text-white']}
									onclick={() => patterns.toggle(row.id)}
								>
									<span class="flex justify-between gap-2">
										{row.name}
										<span class="text-white tabular-nums">{row.moments.length}</span>
									</span>
									{@render bar(row.moments.length / most, 'bg-violet-500')}
								</button>
								{#if patterns.selected === row.id}{@render examples(row)}{/if}
							</li>
						{/each}
					</ul>
				{/if}
				{#if tactics.length > 0}
					<h3 class="px-3 pt-3 pb-1 text-xs text-white/40">Tactics</h3>
					<ul>
						{#each tactics as row (row.id)}
							{const chances = $derived(row.found + row.missed)}
							<li>
								<button
									type="button"
									aria-expanded={patterns.selected === row.id}
									class={[buttonClass, 'aria-expanded:bg-white/5 aria-expanded:text-white']}
									onclick={() => patterns.toggle(row.id)}
								>
									<span class="flex justify-between gap-2">
										{row.name}
										{#if chances > 0}
											<span class="whitespace-nowrap text-white tabular-nums">
												found {row.found} of {chances}
											</span>
										{/if}
									</span>
									{#if chances > 0}{@render bar(row.found / chances, 'bg-violet-500')}{/if}
									{#if row.allowed > 0}
										<span class="mt-1 block text-xs text-white/40">
											Allowed your opponents {row.allowed}
										</span>
									{/if}
								</button>
								{#if patterns.selected === row.id}{@render examples(row)}{/if}
							</li>
						{/each}
					</ul>
				{/if}
				{#if paces.length > 0}
					<h3 class="px-3 pt-3 pb-1 text-xs text-white/40">Mistakes per 40 moves, by time</h3>
					<dl>
						{#each paces as { pace, rate, moves, mistakes } (pace)}
							<div class="px-3 py-2" title={PACES[pace].meaning}>
								<div class="flex justify-between gap-2">
									<dt>{PACES[pace].name}</dt>
									<dd class="text-white tabular-nums">{rate.toFixed(1)}</dd>
								</div>
								{@render bar(highestRate > 0 ? rate / highestRate : 0, 'bg-violet-500')}
								<p class="mt-1 text-xs text-white/40 tabular-nums">
									{mistakes} in {moves} moves
								</p>
							</div>
						{/each}
					</dl>
				{/if}
				{#if unexplained > 0}
					<p class="px-3 pt-2 pb-3 text-xs text-white/40">
						{unexplained} of your {mistakeCount} mistakes have no clear cause, so they aren't listed.
					</p>
				{/if}
			{/if}
		</div>
	{/key}
</section>
