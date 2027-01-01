import { Chess } from 'chessops/chess';
import type { Color } from 'chessops/types';
import { describe, expect, it } from 'vitest';
import type { PastGame } from '#lib/chesscom.ts';
import { mergeMoves } from '#lib/explorer.ts';
import { GapTally } from '#lib/gaps.ts';
import { parseOpening, toMoveText } from '#lib/opening.ts';
import { checkPrep } from '#lib/prep.ts';

const treeOf = (...pgns: string[]) =>
	mergeMoves(pgns.map((pgn, id) => ({ id: `${id}`, name: `${id}`, pgn })));

const WHITE = treeOf(
	'1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 3. Bb5 *',
	'1. e4 e6 2. d4 d5 *'
);
const BLACK = treeOf('[Orientation "black"]\n\n1. e4 c5 *');

let games = 0;
const game = (moves: string, side: Color = 'white', result: PastGame['result'] = 'won') => ({
	url: `${games++}`,
	sans: moves.split(' '),
	side,
	opponent: 'Rival',
	result,
	endedAt: new Date(0)
});

function rank(played: PastGame[], trees = { white: WHITE, black: BLACK }) {
	const tally = new GapTally(Chess.default(), trees);
	tally.add(played);
	return tally.ranked(10).map(({ move, line, start, expected, count, results, side }) => ({
		move: move.label,
		line: toMoveText(start, line),
		expected: expected.map(({ move }) => move.san),
		count,
		results: `${results.won}/${results.drew}/${results.lost}`,
		side
	}));
}

describe('GapTally', () => {
	it('ranks the moves that leave the repertoire by how often they came up', () => {
		const ranked = rank([
			game('e4 e5 Nf3 d6 d4'),
			game('e4 d5 exd5', 'white', 'lost'),
			game('e4 d5 e5', 'white', 'drew'),
			game('e4 d5 exd5', 'white', 'lost'),
			game('e4 e5 Bc4')
		]);
		expect(ranked).toEqual([
			{
				move: '1... d5',
				line: '1. e4',
				expected: ['e5', 'c5', 'e6'],
				count: 3,
				results: '0/1/2',
				side: 'white'
			},
			expect.objectContaining({ move: '2... d6', expected: ['Nc6'] }),
			expect.objectContaining({ move: '2. Bc4', expected: ['Nf3'] })
		]);
	});

	it('joins games that got there by another move order', () => {
		const [gap, ...others] = rank([game('e4 e6 d4 d5 Nc3'), game('d4 e6 e4 d5 Nc3')]);
		expect(gap).toMatchObject({
			move: '3. Nc3',
			line: '1. e4 e6 2. d4 d5',
			expected: [],
			count: 2
		});
		expect(others).toEqual([]);
	});

	it('keeps the sides apart and skips one without chapters', () => {
		const played = [game('d4 d5'), game('d4 d5', 'black')];
		expect(rank(played).map(({ side, expected }) => [side, ...expected])).toEqual([
			['white', 'e4'],
			['black', 'e4']
		]);
		expect(rank(played, { white: WHITE, black: new Map() })).toHaveLength(1);
	});

	it("skips games that stayed in the repertoire or can't be read", () => {
		expect(rank([game('e4 e5 Nf3'), game('e4 e5 Ke3'), game('nonsense')])).toEqual([]);
	});

	it('agrees with the review of a single game', () => {
		for (const moves of ['e4 e5 Nf3 Nc6 Bb5 a6', 'd4 e6 e4 d5 e5', 'c4 e5', 'e4 c5 Nf3 Nc6 d4']) {
			const opening = parseOpening(moves);
			if (!opening) throw new Error('No game');
			const { departure, expected, moves: prep } = checkPrep(opening, 'white', WHITE);
			expect(rank([game(moves)])).toMatchObject([
				{
					move: departure?.label,
					line: toMoveText(opening.start, prep),
					expected: expected.map(({ move }) => move.san)
				}
			]);
		}
	});

	it('copes with thousands of games', () => {
		const many = Array.from({ length: 20_000 }, (_, i) =>
			game(['e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6', 'e4 c5 Nf3 Nc6 Bb5 g6'][i % 2], 'white')
		);
		const started = performance.now();
		expect(rank(many).map(({ count }) => count)).toEqual([10_000, 10_000]);
		expect(performance.now() - started).toBeLessThan(5_000);
	});
});
