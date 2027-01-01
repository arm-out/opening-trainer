<script lang="ts">
	import { Chessground } from '@lichess-org/chessground';
	import type { Config } from '@lichess-org/chessground/config';
	import type { SquareName } from 'chessops/types';
	import { untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import type { BoardView } from '#lib/trainer.svelte.ts';
	import '@lichess-org/chessground/assets/chessground.base.css';
	import '@lichess-org/chessground/assets/chessground.brown.css';
	import '@lichess-org/chessground/assets/chessground.cburnett.css';

	interface Props {
		view: BoardView;
		onmove: (from: SquareName, to: SquareName) => void;
	}

	let { view, onmove }: Props = $props();

	function toConfig(view: BoardView): Config {
		const { fen, turn, check, lastMove, movable, dests, shapes } = view;
		return {
			fen,
			turnColor: turn,
			check,
			lastMove,
			viewOnly: !movable,
			movable: { color: movable, dests },
			drawable: { autoShapes: shapes }
		};
	}

	const orientation = $derived(view.orientation);

	// Makes a new board when the orientation changes. Turning an existing one can leave its old arrows
	// behind, and ignoring clicks for good if it's locked at the time.
	const board: Attachment<HTMLElement> = (element) => {
		const ground = Chessground(element, {
			orientation,
			fen: untrack(() => view.fen),
			movable: { free: false, events: { after: handleMove } }
		});

		function update() {
			ground.set(toConfig(view));
			if (!view.movable) ground.cancelMove();
			else if (view.dests) ground.playPremove();
		}

		function handleMove(from: string, to: string) {
			onmove(from as SquareName, to as SquareName);
			update();
		}

		$effect(update);
		return () => ground.destroy();
	};
</script>

<div
	{@attach board}
	class="board @container aspect-square w-full"
	style:--last-move={view.lastMoveColor}
></div>

<style>
	.board {
		--light-square: #f0d9b5;
		--dark-square: #b58863;
	}

	.board :global(cg-board) {
		background: repeating-conic-gradient(var(--dark-square) 0 25%, var(--light-square) 0 50%) 0 0 /
			25% 25%;
	}

	/* The states that aren't about the last move keep their own color. */
	.board
		:global(
			square.last-move:not(.selected, .current-premove, .move-dest:hover, .premove-dest:hover)
		) {
		background-color: color-mix(in srgb, var(--last-move, rgb(155 199 0 / 55%)) 75%, transparent);
	}

	.board :global(coords coord:nth-child(n)) {
		color: var(--dark-square);
	}

	.board:global(.orientation-white) :global(coords coord:nth-child(odd)),
	.board:global(.orientation-black) :global(coords coord:nth-child(even)) {
		color: var(--light-square);
	}

	.board :global(coords) {
		opacity: 1;
		font-size: max(9px, 1.5cqi);
		font-weight: 600;
	}

	.board :global(coords.files) {
		bottom: 0;
		left: 0;
		height: auto;
		text-align: right;
	}

	.board :global(coords.files coord) {
		flex: 1 1 0;
		padding-right: 3px;
	}

	.board :global(coords.ranks) {
		top: 0;
		left: 3px;
	}

	.board :global(coords.ranks coord) {
		flex: 1 1 0;
		transform: none;
	}
</style>
