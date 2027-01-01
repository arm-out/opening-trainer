import { Chess, type Position } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { makeFen, parseFen } from 'chessops/fen';
import type { Color, SquareName } from 'chessops/types';
import { opposite } from 'chessops/util';
import type { Evaluation } from '#lib/engine.ts';
import { evaluateGame } from '#lib/evaluate-game.ts';
import { iconShape, squareColor } from '#lib/labels.ts';
import { lichess } from '#lib/lichess-account.svelte.ts';
import { LichessError } from '#lib/lichess-puzzles.ts';
import { moveBetween, toMoves } from '#lib/moves.ts';
import type { OpeningMove } from '#lib/opening.ts';
import { fetchBatch, type Profile } from '#lib/puzzle-batch.ts';
import {
	daysToWait,
	needsMore,
	type Puzzle,
	puzzlesLeft,
	roundOf,
	ROUNDS,
	targetFor
} from '#lib/puzzle-set.ts';
import { puzzles } from '#lib/puzzles.svelte.ts';
import { findPurpose, type Purpose } from '#lib/reasons.ts';
import { judge, takenBefore, toUci, type Verdict } from '#lib/review.ts';
import { schedule } from '#lib/schedule.svelte.ts';
import { playSound } from '#lib/sound.ts';
import type { Annotation, BoardView } from '#lib/trainer.svelte.ts';

type Phase =
	/** Waiting for the user to start, or to start another set. */
	| 'idle'
	/** The next round is better played on a later day. */
	| 'resting'
	| 'loading'
	| 'failed'
	/** The opponent is about to move. */
	| 'replying'
	| 'solving'
	/** The engine is looking at a wrong move. It never runs before the result is in. */
	| 'checking'
	| 'solved'
	/** The user gave up. */
	| 'shown';

interface Current {
	puzzle: Puzzle;
	round: number;
	/** In seconds. */
	target: number | undefined;
	start: Position;
	/** The opponent's move and the solution. */
	line: OpeningMove[];
}

/** Long enough to see the position before the opponent's first move. */
const FIRST_DELAY = 600;
const REPLY_DELAY = 350;
const TICK = 250;

/** Goes through the rounds of a set of puzzles. */
export class PuzzleTrainer {
	readonly annotations: Annotation[] = [];
	readonly #profile: () => Profile;
	#phase = $state<Phase>('idle');
	#current = $state.raw<Current>();
	/** How many moves of the line were played, and how many are on the board. */
	#played = $state(0);
	#viewed = $state(0);
	#guess = $state.raw<{ move: OpeningMove; verdict?: Verdict }>();
	#missed = $state(false);
	#solution = $state.raw<{ verdict?: Verdict; purpose?: Purpose }>();
	#elapsed = $state(0);
	#error = $state('');
	#request = new AbortController();
	#loading: Promise<void> | undefined;
	readonly #loadRequest = new AbortController();
	#timeout: ReturnType<typeof setTimeout> | undefined;
	#clock: ReturnType<typeof setInterval> | undefined;

	constructor(profile: () => Profile) {
		this.#profile = profile;
		if (this.daysToWait > 0) this.#phase = 'resting';
		void lichess.sendUnsent();
	}

	/** Has to be called when it's put away, or the clock and the engine keep going. */
	stop() {
		this.#clear();
		this.#loadRequest.abort();
	}

	get phase() {
		return this.#phase;
	}

	get error() {
		return this.#error;
	}

	get puzzle() {
		return this.#current?.puzzle;
	}

	/** The round that the puzzle is from, which may have ended with it. */
	get round() {
		return this.#current?.round;
	}

	get target() {
		return this.#current?.target;
	}

	get side(): Color {
		return this.#current ? opposite(this.#current.start.turn) : 'white';
	}

	get guess() {
		return this.#guess;
	}

	get missed() {
		return this.#missed;
	}

