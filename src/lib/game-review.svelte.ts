import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Position } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { makeFen } from 'chessops/fen';
import type { SquareName } from 'chessops/types';
import { makeUci, opposite } from 'chessops/util';
import type { Game } from '#lib/chesscom.ts';
import { digests } from '#lib/digests.svelte.ts';
import type { Evaluation } from '#lib/engine.ts';
import { evaluateGame } from '#lib/evaluate-game.ts';
import { mergeMoves, type MoveTree } from '#lib/explorer.ts';
import { iconShape, squareColor } from '#lib/labels.ts';
import { mistakes } from '#lib/mistakes.svelte.ts';
import { moveBetween, toMoves } from '#lib/moves.ts';
import { type OpeningMove, parseOpening } from '#lib/opening.ts';
import { timeOf } from '#lib/pace.ts';
import { checkPrep, departureShapes, optionFor, type PrepCheck } from '#lib/prep.ts';
import type { Repertoire } from '#lib/repertoire.ts';
import type { ReviewedGame } from '#lib/reviewed-game.ts';
import { Retry } from '#lib/retry.svelte.ts';
import {
	accuracyOf,
	hasBetterMove,
	isMistake,
	judge,
	keyMoments,
	type Verdict
} from '#lib/review.ts';
import { RECHECK_NODES, type ReviewEvaluation, savedReviews } from '#lib/saved-reviews.svelte.ts';
import { cardsIn } from '#lib/schedule.ts';
import { playSound } from '#lib/sound.ts';
import type { Tactic } from '#lib/tactics.ts';
import type { Annotation, BoardView } from '#lib/trainer.svelte.ts';

/** How often to look for more positions to search again. */
const MAX_ROUNDS = 3;
/** How much of a line to show without a reason. Odd, so that it ends with the side it's good for. */
const SHOWN_PLIES = 5;

/** What one of the moves in a line is aimed at. */
type Aim = Pick<Tactic, 'index' | 'targets'>;

/** A line that's played on the board to show something. */
interface ShownLine {
	title: string;
	moves: OpeningMove[];
	aim?: Aim;
	brush: string;
}

/** Circles around the pieces a move is aimed at. */
const targetShapes = ({ aim, brush }: ShownLine): DrawShape[] =>
	aim?.targets.map(({ square }) => ({ orig: square, brush })) ?? [];

/** Steps through a game with the verdict on every move, and lets the user try other moves. */
export class GameReview implements ReviewedGame {
	readonly game: Game;
	readonly moves: OpeningMove[];
	readonly prep: PrepCheck;
	/** The cards of the moves the user should have played where they left the repertoire. */
	readonly forgotten: string[];
	readonly #tree: MoveTree;
	readonly #request = new AbortController();
	#evaluations = $state.raw<(ReviewEvaluation | undefined)[]>([]);
	/** The positions that are being searched again. */
	#rechecking = $state.raw<number[]>([]);
	#verdicts = $state.raw<(Verdict | undefined)[]>([]);
	#error = $state('');
	/** How many of the game's moves are on the board. */
	#ply = $state(0);
	/** Moves the user tried from there, and how many of those are on the board. */
	#tried = $state.raw<OpeningMove[]>([]);
	#triedPly = $state(0);
	/** The moves that were tried, if they're a line that's being shown. */
	#line = $state.raw<ShownLine>();
	/** Where to go back to, if the moves that were tried start somewhere else. */
	#origin = $state<number>();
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
			void this.#recheck();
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

	/** Whether the verdict on the last move can still change. */
	get rechecking() {
		return this.#rechecking.includes(this.#ply) || this.#rechecking.includes(this.#ply - 1);
	}

