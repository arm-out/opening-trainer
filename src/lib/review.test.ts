import { describe, expect, it } from 'vitest';
import type { Evaluation, Score } from '#lib/engine.ts';
import { parseOpening } from '#lib/opening.ts';
import {
	accuracyOf,
	finalEvaluation,
	judge,
	keyMoments,
	toUci,
	whiteChances,
	winningChances
} from '#lib/review.ts';

/** One score per move that's best, next best and so on, for the side to move. */
const evaluation = (...lines: [number | Score, ...string[]][]): Evaluation => ({
	depth: 10,
	lines: lines.map(([score, ...moves]) => ({
		score: typeof score === 'number' ? { cp: score } : score,
		moves
	}))
});

/** Judges the last move of a game from the evaluations before and after it. */
function judgeLast(
	pgn: string,
	before: Evaluation,
	after: Evaluation,
	{ earlier, prepLength = 0 }: { earlier?: Evaluation; prepLength?: number } = {}
) {
	const opening = parseOpening(`[Event "x"]\n${pgn}`);
	if (!opening) throw new Error('No game');
	const [moves] = opening.lines;
	const ply = moves.length - 1;
	const evaluations: (Evaluation | undefined)[] = [];
	evaluations[ply - 1] = earlier;
	evaluations[ply] = before;
	evaluations[ply + 1] = after;
	return judge({ start: opening.start, moves, evaluations, prepLength }, ply);
}

const fen = (fen: string, moves: string) => `[SetUp "1"]\n[FEN "${fen}"]\n\n${moves} *`;

describe('winningChances', () => {
	it('flattens out as a position is won', () => {
		expect(winningChances({ cp: 0 })).toBe(50);
		expect(winningChances({ cp: 100 })).toBeCloseTo(59.1, 1);
		expect(winningChances({ cp: 900 }) - winningChances({ cp: 600 })).toBeLessThan(10);
		expect([{ mate: 3 }, { mate: -3 }, { mate: 0 }].map(winningChances)).toEqual([100, 0, 0]);
	});
});

describe('whiteChances', () => {
	it('turns the score around when Black is to move', () => {
		expect(whiteChances({ cp: 200 }, 'white')).toBeGreaterThan(60);
		expect(whiteChances({ cp: 200 }, 'black')).toBeLessThan(40);
		expect(whiteChances({ mate: 0 }, 'black')).toBe(100);
	});
});

