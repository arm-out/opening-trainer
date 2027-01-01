import { describe, expect, it } from 'vitest';
import type { Evaluation } from '#lib/engine.ts';
import { findCards, type GameMistakes, NEW_PER_DAY, pickCards, toStep } from '#lib/mistakes.ts';
import { parseOpening } from '#lib/opening.ts';
import { judge } from '#lib/review.ts';
import type { Review } from '#lib/schedule.ts';

const TODAY = 20_000;

const line = (cp: number, ...moves: string[]): Evaluation => ({
	depth: 20,
	lines: [{ score: { cp }, moves }]
});

/** White leaves the queen where the knight can take it. */
function blunder() {
	const opening = parseOpening('1. e4 e5 2. Qh5 Nf6 3. Nc3 Nxh5');
	if (!opening) throw new Error('No opening');
	const evaluations = [
		line(30, 'e2e4'),
		line(-30, 'e7e5'),
		line(30, 'g1f3'),
		line(20, 'b8c6'),
		line(0, 'h5e5'),
		line(900, 'f6h5'),
		line(-900, 'g1f3')
	];
	const [moves] = opening.lines;
	const context = { start: opening.start, moves, evaluations, prepLength: 0 };
	const verdicts = moves.map((_, ply) => judge(context, ply));
	return { opening, evaluations, verdicts };
}

const cardsOf = (side: 'white' | 'black') => {
	const { opening, evaluations, verdicts } = blunder();
	return { verdicts, cards: findCards({ opening, side }, evaluations, verdicts) };
};

const game = (count: number, reviews: Review[] = [], name = 'a'): GameMistakes => ({
	player: 'me',
	speed: 'blitz',
	side: 'white',
	opponent: 'Rival',
	result: 'lost',
	endedAt: 0,
	cards: Array.from({ length: count }, (_, ply) => ({
		ply,
		position: `${name} ${ply}`,
		start: '',
		moves: [],
		evaluations: [],
		reviews
	}))
});

describe('findCards', () => {
	it("takes the player's own mistakes", () => {
		expect(cardsOf('white').cards.map(({ ply }) => ply)).toEqual([4]);
		expect(cardsOf('black').cards).toEqual([]);
	});

	it('keeps enough of the game to judge the move in the same way', () => {
		const { verdicts, cards } = cardsOf('white');
		const step = toStep({ ...cards[0], url: 'game', game: game(0) });
		expect(step?.source.moves.map(({ label }) => label)).toEqual(['2. Qh5', '2... Nf6', '3. Nc3']);
		expect(step?.source.verdicts[step.ply]).toEqual(verdicts[4]);
		expect(step?.source.betterThan(step.ply)[0].san).toBe('Qxe5+');
	});
});

describe('pickCards', () => {
	it('adds a few new ones a day, from the latest game first', () => {
		const picked = pickCards(
			[
				['latest', game(4, [], 'a')],
				['older', game(NEW_PER_DAY, [], 'b')]
			],
			TODAY
		);
		expect(picked.due).toHaveLength(NEW_PER_DAY);
		expect(picked.due.slice(0, 5).map(({ url }) => url)).toEqual([
			...Array<string>(4).fill('latest'),
			'older'
		]);
		expect(picked.later).toBe(4);
	});

	it('counts the ones that were added earlier today', () => {
		const done = game(NEW_PER_DAY, [[TODAY, 3]], 'a');
		const picked = pickCards(
			[
				['done', done],
				['new', game(2, [], 'b')]
			],
			TODAY
		);
		expect(picked).toMatchObject({ due: [], later: 2, daysUntilDue: 1 });
	});

	it('brings back missed ones until they are found', () => {
		const picked = pickCards([['missed', game(1, [[TODAY, 1]])]], TODAY);
		expect(picked.due).toHaveLength(1);
		const found = [
			[TODAY, 1],
			[TODAY, 3]
		] satisfies Review[];
		expect(pickCards([['found', game(1, found)]], TODAY).due).toEqual([]);
	});

	it('takes a position that came up in several games once', () => {
		const picked = pickCards(
			[
				['one', game(1)],
				['two', game(1)]
			],
			TODAY
		);
		expect(picked.due).toHaveLength(1);
		expect(picked.later).toBe(0);
		expect(pickCards([], TODAY).daysUntilDue).toBeUndefined();
	});
});
