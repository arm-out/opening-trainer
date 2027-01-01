import type { Account } from '#lib/lichess-account.svelte.ts';
import type { GameMistakes } from '#lib/mistakes.ts';
import type { Digest } from '#lib/patterns.ts';
import type { SavedReview } from '#lib/saved-reviews.svelte.ts';
import type { PastSet, Puzzle, PuzzleData, PuzzleSet } from '#lib/puzzle-set.ts';
import type { Study } from '#lib/repertoire.ts';
import type { History, Review } from '#lib/schedule.ts';
import { type Changes, type Snapshot, SNAPSHOT_VERSION } from '#lib/sync-data.ts';
import type { Progress } from '#lib/training.ts';

export const STUDIES_KEY = 'opening-trainer:studies';
export const HISTORY_KEY = 'opening-trainer:reviews';
export const MISTAKES_KEY = 'opening-trainer:mistakes';
const SELECTED_KEY = 'opening-trainer:selected';
export const USERNAME_KEY = 'opening-trainer:chess-com';
const GAME_REVIEWS_KEY = 'opening-trainer:game-reviews';
export const DIGESTS_KEY = 'opening-trainer:game-digests';
const CHANGES_KEY = 'opening-trainer:changes';
export const PUZZLES_KEY = 'opening-trainer:puzzles';
export const ACCOUNT_KEY = 'opening-trainer:lichess';
export const SYNC_KEY = 'opening-trainer:sync';

const progressKey = (chapterId: string) => `opening-trainer:progress:${chapterId}`;

/** Called when something was saved that's the same on all devices. */
let onchange: (() => void) | undefined;

export function watchChanges(callback: (() => void) | undefined) {
	onchange = callback;
}

/** Returns false if the browser refused to save, for example because storage is full. */
function saveShared(key: string, value: unknown): boolean {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		return false;
	}
	onchange?.();
	return true;
}

export function loadStudies(): Study[] {
	try {
		return toStudies(JSON.parse(localStorage.getItem(STUDIES_KEY) ?? '[]'));
	} catch {
		// Storage is blocked or its contents are corrupt.
		return [];
	}
}

/** Returns false if the browser refused to save, for example because storage is full. */
export function saveStudies(studies: Study[]): boolean {
	return saveShared(STUDIES_KEY, studies);
}

export function loadSelectedId(): string | undefined {
	try {
		return localStorage.getItem(SELECTED_KEY) ?? undefined;
	} catch {
		return undefined;
	}
}

export function saveSelectedId(chapterId: string) {
	try {
		localStorage.setItem(SELECTED_KEY, chapterId);
	} catch {
		// The first chapter is selected after a reload instead.
	}
}

/** The Chess.com username that was last used. */
export function loadUsername(): string {
	try {
		return localStorage.getItem(USERNAME_KEY) ?? '';
	} catch {
		return '';
	}
}

export function saveUsername(username: string) {
	try {
		localStorage.setItem(USERNAME_KEY, username);
	} catch {
		// It has to be entered again after a reload.
	}
	saveChanges({ ...loadChanges(), playerChangedAt: Date.now() });
}

/** The reviews of games by their URL. Returns nothing if they were made in another way. */
export function loadGameReviews(version: string): Record<string, SavedReview> {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(GAME_REVIEWS_KEY) ?? 'null');
		if (!hasStrings(saved, 'version') || !('reviews' in saved) || !('version' in saved)) return {};
		return saved.version === version ? (saved.reviews as Record<string, SavedReview>) : {};
	} catch {
		return {};
	}
}

export function saveGameReviews(version: string, reviews: Record<string, SavedReview>) {
	try {
		localStorage.setItem(GAME_REVIEWS_KEY, JSON.stringify({ version, reviews }));
	} catch {
		// Games are reviewed again after a reload.
	}
}

/** What's left of every reviewed game, by its URL. */
export function loadDigests(): Record<string, Digest> {
	try {
		return toDigests(JSON.parse(localStorage.getItem(DIGESTS_KEY) ?? '{}'));
	} catch {
		return {};
	}
}

export function saveDigests(digests: Record<string, Digest>) {
	// If it fails, the patterns are only there until the page is closed.
	saveShared(DIGESTS_KEY, digests);
}

/** The user's mistakes with their reviews, by the URL of the game. */
export function loadMistakes(): Record<string, GameMistakes> {
	try {
		return toMistakes(JSON.parse(localStorage.getItem(MISTAKES_KEY) ?? '{}'));
	} catch {
		return {};
	}
}

/** Returns false if the browser refused to save. */
export function saveMistakes(mistakes: Record<string, GameMistakes>): boolean {
	return saveShared(MISTAKES_KEY, mistakes);
}

