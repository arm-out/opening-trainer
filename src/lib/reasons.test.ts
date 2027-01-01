import { describe, expect, it } from 'vitest';
import type { Evaluation, Score } from '#lib/engine.ts';
import { describeBest, explain, praise } from '#lib/explain.ts';
import { parseOpening } from '#lib/opening.ts';
import { judge } from '#lib/review.ts';

/** A score for the side to move, and the moves that the engine would play. */
type Line = [number | Score, string?];

const evaluation = (...lines: Line[]): Evaluation => ({
	depth: 10,
	lines: lines.map(([score, moves]) => ({
		score: typeof score === 'number' ? { cp: score } : score,
		moves: moves?.split(' ') ?? []
	}))
});

/** Judges a move by White. */
function judgeMove(fen: string, move: string, before: Line[], after: Line) {
	const opening = parseOpening(`[SetUp "1"]\n[FEN "${fen} w - - 0 1"]\n\n1. ${move} *`);
	if (!opening) throw new Error('No game');
	const { start, lines } = opening;
	const evaluations = [evaluation(...before), evaluation(after)];
	return judge({ start, moves: lines[0], evaluations, prepLength: 0 }, 0);
}

/** Explains a move to White. */
function tell(...move: Parameters<typeof judgeMove>) {
	const verdict = judgeMove(...move);
	if (verdict?.reason) return explain(verdict.reason, 'white', { user: 'white' });
	return verdict?.merit && praise(verdict.merit, 'white', { user: 'white' });
}

describe('the cause of a mistake', () => {
	it.each([
		[
			'moving into an attack',
			'4k3/8/8/4p3/8/8/8/3RK3',
			'Rd4',
			'e5d4',
			'1... exd4 takes your undefended rook on d4. You moved it to a square that the pawn covers.'
		],
		[
			'taking something guarded',
			'4k3/8/4p3/3p4/8/8/8/3RK3',
			'Rxd5',
			'e6d5',
			'1... exd5 takes your undefended rook on d5. The pawn it took on d5 was guarded.'
		],
		[
			'leaving something unguarded',
			'3rk3/8/8/3B4/8/2N5/8/4K3',
			'Na4',
			'd8d5',
			'1... Rxd5 takes your undefended bishop on d5. Your knight on c3 was guarding d5 before it moved.'
		],
		[
			'opening a line',
			'3r2k1/8/8/3N4/8/8/8/K2R4',
			'Nb4',
			'd8d1',
			'1... Rxd1+ takes your undefended rook on d1. Your knight on d5 was in the way before it moved.'
		],
		[
			'ignoring a threat',
			'3rk3/8/8/3N4/8/8/P7/4K3',
			'a3',
			'd8d5',
			'1... Rxd5 takes your undefended knight on d5. Black was already threatening this.'
		]
	])('can be %s', (_, fen, move, reply, text) => {
		expect(tell(fen, move, [[0, 'e1f1']], [600, reply])).toBe(text);
	});
});

describe('a threat', () => {
	const knight = '4k3/5p2/8/8/4N3/8/P7/4K3';

	it('is explained if the line answers it', () => {
		expect(tell(knight, 'a3', [[300, 'e4g5']], [0, 'f7f5 e4c3 e8e7'])).toBe(
			'1... f5 attacks your knight on e4, which has to move.'
		);
		// It's ignored, so there's something else going on.
		expect(tell(knight, 'a3', [[300, 'e4g5']], [0, 'f7f5 a3a4 e8e7'])).toBeUndefined();
	});

	it('can be one that was missed', () => {
		expect(tell('4k3/8/8/4n3/8/8/P4P2/4K3', 'a3', [[300, 'f2f4 e5c6']], [0, 'e8e7'])).toBe(
			'It misses 1. f4, which attacks the knight on e5.'
		);
	});

	it('can be mate', () => {
		const fen = '3qk3/8/3b4/8/8/8/P4PP1/5RK1';
		expect(tell(fen, 'a3', [[0, 'f2f4']], [500, 'd8h4 f2f4 d6f4'])).toBe(
			'1... Qh4 threatens mate with Qh2.'
		);
	});
});

