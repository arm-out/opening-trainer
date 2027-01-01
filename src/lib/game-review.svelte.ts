import type { DrawShape } from '@lichess-org/chessground/draw';
import { normalizeMove, type Position } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { makeFen } from 'chessops/fen';
import { isNormal, type SquareName } from 'chessops/types';
import { makeUci, opposite, parseSquare, parseUci } from 'chessops/util';
import type { Game } from '#lib/chesscom.ts';
import type { Evaluation } from '#lib/engine.ts';
import { evaluateGame } from '#lib/evaluate-game.ts';
import type { MoveTree } from '#lib/explorer.ts';
import { LABEL_STYLES } from '#lib/labels.ts';
import { type OpeningMove, playMove } from '#lib/opening.ts';
import { checkPrep, optionFor, type PrepCheck } from '#lib/prep.ts';
import { accuracyOf, judge, type Label, type Verdict } from '#lib/review.ts';
import { savedReviews } from '#lib/saved-reviews.svelte.ts';
import { playSound } from '#lib/sound.ts';
import type { Annotation, BoardView } from '#lib/trainer.svelte.ts';

/** The labels worth looking back at. */
const isBad = (label: Label | undefined) =>
	label === 'miss' || label === 'mistake' || label === 'blunder';
const hasBetterMove = (label: Label | undefined) => label === 'inaccuracy' || isBad(label);

/** Steps through a game with the verdict on every move, and lets the user try other moves. */
export class GameReview {
	readonly game: Game;
	readonly moves: OpeningMove[];
	readonly prep: PrepCheck;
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

	/** Takes only the moves of the chapters for the side the player had. */
	constructor(game: Game, tree: MoveTree) {
		this.game = game;
		this.moves = game.opening.lines[0];
		this.#tree = tree;
		this.prep = checkPrep(game.opening, game.side, tree);

		const saved = savedReviews.get(game.url)?.evaluations;
		if (saved?.length === this.moves.length + 1) {
			this.#evaluations = saved;
			this.#verdicts = this.moves.map((_, ply) => this.#judge(ply));
		} else void this.#evaluate();
	}

	/** Has to be called when the game is put away, or the engines keep going. */
	stop() {
		this.#request.abort();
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
		return this.#tried[this.#triedPly - 1]?.after ?? this.#positionAt(this.#ply);
	}

	get lastMove(): OpeningMove | undefined {
		return this.trying ? this.#tried[this.#triedPly - 1] : this.moves[this.#ply - 1];
	}

	/** The verdict on the last move, if it was played in the game. */
	get verdict(): Verdict | undefined {
		return this.trying ? undefined : this.#verdicts[this.#ply - 1];
	}

	/** What the review found for the position on the board, if it's from the game. */
	get evaluation(): Evaluation | undefined {
		return this.trying ? undefined : this.#evaluations[this.#ply];
	}

	/** What the engine would have played instead of the last move, and how it would go on. */
	get better(): OpeningMove[] {
		if (!hasBetterMove(this.verdict?.label)) return [];
		const [best] = this.#evaluations[this.#ply - 1]?.lines ?? [];
		return best ? toMoves(this.#positionAt(this.#ply - 1), best.moves) : [];
	}

	get view(): BoardView {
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
		if (this.trying) return [];
		const last = moves[this.#ply - 1];
		const option = last && optionFor(this.#tree, this.#positionAt(this.#ply - 1), last);
		const next = this.showsPrepEnd ? expected : [];
		return [...(option ? [option] : []), ...next].flatMap(({ notes }) => notes);
	}

	/** The chapters that have the last move that was still in the repertoire. */
	get chapters(): string[] {
		const { moves } = this.prep;
		const last = moves.at(-1);
		const option = last && optionFor(this.#tree, this.#positionAt(moves.length - 1), last);
		return option?.chapters.map(({ name }) => name) ?? [];
	}

	/** Where the user's next bad move is, starting over after the last one. */
	get nextMistake(): number | undefined {
		const mistakes = this.moves.flatMap(({ color }, index) =>
			color === this.game.side && isBad(this.#verdicts[index]?.label) ? [index + 1] : []
		);
		return mistakes.find((ply) => ply > this.#ply) ?? mistakes.at(0);
	}

	/** Steps through the moves that were tried, or else through the game. */
	browse(step: -1 | 1) {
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
		this.#triedPly = 0;
		this.#ply = Math.min(Math.max(ply, 0), this.moves.length);
	}

	/** Plays a move on the board, which is the game's next one or something else to try. */
	play(from: SquareName, to: SquareName) {
		const { position } = this;
		const origin = parseSquare(from);
		const promotes =
			position.board.getRole(origin) === 'pawn' && (to.endsWith('8') || to.endsWith('1'));
		const move = normalizeMove(position, {
			from: origin,
			to: parseSquare(to),
			promotion: promotes ? 'queen' : undefined
		});
		if (isNormal(move) && position.isLegal(move)) this.#try(playMove(position, move));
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
		if (lastMove && verdict) {
			// On the square's top right corner. A square is 100 wide.
			const { icon } = LABEL_STYLES[verdict.label];
			const html = `<image href="${icon}" x="72" y="-12" width="42" height="42"/>`;
			shapes.push({ orig: lastMove.to, customSvg: { html } });
		}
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

	#positionAt(ply: number): Position {
		return this.moves[ply - 1]?.after ?? this.game.opening.start;
	}
}

/** Reads an engine's line. It stops at anything that isn't a legal move. */
export function toMoves(start: Position, line: string[]): OpeningMove[] {
	const moves: OpeningMove[] = [];
	for (const uci of line) {
		const position = moves.at(-1)?.after ?? start;
		const parsed = parseUci(uci);
		const move = parsed && normalizeMove(position, parsed);
		if (!move || !isNormal(move) || !position.isLegal(move)) break;
		moves.push(playMove(position, move));
	}
	return moves;
}
