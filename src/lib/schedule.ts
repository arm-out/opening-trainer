import type { Position } from 'chessops/chess';
import { makeUci } from 'chessops/util';
import { DefaultScheduler, Rating } from 'ts-fsrs';
import { type Opening, type OpeningMove, positionKey } from '#lib/opening.ts';

/** Days are counted since 1970, in the user's time zone. */
export type Review = [day: number, rating: typeof Rating.Again | typeof Rating.Good];

/** Every review of every move, oldest first. See cardKeys for the keys. */
export type History = Record<string, Review[]>;

const DAY = 24 * 60 * 60 * 1000;
/** A late evening still counts as the same day. */
const DAY_STARTS_AT_HOUR = 4;

// FSRS-6 rather than 7, which schedules minutes and hours ahead. Here a move is graded once a day.
const scheduler = await DefaultScheduler({
	version: 'FSRS-6',
	enableShortTerm: false,
	learningSteps: [],
	relearningSteps: [],
	maximumInterval: 365
});

export function dayOf(time: Date): number {
	const shifted = new Date(time);
	shifted.setHours(shifted.getHours() - DAY_STARTS_AT_HOUR);
	return Date.UTC(shifted.getFullYear(), shifted.getMonth(), shifted.getDate()) / DAY;
}

/**
 * Adds a review if it's the first of the day, or the first success after a miss. Playing a move any
 * more often than that says little about how well it's remembered.
 */
export function addReview(history: History, key: string, day: number, right: boolean): History {
	const reviews = history[key] ?? [];
	const last = reviews.at(-1);
	if (last && last[0] >= day && (last[1] === Rating.Good || !right)) return history;
	return { ...history, [key]: [...reviews, [day, right ? Rating.Good : Rating.Again]] };
}

/**
 * Adds a miss from a game played on an earlier day. It doesn't say anything new if the move was
 * reviewed since, which also keeps the same game from counting twice.
 */
export function addMiss(history: History, key: string, playedOn: number, day: number): History {
	const last = history[key]?.at(-1);
	return last && last[0] >= playedOn ? history : addReview(history, key, day, false);
}

const dueDays = new WeakMap<Review[], number>();

/** The day a move is due, or undefined if it's new. A missed move is due until it's played right. */
export function dueDay(reviews: Review[] | undefined): number | undefined {
	if (!reviews || reviews.length === 0) return undefined;
	const [lastDay, lastRating] = reviews[reviews.length - 1];
	if (lastRating === Rating.Again) return lastDay;
	let due = dueDays.get(reviews);
	if (due === undefined) {
		let card = scheduler.newCard({ now: new Date(reviews[0][0] * DAY) });
		for (const [index, [day, grade]] of reviews.entries()) {
			// Only the first try of the day counts towards the schedule.
			if (day === reviews[index - 1]?.[0]) continue;
			card = scheduler.review({ card, grade, now: new Date(day * DAY) }).card;
		}
		due = Math.round(card.dueAt.getTime() / DAY);
		dueDays.set(reviews, due);
	}
	return due;
}

const keysByOpening = new WeakMap<Opening, (string | undefined)[][]>();

/**
 * A key for each of the user's moves in each line: the position and the move to find, so lines and
 * chapters that share a position share its schedule. Where an arrow gives the move away because
 * there are several, it's scheduled apart from the same move without an arrow.
 */
export function cardKeys(opening: Opening): (string | undefined)[][] {
	let keys = keysByOpening.get(opening);
	if (!keys) {
		const { lines, start, side, forks } = opening;
		keys = lines.map((line) =>
			line.map(({ color, move }, ply) => {
				if (color !== side) return undefined;
				const position = positionKey(line[ply - 1]?.after ?? start);
				return `${position} ${makeUci(move)}${forks.has(position) ? ' shown' : ''}`;
			})
		);
		keysByOpening.set(opening, keys);
	}
	return keys;
}

/** The cards for the moves that some openings have in a position. */
export function cardsIn(position: Position, openings: Opening[]): string[] {
	const keys = new Set(openings.flatMap(cardKeys).flat());
	return [...keys].filter(
		(key): key is string => key?.startsWith(`${positionKey(position)} `) ?? false
	);
}

/** The distinct moves of some openings, with the day each is due or undefined for new ones. */
export function dueDaysOf(openings: Opening[], history: History): Map<string, number | undefined> {
	const days = new Map<string, number | undefined>();
	for (const key of openings.flatMap(cardKeys).flat()) {
		if (key !== undefined && !days.has(key)) days.set(key, dueDay(history[key]));
	}
	return days;
}

/**
 * As few lines as it takes to play every due move, and every new one if asked. Lines with due moves
 * come first, and each line stops once the rest of it doesn't need playing.
 */
export function linesToStudy(
	opening: Opening,
	history: History,
	today: number,
	includeNew: boolean
): OpeningMove[][] {
	const days = dueDaysOf([opening], history);
	const isDue = (key = '') => (days.get(key) ?? Infinity) <= today;
	const wanted = [...days].filter(([key, day]) => isDue(key) || (includeNew && day === undefined));
	const left = new Set(wanted.map(([key]) => key));
	const isLeft = (key: string | undefined) => key !== undefined && left.has(key);

	const keys = cardKeys(opening);
	const chosen: { index: number; length: number; due: boolean }[] = [];
	while (left.size > 0) {
		const counts = keys.map((line) => new Set(line.filter(isLeft)).size);
		const index = counts.indexOf(Math.max(...counts));
		const line = keys[index];
		const end = line.findLastIndex(isLeft) + 1;
		// The opponent's last reply isn't worth cutting off.
		const length = line.slice(end).some((key) => key !== undefined) ? end : line.length;
		chosen.push({ index, length, due: line.slice(0, end).some(isDue) });
		for (const key of line) if (key !== undefined) left.delete(key);
	}
	return chosen
		.sort((a, b) => Number(b.due) - Number(a.due) || a.index - b.index)
		.map(({ index, length }) => opening.lines[index].slice(0, length));
}

/** Makes an opening's moves new again. */
export function forget(history: History, opening: Opening): History {
	const forgotten = new Set(cardKeys(opening).flat());
	return Object.fromEntries(Object.entries(history).filter(([key]) => !forgotten.has(key)));
}
