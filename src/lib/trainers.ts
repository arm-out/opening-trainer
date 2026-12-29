import type { Opening } from '#lib/opening.ts';
import { deleteProgress } from '#lib/storage.ts';
import { Trainer } from '#lib/trainer.svelte.ts';

const trainers = new Map<string, Trainer>();

/** Returns the same trainer for a chapter until updating its study changes the opening. */
export function trainerFor(chapterId: string, opening: Opening): Trainer {
	const existing = trainers.get(chapterId);
	if (existing?.isFor(opening)) return existing;
	existing?.stop();
	const trainer = new Trainer(chapterId, opening);
	trainers.set(chapterId, trainer);
	return trainer;
}

/** Forgets a chapter's progress. */
export function discardTrainer(chapterId: string) {
	trainers.get(chapterId)?.stop();
	trainers.delete(chapterId);
	deleteProgress(chapterId);
}
