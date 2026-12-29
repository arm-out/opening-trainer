import type { Study } from '#lib/repertoire.ts';
import type { Progress } from '#lib/training.ts';

export const STUDIES_KEY = 'opening-trainer:studies';
const SELECTED_KEY = 'opening-trainer:selected';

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
		// Training still works without storage, it just starts over after a reload.
	}
}

export function deleteProgress(chapterId: string) {
	try {
		localStorage.removeItem(progressKey(chapterId));
	} catch {
		// Storage is blocked, so there's nothing saved either.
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
