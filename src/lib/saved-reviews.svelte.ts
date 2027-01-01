import { MAX_GAMES } from '#lib/chesscom.ts';
import type { Evaluation } from '#lib/engine.ts';
import { VERSION } from '#lib/stockfish.ts';
import { loadGameReviews, saveGameReviews } from '#lib/storage.ts';

/** Nodes to search per position. Unlike a time, it gives the same labels on any computer. */
export const REVIEW_NODES = 300_000;

/** Reviews from another engine or search aren't used. */
const SAVED_VERSION = `${VERSION}/${REVIEW_NODES}`;
/** How many moves of each line to keep. */
const MAX_MOVES = 8;

export interface SavedReview {
	evaluations: Evaluation[];
	/** How precisely the user played, from 0 to 100. */
	accuracy: number | undefined;
}

/** Keeps the evaluations of games that were reviewed, in local storage. */
class SavedReviews {
	#reviews = $state.raw(loadGameReviews(SAVED_VERSION));

	get(url: string): SavedReview | undefined {
		return this.#reviews[url];
	}

	save(url: string, { evaluations, accuracy }: SavedReview) {
		const shortened = evaluations.map(({ depth, lines }) => ({
			depth,
			lines: lines.map(({ score, moves }) => ({ score, moves: moves.slice(0, MAX_MOVES) }))
		}));
		const others = Object.entries(this.#reviews).filter(([other]) => other !== url);
		this.#reviews = Object.fromEntries([
			...others.slice(1 - MAX_GAMES),
			[url, { evaluations: shortened, accuracy }]
		]);
		saveGameReviews(SAVED_VERSION, this.#reviews);
	}
}

export const savedReviews = new SavedReviews();