describe('judge', () => {
	const game = '\n1. e4 e5 2. Nf3 *';

	it('labels a move by the winning chances it gives away', () => {
		const labels = [30, 20, -5, -60, -130, -300].map(
			(cp) =>
				judgeLast(game, evaluation([30, 'f1c4'], [25, 'g1f3']), evaluation([-cp, 'b8c6']))?.label
		);
		expect(labels).toEqual(['excellent', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder']);
	});

	it("doesn't blame the engine's own move for a change of mind", () => {
		const verdict = judgeLast(
			game,
			evaluation([30, 'g1f3'], [25, 'f1c4']),
			evaluation([200, 'b8c6'])
		);
		expect(verdict).toEqual({ label: 'best', loss: 0 });
	});

	it('waits until both positions are evaluated', () => {
		const opening = parseOpening('1. e4 *');
		const context = { start: opening!.start, moves: opening!.lines[0], prepLength: 0 };
		expect(judge({ ...context, evaluations: [evaluation([30, 'e2e4'])] }, 0)).toBeUndefined();
	});

	it('leaves prep alone', () => {
		const verdict = judgeLast(game, evaluation([30, 'f1c4']), evaluation([300, 'b8c6']), {
			prepLength: 3
		});
		expect(verdict?.label).toBe('prep');
	});

	it('knows when there was no choice', () => {
		const pgn = fen('7k/8/8/8/8/8/5q2/7K b - - 0 1', '1... Qf1+ 2. Kh2');
		expect(judgeLast(pgn, evaluation([-900, 'h1h2']), evaluation([900]))?.label).toBe('forced');
	});

	it('calls the only good move great, unless it just takes something or takes back', () => {
		const only = (move: string) => evaluation([30, move], [-150, 'a2a3']);
		expect(judgeLast(game, only('g1f3'), evaluation([-30]))?.label).toBe('great');
		const trades = '\n1. e4 d5 2. exd5 *';
		expect(judgeLast(trades, only('e4d5'), evaluation([-30]))?.label).toBe('great');
		const takes = '\n1. e4 d5 2. a3 dxe4 *';
		expect(judgeLast(takes, only('d5e4'), evaluation([-30]))?.label).toBe('best');
		const takesBack = '\n1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 Nxd4 5. Qxd4 *';
		expect(judgeLast(takesBack, only('d1d4'), evaluation([-30]))?.label).toBe('best');
	});

	it('calls a sound sacrifice brilliant', () => {
		// Legal's mate: the queen is left hanging.
		const pgn = '\n1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 *';
		const before = evaluation([250, 'f3e5'], [60, 'h2h3']);
		expect(judgeLast(pgn, before, evaluation([-250, 'd6e5']))?.label).toBe('brilliant');
		// It isn't if it loses, or if there was an easy win anyway.
		expect(judgeLast(pgn, before, evaluation([200, 'g4d1']))?.label).not.toBe('brilliant');
		const other = evaluation([260, 'h2h3'], [250, 'f3e5']);
		expect(judgeLast(pgn, other, evaluation([-250, 'd6e5']))?.label).toBe('excellent');
		const won = evaluation([900, 'f3e5'], [850, 'h2h3']);
		expect(judgeLast(pgn, won, evaluation([-900]))?.label).toBe('best');
	});

	it("doesn't call leaving something hanging a sacrifice", () => {
		const pgn = '\n1. e4 e5 2. Nf3 a6 3. Nxe5 a5 4. Nc3 d6 5. a3 *';
		const before = evaluation([30, 'a2a3'], [25, 'e5f3']);
		expect(judgeLast(pgn, before, evaluation([-30, 'd6e5']))?.label).toBe('best');
	});

	it("doesn't call a trade a sacrifice", () => {
		const pgn = '\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 *';
		const before = evaluation([30, 'b5c6'], [25, 'b5a4']);
		expect(judgeLast(pgn, before, evaluation([-30, 'd7c6']))?.label).toBe('best');
	});

	it("calls it a miss when the opponent's mistake goes unpunished", () => {
		const verdict = judgeLast(game, evaluation([300, 'd1h5']), evaluation([-20, 'b8c6']), {
			earlier: evaluation([-20, 'c7c5'])
		});
		expect(verdict?.label).toBe('miss');
		// Ending up worse than before the opponent's mistake is the player's own.
		const worse = judgeLast(game, evaluation([300, 'd1h5']), evaluation([300, 'b8c6']), {
			earlier: evaluation([-20, 'c7c5'])
		});
		expect(worse?.label).toBe('blunder');
	});

	it('says why a move was bad if it can tell', () => {
		const hangs = judgeLast(
			'\n1. e4 e5 2. Nf3 Nc6 3. Nxe5 *',
			evaluation([30, 'f1b5']),
			evaluation([250, 'c6e5'])
		);
		expect(hangs?.reason).toMatchObject({
			type: 'loses',
			line: ['3... Nxe5'],
			win: { won: ['knight'], lost: ['pawn'], tactic: { type: 'takes-undefended' } }
		});
		const mate = judgeLast('\n1. f3 e5 2. g4 *', evaluation([-80]), evaluation([{ mate: 1 }]));
		expect(mate?.reason).toMatchObject({ type: 'allows-mate', moves: 1 });
		const missed = judgeLast(game, evaluation([{ mate: 2 }]), evaluation([0]));
		expect(missed?.reason).toMatchObject({ type: 'misses-mate', moves: 2 });
		const free = judgeLast(
			'\n1. e4 e5 2. Nf3 Qg5 3. a3 *',
			evaluation([800, 'f3g5']),
			evaluation([0, 'g5g6'])
		);
		expect(free?.reason).toMatchObject({ type: 'misses', line: ['3. Nxg5'], win: { gain: 9 } });
		const pawn = judgeLast(
			'\n1. e4 e5 2. Nf3 Nf6 3. Bc4 *',
			evaluation([20, 'b1c3']),
			evaluation([90, 'f6e4', 'd2d4', 'g7g6'])
		);
		expect(pawn?.reason).toMatchObject({ type: 'loses', line: ['3... Nxe4'] });
		// It wins the pawn back.
		const gambit = judgeLast(
			'\n1. e4 e5 2. Nf3 Nf6 3. Bc4 *',
			evaluation([20, 'b1c3']),
			evaluation([90, 'f6e4', 'f3e5', 'd7d5'])
		);
		expect(gambit?.reason).toBeUndefined();
		// The queen was lost whatever White played.
		const lostAnyway = judgeLast(
			'\n1. e4 e5 2. Qg4 d5 3. Qg5 a6 4. a3 *',
			evaluation([-800, 'h2h3', 'd8g5']),
			evaluation([1000, 'd8g5'])
		);
		expect(lostAnyway?.reason).toBeUndefined();
		// The knights are traded evenly, and then the rook falls.
		const takesBack = judgeLast(
			fen('6k1/8/2n3r1/3b4/3N4/8/8/3RK2R b - - 0 1', '1... Nxd4 2. Rxd4'),
			evaluation([0, 'e1f2']),
			evaluation([400, 'd5h1'])
		);
		expect(takesBack?.reason).toMatchObject({ type: 'loses', win: { won: ['rook'], lost: [] } });
		// The engine doesn't think that much was lost, so there has to be more to it.
		const disagrees = judgeLast(
			'\n1. e4 e5 2. Qg4 d5 3. Qg5 *',
			evaluation([60, 'g4d1']),
			evaluation([80, 'd8g5'])
		);
		expect(disagrees).toMatchObject({ label: 'mistake', reason: undefined });
		const unclear = judgeLast(game, evaluation([100, 'd2d4']), evaluation([100, 'g8f6']));
		expect(unclear).toMatchObject({ label: 'mistake', reason: undefined });
	});
});

describe('keyMoments', () => {
	/** Finds them from White's scores, in centipawns, before the game and after each move. */
	function find(pgn: string, scores: number[]) {
		const opening = parseOpening(`[Event "x"]\n\n${pgn}`);
		if (!opening) throw new Error('No game');
		const { start } = opening;
		const [moves] = opening.lines;
		const evaluations = scores.map((score, ply) => evaluation([ply % 2 === 0 ? score : -score]));
		const context = { start, moves, evaluations, prepLength: 0 };
		const verdicts = moves.map((_, ply) => judge(context, ply));
		return keyMoments(moves, evaluations, verdicts).map((index) => moves[index].label);
	}

	it("finds both sides' mistakes that changed who was winning", () => {
		const game = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 *';
		expect(find(game, [0, 0, 300, 20, 30, -300, -310])).toEqual(['1... e5', '2. Nf3', '3. Bc4']);
	});

	it('leaves out mistakes that changed nothing', () => {
		expect(find('1. e4 e5 2. Nf3 *', [0, 0, 500, 260])).toEqual(['1... e5']);
		expect(find('1. e4 e5 *', [0, 10, 20])).toEqual([]);
	});

	it('keeps the biggest ones, in the order of the game', () => {
		const game = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 d6 *';
		const found = find(game, [0, -200, 300, -300, 400, -400, 500, -500, 600]);
		expect(found).toEqual(['2... Nc6', '3. Bc4', '3... Nf6', '4. d3', '4... d6']);
	});
});

describe('the end of a game', () => {
	it('is decided by the rules', () => {
		const final = (pgn: string) => finalEvaluation(parseOpening(pgn)!.lines[0].at(-1)!.after);
		expect(final('1. f3 e5 2. g4 Qh4# *')?.lines[0].score).toEqual({ mate: 0 });
		expect(final('1. e4 *')).toBeUndefined();
	});
});

describe('toUci', () => {
	it('writes castling and promotion like an engine', () => {
		const last = (pgn: string) => toUci(parseOpening(pgn)!.lines[0].at(-1)!);
		expect(last('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *')).toBe('e1g1');
		expect(last(fen('8/P6k/8/8/8/8/8/K7 w - - 0 1', '1. a8=N'))).toBe('a7a8n');
	});
});

describe('accuracyOf', () => {
	it('counts only the moves of one side', () => {
		const [moves] = parseOpening('1. e4 e5 2. Nf3 Nc6 *')!.lines;
		const verdicts = [0, 30, 0, 30].map((loss) => ({ label: 'good' as const, loss }));
		expect(accuracyOf('white', moves, verdicts)).toBeCloseTo(100, 0);
		expect(accuracyOf('black', moves, verdicts)).toBeLessThan(30);
		expect(accuracyOf('white', moves, [])).toBeUndefined();
	});
});
