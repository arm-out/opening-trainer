import { type Game, MAX_GAMES } from '#lib/chesscom.ts';
import type { Evaluation } from '#lib/engine.ts';
import { MAX_LINE } from '#lib/reasons.ts';
import { VERSION } from '#lib/stockfish.ts';
import { loadGameReviews, saveGameReviews } from '#lib/storage.ts';

/** Nodes to search per position. Unlike a time, it gives the same labels on any computer. */
export const REVIEW_NODES = 300_000;

/**
 * Nodes for the positions around a mistake, which are searched again. With this, 9 in 10 labels are
 * the same as after a far deeper search, instead of 7 in 10.
 */
export const RECHECK_NODES = 2_500_000;

/** Reviews from another engine or search aren't used. */
const SAVED_VERSION = `${VERSION}/${REVIEW_NODES}`;

export interface ReviewEvaluation extends Evaluation {
	/** Whether it comes from the longer search. */
	rechecked?: boolean;
}

export interface SavedReview {
	evaluations: ReviewEvaluation[];
	/** How precisely the user played, from 0 to 100. */
	accuracy: number | undefined;
	/** In milliseconds. Missing from older reviews. */
	endedAt?: number;
}

/** Keeps the evaluations of games that were reviewed, in local storage. */
class SavedReviews {
	#reviews = $state.raw(loadGameReviews(SAVED_VERSION));

	get(url: string): SavedReview | undefined {
		return this.#reviews[url];
	}

	/** Makes room by letting go of the oldest game. */
	save({ url, endedAt }: Game, { evaluations, accuracy }: SavedReview) {
		const shortened = evaluations.map(({ depth, lines, rechecked }) => ({
			depth,
			rechecked,
			lines: lines.map(({ score, moves }) => ({ score, moves: moves.slice(0, MAX_LINE) }))
		}));
		const others = Object.entries(this.#reviews)
			.filter(([other]) => other !== url)
			.sort(([, a], [, b]) => (a.endedAt ?? 0) - (b.endedAt ?? 0));
		this.#reviews = Object.fromEntries([
			...others.slice(1 - MAX_GAMES),
			[url, { evaluations: shortened, accuracy, endedAt: endedAt.getTime() }]
		]);
		saveGameReviews(SAVED_VERSION, this.#reviews);
	}
}

export const savedReviews = new SavedReviews();