export function loadPuzzles(): PuzzleData {
	try {
		return toPuzzleData(JSON.parse(localStorage.getItem(PUZZLES_KEY) ?? 'null'));
	} catch {
		return toPuzzleData(null);
	}
}

/** Returns false if the browser refused to save. */
export function savePuzzles(puzzles: PuzzleData): boolean {
	return saveShared(PUZZLES_KEY, puzzles);
}

/** The Lichess account that's logged in on this device. */
export function loadAccount(): Account | undefined {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? 'null');
		if (!hasStrings(saved, 'token', 'username')) return undefined;
		return 'unsent' in saved && Array.isArray(saved.unsent) ? (saved as Account) : undefined;
	} catch {
		return undefined;
	}
}

export function saveAccount(account: Account | undefined) {
	try {
		if (account) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
		else localStorage.removeItem(ACCOUNT_KEY);
	} catch {
		// The user has to log in again after a reload.
	}
}

/** Where the drill of a chapter was left. */
export function loadProgress(chapterId: string): Progress | undefined {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(progressKey(chapterId)) ?? 'null');
		return isProgress(saved) ? saved : undefined;
	} catch {
		return undefined;
	}
}

export function saveProgress(chapterId: string, progress: Progress) {
	try {
		localStorage.setItem(progressKey(chapterId), JSON.stringify(progress));
	} catch {
		// Drills still work without storage, they just start over after a reload.
	}
}

export function deleteProgress(chapterId: string) {
	try {
		localStorage.removeItem(progressKey(chapterId));
	} catch {
		// Storage is blocked, so there's nothing saved either.
	}
}

export function loadHistory(): History {
	try {
		return toHistory(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '{}'));
	} catch {
		return {};
	}
}

/** Returns false if the browser refused to save. */
export function saveHistory(history: History): boolean {
	return saveShared(HISTORY_KEY, history);
}

export function loadChanges(): Changes {
	try {
		return toChanges(JSON.parse(localStorage.getItem(CHANGES_KEY) ?? 'null'));
	} catch {
		return toChanges(null);
	}
}

function saveChanges(changes: Changes): boolean {
	return saveShared(CHANGES_KEY, changes);
}

const now = (keys: string[]) => Object.fromEntries(keys.map((key) => [key, Date.now()]));

/** Remembers what's gone, so that other devices don't bring it back. */
export function markDeleted({
	studies = [],
	moves = []
}: {
	studies?: string[];
	moves?: string[];
}) {
	if (studies.length === 0 && moves.length === 0) return;
	const changes = loadChanges();
	saveChanges({
		...changes,
		deletedStudies: { ...changes.deletedStudies, ...now(studies) },
		forgotten: { ...changes.forgotten, ...now(moves) }
	});
}

/** The secret that the user's devices share, if they're linked. */
export function loadSyncCode(): string {
	try {
		return localStorage.getItem(SYNC_KEY) ?? '';
	} catch {
		return '';
	}
}

export function saveSyncCode(code: string) {
	try {
		if (code) localStorage.setItem(SYNC_KEY, code);
		else localStorage.removeItem(SYNC_KEY);
	} catch {
		// The device has to be linked again after a reload.
	}
}

export const loadSnapshot = (): Snapshot => ({
	version: SNAPSHOT_VERSION,
	studies: loadStudies(),
	history: loadHistory(),
	mistakes: loadMistakes(),
	digests: loadDigests(),
	puzzles: loadPuzzles(),
	player: loadUsername(),
	...loadChanges()
});

/** Returns false if there wasn't enough room for everything. */
export function saveSnapshot(snapshot: Snapshot): boolean {
	const { studies, history, mistakes, digests, puzzles, player } = snapshot;
	const { deletedStudies, forgotten, playerChangedAt } = snapshot;
	try {
		localStorage.setItem(USERNAME_KEY, player);
	} catch {
		return false;
	}
	return [
		saveStudies(studies),
		saveHistory(history),
		saveMistakes(mistakes),
		saveShared(DIGESTS_KEY, digests),
		savePuzzles(puzzles),
		saveChanges({ deletedStudies, forgotten, playerChangedAt })
	].every(Boolean);
}

