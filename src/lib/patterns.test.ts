import { describe, expect, it } from 'vitest';
import type { Evaluation } from '#lib/engine.ts';
import { parseOpening } from '#lib/opening.ts';
import { countPatterns, type Digest, findMoments } from '#lib/patterns.ts';
import { judge } from '#lib/review.ts';

/** A score for the side to move, and the moves that the engine would play. */
type Line = [cp: number, moves?: string];

const evaluation = (...lines: Line[]): Evaluation => ({
	depth: 10,
	lines: lines.map(([cp, moves]) => ({ score: { cp }, moves: moves?.split(' ') ?? [] }))
});

/** Takes the lines for the start and after each move. */
function momentsIn(fen: string, moves: string, evaluations: Line[][], prepLength = 0) {
	const opening = parseOpening(`[SetUp "1"]\n[FEN "${fen} w - - 0 1"]\n\n1. ${moves} *`);
	if (!opening) throw new Error('No game');
	const context = {
		start: opening.start,
		moves: opening.lines[0],
		evaluations: evaluations.map((lines) => evaluation(...lines)),
		prepLength
	};
	const verdicts = context.moves.map((_, ply) => judge(context, ply));
	return findMoments(context, verdicts, 'white');
}

describe('findMoments', () => {
	const freeKnight = '4k3/8/8/3n4/8/8/P7/3RK3';
	const chance: Line[] = [
		[500, 'd1d5'],
		[0, 'a2a3']
	];

	it('tells tactics that were found from missed ones', () => {
		const found = momentsIn(freeKnight, 'Rxd5', [chance, [[-500, 'e8e7']]]);
		expect(found.moments).toEqual([{ ply: 0, tactic: 'free', outcome: 'found' }]);
		const missed = momentsIn(freeKnight, 'a3', [chance, [[0, 'd5f6']]]);
		expect(missed).toMatchObject({
			moveCount: 1,
			mistakeCount: 1,
			unexplained: 0,
			moments: [{ ply: 0, tactic: 'free', outcome: 'missed' }]
		});
	});

	it("doesn't count a tactic that another move makes up for", () => {
		const both: Line[] = [
			[500, 'd1d5'],
			[480, 'a2a3']
		];
		expect(momentsIn(freeKnight, 'Rxd5', [both, [[-500, 'e8e7']]]).moments).toEqual([]);
	});

	it('counts what stays there only once', () => {
		const { moments, mistakeCount } = momentsIn(freeKnight, 'a3 Ke7 2. a4', [
			chance,
			[[0, 'd5f6']],
			[
				[500, 'd1d5'],
				[0, 'a3a4']
			],
			[[0, 'd5f6']]
		]);
		expect(mistakeCount).toBe(2);
		expect(moments).toHaveLength(1);
	});

	it('knows what was overlooked', () => {
		const { moments } = momentsIn('3rk3/8/8/3B4/8/2N5/8/4K3', 'Na4', [
			[[300, 'd5f3']],
			[[300, 'd8d5']]
		]);
		expect(moments).toEqual([
			{ ply: 0, tactic: 'free', outcome: 'allowed' },
			{ ply: 0, mistake: 'guard' }
		]);
	});

	it('counts mistakes without a reason, and leaves out moves from the repertoire', () => {
		const quiet = '4k3/p7/8/8/8/8/P7/4K3';
		const lines: Line[][] = [[[300, 'a2a4']], [[300, 'a7a5']]];
		expect(momentsIn(quiet, 'a3', lines)).toMatchObject({ mistakeCount: 1, unexplained: 1 });
		expect(momentsIn(quiet, 'a3', lines, 1)).toMatchObject({ moveCount: 0, mistakeCount: 0 });
	});
});

describe('countPatterns', () => {
	const digest = (...moments: Digest['moments']): Digest => ({
		player: 'me',
		speed: 'blitz',
		endedAt: 0,
		accuracy: 80,
		moveCount: 30,
		mistakeCount: 2,
		unexplained: 1,
		moments
	});

	it('leaves out what happened only once or twice', () => {
		const games = [1, 2, 3].map((number): [string, Digest] => [
			`game ${number}`,
			digest(
				{ ply: 3, mistake: 'threat' },
				{ ply: 9, tactic: 'fork', outcome: number === 1 ? 'found' : 'missed' },
				...(number === 1 ? [{ ply: 5, mistake: 'guard' as const }] : [])
			)
		]);
		const { mistakes, tactics, mistakeCount, unexplained } = countPatterns(games);
		expect(mistakes.map(({ id, moments }) => [id, moments.length])).toEqual([['threat', 3]]);
		expect(tactics).toMatchObject([{ id: 'fork', found: 1, missed: 2, allowed: 0 }]);
		expect(tactics[0].moments.map(({ url }) => url)).toEqual(['game 2', 'game 3']);
		expect({ mistakeCount, unexplained }).toEqual({ mistakeCount: 6, unexplained: 3 });
	});

	it('puts rare tactics together', () => {
		const { tactics } = countPatterns([
			[
				'game',
				digest(
					...[1, 3, 5].map((ply) => ({ ply, tactic: 'free', outcome: 'found' }) as const),
					{ ply: 7, tactic: 'pin', outcome: 'missed' },
					{ ply: 9, tactic: 'fork', outcome: 'found' },
					{ ply: 11, tactic: 'mate', outcome: 'allowed' }
				)
			]
		]);
		expect(tactics).toMatchObject([
			{ id: 'free', found: 3 },
			{ id: 'other', found: 1, missed: 1, allowed: 1 }
		]);
	});
});
