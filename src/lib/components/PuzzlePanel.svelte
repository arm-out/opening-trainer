<script lang="ts">
	import SidebarTools from '#lib/components/SidebarTools.svelte';
	import { digests } from '#lib/digests.svelte.ts';
	import { lichess } from '#lib/lichess-account.svelte.ts';
	import { TACTICS } from '#lib/patterns.ts';
	import {
		findCarryover,
		findWeakSpots,
		firstStart,
		resultOf,
		roundOf,
		ROUNDS,
		SET_SIZE
	} from '#lib/puzzle-set.ts';
	import { puzzles } from '#lib/puzzles.svelte.ts';

	interface Props {
		/** The username on Chess.com. */
		player: string;
		onexplore: () => void;
		onreview: () => void;
		onclose: () => void;
	}

	let { player, onexplore, onreview, onclose }: Props = $props();

	const MAX_SPOTS = 3;
	const MAX_PAST = 5;

	const set = $derived(puzzles.current);
	const round = $derived(set ? roundOf(set) : 0);
	const past = $derived(
		Object.entries(puzzles.data.past)
			.sort(([a], [b]) => Number(b) - Number(a))
			.map(([, results], index, all) => ({ number: all.length - index, results }))
	);
	const games = $derived(digests.of(player).map(([, digest]) => digest));
	const spots = $derived(findWeakSpots(games).slice(0, MAX_SPOTS));
	const startedAt = $derived(firstStart(puzzles.data));
	const carryover = $derived(startedAt === undefined ? undefined : findCarryover(games, startedAt));

	const percent = (right: number, total: number) => `${Math.round((right / total) * 100)}%`;
	const changes = {
		better: { text: '↑ Better', color: 'text-green-300' },
		worse: { text: '↓ Worse', color: 'text-red-300' },
		unclear: { text: 'No clear change', color: 'text-white/40' }
	};

	const buttonClass =
		'cursor-pointer underline hover:text-white focus-visible:outline-1 focus-visible:outline-white/60';
	const headingClass = 'px-3 pt-4 pb-1 text-xs text-white/40';
</script>

<section
	aria-labelledby="puzzles-heading"
	class="flex h-full min-h-48 flex-col border-[0.5px] border-white/25 text-white/70"
>
	<header class="flex items-center border-b-[0.5px] border-white/25 py-2 pr-3 pl-1">
		<button
			type="button"
			aria-label="Back to repertoire"
			title="Back to repertoire"
			class="grid size-8 shrink-0 cursor-pointer place-items-center text-white/50 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
			onclick={onclose}
		>
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.25"
				stroke-linecap="round"
				stroke-linejoin="round"
				class="size-4"
				aria-hidden="true"
			>
				<path d="m14 6-6 6 6 6" />
			</svg>
		</button>
		<h2 id="puzzles-heading" class="mr-auto text-sm">Puzzles</h2>
		{#if lichess.rating !== undefined}
			<span class="text-sm text-white tabular-nums" title="Your puzzle rating on Lichess">
				{lichess.rating}
			</span>
		{/if}
	</header>

	<div
		class="flex items-baseline justify-between gap-3 border-b-[0.5px] border-white/25 px-3 py-2 text-xs"
	>
		{#if lichess.token}
			<span class="truncate text-white/50" title={lichess.username}>
				{lichess.username} on Lichess
			</span>
			<button type="button" class={buttonClass} onclick={() => lichess.logout()}>Log out</button>
		{:else}
			<span class="text-white/50">
				{lichess.username ? 'You were logged out' : 'To get a rating'}
			</span>
			<button type="button" class={buttonClass} onclick={() => lichess.login()}>
				Log in to Lichess
			</button>
		{/if}
	</div>

	<p
		role="alert"
		class="border-b-[0.5px] border-white/25 px-3 py-2 text-xs text-red-300 empty:hidden"
	>
		{[puzzles.error, lichess.error].filter(Boolean).join(' ')}
	</p>

	<div class="min-h-0 flex-1 overflow-y-auto pb-3 text-sm">
		<h3 class={headingClass}>Set {past.length + 1}</h3>
		<ol>
			{#each { length: ROUNDS }, index (index)}
				{const result = $derived(set && resultOf(set, index))}
				{const done = $derived(result?.[1] ?? 0)}
				<li class="px-3 py-1.5" aria-current={set && index === round ? 'step' : undefined}>
					<p class="flex items-baseline justify-between gap-2">
						<span
							class={[set && index === round ? 'text-white' : index > round && 'text-white/40']}
						>
							Round {index + 1}
						</span>
						<span class="text-xs text-white/50 tabular-nums">
							{#if result && done >= SET_SIZE}
								{percent(result[0], result[1])} right · {result[2]} s each
							{:else if set && index === round}
								{done} / {SET_SIZE}
							{/if}
						</span>
					</p>
					<div class="mt-1 h-px bg-white/15">
						<div
							class="h-px bg-violet-500 transition-[width] motion-reduce:transition-none"
							style:width={`${Math.min(100, (done / SET_SIZE) * 100)}%`}
						></div>
					</div>
				</li>
			{/each}
		</ol>
		{#if !set}
			<p class="px-3 pt-2 text-xs text-white/40">
				You solve the same {SET_SIZE} puzzles in every round, a little faster each time.
			</p>
		{/if}

		{#if spots.length > 0}
			<h3 class={headingClass}>What you miss most</h3>
			<ul>
				{#each spots as { kind } (kind)}
					<li class="px-3 py-0.5">{TACTICS[kind]}</li>
				{/each}
			</ul>
		{/if}

		{#if carryover}
			<h3 class={headingClass}>Tactics you find in your games</h3>
			<div class="px-3">
				{#if carryover.change}
					<p class="flex items-baseline justify-between gap-2 tabular-nums">
						<span>
							<span class="text-white/40">{percent(carryover.before ?? 0, 1)} →</span>
							<span class="text-white">{percent(carryover.since ?? 0, 1)}</span>
						</span>
						<span class={['text-xs', changes[carryover.change].color]}>
							{changes[carryover.change].text}
						</span>
					</p>
				{:else}
					{#if carryover.before !== undefined}
						<p class="tabular-nums">{percent(carryover.before, 1)} before puzzles</p>
					{/if}
					<p class="text-xs text-white/40">
						{carryover.missing > 0
							? `${carryover.missing} more chances in new games until there's something to compare.`
							: 'There were too few chances in your games before puzzles to compare.'}
					</p>
				{/if}
			</div>
		{/if}

		{#if past.length > 0}
			<h3 class={headingClass}>Earlier sets, first to last round</h3>
			<ul>
				{#each past.slice(0, MAX_PAST) as { number, results } (number)}
					{const first = $derived(results[0])}
					{const last = $derived(results[results.length - 1])}
					<li class="flex items-baseline justify-between gap-2 px-3 py-0.5 tabular-nums">
						<span>Set {number}</span>
						<span class="text-xs text-white/50">
							{percent(first[0], first[1])} → {percent(last[0], last[1])} ·
							{first[2]} → {last[2]} s
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<SidebarTools current="puzzles" {onexplore} onpuzzles={onclose} {onreview} />
</section>
