import { type Digest, MIN_EXAMPLES, type TacticKind, TACTICS } from '#lib/patterns.ts';

/** Why a puzzle is in the set. The last ones were missed or slow in the set before. */
export type Source = 'weak' | 'mixed' | 'opening' | 'again';

/** Whether it was solved without a mistake, how long that took in seconds, and on what day. */
export type Attempt = [right: 0 | 1, seconds: number, day: number];

export interface Puzzle {
	id: string;
	rating: number;
	/** The position before the opponent's move that makes the solution possible. */
	fen: string;
	/** The opponent's move and then the solution, as UCI. */
	moves: string[];
	themes: string[];
	source: Source;
	/** The theme or opening that Lichess was asked for. */
	angle: string;
	/** One for every round. */
	attempts: Attempt[];
}

/** The same puzzles are solved in several rounds, faster every time. */
export interface PuzzleSet {
	/** In milliseconds. Also tells sets apart. */
	startedAt: number;
	/** An index of LEVELS. */
	level: number;
	/** By ID. They're added in batches during the first round. */
	puzzles: Record<string, Puzzle>;
}

/** What's left of an earlier set: for every round, how many were right, of how many, how fast. */
export type PastSet = [right: number, total: number, seconds: number][];

export interface PuzzleData {
	current?: PuzzleSet;
	/** By when they were started, in milliseconds. */
	past: Record<string, PastSet>;
}

export const SET_SIZE = 100;
export const ROUNDS = 4;
/** How hard the puzzles are compared with the user's rating, in Lichess's words. */
export const LEVELS = ['easiest', 'easier', 'normal', 'harder', 'hardest'] as const;
const FIRST_LEVEL = 1;
const BATCH_SIZE = 20;
/** How many of a set are about what the user misses, and how many come from their openings. */
const WEAK_COUNT = 50;
const OPENING_COUNT = 15;
const MAX_AGAIN = 20;
/** How many days to wait before each round. */
const BREAKS = [0, 1, 3, 7];
/** How much faster a puzzle should be solved than the last time. */
const SPEED_UP = 0.7;
/** In seconds. */
const MIN_TARGET = 4;
const MAX_TARGET = 60;
/** More puzzles get harder or easier if more or less than this were right. */
const TOO_EASY = 0.9;
const TOO_HARD = 0.6;

/** What to ask Lichess for to practise a tactic. */
export const THEMES: Record<TacticKind, string> = {
	free: 'hangingPiece',
	fork: 'fork',
	pin: 'pin',
	skewer: 'skewer',
	discovered: 'discoveredAttack',
	trap: 'trappedPiece',
	mate: 'mate'
};

const listOf = ({ puzzles }: PuzzleSet) => Object.values(puzzles);

/** Starts a set with what was missed or too slow at the end of the last one. */
export function startSet(now: number, last?: PuzzleSet): PuzzleSet {
	const again = last
		? listOf(last)
				.filter((puzzle) => !isMastered(last, puzzle))
				.slice(0, MAX_AGAIN)
		: [];
	return {
		startedAt: now,
		level: last?.level ?? FIRST_LEVEL,
		puzzles: Object.fromEntries(
			again.map((puzzle) => [puzzle.id, { ...puzzle, source: 'again', attempts: [] }])
		)
	};
}

function isMastered(set: PuzzleSet, puzzle: Puzzle): boolean {
	const round = puzzle.attempts.length - 1;
	// It was never played, so there's nothing to repeat.
	if (round < 0) return true;
	const [right, seconds] = puzzle.attempts[round];
	return right === 1 && seconds <= (targetFor(set, puzzle, round) ?? Infinity);
}

/** The round that's being played, from 0. It's the number of rounds once they're all done. */
export function roundOf(set: PuzzleSet): number {
	const puzzles = listOf(set);
	if (puzzles.length < SET_SIZE) return 0;
	return Math.min(ROUNDS, ...puzzles.map(({ attempts }) => attempts.length));
}

/** What's still to be solved in this round, in an order that's different in every round. */
export function puzzlesLeft(set: PuzzleSet): Puzzle[] {
	const round = roundOf(set);
	if (round === ROUNDS) return [];
	return listOf(set)
		.filter(({ attempts }) => attempts.length <= round)
		.sort((a, b) => hash(a.id + round) - hash(b.id + round));
}

/** Spreads similar texts evenly. This is FNV-1a. */
function hash(text: string): number {
	let value = 0x811c9dc5;
	for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 0x01000193);
	return value >>> 0;
}

/** Whether there have to be more puzzles before going on. */
export function needsMore(set: PuzzleSet): boolean {
	if (listOf(set).length >= SET_SIZE) return false;
	return puzzlesLeft(set).every(({ source }) => source === 'again');
}

export interface Shares {
	weak: number;
	opening: number;
	mixed: number;
}

