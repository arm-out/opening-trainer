import { describe, expect, it } from 'vitest';
import type { Digest, Moment } from '#lib/patterns.ts';
import {
	addAttempt,
	addPuzzles,
	archive,
	type Attempt,
	daysToWait,
	draw,
	findCarryover,
	findWeakSpots,
	mergePuzzles,
	needsMore,
	nameThemes,
	nextLevel,
	nextShares,
	type Puzzle,
	type PuzzleSet,
	puzzlesLeft,
	resultOf,
	roundOf,
	ROUNDS,
	SET_SIZE,
	type Source,
	split,
	startSet,
	targetFor
} from '#lib/puzzle-set.ts';
import { isSame } from '#lib/sync-data.ts';

let count = 0;
const puzzle = (source: Source = 'mixed', attempts: Attempt[] = []): Puzzle => ({
	id: `p${(count += 1)}`,
	rating: 1500,
	fen: '',
	moves: [],
	themes: [],
	source,
	angle: 'mix',
	attempts
});

const many = (length: number, source?: Source, attempts?: Attempt[]) =>
	Array.from({ length }, () => puzzle(source, attempts));

const setOf = (...puzzles: Puzzle[]): PuzzleSet => addPuzzles(startSet(1), puzzles);

/** Solves everything that's left in the round. */
const solveAll = (set: PuzzleSet, attempt: Attempt) =>
	puzzlesLeft(set).reduce((current, { id }) => addAttempt(current, id, attempt), set);

const game = (moments: Moment[], endedAt = 0) => ({ moments, endedAt }) as Digest;
const fork = (outcome: 'found' | 'missed' | 'allowed'): Moment => ({
	ply: 0,
	tactic: 'fork',
	outcome
});

describe('a set', () => {
	it('fills up in batches, half of them about weak spots', () => {
		let set = startSet(1);
		const total = { weak: 0, opening: 0, mixed: 0 };
		for (let batch = 0; batch < 5; batch += 1) {
			expect(needsMore(set)).toBe(true);
			const shares = nextShares(set);
			for (const source of ['weak', 'opening', 'mixed'] as const) {
				total[source] += shares[source];
				set = addPuzzles(set, many(shares[source], source));
			}
			expect(needsMore(set)).toBe(false);
			expect(roundOf(set)).toBe(0);
			set = solveAll(set, [1, 10, 1]);
		}
		expect(total).toEqual({ weak: 50, opening: 15, mixed: 35 });
		expect(needsMore(set)).toBe(false);
		expect(roundOf(set)).toBe(1);
	});

	it('repeats the same puzzles in another order, and then it is done', () => {
		let set = solveAll(setOf(...many(SET_SIZE)), [1, 10, 1]);
		const order = puzzlesLeft(set).map(({ id }) => id);
		expect(order).toHaveLength(SET_SIZE);
		set = solveAll(set, [1, 8, 2]);
		expect(roundOf(set)).toBe(2);
		expect(puzzlesLeft(set).map(({ id }) => id)).not.toEqual(order);
		set = solveAll(solveAll(set, [1, 6, 5]), [1, 5, 12]);
		expect(roundOf(set)).toBe(ROUNDS);
		expect(puzzlesLeft(set)).toEqual([]);
	});

	it('only counts the first go at a puzzle', () => {
		const set = setOf(puzzle());
		const [{ id }] = puzzlesLeft(set);
		const once = addAttempt(set, id, [0, 9, 1]);
		expect(addAttempt(once, id, [1, 3, 1])).toBe(once);
		expect(resultOf(once, 0)).toEqual([0, 1, 9]);
	});

	it('waits longer before every round', () => {
		let set = setOf(...many(SET_SIZE));
		expect(daysToWait(set, 10)).toBe(0);
		set = solveAll(set, [1, 10, 10]);
		expect(daysToWait(set, 10)).toBe(1);
		expect(daysToWait(set, 11)).toBe(0);
		set = solveAll(set, [1, 10, 11]);
		expect(daysToWait(set, 11)).toBe(3);
		const [{ id }] = puzzlesLeft(set);
		// Once it has started there's no reason to wait.
		expect(daysToWait(addAttempt(set, id, [1, 1, 11]), 11)).toBe(0);
	});

	it('asks for more speed, going by the time before', () => {
		const puzzles = [
			puzzle('mixed', [[1, 20, 1]]),
			puzzle('mixed', [[0, 99, 1]]),
			puzzle('mixed', [[1, 2, 1]])
		];
		const set = setOf(...puzzles);
		expect(targetFor(set, puzzles[0], 0)).toBeUndefined();
		// A missed one goes by the typical time.
		expect(puzzles.map((puzzle) => targetFor(set, puzzle, 1))).toEqual([14, 14, 4]);
	});

	it('starts with what was missed or slow in the last one', () => {
		const missed = puzzle('weak', [
			[1, 10, 1],
			[0, 3, 2]
		]);
		const slow = puzzle('mixed', [
			[1, 10, 1],
			[1, 8, 2]
		]);
		const fast = puzzle('mixed', [
			[1, 10, 1],
			[1, 7, 2]
		]);
		const next = startSet(2, setOf(missed, slow, fast));
		expect(Object.keys(next.puzzles)).toEqual([missed.id, slow.id]);
		expect(next.puzzles[slow.id]).toMatchObject({ source: 'again', attempts: [] });
		// They're mixed with new ones.
		expect(needsMore(next)).toBe(true);
	});

	it('gets harder or easier', () => {
		const after = (right: number) =>
			nextLevel(
				setOf(...many(right, 'mixed', [[1, 5, 1]]), ...many(20 - right, 'mixed', [[0, 5, 1]]))
			);
		expect([after(20), after(16), after(8)]).toEqual([2, 1, 0]);
		expect(nextLevel(setOf(...many(3, 'mixed', [[0, 5, 1]])))).toBe(1);
	});
});

