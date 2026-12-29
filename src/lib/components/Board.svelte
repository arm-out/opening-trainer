<script lang="ts">
	import { Chessground } from '@lichess-org/chessground';
	import type { Config } from '@lichess-org/chessground/config';
	import type { SquareName } from 'chessops/types';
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
		const { fen, orientation, turn, check, lastMove, movable, dests, shapes } = view;
		return {
			fen,
			orientation,
			turnColor: turn,
			check,
			lastMove,
			viewOnly: !movable,
			movable: { color: movable, dests },
			drawable: { autoShapes: shapes }
		};
	}

	const board: Attachment<HTMLElement> = (element) => {
		const ground = Chessground(element, { movable: { free: false } });

		function update() {
			// Turning the board while it's locked would leave it ignoring clicks for good.
			ground.set({ viewOnly: false });
			ground.set(toConfig(view));
			if (!view.movable) ground.cancelMove();
			else if (view.dests) ground.playPremove();
		}

		function handleMove(from: string, to: string) {
			onmove(from as SquareName, to as SquareName);
			update();
		}

		ground.set({ movable: { events: { after: handleMove } } });
		$effect(update);
		return () => ground.destroy();
	};
</script>

<div {@attach board} class="board @container aspect-square w-full"></div>

<style>
	.board {
		--light-square: #f0d9b5;
		--dark-square: #b58863;
	}

	.board :global(cg-board) {
		background: repeating-conic-gradient(var(--dark-square) 0 25%, var(--light-square) 0 50%) 0 0 /
			25% 25%;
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