/** What the next puzzles should be, so that the whole set adds up. */
export function nextShares(set: PuzzleSet): Shares {
	const puzzles = listOf(set);
	const countOf = (wanted: Source) => puzzles.filter(({ source }) => source === wanted).length;
	const left = SET_SIZE - puzzles.length;
	const size = Math.min(BATCH_SIZE, left);
	// Repeated puzzles take the place of ones about weak spots.
	const weakLeft = Math.max(0, WEAK_COUNT - countOf('weak') - countOf('again'));
	const openingLeft = Math.max(0, OPENING_COUNT - countOf('opening'));
	const weak = Math.min(size, Math.round((weakLeft / left) * size));
	const opening = Math.min(size - weak, Math.round((openingLeft / left) * size));
	return { weak, opening, mixed: size - weak - opening };
}

/** Adds puzzles, and adjusts how hard the next ones are. */
export function addPuzzles(set: PuzzleSet, added: Puzzle[]): PuzzleSet {
	const fresh = added.filter(({ id }) => !(id in set.puzzles));
	return {
		...set,
		puzzles: {
			...set.puzzles,
			...Object.fromEntries(
				fresh.slice(0, SET_SIZE - listOf(set).length).map((puzzle) => [puzzle.id, puzzle])
			)
		}
	};
}

/** How hard the next puzzles should be, going by the last ones. */
export function nextLevel(set: PuzzleSet): number {
	const results = listOf(set)
		.filter(({ source, attempts }) => source !== 'again' && attempts.length > 0)
		.slice(-BATCH_SIZE)
		.map(({ attempts: [[right]] }) => right);
	if (results.length < BATCH_SIZE / 2) return set.level;
	const share = results.filter(Boolean).length / results.length;
	const change = share >= TOO_EASY ? 1 : share < TOO_HARD ? -1 : 0;
	return Math.min(Math.max(set.level + change, 0), LEVELS.length - 1);
}

/** Saves how a puzzle went in this round. Only the first go counts. */
export function addAttempt(set: PuzzleSet, id: string, attempt: Attempt): PuzzleSet {
	const puzzle = set.puzzles[id];
	if (!puzzle || puzzle.attempts.length > roundOf(set)) return set;
	const attempts = [...puzzle.attempts, attempt];
	return { ...set, puzzles: { ...set.puzzles, [id]: { ...puzzle, attempts } } };
}

/** How fast to solve a puzzle in a round, in seconds. There's no hurry in the first one. */
export function targetFor(set: PuzzleSet, puzzle: Puzzle, round: number): number | undefined {
	if (round === 0) return undefined;
	const last = puzzle.attempts[round - 1];
	const seconds = last?.[0] === 1 ? last[1] : (resultOf(set, round - 1)?.[2] ?? MAX_TARGET);
	return Math.ceil(Math.min(Math.max(seconds * SPEED_UP, MIN_TARGET), MAX_TARGET));
}

/** How a round went so far: how many were right, of how many, and the typical time in seconds. */
export function resultOf(set: PuzzleSet, round: number): PastSet[number] | undefined {
	const attempts = listOf(set).flatMap(({ attempts }) => attempts.slice(round, round + 1));
	if (attempts.length === 0) return undefined;
	const times = attempts.map(([, seconds]) => seconds).sort((a, b) => a - b);
	const right = attempts.filter(([right]) => right === 1).length;
	return [right, attempts.length, times[Math.floor(times.length / 2)]];
}

export const resultsOf = (set: PuzzleSet): PastSet =>
	Array.from({ length: ROUNDS }, (_, round) => resultOf(set, round)).filter(
		(result) => result !== undefined
	);

/** How many days to wait before the round that comes next. Zero if it has started already. */
export function daysToWait(set: PuzzleSet, today: number): number {
	const round = roundOf(set);
	if (round === 0 || round === ROUNDS || resultOf(set, round)) return 0;
	const lastDay = Math.max(...listOf(set).map(({ attempts }) => attempts[round - 1][2]));
	return Math.max(0, lastDay + BREAKS[round] - today);
}

export interface WeakSpot {
	kind: TacticKind;
	/** How much to practise it, compared with the others. */
	weight: number;
}

/** The tactics the user misses most in their games. Takes the games latest first. */
export function findWeakSpots(games: Digest[]): WeakSpot[] {
	return (Object.keys(TACTICS) as TacticKind[])
		.flatMap((kind) => {
			const { found, missed, allowed } = countTactic(games, kind);
			if (found + missed + allowed < MIN_EXAMPLES) return [];
			const wrong = missed + allowed / 2;
			// A few examples say little, so the share starts out at a half.
			const share = (wrong + 2) / (found + wrong + 4);
			return wrong > 0 ? [{ kind, weight: wrong * share }] : [];
		})
		.sort((a, b) => b.weight - a.weight);
}

export function countTactic(games: Digest[], kind?: TacticKind) {
	const counts = { found: 0, missed: 0, allowed: 0 };
	for (const { moments } of games) {
		for (const moment of moments) {
			if ('tactic' in moment && (!kind || moment.tactic === kind)) counts[moment.outcome] += 1;
		}
	}
	return counts;
}

