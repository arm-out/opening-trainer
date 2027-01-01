import type { Position } from 'chessops/chess';
import type { Game } from '#lib/chesscom.ts';
import type { Evaluation } from '#lib/engine.ts';
import { toMoves } from '#lib/moves.ts';
import type { OpeningMove } from '#lib/opening.ts';
import { MAX_LINE } from '#lib/reasons.ts';
import { judge, type Verdict } from '#lib/review.ts';
import type { ReviewEvaluation } from '#lib/saved-reviews.svelte.ts';

/** Leaves out what isn't needed to judge moves, to save space. */
export const shorten = ({ depth, lines, rechecked }: ReviewEvaluation): ReviewEvaluation => ({
	depth,
	rechecked,
	lines: lines.map(({ score, moves }) => ({ score, moves: moves.slice(0, MAX_LINE) }))
});

/** A game with what the engine said about it. */
export interface ReviewedGame {
	readonly game: Game;
	readonly moves: OpeningMove[];
	/** One for the start and one after each move. */
	readonly evaluations: (Evaluation | undefined)[];
	readonly verdicts: (Verdict | undefined)[];
	/** The position after this many of the game's moves. */
	positionAt(ply: number): Position;
	/** What the engine would have played instead of one of the game's moves. */
	betterThan(index: number): OpeningMove[];
}

/** Takes an evaluation for every position, but only judges one of the moves. */
export function toReviewedGame(game: Game, evaluations: Evaluation[], index: number): ReviewedGame {
	const { start, lines } = game.opening;
	const [moves] = lines;
	const context = { start, moves, evaluations, prepLength: 0 };
	const positionAt = (ply: number) => moves[ply - 1]?.after ?? start;
	return {
		game,
		moves,
		evaluations,
		verdicts: moves.map((_, ply) => (ply === index ? judge(context, ply) : undefined)),
		positionAt,
		betterThan: (ply) => toMoves(positionAt(ply), evaluations[ply].lines[0]?.moves ?? [])
	};
}
