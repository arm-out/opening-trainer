import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Position } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { makeFen } from 'chessops/fen';
import type { SquareName } from 'chessops/types';
import { makeUci, opposite } from 'chessops/util';
import type { Game } from '#lib/chesscom.ts';
import type { Evaluation } from '#lib/engine.ts';
import { evaluateGame } from '#lib/evaluate-game.ts';
import { mergeMoves, type MoveTree } from '#lib/explorer.ts';
import { iconShape } from '#lib/labels.ts';
import { moveBetween, toMoves } from '#lib/moves.ts';
import { type OpeningMove, parseOpening } from '#lib/opening.ts';
import { checkPrep, optionFor, type PrepCheck } from '#lib/prep.ts';
import type { Repertoire } from '#lib/repertoire.ts';
import { Retry } from '#lib/retry.svelte.ts';
import { accuracyOf, hasBetterMove, isMistake, judge, type Verdict } from '#lib/review.ts';
import { savedReviews } from '#lib/saved-reviews.svelte.ts';
import { cardsIn } from '#lib/schedule.ts';
import { playSound } from '#lib/sound.ts';
import type { Annotation, BoardView } from '#lib/trainer.svelte.ts';

/** Steps through a game with the verdict on every move, and lets the user try other moves. */
export class GameReview {
	readonly game: Game;
	readonly moves: OpeningMove[];
	readonly prep: PrepCheck;
	/** The cards of the moves the user should have played where they left the repertoire. */
	readonly forgotten: string[];
	readonly #tree: MoveTree;
	readonly #request = new AbortController();
	#evaluations = $state.raw<(Evaluation | undefined)[]>([]);
	#verdicts = $state.raw<(Verdict | undefined)[]>([]);
	#error = $state('');
	/** How many of the game's moves are on the board. */
	#ply = $state(0);
	/** Moves the user tried from there, and how many of those are on the board. */
	#tried = $state.raw<OpeningMove[]>([]);
	#triedPly = $state(0);
	/** What the live engine found last. */
	#live = $state.raw<{ position: Position; evaluation: Evaluation }>();
	#retry = $state.raw<Retry>();

