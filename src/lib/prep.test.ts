import type { Color } from 'chessops/types';
import { describe, expect, it } from 'vitest';
import { mergeMoves } from '#lib/explorer.ts';
import { parseOpening, toMoveText } from '#lib/opening.ts';
import { checkPrep } from '#lib/prep.ts';

const REPERTOIRE = [
	'1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 *',
	'1. e4 e6 2. d4 d5 3. Nc3 *'
];

/** Checks a game and sums up where it stopped. */
function check(game: string, side: Color = 'white', repertoire = REPERTOIRE) {
	const opening = parseOpening(game);
	if (!opening) throw new Error('No game');
	const tree = mergeMoves(repertoire.map((pgn, id) => ({ id: `${id}`, name: `${id}`, pgn })));
	const { moves, outcome, departure, expected } = checkPrep(opening, side, tree);
	return {
		prep: toMoveText(opening.start, moves),
		outcome,
		departure: departure?.label,
		expected: expected.map(({ move }) => move.san)
	};
}

describe('checkPrep', () => {
	it("stops at the player's wrong answer", () => {
		expect(check('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *')).toEqual({
			prep: '1. e4 e5 2. Nf3 Nc6',
			outcome: 'mistake',
			departure: '3. Bc4',
			expected: ['Bb5']
		});
	});

	it('stops when the opponent plays something else', () => {
		expect(check('1. e4 e5 2. Nf3 d6 3. d4 *')).toEqual({
			prep: '1. e4 e5 2. Nf3',
			outcome: 'surprise',
			departure: '2... d6',
			expected: ['Nc6']
		});
	});

	it('judges the same move by who played it', () => {
		const black = ['[Orientation "black"]\n\n1. e4 c5 2. Nf3 d6 *'];
		expect(check('1. e4 e5 *', 'black', black).outcome).toBe('mistake');
		expect(check('1. d4 d5 *', 'black', black).outcome).toBe('surprise');
	});

	it('stops at the end of a line', () => {
		expect(check('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O *')).toMatchObject({
			prep: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4',
			outcome: 'line-end',
			departure: '4... Nf6',
			expected: []
		});
	});

	it('follows a game that gets there by another move order', () => {
		expect(check('1. d4 e6 2. e4 d5 3. Nd2 *')).toEqual({
			prep: '1. d4 e6 2. e4 d5',
			outcome: 'mistake',
			departure: '3. Nd2',
			expected: ['Nc3']
		});
	});

	it('copes with a short game, a wrong first move and no repertoire', () => {
		expect(check('1. e4 e5 *')).toMatchObject({ outcome: 'game-end', departure: undefined });
		expect(check('1. c4 e5 *')).toMatchObject({ prep: '', outcome: 'mistake', expected: ['e4'] });
		expect(check('1. e4 e5 *', 'white', [])).toMatchObject({ prep: '', outcome: 'no-openings' });
	});
});
