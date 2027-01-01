import type { SquareName } from 'chessops/types';
import type { Game } from '#lib/chesscom.ts';
import { timeOf } from '#lib/pace.ts';
import type { Found } from '#lib/patterns.ts';
import { Retry } from '#lib/retry.svelte.ts';
import { hasBetterMove } from '#lib/review.ts';
import { toReviewedGame } from '#lib/reviewed-game.ts';
import { savedReviews } from '#lib/saved-reviews.svelte.ts';
import type { Annotation } from '#lib/trainer.svelte.ts';

/** How many positions to practise in one go. */
export const MAX_POSITIONS = 10;

const NOTES = {
	found: undefined,
	missed: 'You had something better.',
	allowed: 'It gave your opponent a chance.'
};

/** Replays positions from several games in which the user went wrong in the same way. */
export class Practice {
	readonly name: string;
	readonly retry: Retry;
	readonly annotations: Annotation[] = [];

	/** Picks some at random, so that it isn't the same every time. */
	constructor(name: string, moments: Found[], games: Game[], onclose: () => void) {
		this.name = name;
		const picked = shuffle(moments)
			.slice(0, MAX_POSITIONS)
			.flatMap((moment) => {
				const { url, ply } = moment;
				const note = 'outcome' in moment ? NOTES[moment.outcome] : undefined;
				const game = games.find((game) => game.url === url);
				const evaluations = savedReviews.get(url)?.evaluations;
				if (!game || evaluations?.length !== game.opening.lines[0].length + 1) return [];
				const source = toReviewedGame(game, evaluations, ply);
				return hasBetterMove(source.verdicts[ply]?.label)
					? [{ source, ply, note, time: timeOf(game.clocks, ply) }]
					: [];
			});
		this.retry = new Retry(picked, 0, onclose);
	}

	/** Has to be called when it's put away, or the engine keeps going. */
	stop() {
		this.retry.stop();
	}

	get view() {
		return this.retry.view;
	}

	get waiting() {
		return this.retry.waiting;
	}

	advance() {
		this.retry.next();
	}

	/** There's nothing to step through. */
	browse() {}

	play(from: SquareName, to: SquareName) {
		this.retry.play(from, to);
	}
}

function shuffle<T>(items: T[]): T[] {
	return items
		.map((item) => ({ item, order: Math.random() }))
		.sort((a, b) => a.order - b.order)
		.map(({ item }) => item);
}