	/** Compares the game with the chapters for the side the user had in it. */
	constructor(game: Game, chapters: Repertoire[]) {
		const own = chapters.filter(({ pgn }) => parseOpening(pgn)?.side === game.side);
		this.game = game;
		this.moves = game.opening.lines[0];
		this.#tree = mergeMoves(own);
		this.prep = checkPrep(game.opening, game.side, this.#tree);
		this.forgotten =
			this.prep.outcome === 'mistake'
				? cardsIn(
						this.positionAt(this.prep.moves.length),
						own.flatMap(({ pgn }) => parseOpening(pgn) ?? [])
					)
				: [];

		const saved = savedReviews.get(game.url)?.evaluations;
		if (saved?.length === this.moves.length + 1) {
			this.#evaluations = saved;
			this.#verdicts = this.moves.map((_, ply) => this.#judge(ply));
		} else void this.#evaluate();
	}

	/** Has to be called when the game is put away, or the engines keep going. */
	stop() {
		this.#request.abort();
		this.#retry?.stop();
	}

	get ply() {
		return this.#ply;
	}

	get started() {
		return this.#ply > 0 || this.trying;
	}

	get atEnd() {
		return this.#ply === this.moves.length;
	}

	/** Whether the board is where the game left the repertoire. */
	get atPrepEnd() {
		return this.#ply === this.prep.moves.length && !this.trying;
	}

	/** Whether to say how the game left the repertoire, which waits for the first move. */
	get showsPrepEnd() {
		return this.#ply === Math.max(this.prep.moves.length, 1) && !this.trying;
	}

	/** Whether the user is trying moves that weren't played. */
	get trying() {
		return this.#triedPly > 0;
	}

	get evaluations() {
		return this.#evaluations;
	}

	get verdicts() {
		return this.#verdicts;
	}

	/** How much has been reviewed, from 0 to 1. */
	get progress() {
		return this.#evaluations.filter(Boolean).length / (this.moves.length + 1);
	}

	get done() {
		return this.progress === 1;
	}

	get error() {
		return this.#error;
	}

	get accuracy() {
		const { side } = this.game;
		return {
			own: accuracyOf(side, this.moves, this.#verdicts),
			opponent: accuracyOf(opposite(side), this.moves, this.#verdicts)
		};
	}

	/** The position on the board. */
	get position(): Position {
		return this.#tried[this.#triedPly - 1]?.after ?? this.positionAt(this.#ply);
	}

	get lastMove(): OpeningMove | undefined {
		return this.trying ? this.#tried[this.#triedPly - 1] : this.moves[this.#ply - 1];
	}

	/** The verdict on the last move, if it was played in the game. */
	get verdict(): Verdict | undefined {
		return this.trying ? undefined : this.#verdicts[this.#ply - 1];
	}

	/** The deepest evaluation there is of the position on the board. */
	get evaluation(): Evaluation | undefined {
		const known = this.trying ? undefined : this.#evaluations[this.#ply];
		const live = this.#live?.position === this.position ? this.#live.evaluation : undefined;
		return live && live.depth >= (known?.depth ?? 0) ? live : known;
	}

	/** Takes what the live engine found, which replaces anything less deep. */
	setLive(position: Position, evaluation: Evaluation) {
		this.#live = { position, evaluation };
	}

	/** What the engine would have played instead of the last move, and how it would go on. */
	get better(): OpeningMove[] {
		return hasBetterMove(this.verdict?.label) ? this.betterThan(this.#ply - 1) : [];
	}

	/** What the engine would have played instead of one of the game's moves. */
	betterThan(index: number): OpeningMove[] {
		const [best] = this.#evaluations[index]?.lines ?? [];
		return best ? toMoves(this.positionAt(index), best.moves) : [];
	}

	get view(): BoardView {
		if (this.#retry) return this.#retry.view;
		const { position, lastMove } = this;
		return {
			fen: makeFen(position.toSetup()),
			orientation: this.game.side,
			turn: position.turn,
			check: position.isCheck(),
			lastMove: lastMove && [lastMove.from, lastMove.to],
			movable: position.isEnd() ? undefined : position.turn,
			dests: position.isEnd() ? undefined : chessgroundDests(position),
			shapes: this.trying ? [] : [...this.#verdictShapes, ...this.#prepShapes]
		};
	}

	/** The repertoire's comments on the last move, and on what it has next where the game left it. */
	get annotations(): Annotation[] {
		const { moves, expected } = this.prep;
		if (this.trying || this.#retry) return [];
		const last = moves[this.#ply - 1];
		const option = last && optionFor(this.#tree, this.positionAt(this.#ply - 1), last);
		const next = this.showsPrepEnd ? expected : [];
		return [...(option ? [option] : []), ...next].flatMap(({ notes }) => notes);
	}

	/** The chapters that have the last move that was still in the repertoire. */
	get chapters(): string[] {
		const { moves } = this.prep;
		const last = moves.at(-1);
		const option = last && optionFor(this.#tree, this.positionAt(moves.length - 1), last);
		return option?.chapters.map(({ name }) => name) ?? [];
	}

	/** Which of the game's moves are the user's mistakes. */
	get mistakes(): number[] {
		return this.moves.flatMap(({ color }, index) =>
			color === this.game.side && isMistake(this.#verdicts[index]?.label) ? [index] : []
		);
	}

	/** Where the user's next mistake is, starting over after the last one. */
	get nextMistake(): number | undefined {
		const plies = this.mistakes.map((index) => index + 1);
		return plies.find((ply) => ply > this.#ply) ?? plies.at(0);
	}

	/** Set while the user looks for better moves than their mistakes. */
	get retry() {
		return this.#retry;
	}

	startRetry(first = 0) {
		this.#retry = new Retry(this, first);
	}

	/** Goes back to where the game was. */
	stopRetry() {
		this.#retry?.stop();
		this.#retry = undefined;
	}

	/** Whether there's something to continue to. */
	get waiting() {
		return this.#retry ? this.#retry.waiting : !this.atEnd && !this.trying;
	}

	advance() {
		if (this.#retry) this.#retry.next();
		else this.browse(1);
	}

	/** Steps through the moves that were tried, or else through the game. */
	browse(step: -1 | 1) {
		if (this.#retry) return;
		if (this.trying) {
			this.#triedPly = Math.min(this.#triedPly + step, this.#tried.length);
		} else if (step === 1 && !this.atEnd) {
			this.#ply += 1;
			this.#playSound();
		} else if (step === -1) {
			this.#ply = Math.max(this.#ply - 1, 0);
		}
	}

	goTo(ply: number) {
		this.stopRetry();
		this.#triedPly = 0;
		this.#ply = Math.min(Math.max(ply, 0), this.moves.length);
	}

	/** Plays a move on the board, which is the game's next one or something else to try. */
	play(from: SquareName, to: SquareName) {
		if (this.#retry) {
			this.#retry.play(from, to);
			return;
		}
		const move = moveBetween(this.position, from, to);
		if (move) this.#try(move);
	}

	/** Plays the first of some moves from the position on the board. */
	choose([move]: OpeningMove[]) {
		if (move) this.#try(move);
	}

	#try(move: OpeningMove) {
		const next = this.moves[this.#ply];
		if (!this.trying && next && makeUci(next.move) === makeUci(move.move)) this.#ply += 1;
		else {
			this.#tried = [...this.#tried.slice(0, this.#triedPly), move];
			this.#triedPly += 1;
		}
		this.#playSound();
	}

	async #evaluate() {
		const positions = [this.game.opening.start, ...this.moves.map(({ after }) => after)];
		try {
			await evaluateGame(positions, this.#request.signal, (index, evaluation) => {
				this.#evaluations = positions.map((_, other) =>
					other === index ? evaluation : this.#evaluations[other]
				);
				// A verdict looks at the position after the move and at the two before it.
				this.#verdicts = this.moves.map((_, ply) =>
					ply >= index - 1 && ply <= index + 1 ? this.#judge(ply) : this.#verdicts[ply]
				);
			});
		} catch {
			if (!this.#request.signal.aborted) this.#error = "The engine couldn't review this game.";
			return;
		}
		const evaluations = this.#evaluations.filter((evaluation) => evaluation !== undefined);
		if (evaluations.length < positions.length) return;
		savedReviews.save(this.game.url, { evaluations, accuracy: this.accuracy.own });
	}

	#judge(ply: number) {
		const { start } = this.game.opening;
		const context = { start, moves: this.moves, evaluations: this.#evaluations };
		return judge({ ...context, prepLength: this.prep.moves.length }, ply);
	}

	#playSound() {
		void playSound(this.lastMove?.capture ? 'capture' : 'move');
	}

	/** An icon on the move that was played, and an arrow for a better one. */
	get #verdictShapes(): DrawShape[] {
		const { lastMove, verdict, better } = this;
		const shapes: DrawShape[] = [];
		if (better.length > 0) {
			shapes.push({ orig: better[0].from, dest: better[0].to, brush: 'green' });
		}
		if (lastMove && verdict) shapes.push(iconShape(lastMove.to, verdict.label));
		return shapes;
	}

	/** The move that left the repertoire, next to the moves that are in it. */
	get #prepShapes(): DrawShape[] {
		if (!this.atPrepEnd) return [];
		const { departure, expected, outcome } = this.prep;
		const shapes: DrawShape[] = expected.map(({ move: { from, to } }) => ({
			orig: from,
			dest: to,
			brush: 'blue'
		}));
		// Without a repertoire there's nothing to leave.
		if (departure) {
			const brush = outcome === 'mistake' ? 'red' : 'yellow';
			shapes.push({ orig: departure.from, dest: departure.to, brush });
		}
		return shapes;
	}

	/** The position after this many of the game's moves. */
	positionAt(ply: number): Position {
		return this.moves[ply - 1]?.after ?? this.game.opening.start;
	}
}