	/** Whether the live engine can run. The review needs the computer for itself. */
	get active() {
		return this.done || this.trying;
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

	/** How long the last move took, if it was played in the game. */
	get time() {
		return this.trying ? undefined : timeOf(this.game.clocks, this.#ply - 1);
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

	/** The line that shows why the last move was a mistake, if it was one. */
	get proof(): (ShownLine & { missed: boolean }) | undefined {
		const { verdict, lastMove } = this;
		if (!verdict || !lastMove || !isMistake(verdict.label)) return undefined;
		const { reason } = verdict;
		const missed = reason?.type.startsWith('misses') ?? false;
		const ply = missed ? this.#ply - 1 : this.#ply;
		const [best] = this.#evaluations[ply]?.lines ?? [];
		let length = SHOWN_PLIES;
		let aim: Aim | undefined;
		if (reason && 'win' in reason) {
			length = Math.max(reason.win.length, 3);
			aim = reason.win.tactic;
		} else if (reason && 'threat' in reason) {
			length = 3;
			aim = { index: 0, targets: reason.threat.targets };
		} else if (reason) length = reason.moves * 2 - 1;
		const moves = best ? toMoves(this.positionAt(ply), best.moves.slice(0, length)) : [];
		if (moves.length === 0) return undefined;
		return {
			title: `${missed ? 'Instead of' : 'After'} ${lastMove.label}`,
			moves,
			aim,
			brush: missed ? 'green' : 'red',
			missed
		};
	}

	/** The line that's being shown, and how many of its moves are on the board. */
	get line() {
		if (!this.trying || this.#tried !== this.#line?.moves) return undefined;
		return { ...this.#line, ply: this.#triedPly };
	}

	/** Plays the first move of the line that shows why the last move was a mistake. */
	showProof() {
		const { proof } = this;
		if (!proof) return;
		this.#origin = this.#ply;
		if (proof.missed) this.#ply -= 1;
		this.#line = proof;
		this.#tried = proof.moves;
		this.#triedPly = 1;
		this.#playSound();
	}

	/** Goes back to the game from moves that were tried. */
	back() {
		this.goTo(this.#home);
	}

	get #home() {
		return this.trying ? (this.#origin ?? this.#ply) : this.#ply;
	}

	/** What the engine would have played instead of one of the game's moves. */
	betterThan(index: number): OpeningMove[] {
		const [best] = this.#evaluations[index]?.lines ?? [];
		return best ? toMoves(this.positionAt(index), best.moves) : [];
	}

	get view(): BoardView {
		if (this.#retry) return this.#retry.view;
		const { position, lastMove, verdict } = this;
		return {
			fen: makeFen(position.toSetup()),
			orientation: this.game.side,
			turn: position.turn,
			check: position.isCheck(),
			lastMove: lastMove && [lastMove.from, lastMove.to],
			lastMoveColor: squareColor(verdict?.label),
			movable: position.isEnd() ? undefined : position.turn,
			dests: position.isEnd() ? undefined : chessgroundDests(position),
			shapes: this.trying ? this.#lineShapes : [...this.#verdictShapes, ...this.#prepShapes]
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

	/** Which moves turned the game, once it has been reviewed. */
	get keyMoments(): number[] {
		return this.done ? keyMoments(this.moves, this.#evaluations, this.#verdicts) : [];
	}

	/** Goes to the key moment before or after the position on the board. Returns whether it can. */
	jump(step: -1 | 1): boolean {
		const plies = this.keyMoments.map((index) => index + 1);
		if (this.#retry || plies.length === 0) return false;
		const ply =
			step === 1
				? plies.find((ply) => ply > this.#home)
				: plies.findLast((ply) => ply < this.#home || (ply === this.#home && this.trying));
		if (ply !== undefined) this.goTo(ply);
		return true;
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
		const { mistakes } = this;
		this.#retry = new Retry(
			mistakes.map((ply) => ({ source: this, ply, time: timeOf(this.game.clocks, ply) })),
			Math.max(mistakes.indexOf(first), 0),
			() => this.stopRetry()
		);
	}

	/** Goes back to where the game was. */
	stopRetry() {
		this.#retry?.stop();
		this.#retry = undefined;
	}

	/** Whether there's something to continue to. */
	get waiting() {
		if (this.#retry) return this.#retry.waiting;
		const { line } = this;
		return line ? line.ply < line.moves.length : !this.atEnd && !this.trying;
	}

	advance() {
		if (this.#retry) this.#retry.next();
		else this.browse(1);
	}

	/** Steps through the moves that were tried, or else through the game. */
	browse(step: -1 | 1) {
		if (this.#retry) return;
		if (this.trying) {
			const ply = Math.min(this.#triedPly + step, this.#tried.length);
			const forward = ply > this.#triedPly;
			this.#triedPly = ply;
			if (forward) this.#playSound();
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
		this.#origin = undefined;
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
		const next = this.line ? this.line.moves[this.line.ply] : this.moves[this.#ply];
		const follows = next && makeUci(next.move) === makeUci(move.move);
		if (follows && this.line) this.#triedPly += 1;
		else if (follows && !this.trying) this.#ply += 1;
		else {
			if (!this.trying) this.#origin = undefined;
			this.#tried = [...this.#tried.slice(0, this.#triedPly), move];
			this.#triedPly += 1;
		}
		this.#playSound();
	}

	async #evaluate() {
		const positions = this.#positions;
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
		this.#save();
		await this.#recheck();
	}

	/** Searches the positions around the mistakes again, which can turn up others. */
	async #recheck() {
		const { signal } = this.#request;
		for (let round = 0; round < MAX_ROUNDS; round += 1) {
			const unsure = this.#unsure;
			if (!this.done || unsure.length === 0) break;
			this.#rechecking = unsure;
			const found: ReviewEvaluation[] = [];
			try {
				await evaluateGame(
					this.#positions,
					signal,
					(index, evaluation) => (found[index] = { ...evaluation, rechecked: true }),
					// The live engine can be running too.
					{ nodes: RECHECK_NODES, only: unsure, spare: 2 }
				);
			} catch {
				// The first search is still good enough.
				break;
			}
			if (signal.aborted) return;
			// All at once, because scores from different searches don't compare well.
			this.#evaluations = this.#evaluations.map((known, index) => found[index] ?? known);
			this.#verdicts = this.moves.map((_, ply) => this.#judge(ply));
			this.#save();
		}
		this.#rechecking = [];
	}

	/** The positions around the mistakes that weren't searched again yet. */
	get #unsure(): number[] {
		const around = this.#verdicts.flatMap((verdict, ply) =>
			hasBetterMove(verdict?.label) ? [ply, ply + 1] : []
		);
		return around.filter((index) => !this.#evaluations[index]?.rechecked);
	}

	get #positions(): Position[] {
		return [this.game.opening.start, ...this.moves.map(({ after }) => after)];
	}

	#save() {
		const evaluations = this.#evaluations.filter((evaluation) => evaluation !== undefined);
		if (evaluations.length <= this.moves.length) return;
		savedReviews.save(this.game, { evaluations, accuracy: this.accuracy.own });
		digests.save(this.game, evaluations, this.#verdicts);
		mistakes.save(this.game, evaluations, this.#verdicts);
	}

	#judge(ply: number) {
		const { start } = this.game.opening;
		const context = { start, moves: this.moves, evaluations: this.#evaluations };
		return judge({ ...context, prepLength: this.prep.moves.length }, ply);
	}

	#playSound() {
		void playSound(this.lastMove?.capture ? 'capture' : 'move');
	}

	/** An icon on the move that was played, and arrows for a better one and for the best reply. */
	get #verdictShapes(): DrawShape[] {
		const { lastMove, verdict, better, proof } = this;
		const shapes: DrawShape[] = [];
		if (better.length > 0) {
			shapes.push({ orig: better[0].from, dest: better[0].to, brush: 'green' });
		}
		if (proof && !proof.missed) {
			const [reply] = proof.moves;
			shapes.push({ orig: reply.from, dest: reply.to, brush: 'red' });
			if (proof.aim?.index === 0) shapes.push(...targetShapes(proof));
		}
		if (lastMove && verdict) shapes.push(iconShape(lastMove.to, verdict.label));
		return shapes;
	}

	/** Marks what a move in the line that's being shown is aimed at. */
	get #lineShapes(): DrawShape[] {
		const { line } = this;
		if (!line || line.aim?.index !== line.ply - 1) return [];
		// What was just taken isn't there anymore.
		return targetShapes(line).filter(({ orig }) => orig !== this.lastMove?.to);
	}

	/** The move that left the repertoire, next to the moves that are in it. */
	get #prepShapes(): DrawShape[] {
		if (!this.atPrepEnd) return [];
		return departureShapes(this.prep.expected, this.prep.departure, this.game.side);
	}

	/** The position after this many of the game's moves. */
	positionAt(ply: number): Position {
		return this.moves[ply - 1]?.after ?? this.game.opening.start;
	}
}