/** Draws several different things, more likely ones with more weight. */
export function draw<T extends { weight: number }>(
	from: T[],
	count: number,
	random = Math.random
): T[] {
	const left = [...from];
	const drawn: T[] = [];
	while (drawn.length < count && left.length > 0) {
		let point = random() * left.reduce((total, { weight }) => total + weight, 0);
		const index = left.findIndex(({ weight }) => (point -= weight) < 0);
		drawn.push(...left.splice(index === -1 ? left.length - 1 : index, 1));
	}
	return drawn;
}

/** Splits a number as evenly as possible. */
export const split = (total: number, parts: number): number[] =>
	Array.from({ length: parts }, (_, index) => Math.floor((total + index) / parts)).reverse();

/** It takes this many chances on both sides to compare. */
export const MIN_CHANCES = 20;
/** A change has to be this many times its standard error, which chance alone rarely gives. */
const CERTAIN = 2;

export interface Carryover {
	/** Shares of the tactics that were found in games, from 0 to 1. Missing without any chances. */
	before?: number;
	since?: number;
	/** How many more chances it takes in games since then. */
	missing: number;
	change?: 'better' | 'worse' | 'unclear';
}

/** Compares how many tactics the user finds in games before and after they started solving. */
export function findCarryover(games: Digest[], startedAt: number): Carryover {
	const measure = (isIncluded: (endedAt: number) => boolean) => {
		const { found, missed } = countTactic(games.filter(({ endedAt }) => isIncluded(endedAt)));
		const total = found + missed;
		return { total, share: total > 0 ? found / total : undefined };
	};
	const before = measure((endedAt) => endedAt < startedAt);
	const since = measure((endedAt) => endedAt >= startedAt);
	const result = {
		before: before.share,
		since: since.share,
		missing: Math.max(0, MIN_CHANCES - since.total)
	};
	if (before.share === undefined || since.share === undefined) return result;
	if (before.total < MIN_CHANCES || result.missing > 0) return result;
	const variance = ({ share = 0, total }: typeof before) => (share * (1 - share)) / total;
	const difference = since.share - before.share;
	const isCertain = Math.abs(difference) > CERTAIN * Math.sqrt(variance(before) + variance(since));
	return { ...result, change: !isCertain ? 'unclear' : difference > 0 ? 'better' : 'worse' };
}

/** When the user started with puzzles, in milliseconds. */
export function firstStart({ current, past }: PuzzleData): number | undefined {
	const starts = [...Object.keys(past).map(Number), ...(current ? [current.startedAt] : [])];
	return starts.length > 0 ? Math.min(...starts) : undefined;
}

/** Puts a set away to make room for the next one. */
export function archive({ current, past }: PuzzleData): PuzzleData {
	if (!current) return { past };
	const results = resultsOf(current);
	if (results.length === 0) return { past };
	return { past: { ...past, [current.startedAt]: results } };
}

/** Combines what two devices have. */
export function mergePuzzles(first: PuzzleData, second: PuzzleData): PuzzleData {
	const past = { ...second.past, ...first.past };
	const sets = [first.current, second.current].filter(
		(set) => set !== undefined && !(set.startedAt in past)
	) as PuzzleSet[];
	const startedAt = Math.max(...sets.map((set) => set.startedAt));
	const [current, same] = sets.filter((set) => set.startedAt === startedAt);
	const older = sets.find((set) => set.startedAt !== startedAt);
	return {
		...(current && { current: same ? mergeSets(current, same) : current }),
		past: older ? archive({ current: older, past }).past : past
	};
}

function mergeSets(first: PuzzleSet, second: PuzzleSet): PuzzleSet {
	const puzzles = { ...first.puzzles };
	for (const [id, puzzle] of Object.entries(second.puzzles)) {
		const own = puzzles[id];
		puzzles[id] = own ? { ...own, attempts: mergeAttempts(own.attempts, puzzle.attempts) } : puzzle;
	}
	const isLonger = listOf(second).length > listOf(first).length;
	return { ...first, level: (isLonger ? second : first).level, puzzles };
}

/** If both devices played the same round, the worse result counts. */
function mergeAttempts(first: Attempt[], second: Attempt[]): Attempt[] {
	const isWorse = (a: Attempt, b: Attempt) =>
		a[0] !== b[0] ? a[0] < b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2];
	return Array.from({ length: Math.max(first.length, second.length) }, (_, round) => {
		const [a, b] = [first[round], second[round]];
		if (!a || !b) return a ?? b;
		return isWorse(b, a) ? b : a;
	});
}

/** What these say about a puzzle is clear anyway, or of no use. */
const PLAIN_THEMES = new Set([
	'oneMove',
	'short',
	'long',
	'veryLong',
	'master',
	'masterVsMaster',
	'superGM',
	'crushing',
	'advantage',
	'equality',
	'mate'
]);

/** Writes Lichess's themes like "Mate in 2" and "Hanging piece". */
export const nameThemes = (themes: string[]): string[] =>
	themes
		.filter((theme) => !PLAIN_THEMES.has(theme))
		.map((theme) => {
			const words = theme.replace(/([A-Z]|\d+)/g, ' $1').toLowerCase();
			return words[0].toUpperCase() + words.slice(1);
		});
