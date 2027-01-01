import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import type { Game } from '#lib/chesscom.ts';
import { toMoves } from '#lib/moves.ts';
import { positionKey } from '#lib/opening.ts';
import { type MoveTime, timeOf } from '#lib/pace.ts';
import type { RetryStep } from '#lib/retry.svelte.ts';
import { isMistake, toUci, type Verdict } from '#lib/review.ts';
import { shorten, toReviewedGame } from '#lib/reviewed-game.ts';
import type { ReviewEvaluation } from '#lib/saved-reviews.svelte.ts';
import { dueDay, type Review } from '#lib/schedule.ts';

/** A mistake to review, with just enough of the game to judge other moves. */
export interface MistakeCard {
	/** The index of the move in the game. */
	ply: number;
	/** The position to find a better move in. See positionKey. */
	position: string;
	/** Where the excerpt starts, as a FEN. */
	start: string;
	/** The moves just before the mistake, and the mistake itself. */
	moves: string[];
	/** One for the start of the excerpt and one after each move. */
	evaluations: ReviewEvaluation[];
	time?: MoveTime;
	/** Empty until it's been reviewed. */
	reviews: Review[];
}

/** The mistakes of a game that was reviewed, which can be none. */
export interface GameMistakes extends Pick<
	Game,
	'player' | 'speed' | 'side' | 'opponent' | 'result'
> {
	/** In milliseconds. */
	endedAt: number;
	cards: MistakeCard[];
	/** Moves that turned out fine after a longer search, so that they stay away. */
	dropped?: number[];
}

export interface FoundCard extends MistakeCard {
	url: string;
	game: GameMistakes;
}

/** How many games to keep the mistakes of. Each mistake takes about a kilobyte. */
export const MAX_MISTAKE_GAMES = 300;
/** How many moves before the mistake to keep. Judging a move looks at two of them. */
const MOVES_BEFORE = 2;
/** How many mistakes to add to the reviews each day, so that they don't pile up. */
export const NEW_PER_DAY = 10;

/** Smaller mistakes are only worth reviewing if it's clear what was wrong. */
const isWorthReviewing = (verdict: Verdict | undefined) =>
	isMistake(verdict?.label) && (verdict?.label !== 'mistake' || verdict.reason !== undefined);

export function findCards(
	{ opening, side, clocks }: Pick<Game, 'opening' | 'side' | 'clocks'>,
	evaluations: ReviewEvaluation[],
	verdicts: (Verdict | undefined)[]
): MistakeCard[] {
	const [moves] = opening.lines;
	const positionAt = (ply: number) => moves[ply - 1]?.after ?? opening.start;
	return moves.flatMap(({ color }, ply) => {
		if (color !== side || !isWorthReviewing(verdicts[ply])) return [];
		const first = Math.max(ply - MOVES_BEFORE, 0);
		return [
			{
				ply,
				position: positionKey(positionAt(ply)),
				start: makeFen(positionAt(first).toSetup()),
				moves: moves.slice(first, ply + 1).map(toUci),
				evaluations: evaluations.slice(first, ply + 2).map(shorten),
				time: timeOf(clocks, ply),
				reviews: []
			}
		];
	});
}

/** Sets a mistake up on the board. Returns nothing if it isn't one after all. */
export function toStep({ url, game, ...card }: FoundCard): RetryStep | undefined {
	const start = Chess.fromSetup(parseFen(card.start).unwrap()).unwrap();
	const moves = toMoves(start, card.moves);
	const ply = moves.length - 1;
	const source = toReviewedGame(
		{
			...game,
			url,
			endedAt: new Date(game.endedAt),
			opening: {
				side: game.side,
				start,
				intro: { text: '', shapes: [] },
				lines: [moves],
				forks: new Set()
			}
		},
		card.evaluations,
		ply
	);
	return isWorthReviewing(source.verdicts[ply]) ? { source, ply, time: card.time } : undefined;
}

/** Picks what to review today. Takes the games latest first. */
export function pickCards(games: [url: string, game: GameMistakes][], today: number) {
	const cards = games.flatMap(([url, game]) => game.cards.map((card) => ({ ...card, url, game })));
	const seen = cards.filter(({ reviews }) => reviews.length > 0);
	const positions = new Set(seen.map(({ position }) => position));
	// The same position can come up in several games.
	const unseen = cards.filter(({ reviews, position }) => {
		if (reviews.length > 0 || positions.has(position)) return false;
		positions.add(position);
		return true;
	});
	const addedToday = seen.filter(({ reviews }) => reviews[0][0] === today).length;
	const added = unseen.slice(0, Math.max(NEW_PER_DAY - addedToday, 0));
	const days = seen.map(({ reviews }) => dueDay(reviews) ?? today);
	const due = [...seen.filter((_, index) => days[index] <= today), ...added];
	const later = unseen.length - added.length;
	const next = Math.min(...days, ...(later > 0 ? [today + 1] : []));
	return {
		due,
		/** How many are left for the days after. */
		later,
		/** Days until there's something to review, unless there's nothing at all. */
		daysUntilDue: due.length > 0 ? 0 : Number.isFinite(next) ? next - today : undefined
	};
}