describe('weak spots', () => {
	it('puts what is missed most first and ignores rare ones', () => {
		const pin: Moment = { ply: 0, tactic: 'pin', outcome: 'missed' };
		const mate = (outcome: 'found' | 'missed'): Moment => ({ ply: 0, tactic: 'mate', outcome });
		const spots = findWeakSpots([
			game([fork('missed'), fork('missed'), fork('allowed'), pin]),
			game([mate('found'), mate('found'), mate('missed')])
		]);
		expect(spots.map(({ kind }) => kind)).toEqual(['fork', 'mate']);
	});

	it('draws without repeating', () => {
		const from = [{ weight: 1 }, { weight: 5 }, { weight: 2 }];
		expect(draw(from, 5)).toHaveLength(3);
		expect(new Set(draw(from, 3)).size).toBe(3);
		expect(draw(from, 1, () => 0.5)).toEqual([from[1]]);
		expect(split(10, 3)).toEqual([4, 3, 3]);
	});
});

describe('carryover', () => {
	const games = (found: number, missed: number, endedAt: number) => [
		...Array.from({ length: found }, () => game([fork('found')], endedAt)),
		...Array.from({ length: missed }, () => game([fork('missed')], endedAt))
	];

	it('only calls it a change when chance is unlikely', () => {
		const before = games(20, 20, 1);
		expect(findCarryover([...before, ...games(18, 2, 9)], 5)).toMatchObject({
			before: 0.5,
			since: 0.9,
			change: 'better'
		});
		expect(findCarryover([...before, ...games(12, 8, 9)], 5).change).toBe('unclear');
		const early = findCarryover([...before, ...games(3, 0, 9)], 5);
		expect(early.missing).toBe(17);
		expect(early.change).toBeUndefined();
	});
});

describe('merging', () => {
	it('keeps the attempts of both devices, and the worse one of the same round', () => {
		const [a, b, c] = many(3);
		const set = setOf(a, b, c);
		const first = {
			current: addAttempt(addAttempt(set, a.id, [1, 5, 1]), b.id, [1, 5, 1]),
			past: {}
		};
		const second = {
			current: addAttempt(addAttempt(set, c.id, [1, 7, 1]), b.id, [0, 3, 1]),
			past: {}
		};
		const merged = mergePuzzles(first, second);
		expect([a, b, c].map(({ id }) => merged.current?.puzzles[id].attempts)).toEqual([
			[[1, 5, 1]],
			[[0, 3, 1]],
			[[1, 7, 1]]
		]);
		for (const other of [first, second]) {
			expect(isSame(mergePuzzles(merged, other), merged)).toBe(true);
		}
		expect(isSame(mergePuzzles(second, first), merged)).toBe(true);
	});

	it('goes on with the latest set and keeps the results of the one before', () => {
		const old = solveAll(setOf(...many(2)), [1, 5, 1]);
		const next = archive({ current: old, past: {} });
		const started = { ...next, current: startSet(2) };
		for (const merged of [
			mergePuzzles({ current: old, past: {} }, started),
			mergePuzzles(started, { current: old, past: {} }),
			mergePuzzles({ current: old, past: {} }, { current: startSet(2), past: {} })
		]) {
			expect(merged.current?.startedAt).toBe(2);
			expect(merged.past).toEqual({ 1: [[2, 2, 5]] });
		}
	});
});

describe('nameThemes', () => {
	it('reads well and leaves out what is clear anyway', () => {
		expect(nameThemes(['endgame', 'short', 'mate', 'mateIn2', 'hangingPiece'])).toEqual([
			'Endgame',
			'Mate in 2',
			'Hanging piece'
		]);
	});
});
