import type { Opening } from '#lib/opening.ts';
import {
	addMiss,
	addReview,
	cardKeys,
	dayOf,
	dueDay,
	dueDaysOf,
	forget,
	type History,
	linesToStudy
} from '#lib/schedule.ts';
import { loadHistory, markDeleted, saveHistory } from '#lib/storage.ts';

/** When each move is due for review, kept in sync with local storage. */
class Schedule {
	error = $state('');
	#history = $state.raw<History>(loadHistory());
	#today = $state(dayOf(new Date()));

	/** The day it is, counted like in reviews. */
	get today() {
		return this.#today;
	}

	/** Reads the reviews back from local storage. */
	reload() {
		this.#history = loadHistory();
	}

	/** Returns whether a new day has started. */
	refresh(): boolean {
		const today = dayOf(new Date());
		if (today === this.#today) return false;
		this.#today = today;
		return true;
	}

	/** Grades a move. */
	record(key: string, right: boolean) {
		this.refresh();
		this.#save(addReview(this.#history, key, this.#today, right));
	}

	/** Makes moves due that were forgotten in a game, unless they were reviewed since. */
	recordMisses(keys: string[], playedAt: Date) {
		this.refresh();
		const playedOn = dayOf(playedAt);
		this.#save(
			keys.reduce((history, key) => addMiss(history, key, playedOn, this.#today), this.#history)
		);
	}

	isDue(key: string): boolean {
		return (dueDay(this.#history[key]) ?? Infinity) <= this.#today;
	}

	forget(opening: Opening) {
		markDeleted({
			moves: cardKeys(opening)
				.flat()
				.filter((key) => key !== undefined)
		});
		this.#save(forget(this.#history, opening));
	}

	/** How many moves are due, counting a move that several openings share once. */
	dueCount(...openings: Opening[]): number {
		return this.#days(openings).filter((day) => day !== undefined && day <= this.#today).length;
	}

	/** How many moves have never been played. */
	newCount(opening: Opening): number {
		return this.#days([opening]).filter((day) => day === undefined).length;
	}

	/** Days until the next move is due, or undefined if they're all new. */
	daysUntilDue(...openings: Opening[]): number | undefined {
		const days = this.#days(openings).filter((day) => day !== undefined);
		if (days.length === 0) return undefined;
		const first = days.reduce((earliest, day) => Math.min(earliest, day));
		return Math.max(first - this.#today, 0);
	}

	/** The opening cut down to the lines that need playing today. */
	toStudy(opening: Opening, includeNew: boolean): Opening {
		return {
			...opening,
			lines: linesToStudy(opening, this.#history, this.#today, includeNew)
		};
	}

	#days(openings: Opening[]) {
		return [...dueDaysOf(openings, this.#history).values()];
	}

	#save(history: History) {
		if (history === this.#history) return;
		this.#history = history;
		this.error = saveHistory(history)
			? ''
			: "Couldn't save your reviews to this browser's storage. They will be lost on reload.";
	}
}

export const schedule = new Schedule();

/** For example "tomorrow" or "in 3 days". */
export function inDays(days: number): string {
	if (days === 0) return 'today';
	return days === 1 ? 'tomorrow' : `in ${days} days`;
}
