import {
	addAttempt,
	addPuzzles,
	archive,
	type Attempt,
	type Puzzle,
	type PuzzleData,
	startSet
} from '#lib/puzzle-set.ts';
import { loadPuzzles, savePuzzles } from '#lib/storage.ts';

/** The puzzles the user is solving, kept in sync with local storage. */
class Puzzles {
	error = $state('');
	#data = $state.raw<PuzzleData>(loadPuzzles());

	get data() {
		return this.#data;
	}

	get current() {
		return this.#data.current;
	}

	/** Reads them back from local storage. */
	reload() {
		this.#data = loadPuzzles();
	}

	startSet() {
		const current = startSet(Date.now(), this.current);
		this.#save({ ...archive(this.#data), current });
	}

	/** Adds puzzles to the set that they were meant for. */
	add(startedAt: number, puzzles: Puzzle[], level: number) {
		const { current } = this;
		if (current?.startedAt !== startedAt) return;
		this.#save({ ...this.#data, current: { ...addPuzzles(current, puzzles), level } });
	}

	record(id: string, attempt: Attempt) {
		if (!this.current) return;
		this.#save({ ...this.#data, current: addAttempt(this.current, id, attempt) });
	}

	#save(data: PuzzleData) {
		this.#data = data;
		this.error = savePuzzles(data)
			? ''
			: "Couldn't save your puzzles to this browser's storage. They will be lost on reload.";
	}
}

export const puzzles = new Puzzles();
