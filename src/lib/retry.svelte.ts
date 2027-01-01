import { chessgroundDests } from 'chessops/compat';
import { makeFen } from 'chessops/fen';
import type { SquareName } from 'chessops/types';
import { makeUci } from 'chessops/util';
import type { Evaluation } from '#lib/engine.ts';
import { evaluateGame } from '#lib/evaluate-game.ts';
import { iconShape, squareColor } from '#lib/labels.ts';
import { moveBetween } from '#lib/moves.ts';
import type { OpeningMove } from '#lib/opening.ts';
import type { MoveTime } from '#lib/pace.ts';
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
	/** How long the move took in the game. */
	time?: MoveTime;
	/** Takes whether it was found at the first try. Without that, it comes back at the end. */
	ongrade?: (right: boolean) => void;
}

/** Goes back to the user's mistakes to find better moves. */
export class Retry {
	/** How many more steps are still going to be added. */
	#expected = $state(0);
	/** The ones that come back after all the others. */
	#again = $state.raw<RetryStep[]>([]);
	#steps = $state.raw<RetryStep[]>([]);
	readonly #onclose: () => void;
	readonly #first: number;
	#request = new AbortController();
	#index = $state(0);
	#phase = $state<Phase>('finding');
	#guess = $state.raw<Guess>();
	#found = $state(0);
	/** Whether the user already got this one wrong. */
	#missed = $state(false);
	/** How many steps are there for a second time or more. */
	#repeated = $state(0);
	#error = $state('');

	/** Starts at one of the steps and goes on to the later ones. */
	constructor(steps: RetryStep[], first: number, onclose: () => void) {
		this.#steps = steps;
		this.#onclose = onclose;
		this.#index = first;
		this.#first = first;
	}

	add(step: RetryStep) {
		this.#steps = [...this.#steps, step];
		if (this.#phase === 'finished') this.#goOn();
	}

	/** Says how many more steps are going to be added. */
	expect(count: number) {
		this.#expected = count;
		if (this.#phase === 'finished' && count === 0) this.#repeat();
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

	/** How many are left to find, with this one. */
	get left() {
		if (this.#phase === 'finished') return this.#expected;
		const ahead = this.total - this.#index + this.#expected;
		// A missed one already counts among the ones that come back.
		return ahead + this.#again.length - (this.repeats && this.#missed ? 1 : 0);
	}

	get isLast() {
		return this.number === this.total && this.#expected === 0 && this.#again.length === 0;
	}

	/** Whether the ones that weren't found at the first try come back. */
	get repeats() {
		return this.#step.ongrade !== undefined;
	}

	get missed() {
		return this.#missed;
	}

	/** How many were found, out of the ones that were tried. */
	get score() {
		return { found: this.#found, tried: this.total - this.#first - this.#repeated };
	}

	/** The index of the move in the game. */
	get ply() {
		return this.#step.ply;
	}

	get note() {
		return this.#step.note;
	}

	get time() {
		return this.#step.time;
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
		if (this.#phase === 'finished') return this.#expected === 0;
		return this.#phase === 'found' || this.#phase === 'shown';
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
			this.#miss();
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
		this.#miss();
	}

	next() {
		if (!this.waiting) return;
		if (this.#phase === 'finished') this.#onclose();
		else if (this.number === this.total) {
			this.#phase = 'finished';
			if (this.#expected === 0) this.#repeat();
		} else this.#goOn();
	}

	/** Brings back the ones that were missed, if there are any. */
	#repeat() {
		if (this.#again.length === 0) return;
		this.#steps = [...this.#steps, ...this.#again];
		this.#repeated += this.#again.length;
		this.#again = [];
		this.#goOn();
	}

	#goOn() {
		this.#index += 1;
		this.#guess = undefined;
		this.#missed = false;
		this.#phase = 'finding';
	}

	#miss() {
		if (this.#missed) return;
		this.#missed = true;
		if (!this.#step.ongrade) return;
		this.#step.ongrade(false);
		this.#again = [...this.#again, this.#step];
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
			this.#miss();
			void playSound('mistake');
		} else {
			this.#phase = 'found';
			if (!this.repeats) this.#found += 1;
			else if (!this.#missed) {
				// Finding it the second time around doesn't count.
				if (this.#steps.indexOf(this.#step) === this.#index) this.#found += 1;
				this.#step.ongrade?.(true);
			}
		}
	}
}
