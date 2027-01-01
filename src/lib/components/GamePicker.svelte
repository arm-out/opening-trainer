<script lang="ts">
	import type { Game } from '#lib/chesscom.ts';
	import SidebarTools from '#lib/components/SidebarTools.svelte';
	import type { RecentGames } from '#lib/recent-games.svelte.ts';
	import { savedReviews } from '#lib/saved-reviews.svelte.ts';

	interface Props {
		recent: RecentGames;
		selected: Game | undefined;
		/** Whether the patterns are open instead of a game. */
		showsPatterns: boolean;
		onselect: (game: Game) => void;
		onpatterns: () => void;
		onexplore: () => void;
		onpuzzles: () => void;
		onclose: () => void;
	}

	let {
		recent,
		selected,
		showsPatterns,
		onselect,
		onpatterns,
		onexplore,
		onpuzzles,
		onclose
	}: Props = $props();

	// Updating the list makes new objects for the same games.
	const isSelected = ({ url }: Game) => url === selected?.url;

	const accuracyOf = ({ url }: Game) => savedReviews.get(url)?.accuracy;

	function formatDate(date: Date) {
		const isThisYear = date.getFullYear() === new Date().getFullYear();
		const year = isThisYear ? undefined : 'numeric';
		return date.toLocaleDateString('en', { month: 'short', day: 'numeric', year });
	}

	const sides = { white: 'White', black: 'Black' };
	const results = {
		won: { text: 'Won', color: 'text-green-300' },
		lost: { text: 'Lost', color: 'text-red-300' },
		drew: { text: 'Draw', color: 'text-white/40' }
	};
	const iconClass =
		'grid size-8 shrink-0 cursor-pointer place-items-center text-white/50 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60 disabled:pointer-events-none';
</script>

<section
	aria-labelledby="games-heading"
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
		<h2 id="games-heading" class="mr-auto text-sm">Review games</h2>
		<button
			type="button"
			aria-label="Update from Chess.com"
			title="Update from Chess.com"
			aria-busy={recent.loading}
			disabled={recent.loading}
			class={iconClass}
			onclick={() => recent.refresh()}
		>
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.25"
				stroke-linecap="round"
				stroke-linejoin="round"
				class={['size-4', recent.loading && 'animate-spin']}
				aria-hidden="true"
			>
				<path
					d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5"
				/>
			</svg>
		</button>
		<button
			type="button"
			aria-label="Change player"
			title="Change player"
			class={iconClass}
			onclick={() => recent.ask()}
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
				<circle cx="12" cy="8" r="4" />
				<path d="M4 21a8 8 0 0 1 16 0" />
			</svg>
		</button>
	</header>

	<p
		role="alert"
		class="border-b-[0.5px] border-white/25 px-3 py-2 text-xs text-red-300 empty:hidden"
	>
		{recent.error}
	</p>

	{#if recent.games.length > 0}
		<button
			type="button"
			aria-pressed={showsPatterns}
			class="flex cursor-pointer items-center gap-2 border-b-[0.5px] border-white/25 px-3 py-2.5 text-left text-sm hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60 aria-pressed:bg-white/5 aria-pressed:text-white"
			onclick={onpatterns}
		>
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.25"
				stroke-linecap="round"
				stroke-linejoin="round"
				class="size-4 shrink-0"
				aria-hidden="true"
			>
				<path d="M4 20V4M4 20h16M8 15l4-5 3 3 5-7" />
			</svg>
			Patterns and progress
		</button>
	{/if}

	<div class="min-h-0 flex-1 overflow-y-auto pb-2">
		<h3 class="truncate px-3 pt-3 pb-1 text-xs text-white/40">{recent.username}</h3>
		{#if recent.games.length === 0 && recent.loading}
			<p class="px-3 py-2 text-sm text-white/50">Getting your games…</p>
		{/if}
		<ul>
			{#each recent.games as game (game.url)}
				<li class={['flex items-center', isSelected(game) && 'bg-white/5']}>
					<button
						type="button"
						aria-pressed={isSelected(game)}
						class="min-w-0 flex-1 cursor-pointer scroll-mb-12 px-3 py-2 text-left text-sm hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60 aria-pressed:text-white"
						onclick={() => onselect(game)}
					>
						<span class="flex items-baseline gap-2">
							<span class="truncate" title={game.opponent}>{game.opponent}</span>
							{#if accuracyOf(game) !== undefined}
								<span class="ml-auto text-xs text-white/40 tabular-nums" title="Your accuracy">
									{accuracyOf(game)?.toFixed(0)}%
								</span>
							{/if}
						</span>
						<span class="block truncate text-xs text-white/40">
							<span class={results[game.result].color}>{results[game.result].text}</span>
							as {sides[game.side]} ·
							{formatDate(game.endedAt)}
						</span>
					</button>
					{#if isSelected(game)}
						<a
							href={game.url}
							target="_blank"
							rel="external noopener"
							aria-label="Open on Chess.com"
							title="Open on Chess.com"
							class={['mr-2', iconClass]}
						>
							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="1.25"
								stroke-linecap="round"
								stroke-linejoin="round"
								class="size-3.5"
								aria-hidden="true"
							>
								<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />
							</svg>
						</a>
					{/if}
				</li>
			{/each}
		</ul>
	</div>

	<SidebarTools current="review" {onexplore} {onpuzzles} onreview={onclose} />
</section>