/** Reads a snapshot from another device. Returns nothing if that has a newer version of the app. */
export function toSnapshot(value: unknown): Snapshot | undefined {
	if (!isRecord(value) || value.version !== SNAPSHOT_VERSION) return undefined;
	return {
		version: SNAPSHOT_VERSION,
		studies: toStudies(value.studies),
		history: toHistory(value.history),
		mistakes: toMistakes(value.mistakes),
		digests: toDigests(value.digests),
		puzzles: toPuzzleData(value.puzzles),
		player: typeof value.player === 'string' ? value.player : '',
		...toChanges(value)
	};
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** Keeps the values that are valid. */
function toRecord<T>(value: unknown, isValid: (value: unknown) => value is T): Record<string, T> {
	if (!isRecord(value)) return {};
	return Object.fromEntries(
		Object.entries(value).filter((entry): entry is [string, T] => isValid(entry[1]))
	);
}

const toStudies = (value: unknown) => (Array.isArray(value) ? value.filter(isStudy) : []);
const toHistory = (value: unknown) => toRecord(value, isReviews);
const toMistakes = (value: unknown) => toRecord(value, isGameMistakes);
const toDigests = (value: unknown) => toRecord(value, isDigest);

/** Takes what a device without puzzles has as having none. */
function toPuzzleData(value: unknown): PuzzleData {
	const { current, past } = isRecord(value) ? value : {};
	const set = isPuzzleSet(current)
		? { ...current, puzzles: toRecord(current.puzzles, isPuzzle) }
		: undefined;
	return { ...(set && { current: set }), past: toRecord(past, isPastSet) };
}

const isPuzzleSet = (value: unknown): value is PuzzleSet =>
	isRecord(value) &&
	Number.isInteger(value.startedAt) &&
	Number.isInteger(value.level) &&
	isRecord(value.puzzles);

const isPuzzle = (value: unknown): value is Puzzle =>
	hasStrings(value, 'id', 'fen', 'source', 'angle') &&
	isRecord(value) &&
	[value.moves, value.themes, value.attempts].every(Array.isArray);

const isPastSet = (value: unknown): value is PastSet =>
	Array.isArray(value) && value.every(Array.isArray);

const isTime = (value: unknown): value is number => Number.isInteger(value);

function toChanges(value: unknown): Changes {
	const { deletedStudies, forgotten, playerChangedAt } = isRecord(value) ? value : {};
	return {
		deletedStudies: toRecord(deletedStudies, isTime),
		forgotten: toRecord(forgotten, isTime),
		playerChangedAt: isTime(playerChangedAt) ? playerChangedAt : 0
	};
}

function isProgress(value: unknown): value is Progress {
	return (
		hasStrings(value, 'line') &&
		'results' in value &&
		typeof value.results === 'object' &&
		value.results !== null &&
		Object.values(value.results).every((result) => result === 'right' || result === 'wrong') &&
		'ply' in value &&
		Number.isInteger(value.ply) &&
		'mistakes' in value &&
		Number.isInteger(value.mistakes) &&
		'failed' in value &&
		typeof value.failed === 'boolean' &&
		'reviewing' in value &&
		typeof value.reviewing === 'boolean'
	);
}

function isDigest(value: unknown): value is Digest {
	return (
		hasStrings(value, 'player', 'speed') &&
		'endedAt' in value &&
		Number.isInteger(value.endedAt) &&
		'moveCount' in value &&
		Number.isInteger(value.moveCount) &&
		'mistakeCount' in value &&
		Number.isInteger(value.mistakeCount) &&
		'moments' in value &&
		Array.isArray(value.moments)
	);
}

function isGameMistakes(value: unknown): value is GameMistakes {
	return (
		hasStrings(value, 'player', 'side', 'opponent') &&
		'endedAt' in value &&
		Number.isInteger(value.endedAt) &&
		'cards' in value &&
		Array.isArray(value.cards) &&
		value.cards.every(
			(card) =>
				hasStrings(card, 'position', 'start') &&
				'ply' in card &&
				Number.isInteger(card.ply) &&
				'moves' in card &&
				Array.isArray(card.moves) &&
				'evaluations' in card &&
				Array.isArray(card.evaluations) &&
				card.evaluations.length === card.moves.length + 1 &&
				'reviews' in card &&
				isReviews(card.reviews)
		)
	);
}

function isReviews(value: unknown): value is Review[] {
	return (
		Array.isArray(value) &&
		value.every(
			(review) =>
				Array.isArray(review) && Number.isInteger(review[0]) && [1, 3].includes(review[1] as number)
		)
	);
}

function isStudy(value: unknown): value is Study {
	return (
		hasStrings(value, 'id', 'name') &&
		'chapters' in value &&
		Array.isArray(value.chapters) &&
		value.chapters.length > 0 &&
		value.chapters.every((chapter) => hasStrings(chapter, 'id', 'name', 'pgn')) &&
		(!('deletedIds' in value) || Array.isArray(value.deletedIds))
	);
}

function hasStrings(value: unknown, ...keys: string[]): value is object {
	return (
		typeof value === 'object' &&
		value !== null &&
		keys.every((key) => typeof (value as Record<string, unknown>)[key] === 'string')
	);
}
