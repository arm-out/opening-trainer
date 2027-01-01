import { describe, expect, it } from 'vitest';
import { comparePaces, describeTime, parseClocks, timeOf } from '#lib/pace.ts';

const clocks = (timeControl: string, ...left: string[]) =>
	parseClocks(left.map((time) => `e4 {[%clk ${time}]}`).join(' '), timeControl, left.length);

describe('parseClocks', () => {
	it('only reads live games that have a clock for every move', () => {
		expect(clocks('180+2', '0:03:02', '0:02:58.5')).toEqual({
			base: 180,
			increment: 2,
			left: [182, 178.5]
		});
		expect(clocks('1/86400', '1:53:00.3')).toBeUndefined();
		expect(parseClocks('1. e4 e5', '180', 2)).toBeUndefined();
	});
});

describe('timeOf', () => {
	it("takes the time from the player's own clock", () => {
		const game = clocks('600+5', '0:10:00', '0:09:55', '0:08:05', '0:09:56');
		expect(timeOf(game, 0)).toMatchObject({ spent: 5, left: 600 });
		expect(timeOf(game, 2)).toMatchObject({ spent: 120, left: 600, pace: 'long' });
		expect(timeOf(game, 3)).toMatchObject({ spent: 4, left: 595, pace: 'quick' });
		expect(timeOf(game, 4)).toBeUndefined();
	});

	it('puts being short of time first', () => {
		const game = clocks('600', '0:00:59', '0:10:00', '0:00:58');
		expect(timeOf(game, 2)).toMatchObject({ spent: 1, pace: 'low' });
	});
});

describe('describeTime', () => {
	it('writes short and long times', () => {
		expect(describeTime({ spent: 2.44, left: 7.9, pace: 'low' })).toBe('2.4 s, with 0:07 left');
		expect(describeTime({ spent: 65, left: 3725, pace: 'long' })).toBe(
			'1 min 5 s, with 1:02:05 left'
		);
	});
});

describe('comparePaces', () => {
	it('adds up games and leaves out what there is too little of', () => {
		const quick = { moves: 20, mistakes: 2 };
		const steady = { moves: 40, mistakes: 1 };
		const long = { moves: 5, mistakes: 5 };
		const rows = comparePaces([{ quick, steady, long }, undefined, { quick }]);
		expect(rows.map(({ pace, rate }) => [pace, rate])).toEqual([
			['quick', 4],
			['steady', 1]
		]);
		expect(comparePaces([{ steady }])).toEqual([]);
	});
});
