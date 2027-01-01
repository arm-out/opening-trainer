import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { describe, expect, it } from 'vitest';
import { moveBetween, toMoves } from '#lib/moves.ts';

const position = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();

describe('moveBetween', () => {
	it('reads legal moves, castling either way and promotions', () => {
		const start = Chess.default();
		expect(moveBetween(start, 'e2', 'e4')?.label).toBe('1. e4');
		expect(moveBetween(start, 'e2', 'e5')).toBeUndefined();
		const castling = position('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
		expect(moveBetween(castling, 'e1', 'g1')?.san).toBe('O-O');
		expect(moveBetween(castling, 'e1', 'h1')?.san).toBe('O-O');
		expect(moveBetween(position('7k/P7/8/8/8/8/8/K7 w - - 0 1'), 'a7', 'a8')?.san).toBe('a8=Q+');
	});
});

describe('toMoves', () => {
	it("stops at a move that isn't legal", () => {
		const sans = toMoves(Chess.default(), ['e2e4', 'e7e5', 'e4e5', 'd7d6']).map(({ san }) => san);
		expect(sans).toEqual(['e4', 'e5']);
	});
});
