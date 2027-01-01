import { describe, expect, it } from 'vitest';
import { parseInfo } from '#lib/engine.ts';

describe('parseInfo', () => {
	it('reads scores, mates and the line', () => {
		expect(
			parseInfo(
				'info depth 12 seldepth 18 multipv 2 score cp -31 nodes 5021 nps 99 time 7 pv e7e5 g1f3'
			)
		).toEqual({ depth: 12, rank: 2, line: { score: { cp: -31 }, moves: ['e7e5', 'g1f3'] } });
		expect(parseInfo('info depth 3 multipv 1 score mate -2 nodes 9 pv a1a2')?.line.score).toEqual({
			mate: -2
		});
	});

	it('skips everything else', () => {
		for (const message of [
			'readyok',
			'info string NNUE evaluation',
			'info depth 0 score mate 0',
			'info depth 9 multipv 1 score cp 20 lowerbound nodes 5 pv e2e4',
			'info depth 9 currmove e2e4 currmovenumber 1'
		]) {
			expect(parseInfo(message)).toBeUndefined();
		}
	});
});
