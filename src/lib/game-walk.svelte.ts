import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import type { Game } from '#lib/chesscom.ts';
import type { MoveTree } from '#lib/explorer.ts';
import { analysisUrl } from '#lib/lichess.ts';
import { toMoveText } from '#lib/opening.ts';
import { checkPrep, optionFor, type PrepCheck } from '#lib/prep.ts';
import { playSound } from '#lib/sound.ts';
import type { Annotation, BoardView } from '#lib/trainer.svelte.ts';

/** Steps through a game until it leaves the repertoire. */
export class GameWalk {
	readonly game: Game;
	readonly check: PrepCheck;
	readonly #tree: MoveTree;
	#ply = $state(0);

	/** Takes only the moves of the chapters for the side the player had. */
	constructor(game: Game, tree: MoveTree) {
		this.game = game;
		this.#tree = tree;
		this.check = checkPrep(game.opening, game.side, tree);
	}

	get started() {
		return this.#ply > 0;
	}

	get atEnd() {
		return this.#ply === this.check.moves.length;
	}

	get view(): BoardView {
		const position = this.#positionAt(this.#ply);
		const last = this.#played.at(-1);
		return {
			fen: makeFen(position.toSetup()),
			orientation: this.game.side,
			turn: position.turn,
			check: position.isCheck(),
			lastMove: last && [last.from, last.to],
			shapes: this.atEnd ? this.#shapes : []
		};
	}

	get moveText() {
		return toMoveText(this.game.opening.start, this.#played);
	}

	get analysisUrl() {
		const { opening, side } = this.game;
		return analysisUrl({ start: opening.start, side }, this.#played);
	}

	/** The repertoire's comments on the last move, and at the end on what it has next. */
	get annotations(): Annotation[] {
		const last = this.#played.at(-1);
		const option = last && optionFor(this.#tree, this.#positionAt(this.#ply - 1), last);
		const next = this.atEnd ? this.check.expected : [];
		return [...(option ? [option] : []), ...next].flatMap(({ notes }) => notes);
	}

	/** The chapters that have the last move that was still in the repertoire. */
	get chapters(): string[] {
		const { moves } = this.check;
		const last = moves.at(-1);
		const option = last && optionFor(this.#tree, this.#positionAt(moves.length - 1), last);
		return option?.chapters.map(({ name }) => name) ?? [];
	}

	browse(step: -1 | 1) {
		if (step === 1 && !this.atEnd) {
			void playSound(this.check.moves[this.#ply].capture ? 'capture' : 'move');
		}
		this.#ply = Math.min(Math.max(this.#ply + step, 0), this.check.moves.length);
	}

	restart() {
		this.#ply = 0;
	}

	skipToEnd() {
		this.#ply = this.check.moves.length;
	}

	get #played() {
		return this.check.moves.slice(0, this.#ply);
	}

	/** The move that left the repertoire, next to the moves that are in it. */
	get #shapes(): DrawShape[] {
		const { departure, expected, outcome } = this.check;
		const shapes: DrawShape[] = expected.map(({ move: { from, to } }) => ({
			orig: from,
			dest: to,
			brush: 'blue'
		}));
		if (departure) {
			const brush = outcome === 'mistake' ? 'red' : 'yellow';
			shapes.push({ orig: departure.from, dest: departure.to, brush });
		}
		return shapes;
	}

	#positionAt(ply: number): Position {
		return this.check.moves[ply - 1]?.after ?? this.game.opening.start;
	}
}