describe('praise', () => {
	const other = (score: number | Score, moves = 'e1f1'): Line => [score, moves];

	it('says what a move wins', () => {
		const fen = 'r3k3/8/8/1N6/8/8/8/4K3';
		expect(tell(fen, 'Nc7+', [[500, 'b5c7'], other(0)], [-500, 'e8d7 c7a8'])).toBe(
			'It forks the king and rook and wins a rook.'
		);
		expect(tell(fen, 'Nc7+', [[{ mate: 3 }, 'b5c7'], other(0)], [{ mate: -2 }])).toBe(
			'It forces mate in 2.'
		);
	});

	it('says what happens otherwise', () => {
		const fen = '4k3/8/8/5p2/4N3/8/P7/4K3';
		const best: Line = [0, 'e4c3'];
		expect(tell(fen, 'Nc3', [best, other(-300, 'a2a3 f5e4')], [0, 'e8e7'])).toBe(
			'The next best move, 1. a3, loses a knight.'
		);
		expect(tell(fen, 'Nc3', [best, other({ mate: -4 })], [0, 'e8e7'])).toBe(
			'Anything else lets Black force mate.'
		);
		expect(tell(fen, 'Nc3', [best, other(-300)], [0, 'e8e7'])).toBe(
			"It's the only move that keeps the game level."
		);
	});

	it('says what a brilliant move gives up', () => {
		// Legal's mate.
		const fen = 'rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R';
		const best: Line = [250, 'f3e5'];
		expect(tell(fen, 'Nxe5', [best, other(60, 'h2h3')], [-250, 'd6e5 d1g4'])).toBe(
			'It gives up the queen on d1, and only that keeps White winning.'
		);
		expect(tell(fen, 'Nxe5', [best, other(240, 'h2h3')], [-250, 'd6e5 d1g4'])).toBe(
			'It gives up the queen on d1 without getting worse.'
		);
		expect(tell(fen, 'Nxe5', [best, other(60, 'h2h3')], [{ mate: -2 }])).toBe(
			'It gives up the queen on d1 to force mate in 2.'
		);
	});
});

describe('the better move', () => {
	const hanging = '3rk3/8/8/3N4/8/8/P7/4K3';
	const blocked = '3r2k1/8/8/3N4/8/8/8/K2R4';

	it.each([
		['moves a piece away', hanging, 'a3', 'd5c3', 'd8d5', 'moves your knight out of danger'],
		['guards it', '3rk3/8/8/3N4/8/2P5/P7/4K3', 'a3', 'c3c4', 'd8d5', 'guards your knight on d5'],
		[
			'blocks the attack',
			'3rk3/8/8/8/3N4/5B2/P7/4K3',
			'a3',
			'f3d5',
			'd8d4',
			'blocks the attack on your knight'
		],
		[
			'takes the attacker',
			'3rk3/8/8/3N2B1/8/8/P7/4K3',
			'a3',
			'g5d8',
			'd8d5',
			'takes the rook that attacks your knight'
		],
		[
			'keeps a guard',
			'3rk3/8/8/3B4/8/2N5/P7/4K3',
			'Na4',
			'a2a3',
			'd8d5',
			'keeps your knight guarding d5'
		],
		['keeps a piece in the way', blocked, 'Nb4', 'a1b2', 'd8d1', 'keeps your knight in the way'],
		[
			'attacks something',
			'4k3/5p2/8/n7/4N3/8/PP6/4K3',
			'a3',
			'b2b4 a5c6',
			'f7f5 e4c3',
			'attacks the knight on a5'
		]
	])('%s', (_, fen, move, best, reply, text) => {
		const verdict = judgeMove(fen, move, [[300, best]], [300, reply]);
		expect(verdict && describeBest(verdict, 'white', { user: 'white' })).toBe(text);
	});

	it("doesn't keep a guard on something that it moves", () => {
		const fen = '3rk3/8/8/3B4/8/2N5/P7/4K3';
		const verdict = judgeMove(fen, 'Na4', [[300, 'd5f3']], [300, 'd8d5']);
		expect(verdict && describeBest(verdict, 'white')).toBeUndefined();
	});

	it('trades pieces', () => {
		const verdict = judgeMove('3rk3/8/8/8/8/8/P7/3RK3', 'a3', [[0, 'd1d8 e8d8']], [300, 'e8e7']);
		expect(verdict && describeBest(verdict, 'white')).toBe('trades rooks');
	});

	it('is explained after a missed win too', () => {
		const verdict = judgeMove('4k3/8/8/3n4/8/8/P7/3RK3', 'a3', [[500, 'd1d5']], [0, 'd5f6']);
		expect(verdict && describeBest(verdict, 'white', { user: 'white' })).toBe(
			'takes the undefended knight on d5'
		);
	});
});
