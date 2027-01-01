import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { opposite } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import { explain } from '#lib/explain.ts';
import { toMoves } from '#lib/moves.ts';
import { isBackRankMate, winIn } from '#lib/tactics.ts';

function read(fen: string, line: string) {
	const start = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
	return { start, moves: toMoves(start, line.split(' ')) };
}

/** Explains a mistake that let the opponent play a line, to the one who made it. */
function explainLine(fen: string, line: string) {
	const { start, moves } = read(fen, line);
	const win = winIn(start, moves);
	const labels = moves.slice(0, win.length).map(({ label }) => label);
	const user = opposite(start.turn);
	return explain({ type: 'loses', win, line: labels }, user, { user });
}

describe('winIn', () => {
	// Puzzles from Lichess, by their ID.
	it.each([
		[
			'nPVF2',
			'3r3r/p4k1p/1pQ1p1p1/5p2/8/5K1N/Pq3PPP/R3R3 b - - 3 24',
			'd8d3 e1e3 d3e3 f2e3 b2a1',
			'It loses a rook after 26... Qxa1.'
		],
		[
			'1CSOZ',
			'2r4r/1k3ppp/p2p1b2/3P1P2/2q3R1/Q7/PP5P/1K6 w - - 0 26',
			'g4c4 c8c4 a3b3 b7a7 b3c4',
			'26. Rxc4 takes your queen on c4.'
		],
		[
			'8YSJ4',
			'r1bqkbnr/1p1p1Bp1/p1n4p/4p3/3NP3/2N5/PPP2PPP/R1BQK2R b KQkq - 0 7',
			'e8f7 d4c6 b7c6',
			'7... Kxf7 takes your undefended bishop on f7.'
		],
		[
			'xg47E',
			'4r1k1/5p2/p7/1p2P3/4BnpR/8/PP6/1K6 w - - 3 37',
			'h4g4 g8f8 g4f4',
			'37. Rxg4+ forks your king and knight and wins a knight and a pawn.'
		],
		[
			'aEXVE',
			'1k1r4/2p3p1/1pQp1p1n/pR6/q2P1P2/2PKP3/3B4/8 w - - 2 34',
			'b5b6 c7b6 c6a4',
			'34. Rxb6+ uncovers an attack on your queen and wins the queen and a pawn for a rook.'
		],
		[
			'FF8Kf',
			'r2k2br/pp6/6B1/6N1/2PP2n1/1P6/P5P1/4R1K1 w - - 2 26',
			'e1e8 d8d7 e8a8',
			'26. Re8+ skewers your king and rook and wins a rook.'
		],
		[
			'fOZW4',
			'4br2/pp2r1pk/4Pq1p/1PPp1p2/P2N1P1n/3Q2PN/4R2P/4R1K1 b - - 0 35',
			'f6d4 d3d4 h4f3 g1f2 f3d4',
			'After 35... Qxd4+, 36... Nf3+ forks your king, queen and rook and wins a knight.'
		],
		[
			'NO2pT',
			'8/pk4Q1/1b6/8/1P6/P6P/5rP1/6K1 b - - 0 42',
			'f2f7 g1h1 f7g7',
			'42... Rf7+ gives a discovered check and wins the queen.'
		],
		[
			'YK4J6',
			'8/8/4p1k1/R7/p2PKP2/P3P2p/8/8 b - - 0 43',
			'h3h2 a5g5 g6h6 e4e5 h2h1q',
			'It lets Black promote a pawn.'
		],
		[
			'jaEck',
			'r5k1/3n1pp1/4pn1p/pp6/3P4/B1RbPNP1/P3rPBP/R4K2 b - - 5 21',
			'e2a2 c3d3 a2a1',
			'21... Rxa2+ gives a discovered check and wins the exchange and a pawn.'
		],
		[
			'FSlTx',
			'1bb1k2r/5npp/2pP1p2/1pQ5/4P3/5P2/1P2N1PP/r1B2RK1 b k - 0 19',
			'b8a7 c5a7 a1a7',
			'19... Ba7 pins your queen to the king and wins the queen for a bishop.'
		],
		[
			'Shghb',
			'rn2N2k/p2b1p1q/2p5/3p4/3P4/4P2P/PpQ2P2/1K1R3R b - - 0 21',
			'd7f5 b1b2 f5c2',
			'21... Bf5 attacks your pinned queen on c2 and wins the queen for a pawn.'
		],
		[
			'11xhg',
			'4Rr1k/6bp/6p1/5q2/4Q3/1B3P2/PP6/1K2R3 b - - 2 35',
			'f8e8 e4f5 e8e1 b1c2 g6f5',
			'35... Rxe8 wins two rooks, because your queen on e4 is pinned.'
		],
		[
			'3LgW0',
			'rnb1nrk1/pp4bp/2pp1pp1/3Pp3/2P1P2B/P1N2N1P/1q2BPP1/R2QK2R w KQ - 0 12',
			'c3a4 b2a1 d1a1',
			'12. Na4 traps your queen on b2 and wins the queen for a rook.'
		]
	])('explains puzzle %s', (_, fen, line, text) => {
		expect(explainLine(fen, line)).toBe(text);
	});

	it('leaves out even trades', () => {
		// The queens are traded before the knight falls.
		const { start, moves } = read('3qk3/8/8/3n4/8/8/3Q4/3RK3 w - - 0 1', 'd2d5 d8d5 d1d5');
		expect(winIn(start, moves)).toMatchObject({ gain: 3, won: ['knight'], lost: [] });
	});

	it("doesn't count a capture that's about to be taken back", () => {
		const { start, moves } = read('3rk3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd1d5');
		expect(winIn(start, moves).gain).toBe(0);
	});

	it('takes off what was paid for it', () => {
		const { start, moves } = read('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd1d5');
		expect(winIn(start, moves, { paid: ['bishop'] }).gain).toBe(0);
	});
});

describe('isBackRankMate', () => {
	it('needs the king to be stuck behind its own pieces', () => {
		const mates = (fen: string, line: string) => isBackRankMate(read(fen, line).moves);
		expect(mates('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8')).toBe(true);
		expect(mates('6k1/8/6K1/8/8/8/8/R7 w - - 0 1', 'a1a8')).toBe(false);
		expect(mates('6k1/5pp1/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8')).toBe(false);
	});
});
