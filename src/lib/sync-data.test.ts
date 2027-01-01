import { describe, expect, it } from 'vitest';
import type { GameMistakes, MistakeCard } from '#lib/mistakes.ts';
import type { Digest } from '#lib/patterns.ts';
import type { Study } from '#lib/repertoire.ts';
import { isSame, mergeSnapshots, type Snapshot } from '#lib/sync-data.ts';

const snapshot = (changes: Partial<Snapshot> = {}): Snapshot => ({
	version: 1,
	studies: [],
	deletedStudies: {},
	history: {},
	forgotten: {},
	mistakes: {},
	digests: {},
	puzzles: { past: {} },
	player: '',
	playerChangedAt: 0,
	...changes
});

const study = (id: string, chapters: string[], changes: Partial<Study> = {}): Study => ({
	id,
	name: id,
	chapters: chapters.map((id) => ({ id, name: id, pgn: '' })),
	...changes
});

const card = (ply: number, changes: Partial<MistakeCard> = {}): MistakeCard => ({
	ply,
	position: '',
	start: '',
	moves: [],
	evaluations: [],
	reviews: [],
	...changes
});

const game = (cards: MistakeCard[], changes: Partial<GameMistakes> = {}): GameMistakes => ({
	player: 'me',
	speed: 'blitz',
	side: 'white',
	opponent: 'Rival',
	result: 'lost',
	endedAt: 1,
	cards,
	...changes
});

const digest = (changes: Partial<Digest> = {}): Digest => ({
	player: 'me',
	speed: 'blitz',
	endedAt: 1,
	accuracy: 80,
	moveCount: 30,
	mistakeCount: 1,
	unexplained: 0,
	moments: [],
	...changes
});

/** Merges both ways around, which should only differ in order. */
function merge(a: Snapshot, b: Snapshot) {
	const merged = mergeSnapshots(a, b);
	// Doing it again with either side changes nothing, or devices would go on forever.
	expect(isSame(mergeSnapshots(merged, a), merged)).toBe(true);
	expect(isSame(mergeSnapshots(merged, b), merged)).toBe(true);
	return merged;
}

const chaptersOf = ({ studies }: Snapshot) =>
	studies.map(({ id, chapters }) => `${id}: ${chapters.map(({ id }) => id).join(' ')}`);

describe('studies', () => {
	it('has the ones from both devices', () => {
		const merged = merge(
			snapshot({ studies: [study('a', ['a1']), study('b', ['b1'])] }),
			snapshot({ studies: [study('c', ['c1']), study('b', ['b1'])] })
		);
		expect(chaptersOf(merged)).toEqual(['a: a1', 'b: b1', 'c: c1']);
	});

	it('takes the newer version, without chapters that were deleted', () => {
		const deleted = study('a', ['a2'], { savedAt: 1, deletedIds: ['a1'] });
		const updated = study('a', ['a1', 'a2', 'a3'], { savedAt: 2 });
		for (const [a, b] of [
			[deleted, updated],
			[updated, deleted]
		]) {
			expect(chaptersOf(merge(snapshot({ studies: [a] }), snapshot({ studies: [b] })))).toEqual([
				'a: a2 a3'
			]);
		}
	});

	it('restores deleted chapters when the study is added again', () => {
		const deleted = study('a', ['a2'], { addedAt: 1, savedAt: 5, deletedIds: ['a1'] });
		const added = study('a', ['a1', 'a2'], { addedAt: 6, savedAt: 6 });
		const merged = merge(snapshot({ studies: [deleted] }), snapshot({ studies: [added] }));
		expect(chaptersOf(merged)).toEqual(['a: a1 a2']);
	});

	it('leaves out deleted studies until they are added again', () => {
		const deleted = snapshot({ deletedStudies: { a: 5 } });
		const updated = snapshot({ studies: [study('a', ['a1'], { addedAt: 1, savedAt: 9 })] });
		const added = snapshot({ studies: [study('a', ['a1'], { addedAt: 6 })] });
		expect(merge(updated, deleted).studies).toEqual([]);
		expect(merge(deleted, updated).studies).toEqual([]);
		expect(chaptersOf(merge(deleted, added))).toEqual(['a: a1']);
	});
});

describe('reviews', () => {
	it('puts the reviews of both devices in order', () => {
		const merged = merge(
			snapshot({
				history: {
					move: [
						[1, 3],
						[9, 3]
					],
					own: [[1, 3]]
				}
			}),
			snapshot({
				history: {
					move: [
						[1, 3],
						[5, 1],
						[5, 3],
						[9, 1]
					]
				}
			})
		);
		expect(merged.history).toEqual({
			move: [
				[1, 3],
				[5, 1],
				[5, 3],
				[9, 1],
				[9, 3]
			],
			own: [[1, 3]]
		});
	});

	it("doesn't bring back reviews that were forgotten", () => {
		const before = snapshot({ history: { move: [[1, 3]], other: [[1, 3]] } });
		const forgotten = { move: 5, other: 5 };
		const after = snapshot({ forgotten, history: { move: [[2, 1]] } });
		expect(merge(before, after).history).toEqual({ move: [[2, 1]] });
		expect(merge(after, before).history).toEqual({ move: [[2, 1]] });
	});
});

describe('games', () => {
	it('combines the mistakes and keeps the better evaluations', () => {
		const rechecked = [{ depth: 9, lines: [], rechecked: true }];
		const merged = merge(
			snapshot({ mistakes: { game: game([card(3, { reviews: [[1, 1]] }), card(5)]) } }),
			snapshot({
				mistakes: {
					game: game([card(3, { evaluations: rechecked, reviews: [[2, 3]] })], { dropped: [5] }),
					other: game([])
				}
			})
		);
		expect(Object.keys(merged.mistakes)).toEqual(['game', 'other']);
		const reviews = [
			[1, 1],
			[2, 3]
		];
		expect(merged.mistakes.game.cards).toMatchObject([{ ply: 3, evaluations: rechecked, reviews }]);
	});

	it('takes the digest that says more', () => {
		const plain = digest();
		const paced = digest({ paces: {} });
		for (const [a, b] of [
			[plain, paced],
			[paced, plain]
		]) {
			const merged = merge(snapshot({ digests: { game: a } }), snapshot({ digests: { game: b } }));
			expect(merged.digests.game).toEqual(paced);
		}
	});
});

describe('the player', () => {
	it('is the one that was chosen last', () => {
		const old = snapshot({ player: 'old' });
		const current = snapshot({ player: 'current', playerChangedAt: 1 });
		expect(merge(old, current).player).toBe('current');
		expect(merge(current, old).player).toBe('current');
		expect(merge(snapshot(), old).player).toBe('old');
	});
});

describe('isSame', () => {
	it('ignores the order of keys and what is undefined', () => {
		expect(isSame({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1, d: undefined })).toBe(true);
		expect(isSame([1, 2], [2, 1])).toBe(false);
		expect(isSame({ a: 1 }, { a: 1, b: null })).toBe(false);
	});
});
