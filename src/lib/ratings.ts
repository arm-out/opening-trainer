import type { RatedGame } from '#lib/chesscom.ts';
import type { TrendPoint } from '#lib/progress.ts';

export interface RatingTrend {
	first: number;
	last: number;
	highest: TrendPoint;
	/** The rating at the end of every day with games, oldest first. */
	points: TrendPoint[];
}

/** About 4 months, in milliseconds. What came before a longer break says little about today. */
const MAX_BREAK = 120 * 24 * 60 * 60 * 1000;

/**
 * Follows the rating since a player's last long break. The games all have to be of the same speed.
 */
export function findRatingTrend(games: RatedGame[]): RatingTrend | undefined {
	const sorted = games.toSorted((a, b) => a.endedAt - b.endedAt);
	const start = sorted.findLastIndex(
		({ endedAt }, index) => index > 0 && endedAt - sorted[index - 1].endedAt > MAX_BREAK
	);
	const all = sorted
		.slice(Math.max(start, 0))
		.map(({ rating, endedAt }) => ({ value: rating, endedAt }));
	const last = all.at(-1);
	if (!last) return undefined;
	const dayOf = ({ endedAt }: TrendPoint) => new Date(endedAt).toDateString();
	return {
		first: all[0].value,
		last: last.value,
		highest: all.reduce((highest, point) => (point.value > highest.value ? point : highest)),
		points: all.filter((point, index) => {
			const next = all.at(index + 1);
			return !next || dayOf(next) !== dayOf(point);
		})
	};
}
