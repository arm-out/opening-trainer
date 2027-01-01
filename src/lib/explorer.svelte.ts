import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import type { Color, SquareName } from 'chessops/types';
import { makeUci, opposite } from 'chessops/util';
import { destsOf, type MoveOption, type MoveTree, sideOf, targetsOf } from '#lib/explorer.ts';
import { analysisUrl } from '#lib/lichess.ts';
import { type Opening, type OpeningMove, positionKey, toMoveText } from '#lib/opening.ts';
import { playSound } from '#lib/sound.ts';
import type { Annotation, BoardView } from '#lib/trainer.svelte.ts';

/** Walks through the moves of every chapter. */
export class Explorer {
	readonly #tree: () => MoveTree;
	readonly #start: Position;
	readonly #startSide: Color;
	/** The side chosen with the flip button, for as long as the line's own side stays the same. */
	#flipped = $state.raw<{ from: Color; to: Color }>();
	/** Keeps the moves after the one on the board, so that stepping forward returns to them. */
	#path = $state.raw<OpeningMove[]>([]);
	#ply = $state(0);

	constructor(tree: () => MoveTree, { start, side }: Pick<Opening, 'start' | 'side'>) {
		this.#tree = tree;
		this.#start = start;
		this.#startSide = side;
	}

	get options(): MoveOption[] {
		return this.#optionsAt(this.#ply);
	}

	get started() {
		return this.#ply > 0;
	}

	get view(): BoardView {
		const position = this.#positionAt(this.#ply);
		const last = this.#played.at(-1);
		const { options } = this;
		return {
			fen: makeFen(position.toSetup()),
			orientation: this.#side,
			turn: position.turn,
			check: position.isCheck(),
			lastMove: last && [last.from, last.to],
			movable: options.length > 0 ? position.turn : undefined,
			dests: options.length > 0 ? destsOf(options) : undefined,
			shapes: options.map(({ move: { from, to } }) => ({ orig: from, dest: to, brush: 'blue' }))
		};
	}

	get moveText() {
		return toMoveText(this.#start, this.#played);
	}

	get analysisUrl() {
		return analysisUrl({ start: this.#start, side: this.#side }, this.#played);
	}

	/** What the chapters say about the move that led here. */
	get annotations(): Annotation[] {
		return this.#lastOption?.notes ?? [];
	}

	play(from: SquareName, to: SquareName) {
		const option = this.options.find(
			({ move }) => move.from === from && targetsOf(move).includes(to)
		);
		if (option) this.choose(option);
	}

	choose({ uci, move }: MoveOption) {
		const next = this.#path[this.#ply];
		if (!next || makeUci(next.move) !== uci) {
			// The chapter may number its moves differently if it got here by another move order.
			const after = this.#positionAt(this.#ply).clone();
			after.play(move.move);
			this.#path = [...this.#played, { ...move, after }];
		}
		this.#ply += 1;
		void playSound(move.capture ? 'capture' : 'move');
	}

	/** Steps back, or forward along the moves already visited and then the first of the options. */
	browse(step: -1 | 1) {
		if (step === -1) this.#ply = Math.max(this.#ply - 1, 0);
		else if (this.#ply < this.#path.length) this.#ply += 1;
		else if (this.options.length > 0) this.choose(this.options[0]);
	}

	restart() {
		this.#ply = 0;
	}

	flip() {
		this.#flipped = { from: this.#lineSide, to: opposite(this.#side) };
	}

	get #side(): Color {
		return this.#flipped?.from === this.#lineSide ? this.#flipped.to : this.#lineSide;
	}

	/** The user's side in the line, or the one they started with while it could still be either. */
	get #lineSide(): Color {
		return (this.#lastOption && sideOf(this.#lastOption)) ?? this.#startSide;
	}

	/** The option that was chosen to get here. */
	get #lastOption(): MoveOption | undefined {
		const last = this.#played.at(-1);
		if (!last) return undefined;
		const uci = makeUci(last.move);
		return this.#optionsAt(this.#ply - 1).find((option) => option.uci === uci);
	}

	get #played() {
		return this.#path.slice(0, this.#ply);
	}

	#positionAt(ply: number): Position {
		return this.#path[ply - 1]?.after ?? this.#start;
	}

	#optionsAt(ply: number): MoveOption[] {
		return this.#tree().get(positionKey(this.#positionAt(ply))) ?? [];
	}
}
