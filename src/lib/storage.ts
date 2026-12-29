import type { Study } from '#lib/repertoire.ts';

export const STUDIES_KEY = 'opening-trainer:studies';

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
