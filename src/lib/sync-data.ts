import { Rating } from 'ts-fsrs';
import { type GameMistakes, MAX_MISTAKE_GAMES, type MistakeCard } from '#lib/mistakes.ts';
import { type Digest, MAX_DIGESTS } from '#lib/patterns.ts';
import { mergePuzzles, type PuzzleData } from '#lib/puzzle-set.ts';
import type { Study } from '#lib/repertoire.ts';
import type { History, Review } from '#lib/schedule.ts';

/** What happened to things that are gone, by when in milliseconds. Otherwise they'd come back. */
export interface Changes {
	/** By the ID of the study. */
	deletedStudies: Record<string, number>;
	/** When the reviews of a move were last forgotten, by the same key. */
	forgotten: Record<string, number>;
	playerChangedAt: number;
}

/** Everything that's the same on all of the user's devices. */
export interface Snapshot extends Changes {
	version: typeof SNAPSHOT_VERSION;
	studies: Study[];
	history: History;
	mistakes: Record<string, GameMistakes>;
	digests: Record<string, Digest>;
	puzzles: PuzzleData;
	/** The username on Chess.com. */
	player: string;
}

export const SNAPSHOT_VERSION = 1;

/**
 * Combines what two devices have, without losing reviews from either. The result only differs from
 * the first one if the second has something to add, so devices don't keep updating each other.
 */
export function mergeSnapshots(first: Snapshot, second: Snapshot): Snapshot {
	const deletedStudies = mergeTimes(first.deletedStudies, second.deletedStudies);
	const newer = second.playerChangedAt > first.playerChangedAt ? second : first;
	return {
		version: SNAPSHOT_VERSION,
		studies: mergeStudies(first.studies, second.studies, deletedStudies),
		deletedStudies,
		history: mergeHistories(first, second),
		forgotten: mergeTimes(first.forgotten, second.forgotten),
		mistakes: keepLatest(
			mergeRecords(first.mistakes, second.mistakes, mergeMistakes),
			MAX_MISTAKE_GAMES
		),
		digests: keepLatest(
			mergeRecords(first.digests, second.digests, (a, b) => (detailOf(b) > detailOf(a) ? b : a)),
			MAX_DIGESTS
		),
		puzzles: mergePuzzles(first.puzzles, second.puzzles),
		player: newer.player || first.player || second.player,
		playerChangedAt: newer.playerChangedAt
	};
}

/** Compares data, no matter the order of the keys. */
export function isSame(a: unknown, b: unknown): boolean {
	if (Object.is(a, b)) return true;
	if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
	if (Array.isArray(a) !== Array.isArray(b)) return false;
	const [own, other] = [a, b] as Record<string, unknown>[];
	// What's undefined isn't saved.
	return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) =>
		isSame(own[key], other[key])
	);
}

function mergeRecords<T>(
	first: Record<string, T>,
	second: Record<string, T>,
	merge: (a: T, b: T) => T
): Record<string, T> {
	const merged = { ...first };
	for (const [key, value] of Object.entries(second)) {
		merged[key] = key in first ? merge(first[key], value) : value;
	}
	return merged;
}

const mergeTimes = (first: Record<string, number>, second: Record<string, number>) =>
	mergeRecords(first, second, (a, b) => Math.max(a, b));

function keepLatest<T extends { endedAt: number }>(games: Record<string, T>, limit: number) {
	const entries = Object.entries(games);
	if (entries.length <= limit) return games;
	return Object.fromEntries(entries.sort(([, a], [, b]) => b.endedAt - a.endedAt).slice(0, limit));
}

function mergeStudies(first: Study[], second: Study[], deleted: Record<string, number>): Study[] {
	const merged = first.map((study) => {
		const other = second.find(({ id }) => id === study.id);
		return other ? mergeStudy(study, other) : study;
	});
	const added = second.filter(({ id }) => !first.some((study) => study.id === id));
	return [...merged, ...added].filter(
		({ id, chapters, addedAt = 0 }) =>
			chapters.length > 0 && !(id in deleted && deleted[id] >= addedAt)
	);
}

/** Takes the newer version. Chapters stay deleted, unless the study was added again since. */
function mergeStudy(first: Study, second: Study): Study {
	const [a, b] = [first, second].map(({ addedAt = 0, savedAt = 0 }) => ({ addedAt, savedAt }));
	const isNewer = b.addedAt === a.addedAt ? b.savedAt > a.savedAt : b.addedAt > a.addedAt;
	const newer = isNewer ? second : first;
	if (a.addedAt !== b.addedAt) return newer;
	const deletedIds = [...new Set([...(first.deletedIds ?? []), ...(second.deletedIds ?? [])])];
	if (deletedIds.length === 0) return newer;
	return {
		...newer,
		chapters: newer.chapters.filter(({ id }) => !deletedIds.includes(id)),
		deletedIds
	};
}

function mergeHistories(first: Snapshot, second: Snapshot): History {
	const merged: History = {};
	for (const key of new Set([...Object.keys(first.history), ...Object.keys(second.history)])) {
		const a = first.forgotten[key] ?? 0;
		const b = second.forgotten[key] ?? 0;
		// A device that forgot the move only has the reviews since then.
		const reviews =
			a === b
				? mergeReviews(first.history[key], second.history[key])
				: (a > b ? first : second).history[key];
		if (reviews) merged[key] = reviews;
	}
	return merged;
}

/** A day has at most one miss and, after it, one success. */
function mergeReviews(first: Review[] = [], second: Review[] = []): Review[] {
	const all = [...first, ...second];
	const days = [...new Set(all.map(([day]) => day))].sort((a, b) => a - b);
	return days.flatMap((day) =>
		([Rating.Again, Rating.Good] as const)
			.filter((rating) => all.some((review) => review[0] === day && review[1] === rating))
			.map((rating): Review => [day, rating])
	);
}

function mergeMistakes(first: GameMistakes, second: GameMistakes): GameMistakes {
	const dropped = [...new Set([...(first.dropped ?? []), ...(second.dropped ?? [])])];
	const byPly = (cards: MistakeCard[]) => Object.fromEntries(cards.map((card) => [card.ply, card]));
	const cards = mergeRecords(byPly(first.cards), byPly(second.cards), (a, b) => ({
		...(isRechecked(b) && !isRechecked(a) ? b : a),
		reviews: mergeReviews(a.reviews, b.reviews)
	}));
	return {
		...first,
		cards: Object.values(cards).filter(({ ply }) => !dropped.includes(ply)),
		...(dropped.length > 0 && { dropped })
	};
}

const isRechecked = ({ evaluations }: MistakeCard) =>
	evaluations.some(({ rechecked }) => rechecked);

/** Games that were searched longer or later say more. */
const detailOf = ({ progress, paces }: Digest) => (progress ? 2 : 0) + (paces ? 1 : 0);
