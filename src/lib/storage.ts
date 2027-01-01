import type { GameMistakes } from '#lib/mistakes.ts';
import type { Digest } from '#lib/patterns.ts';
import type { SavedReview } from '#lib/saved-reviews.svelte.ts';
import type { Study } from '#lib/repertoire.ts';
import type { History, Review } from '#lib/schedule.ts';
import type { Progress } from '#lib/training.ts';

export const STUDIES_KEY = 'opening-trainer:studies';
export const HISTORY_KEY = 'opening-trainer:reviews';
export const MISTAKES_KEY = 'opening-trainer:mistakes';
const SELECTED_KEY = 'opening-trainer:selected';
const USERNAME_KEY = 'opening-trainer:chess-com';
const GAME_REVIEWS_KEY = 'opening-trainer:game-reviews';
const DIGESTS_KEY = 'opening-trainer:game-digests';

const progressKey = (chapterId: string) => `opening-trainer:progress:${chapterId}`;

export function loadStudies(): Study[] {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(STUDIES_KEY) ?? '[]');
		return Array.isArray(saved) ? saved.filter(isStudy) : [];
	} catch {
		// Storage is blocked or its contents are corrupt.
		return [];
	}
}

/** Returns false if the browser refused to save, for example because storage is full. */
export function saveStudies(studies: Study[]): boolean {
	try {
		localStorage.setItem(STUDIES_KEY, JSON.stringify(studies));
		return true;
	} catch {
		return false;
	}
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
		const saved: unknown = JSON.parse(localStorage.getItem(DIGESTS_KEY) ?? '{}');
		if (typeof saved !== 'object' || saved === null) return {};
		return Object.fromEntries(
			Object.entries(saved).filter((entry): entry is [string, Digest] => isDigest(entry[1]))
		);
	} catch {
		return {};
	}
}

export function saveDigests(digests: Record<string, Digest>) {
	try {
		localStorage.setItem(DIGESTS_KEY, JSON.stringify(digests));
	} catch {
		// The patterns are only there until the page is closed.
	}
}

/** The user's mistakes with their reviews, by the URL of the game. */
export function loadMistakes(): Record<string, GameMistakes> {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(MISTAKES_KEY) ?? '{}');
		if (typeof saved !== 'object' || saved === null) return {};
		return Object.fromEntries(
			Object.entries(saved).filter((entry): entry is [string, GameMistakes] =>
				isGameMistakes(entry[1])
			)
		);
	} catch {
		return {};
	}
}

/** Returns false if the browser refused to save. */
export function saveMistakes(mistakes: Record<string, GameMistakes>): boolean {
	try {
		localStorage.setItem(MISTAKES_KEY, JSON.stringify(mistakes));
		return true;
	} catch {
		return false;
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
		const saved: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '{}');
		if (typeof saved !== 'object' || saved === null) return {};
		return Object.fromEntries(
			Object.entries(saved).filter((entry): entry is [string, Review[]] => isReviews(entry[1]))
		);
	} catch {
		return {};
	}
}

/** Returns false if the browser refused to save. */
export function saveHistory(history: History): boolean {
	try {
		localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
		return true;
	} catch {
		return false;
	}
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
