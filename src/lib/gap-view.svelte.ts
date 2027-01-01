import type { Position } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { makeFen } from 'chessops/fen';
import type { SquareName } from 'chessops/types';
import type { Evaluation } from '#lib/engine.ts';
import type { Gap } from '#lib/gaps.ts';
import { analysisUrl } from '#lib/lichess.ts';
import { moveBetween } from '#lib/moves.ts';
import { type OpeningMove, toMoveText } from '#lib/opening.ts';
import { departureShapes } from '#lib/prep.ts';
import { playSound } from '#lib/sound.ts';
import type { Annotation, BoardView } from '#lib/trainer.svelte.ts';

/** Shows a move that left the repertoire, and lets the user look for an answer. */
export class GapView {
	readonly gap: Gap;
	readonly annotations: Annotation[] = [];
	/** The engine has nothing to wait for. */
	readonly active = true;
	/** Keeps the moves after the one on the board, so that stepping forward returns to them. */
	#path = $state.raw<OpeningMove[]>([]);
	#ply = $state(0);
	#live = $state.raw<{ position: Position; evaluation: Evaluation }>();

	constructor(gap: Gap) {
		this.gap = gap;
		this.restart();
	}

	get position(): Position {
		return this.#path[this.#ply - 1]?.after ?? this.gap.start;
	}

	get evaluation(): Evaluation | undefined {
		return this.#live?.position === this.position ? this.#live.evaluation : undefined;
	}

	setLive(position: Position, evaluation: Evaluation) {
		this.#live = { position, evaluation };
	}

	get started() {
		return this.#ply > 0;
	}

	/** Whether the board is right after the move. */
	get atGap() {
		return this.#path[this.#ply - 1] === this.gap.move;
	}

	get moveText() {
		return toMoveText(this.gap.start, this.#played);
	}

	get analysisUrl() {
		return analysisUrl(this.gap, this.#played);
	}

	get view(): BoardView {
		const { position, gap } = this;
		const last = this.#played.at(-1);
		const before = this.#ply === gap.line.length && this.#path[this.#ply] === gap.move;
		const ended = position.isEnd();
		return {
			fen: makeFen(position.toSetup()),
			orientation: gap.side,
			turn: position.turn,
			check: position.isCheck(),
			lastMove: last && [last.from, last.to],
			movable: ended ? undefined : position.turn,
			dests: ended ? undefined : chessgroundDests(position),
			shapes: before ? departureShapes(gap.expected, gap.move, gap.side) : []
		};
	}

	play(from: SquareName, to: SquareName) {
		const move = moveBetween(this.position, from, to);
		if (move) this.choose([move]);
	}

	/** Plays the first of some moves from the position on the board. */
	choose([move]: OpeningMove[]) {
		if (!move) return;
		this.#path = [...this.#played, move];
		this.#ply += 1;
		void playSound(move.capture ? 'capture' : 'move');
	}

	browse(step: -1 | 1) {
		this.#ply = Math.min(Math.max(this.#ply + step, 0), this.#path.length);
	}

	restart() {
		this.#path = [...this.gap.line, this.gap.move];
		this.#ply = this.#path.length;
	}

	get #played() {
		return this.#path.slice(0, this.#ply);
	}
}
