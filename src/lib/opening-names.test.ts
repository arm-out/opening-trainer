import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findOpenings, toAngle, toNames } from '#lib/opening-names.ts';
import { parseOpening } from '#lib/opening.ts';

const names = toNames(
	JSON.parse(readFileSync('static/opening-names.json', 'utf8')) as Record<string, string[]>
);

const chapter = (side: string, moves: string) => ({
	id: moves,
	name: 'Lesson 3',
	pgn: `[Orientation "${side}"]\n\n${moves} *`
});

describe('findOpenings', () => {
	it('goes by the positions, not by the name of the chapter', () => {
		const openings = findOpenings(
			[
				chapter('white', '1. Nf3 Nc6 2. e4 e5 3. Bc4 Nf6 (3... Bc5)'),
				chapter('black', '1. e4 c6 2. d4 d5 3. e5 Bf5 4. h4 h5')
			],
			[],
			names
		);
		expect(openings.map(({ side, name }) => `${side}: ${name}`)).toEqual([
			'white: Italian Game: Two Knights Defense',
			'white: Italian Game: Giuoco Piano',
			'black: Caro-Kann Defense: Advance Variation'
		]);
	});

	it('gives openings more weight that come up in games', () => {
		const game = (side: 'white' | 'black', moves: string) => ({
			side,
			opening: parseOpening(`${moves} *`)!
		});
		const openings = findOpenings(
			[chapter('black', '1. e4 c6 2. d4 d5 3. e5'), chapter('black', '1. d4 d5 2. c4 e6')],
			[game('black', '1. e4 c6 2. d4 d5 3. exd5 cxd5'), game('white', '1. d4 d5 2. c4 e6')],
			names
		);
		expect(openings.map(({ weight }) => weight)).toEqual([2, 1]);
	});
});

describe('toAngle', () => {
	it('matches how Lichess writes it', () => {
		expect(toAngle("Queen's Gambit Declined")).toBe('Queens_Gambit_Declined');
		expect(toAngle('Caro-Kann Defense: Advance Variation')).toBe(
			'Caro-Kann_Defense_Advance_Variation'
		);
		expect(toAngle('Grünfeld Defense')).toBe('Grunfeld_Defense');
	});
});
