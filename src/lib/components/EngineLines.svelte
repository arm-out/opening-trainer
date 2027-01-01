<script lang="ts">
	import type { Evaluation } from '#lib/engine.ts';
	import { fullEngineFile } from '#lib/full-engine.svelte.ts';
	import { toMoves } from '#lib/game-review.svelte.ts';
	import { LiveEngine } from '#lib/live-engine.svelte.ts';
	import { type OpeningMove, toMoveText } from '#lib/opening.ts';
	import { formatScore } from '#lib/review.ts';
	import { FULL_SIZE } from '#lib/stockfish.ts';
	import type { Position } from 'chessops/chess';
	import { onMount } from 'svelte';

	interface Props {
		position: Position;
		/** What the review found, to show until this engine has looked as deep. */
		known: Evaluation | undefined;
		/** Whether to run the engine. */
		active: boolean;
		/** Chooses the first of the moves. */
		onchoose: (moves: OpeningMove[]) => void;
	}

	let { position, known, active, onchoose }: Props = $props();

	const MAX_MOVES = 8;
	const megabytes = Math.round(FULL_SIZE / 1_000_000);

	let restored = $state(false);
	onMount(async () => {
		await fullEngineFile.restore();
		restored = true;
	});

	let engine = $state.raw<LiveEngine>();
	$effect(() => {
		if (!restored) return;
		const current = new LiveEngine(fullEngineFile.url);
		engine = current;
		return () => current.quit();
	});
	$effect(() => (active ? engine?.evaluate(position) : undefined));

	const live = $derived(engine?.evaluationOf(position));
	const evaluation = $derived(live && live.depth >= (known?.depth ?? 0) ? live : known);
	const lines = $derived.by(() => {
		if (!evaluation) return [];
		return evaluation.lines.map((line) => {
			const moves = toMoves(position, line.moves.slice(0, MAX_MOVES));
			return {
				score: formatScore(line.score, position.turn),
				moves,
				text: toMoveText(position, moves)
			};
		});
	});

	const linkClass =
		'cursor-pointer text-white/70 underline hover:text-white focus-visible:outline-1 focus-visible:outline-white/60';
</script>

<!-- Every part has a fixed height, so that nothing below it moves. -->
<section aria-label="Engine" class="shrink-0 border-[0.5px] border-white/25 text-sm text-white/70">
	<p class="flex h-12 items-center gap-2 px-3">
		<span class="text-lg text-white tabular-nums">{lines[0]?.score ?? '…'}</span>
		<span class="ml-auto truncate text-xs text-white/40">
			{#if engine?.failed}
				<span class="text-red-300">The engine stopped working.</span>
			{:else if position.isEnd()}
				{position.isCheckmate() ? 'Checkmate' : 'Draw'}
			{:else}
				Stockfish{evaluation ? `, depth ${evaluation.depth}` : ''}
			{/if}
		</span>
	</p>
	<ul class="h-20 overflow-hidden border-t-[0.5px] border-white/25 py-1">
		{#each lines as { score, moves, text }, rank (rank)}
			{#if moves.length > 0}
				<li>
					<button
						type="button"
						title={text}
						class="flex h-6 w-full cursor-pointer items-center gap-2 px-3 text-left text-xs hover:bg-white/5 hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60"
						onclick={() => onchoose(moves)}
					>
						<span class="w-9 shrink-0 text-white tabular-nums">{score}</span>
						<span class="truncate">{text}</span>
					</button>
				</li>
			{/if}
		{/each}
	</ul>
	<p
		class="flex h-9 items-center justify-between gap-2 border-t-[0.5px] border-white/25 px-3 text-xs whitespace-nowrap text-white/50"
	>
		{#if !restored}
			<span></span>
		{:else if fullEngineFile.url}
			Full engine
		{:else if fullEngineFile.downloading}
			Downloading… {Math.floor(fullEngineFile.progress * 100)}%
			<button type="button" class={linkClass} onclick={() => fullEngineFile.cancel()}>
				Cancel
			</button>
		{:else}
			{#if fullEngineFile.error}
				<span role="alert" class="truncate text-red-300" title={fullEngineFile.error}>
					Download failed
				</span>
			{:else}
				Small engine
			{/if}
			<button
				type="button"
				title="Download the full engine once, for better evaluations"
				class={linkClass}
				onclick={() => fullEngineFile.download()}
			>
				{fullEngineFile.error ? 'Try again' : `Get full (${megabytes} MB)`}
			</button>
		{/if}
	</p>
</section>