	/** In whole seconds. */
	get seconds() {
		return Math.round(this.#elapsed / 1000);
	}

	get isOver() {
		return this.#phase === 'solved' || this.#phase === 'shown';
	}

	/** The move that starts the solution, and what it does once the engine has looked at it. */
	get solution() {
		const { line } = this.#current ?? {};
		return line && { move: line[1], line: line.slice(1), ...this.#solution };
	}

	get start() {
		return this.#current?.line[0].after;
	}

	get daysToWait() {
		return puzzles.current ? daysToWait(puzzles.current, schedule.today) : 0;
	}

	get waiting() {
		return this.#phase === 'idle' || this.#phase === 'failed' || this.isOver;
	}

	get #position(): Position {
		if (!this.#current) return Chess.default();
		const move = this.#phase === 'checking' ? this.#guess?.move : this.#lastMove;
		return move?.after ?? this.#current.start;
	}

	get #lastMove() {
		return this.#current?.line[this.#viewed - 1];
	}

	get view(): BoardView {
		const position = this.#position;
		const isChecking = this.#phase === 'checking';
		const move = isChecking ? this.#guess?.move : this.#lastMove;
		const solving = this.#phase === 'solving';
		const next = this.#current?.line[this.#viewed];
		const isEnd = this.#phase === 'solved' && this.#viewed === this.#current?.line.length;
		const shapes = isEnd && move ? [iconShape(move.to, 'best')] : [];
		if (this.isOver && next) shapes.push({ orig: next.from, dest: next.to, brush: 'green' });
		return {
			fen: makeFen(position.toSetup()),
			orientation: this.side,
			turn: position.turn,
			check: position.isCheck(),
			lastMove: move && [move.from, move.to],
			lastMoveColor: isChecking ? squareColor('mistake') : undefined,
			movable: solving || this.#phase === 'replying' ? this.side : undefined,
			dests: solving ? chessgroundDests(position) : undefined,
			shapes
		};
	}

	advance() {
		if (!this.waiting) return;
		const { current } = puzzles;
		if (this.#phase === 'idle' && (!current || roundOf(current) === ROUNDS)) puzzles.startSet();
		void this.#next();
	}

	/** Starts the round without the break before it. */
	skipBreak() {
		if (this.#phase === 'resting') void this.#next(true);
	}

	/** Steps through the solution once the result is in. */
	browse(step: number) {
		if (!this.isOver || !this.#current) return;
		this.#viewed = Math.min(Math.max(this.#viewed + step, 0), this.#current.line.length);
	}

	play(from: SquareName, to: SquareName) {
		if (this.#phase !== 'solving' || !this.#current) return;
		const move = moveBetween(this.#position, from, to);
		if (!move) return;
		const { line } = this.#current;
		const isMate = move.after.isCheckmate();
		if (!isMate && toUci(move) !== toUci(line[this.#played])) {
			this.#miss();
			this.#guess = { move };
			this.#phase = 'checking';
			void playSound('mistake');
			void this.#check(move);
			return;
		}
		// Any mate will do.
		if (isMate) this.#current = { ...this.#current, line: [...line.slice(0, this.#played), move] };
		this.#guess = undefined;
		this.#step();
		if (this.#played < this.#current.line.length) this.#reply(REPLY_DELAY);
		else {
			if (!this.#missed) this.#record(true);
			this.#end('solved');
		}
	}

	showAnswer() {
		if (!['solving', 'checking', 'replying'].includes(this.#phase) || this.#played === 0) return;
		this.#clear();
		this.#miss();
		this.#guess = undefined;
		this.#end('shown');
	}

	#end(phase: 'solved' | 'shown') {
		this.#phase = phase;
		void this.#explain();
	}

	#clear() {
		this.#request.abort();
		this.#request = new AbortController();
		clearTimeout(this.#timeout);
		clearInterval(this.#clock);
	}

	async #next(skipBreak = false) {
		const set = puzzles.current;
		if (!set) return;
		this.#clear();
		if (roundOf(set) === ROUNDS) {
			this.#phase = 'idle';
			return;
		}
		if (!skipBreak && this.daysToWait > 0) {
			this.#phase = 'resting';
			return;
		}
		if (needsMore(set)) {
			this.#phase = 'loading';
			const { signal } = this.#loadRequest;
			await this.#load();
			if (signal.aborted) return;
		}
		const left = puzzles.current ? puzzlesLeft(puzzles.current) : [];
		if (left.length > 0) this.#show(left[0]);
		else {
			this.#error ||= 'Lichess has no new puzzles right now. Try again later.';
			this.#phase = 'failed';
		}
	}

	/** Gets more puzzles. It starts when the last one is solved, so there's less to wait for. */
	#load(): Promise<void> {
		this.#loading ??= this.#fetch().finally(() => (this.#loading = undefined));
		return this.#loading;
	}

	async #fetch() {
		const set = puzzles.current;
		if (!set) return;
		const { signal } = this.#loadRequest;
		this.#error = '';
		try {
			// Lichess picks the next ones by what was solved.
			await lichess.sendUnsent();
			const batch = await fetchBatch(set, this.#profile(), lichess.token, signal);
			if (signal.aborted) return;
			puzzles.add(set.startedAt, batch.puzzles, batch.level);
			lichess.setRating(batch.rating);
		} catch (cause) {
			if (signal.aborted) return;
			if (cause instanceof LichessError) {
				this.#error = cause.message;
				if (cause.loggedOut) lichess.fail(cause);
			} else this.#error = "Couldn't read the puzzles from Lichess. Try again later.";
		}
	}

	#show(puzzle: Puzzle) {
		const set = puzzles.current;
		if (!set) return;
		const round = roundOf(set);
		const start = parseFen(puzzle.fen)
			.chain((setup) => Chess.fromSetup(setup))
			.unwrap();
		this.#current = {
			puzzle,
			round,
			target: targetFor(set, puzzle, round),
			start,
			line: toMoves(start, puzzle.moves)
		};
		this.#played = 0;
		this.#viewed = 0;
		this.#guess = undefined;
		this.#solution = undefined;
		this.#missed = false;
		this.#elapsed = 0;
		this.#reply(FIRST_DELAY);
	}

	#reply(delay: number) {
		this.#phase = 'replying';
		this.#timeout = setTimeout(() => {
			this.#step();
			this.#phase = 'solving';
			if (this.#played === 1) this.#startClock();
		}, delay);
	}

	#step() {
		this.#played += 1;
		this.#viewed = this.#played;
		const move = this.#lastMove;
		if (move) void playSound(move.capture ? 'capture' : 'move');
	}

	/** Only counts while the page can be seen. */
	#startClock() {
		let last = performance.now();
		this.#clock = setInterval(() => {
			const now = performance.now();
			if (!document.hidden) this.#elapsed += Math.min(now - last, 2 * TICK);
			last = now;
		}, TICK);
	}

	#miss() {
		if (this.#missed) return;
		this.#missed = true;
		this.#record(false);
	}

	#record(right: boolean) {
		clearInterval(this.#clock);
		if (!this.#current) return;
		const { id, angle, source } = this.#current.puzzle;
		const attempt = [right ? 1 : 0, Math.max(1, this.seconds), schedule.today] as const;
		puzzles.record(id, [...attempt]);
		if (this.#current.round === 0 && source !== 'again') {
			lichess.send({ id, angle, win: right, rated: source !== 'weak' });
		}
		if (puzzles.current && needsMore(puzzles.current)) void this.#load();
	}

	/** Finds out why a wrong move fails, and takes it back. */
	async #check(move: OpeningMove) {
		if (!this.#current) return;
		const { start, line } = this.#current;
		const moves = [...line.slice(0, this.#played), move];
		const verdict = await this.#judge(start, moves);
		if (verdict === 'stopped') return;
		this.#guess = { move, verdict: verdict?.verdict };
		this.#phase = 'solving';
	}

	/** Finds out what the first move of the solution does. */
	async #explain() {
		if (!this.#current) return;
		const { start, line } = this.#current;
		const moves = line.slice(0, 2);
		const result = await this.#judge(start, moves);
		if (result === 'stopped' || !result) return;
		const { verdict, before, after } = result;
		const [best] = before.lines;
		const [reply] = after.lines;
		if (!best || !reply) return;
		const played = {
			before: moves[0].after,
			move: moves[1],
			// The engine may like another move as much.
			best: { ...best, moves: [toUci(moves[1]), ...reply.moves] },
			reply,
			previous: takenBefore({ start, moves }, 1)
		};
		this.#solution = { verdict, purpose: findPurpose(played, undefined) };
	}

	/** Judges the last of the moves. */
	async #judge(start: Position, moves: OpeningMove[]) {
		const { signal } = this.#request;
		const ply = moves.length - 1;
		const evaluations: Evaluation[] = [];
		try {
			await evaluateGame([moves[ply - 1].after, moves[ply].after], signal, (index, evaluation) => {
				evaluations[ply + index] = evaluation;
			});
		} catch {
			// The puzzle works without an explanation.
			return signal.aborted ? 'stopped' : undefined;
		}
		if (signal.aborted) return 'stopped';
		const verdict = judge({ start, moves, evaluations, prepLength: 0 }, ply);
		return { verdict, before: evaluations[ply], after: evaluations[ply + 1] };
	}
}
