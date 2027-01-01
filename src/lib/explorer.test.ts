import { Chess } from 'chessops/chess';
import { describe, expect, it } from 'vitest';
import { destsOf, mergeMoves, type MoveOption, type MoveTree, sideOf } from '#lib/explorer.ts';
import { positionKey } from '#lib/opening.ts';

const chapter = (name: string, moves: string, side = 'white') => ({
	id: name,
	name,
	pgn: `[Orientation "${side}"]\n\n${moves}`
});

/** The options after some moves from the usual starting position. */
function optionsAfter(tree: MoveTree, moves = ''): MoveOption[] {
	let options = tree.get(positionKey(Chess.default())) ?? [];
	for (const san of moves.split(' ').filter(Boolean)) {
		const option = options.find(({ move }) => move.san === san);
		if (!option) throw new Error(`${san} isn't an option`);
		options = tree.get(positionKey(option.move.after)) ?? [];
	}
	return options;
}

const summary = (options: MoveOption[]) =>
	options.map(({ move, chapters }) => `${move.san}: ${chapters.map(({ name }) => name).join()}`);

describe('mergeMoves', () => {
	it('merges chapters of both colors, most played first', () => {
		const tree = mergeMoves([
			chapter('Queen', '1. d4 d5 *'),
			chapter('Ruy', '1. e4 e5 2. Nf3 Nc6 3. Bb5 *'),
			chapter('Italian', '1. e4 e5 2. Nf3 Nc6 3. Bc4 *'),
			chapter('Sicilian', '1. e4 c5 2. Nf3 *', 'black')
		]);
		expect(summary(optionsAfter(tree))).toEqual(['e4: Ruy,Italian,Sicilian', 'd4: Queen']);
		expect(summary(optionsAfter(tree, 'e4'))).toEqual(['e5: Ruy,Italian', 'c5: Sicilian']);
		expect(summary(optionsAfter(tree, 'e4 e5 Nf3 Nc6'))).toEqual(['Bb5: Ruy', 'Bc4: Italian']);
		expect(optionsAfter(tree, 'e4 e5 Nf3 Nc6 Bb5')).toEqual([]);
	});

	it('joins lines that reach a position by another move order', () => {
		const tree = mergeMoves([
			chapter('One', '1. Nf3 d5 2. d4 Nf6 3. c4 *'),
			chapter('Other', '1. d4 Nf6 2. Nf3 d5 3. Bf4 *')
		]);
		const expected = ['c4: One', 'Bf4: Other'];
		expect(summary(optionsAfter(tree, 'Nf3 d5 d4 Nf6'))).toEqual(expected);
		expect(summary(optionsAfter(tree, 'd4 Nf6 Nf3 d5'))).toEqual(expected);
	});

	it('counts a chapter once however many of its lines play the move', () => {
		const tree = mergeMoves([
			chapter('Lines', '1. e4 e5 (1... c5 2. Nf3) (1... e6 2. d4) 2. Nf3 *')
		]);
		expect(summary(optionsAfter(tree))).toEqual(['e4: Lines']);
	});

	it('keeps what each chapter says about a move, without repeats', () => {
		const tree = mergeMoves([
			chapter('One', '1. e4 { Best by test. } *'),
			chapter('Two', '1. e4 { Best by test. } e5 *'),
			chapter('Three', '1. e4 { Opens lines. } *')
		]);
		expect(optionsAfter(tree)[0].notes).toEqual([
			{ label: 'One', text: 'Best by test.' },
			{ label: 'Three', text: 'Opens lines.' }
		]);
	});

	it('skips chapters that cannot be read', () => {
		const broken = { id: 'x', name: 'x', pgn: '[FEN "nonsense"]\n\n1. e4 *' };
		expect(summary(optionsAfter(mergeMoves([broken, chapter('Fine', '1. d4 *')])))).toEqual([
			'd4: Fine'
		]);
	});
});

describe('sideOf', () => {
	it("is the user's side once only one color's chapters have the move", () => {
		const tree = mergeMoves([
			chapter('Ruy', '1. e4 e5 2. Nf3 *'),
			chapter('Caro', '1. e4 c6 2. d4 *', 'black')
		]);
		const [e4] = optionsAfter(tree);
		const [e5, c6] = optionsAfter(tree, 'e4');
		expect([e4, e5, c6].map(sideOf)).toEqual([undefined, 'white', 'black']);
	});
});

describe('destsOf', () => {
	it('allows only the moves in the repertoire, and castling onto either square', () => {
		const tree = mergeMoves([
			chapter('Ruy', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. O-O (4. Ba4) (4. Bxc6) *')
		]);
		const dests = destsOf(optionsAfter(tree, 'e4 e5 Nf3 Nc6 Bb5 a6'));
		expect(Object.fromEntries(dests)).toEqual({ e1: ['g1', 'h1'], b5: ['a4', 'c6'] });
	});
});
