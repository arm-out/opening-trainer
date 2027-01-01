import { describe, expect, it } from 'vitest';
import { findRatingTrend } from '#lib/ratings.ts';

const game = (day: number, hour: number, rating: number) => ({
	speed: 'blitz',
	rating,
	endedAt: new Date(2026, 0, day, hour).getTime()
});

describe('findRatingTrend', () => {
	it('keeps the last rating of each day, in order', () => {
		const trend = findRatingTrend([
			game(3, 12, 1510),
			game(1, 10, 1500),
			game(1, 20, 1490),
			game(3, 9, 1530)
		]);
		expect(trend).toMatchObject({ first: 1500, last: 1510, highest: { value: 1530 } });
		expect(trend?.points.map(({ value }) => value)).toEqual([1490, 1510]);
	});

	it('starts after the last break of more than 4 months', () => {
		const trend = findRatingTrend([
			game(1, 12, 1900),
			game(200, 12, 1400),
			game(310, 12, 1450),
			game(320, 12, 1480)
		]);
		expect(trend).toMatchObject({ first: 1400, last: 1480, highest: { value: 1480 } });
		expect(trend?.points).toHaveLength(3);
	});

	it('has nothing to say without games', () => {
		expect(findRatingTrend([])).toBeUndefined();
	});
});
