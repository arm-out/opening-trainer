import { describe, expect, it } from 'vitest';
import type { Digest } from '#lib/patterns.ts';
import { findTrends } from '#lib/progress.ts';

/** Games with these accuracies, oldest first. */
const play = (accuracies: number[], changes: Partial<Digest> = {}): Digest[] =>
	accuracies.map((accuracy, index) => ({
		player: 'me',
		speed: 'blitz',
		endedAt: index,
		accuracy,
		moveCount: 40,
		mistakeCount: 2,
		unexplained: 0,
		moments: [],
		...changes
	}));

/** Values that go up and down around an average. */
const around = (average: number, count: number) =>
	Array.from({ length: count }, (_, index) => average + (index % 2 === 0 ? 8 : -8));

const accuracyIn = (digests: Digest[]) =>
	findTrends(digests)?.trends.find(({ id }) => id === 'accuracy');

describe('findTrends', () => {
	it('needs enough games', () => {
		expect(findTrends(play(around(80, 19)))).toBeUndefined();
		expect(findTrends(play(around(80, 20)))).toMatchObject({ recentCount: 10, earlierCount: 10 });
		expect(findTrends(play(around(80, 90)))).toMatchObject({ recentCount: 25, earlierCount: 65 });
	});

	it('only calls it a change if chance is unlikely', () => {
		const change = (from: number, to: number) =>
			accuracyIn(play([...around(from, 24), ...around(to, 24)]))?.change;
		expect(change(75, 85)).toBe('better');
		expect(change(85, 75)).toBe('worse');
		expect(change(80, 82)).toBe('unclear');
	});

	it('sorts the games and averages them for the graph', () => {
		const games = play([...around(70, 10), ...around(90, 10)]);
		const trend = accuracyIn(games.toReversed());
		expect(trend).toMatchObject({ earlier: 70, recent: 90 });
		expect(trend?.points).toHaveLength(11);
		expect(trend?.points.at(0)).toEqual({ value: 70, endedAt: 9 });
		expect(trend?.points.at(-1)).toEqual({ value: 90, endedAt: 19 });
	});

	it('counts fewer mistakes as better', () => {
		const games = [
			...play(around(80, 10), { mistakeCount: 4 }),
			...play(around(80, 10), { mistakeCount: 1 }).map((game) => ({ ...game, endedAt: 50 }))
		];
		expect(findTrends(games)?.trends.find(({ id }) => id === 'mistakes')).toMatchObject({
			earlier: 4,
			recent: 1,
			change: 'better'
		});
	});

	it('uses the numbers from the first search', () => {
		const progress = { accuracy: 90, moveCount: 40, mistakeCount: 0 };
		expect(accuracyIn(play(around(80, 20), { progress }))).toMatchObject({ recent: 90 });
	});

	it('leaves out tactics without enough chances', () => {
		expect(findTrends(play(around(80, 20)))?.trends.map(({ id }) => id)).toEqual([
			'accuracy',
			'mistakes'
		]);
		const games = play(around(80, 20), { moments: [{ ply: 1, tactic: 'fork', outcome: 'found' }] });
		expect(findTrends(games)?.trends.at(-1)).toMatchObject({ id: 'tactics', recent: 100 });
	});
});
