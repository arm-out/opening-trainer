import { describe, expect, it } from 'vitest';
import { toCandidate } from '#lib/lichess-puzzles.ts';

const api = (pgn: string, solution: string[]) => ({
	game: { pgn },
	puzzle: { id: 'abcde', rating: 1500, solution, themes: ['mateIn1'] }
});

describe('toCandidate', () => {
	it("starts before the opponent's last move", () => {
		const found = toCandidate(api('e4 e5 Qh5 Nc6 Bc4 Nf6', ['h5f7']), 'mixed', 'mix');
		expect(found?.side).toBe('white');
		expect(found?.positions).toHaveLength(6);
		expect(found?.puzzle).toMatchObject({
			fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
			moves: ['g8f6', 'h5f7'],
			attempts: []
		});
	});

	it("leaves out what doesn't work", () => {
		expect(toCandidate(api('e4 e5 Qh5 Nc6 Bc4 Nf6', ['h5h8']), 'mixed', 'mix')).toBeUndefined();
		expect(toCandidate(api('e4 e5 Qh9', ['h5f7']), 'mixed', 'mix')).toBeUndefined();
	});
});
