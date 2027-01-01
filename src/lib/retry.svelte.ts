import { chessgroundDests } from 'chessops/compat';
import { makeFen } from 'chessops/fen';
import type { SquareName } from 'chessops/types';
import { makeUci } from 'chessops/util';
import type { Evaluation } from '#lib/engine.ts';
import { evaluateGame } from '#lib/evaluate-game.ts';
import { iconShape, squareColor } from '#lib/labels.ts';
import { moveBetween } from '#lib/moves.ts';
import type { OpeningMove } from '#lib/opening.ts';
import { hasBetterMove, judge, type Verdict } from '#lib/review.ts';
import type { ReviewedGame } from '#lib/reviewed-game.ts';
import { playSound } from '#lib/sound.ts';
import type { BoardView } from '#lib/trainer.svelte.ts';

type Phase =
	/** Waiting for a move. */
	| 'finding'
	/** The engine is looking at the move. */
	| 'checking'
	| 'found'
	/** The user gave up on this one. */
	| 'shown'
	| 'finished';

interface Guess {
	move: OpeningMove;
	/** Missing until the engine has looked at it. */
	verdict?: Verdict;
	evaluation?: Evaluation;
	/** Whether it's what was played in the game. */
	repeated: boolean;
}

/** A move to find something better than. */
export interface RetryStep {
	source: ReviewedGame;
	/** The index of the move in the game. */
	ply: number;
	/** Something to say about it before the user has tried. */
	note?: string;
}

/** Goes back to the user's mistakes to find better moves. */
export class Retry {
	readonly #steps: RetryStep[];
	readonly #onclose: () => void;
	readonly #first: number;
	#request = new AbortController();
	#index = $state(0);
	#phase = $state<Phase>('finding');
	#guess = $state.raw<Guess>();
	#found = $state(0);
	#error = $state('');

	/** Starts at one of the steps and goes on to the later ones. */
	constructor(steps: RetryStep[], first: number, onclose: () => void) {
		this.#steps = steps;
		this.#onclose = onclose;
		this.#index = first;
		this.#first = first;
	}

	stop() {
		this.#request.abort();
	}

	get phase() {
		return this.#phase;
	}

	get guess() {
		return this.#guess;
	}

	get error() {
		return this.#error;
	}

	/** Which mistake this is, out of how many. */
	get number() {
		return this.#index + 1;
	}

	get total() {
		return this.#steps.length;
	}

	/** How many were found, out of the ones that were tried. */
	get score() {
		return { found: this.#found, tried: this.total - this.#first };
	}

	/** The index of the move in the game. */
	get ply() {
		return this.#step.ply;
	}

	get note() {
		return this.#step.note;
	}

	get game() {
		return this.#review.game;
	}

	get #step() {
		return this.#steps[this.#index];
	}

	get #review() {
		return this.#step.source;
	}

	get played() {
		return { move: this.#review.moves[this.ply], verdict: this.#review.verdicts[this.ply] };
	}

	get better(): OpeningMove[] {
		return this.#review.betterThan(this.ply);
	}

	/** Whether the user has to ask for what comes next. */
	get waiting() {
		return this.#phase === 'found' || this.#phase === 'shown' || this.#phase === 'finished';
	}

	get position() {
		return this.#onBoard?.after ?? this.#review.positionAt(this.ply);
	}

	get evaluation(): Evaluation | undefined {
		return this.#onBoard ? this.#guess?.evaluation : this.#review.evaluations[this.ply];
	}

	get view(): BoardView {
		const { position, better } = this;
		const move = this.#onBoard;
		const lastMove = move ?? this.#review.moves[this.ply - 1];
		const label = move && this.#guess?.verdict?.label;
		const finding = this.#phase === 'finding';
		const shapes = label ? [iconShape(move.to, label)] : [];
		if (this.#phase === 'shown' && better.length > 0) {
			shapes.push({ orig: better[0].from, dest: better[0].to, brush: 'green' });
		}
		return {
			fen: makeFen(position.toSetup()),
			orientation: this.#review.game.side,
			turn: position.turn,
			check: position.isCheck(),
			lastMove: lastMove && [lastMove.from, lastMove.to],
			lastMoveColor: squareColor(label),
			movable: finding ? position.turn : undefined,
			dests: finding ? chessgroundDests(position) : undefined,
			shapes
		};
	}

	play(from: SquareName, to: SquareName) {
		if (this.#phase !== 'finding') return;
		const move = moveBetween(this.position, from, to);
		if (!move) return;
		const { played } = this;
		this.#error = '';
		const isSame = makeUci(move.move) === makeUci(played.move.move);
		// The longer search can find that the move was fine after all.
		if (isSame && hasBetterMove(played.verdict?.label)) {
			this.#guess = { move, verdict: played.verdict, repeated: true };
			void playSound('mistake');
			return;
		}
		this.#guess = { move, repeated: false };
		this.#phase = 'checking';
		void playSound(move.capture ? 'capture' : 'move');
		void this.#check(move);
	}

	showAnswer() {
		this.#cancel();
		this.#guess = undefined;
		this.#phase = 'shown';
	}

	next() {
		if (!this.waiting) return;
		if (this.#phase === 'finished') this.#onclose();
		else if (this.number === this.total) this.#phase = 'finished';
		else {
			this.#index += 1;
			this.#guess = undefined;
			this.#phase = 'finding';
		}
	}

	/** The user's move, unless it was taken back for being wrong. */
	get #onBoard(): OpeningMove | undefined {
		return this.#phase === 'finding' ? undefined : this.#guess?.move;
	}

	#cancel() {
		this.#request.abort();
		this.#request = new AbortController();
		this.#error = '';
	}

	/** Judges the move just like the ones in the game, so any good move will do. */
	async #check(move: OpeningMove) {
		const { ply } = this;
		const { game, moves, evaluations } = this.#review;
		const { signal } = this.#request;
		let evaluation: Evaluation | undefined;
		try {
			await evaluateGame([move.after], signal, (_, result) => (evaluation = result));
		} catch {
			if (signal.aborted) return;
			this.#error = "The engine couldn't check your move.";
		}
		if (signal.aborted) return;
		const verdict = judge(
			{
				start: game.opening.start,
				moves: [...moves.slice(0, ply), move],
				evaluations: [...evaluations.slice(0, ply + 1), evaluation],
				prepLength: 0
			},
			ply
		);
		if (!verdict) {
			this.#guess = undefined;
			this.#phase = 'finding';
			return;
		}
		this.#guess = { move, verdict, evaluation, repeated: false };
		if (hasBetterMove(verdict.label)) {
			this.#phase = 'finding';
			void playSound('mistake');
		} else {
			this.#phase = 'found';
			this.#found += 1;
		}
	}
}
