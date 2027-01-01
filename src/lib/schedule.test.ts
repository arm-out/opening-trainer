import { describe, expect, it } from 'vitest';
import { type Opening, parseOpening } from '#lib/opening.ts';
import {
	addMiss,
	addReview,
	cardKeys,
	cardsIn,
	dayOf,
	dueDay,
	dueDaysOf,
	type History,
	forget,
	linesToStudy
} from '#lib/schedule.ts';

const TODAY = 20_000;

function opening(moves: string, headers = ''): Opening {
	const parsed = parseOpening(`${headers}\n\n${moves}`);
	if (!parsed) throw new Error('No opening');
	return parsed;
}

const sansOf = (lines: Opening['lines']) =>
	lines.map((line) => line.map(({ san }) => san).join(' '));

/** Grades these moves of the opening, given as notation, today. */
function grade(subject: Opening, sans: string[], right: boolean, history: History = {}): History {
	for (const [index, line] of subject.lines.entries()) {
		for (const [ply, { san }] of line.entries()) {
			const key = cardKeys(subject)[index][ply];
			if (key && sans.includes(san)) history = addReview(history, key, TODAY, right);
		}
	}
	return history;
}

/** Reviews one move whenever it's due and returns the days in between. */
function intervals(grades: string): number[] {
	let history: History = {};
	let day = TODAY;
	return [...grades].map((mark) => {
		history = addReview(history, 'move', day, mark === '+');
		// A missed move is played again until it's right.
		if (mark === '-') history = addReview(history, 'move', day, true);
		const due = dueDay(history.move) ?? day;
		const interval = due - day;
		day = due;
		return interval;
	});
}

describe('scheduling', () => {
	it('waits longer after every success, up to a year', () => {
		const days = intervals('++++++++');
		expect(days.slice(0, 4)).toEqual([...days.slice(0, 4)].sort((a, b) => a - b));
		expect(days[0]).toBeGreaterThan(1);
		expect(days.at(-1)).toBe(365);
	});

	it('brings a missed move back the next day, and sooner than before afterwards', () => {
		expect(intervals('-')).toEqual([1]);
		const days = intervals('+++-+');
		expect(days[3]).toBeLessThan(days[2] / 5);
		expect(days[4]).toBeLessThan(days[2]);
	});

	it('only counts the first try of the day', () => {
		const right = addReview({}, 'move', TODAY, true);
		expect(addReview(right, 'move', TODAY, true)).toBe(right);
		expect(addReview(right, 'move', TODAY, false)).toBe(right);
		expect(addReview(right, 'move', TODAY + 1, true).move).toHaveLength(2);
	});

	it('keeps a missed move due until it is played right, then waits a day', () => {
		const missed = addReview({}, 'move', TODAY, false);
		expect(dueDay(missed.move)).toBe(TODAY);
		expect(addReview(missed, 'move', TODAY, false)).toBe(missed);
		const fixed = addReview(missed, 'move', TODAY, true);
		expect(dueDay(fixed.move)).toBe(TODAY + 1);
		expect(addReview(fixed, 'move', TODAY, true)).toBe(fixed);
	});

	it('makes a move due that was missed in a game, once', () => {
		const learned = addReview({}, 'move', TODAY - 10, true);
		const missed = addMiss(learned, 'move', TODAY - 3, TODAY);
		expect(dueDay(missed.move)).toBe(TODAY);
		expect(dueDay(addMiss({}, 'move', TODAY - 3, TODAY).move)).toBe(TODAY);
		const fixed = addReview(missed, 'move', TODAY, true);
		expect(addMiss(fixed, 'move', TODAY - 3, TODAY + 1)).toBe(fixed);
	});

	it("doesn't count a miss in a game from before the last review", () => {
		const reviewed = addReview({}, 'move', TODAY - 2, true);
		expect(addMiss(reviewed, 'move', TODAY - 2, TODAY)).toBe(reviewed);
		expect(addMiss(reviewed, 'move', TODAY - 1, TODAY)).not.toBe(reviewed);
	});

	it('starts a new day at 4 in the morning', () => {
		const evening = dayOf(new Date(2026, 11, 29, 23));
		expect(dayOf(new Date(2026, 11, 30, 3, 59))).toBe(evening);
		expect(dayOf(new Date(2026, 11, 30, 4))).toBe(evening + 1);
		expect(dayOf(new Date(2027, 0, 1, 12))).toBe(evening + 3);
	});

	it("doesn't schedule moves that haven't been played", () => {
		expect(dueDay(undefined)).toBeUndefined();
		const days = dueDaysOf([opening('1. e4 e5 2. Nf3 *')], {});
		expect([...days.values()]).toEqual([undefined, undefined]);
	});
});

describe('cards', () => {
	it("skips the opponent's moves and sets moves given away by an arrow apart", () => {
		const subject = opening('1. e4 e5 2. Nf3 (2. f4 exf4 3. Nf3) *');
		const kind = (key?: string) => key && (key.endsWith(' shown') ? 'shown' : 'found');
		expect(cardKeys(subject).map((line) => line.map(kind))).toEqual([
			['found', undefined, 'shown'],
			['found', undefined, 'shown', undefined, 'found']
		]);
	});

	it('shares a move between lines and openings, whatever the move order', () => {
		const one = opening('1. Nf3 Nf6 2. Nc3 Nc6 3. e4 *');
		const other = opening('1. Nc3 Nc6 2. Nf3 Nf6 3. e4 *');
		const history = grade(one, ['e4'], false);
		expect([...dueDaysOf([other], history).values()]).toEqual([undefined, undefined, TODAY]);
		expect(dueDaysOf([one, other], history).size).toBe(5);
	});
});

describe('cardsIn', () => {
	it('finds the moves of every opening in a position, by any move order', () => {
		const one = opening('1. e4 e5 2. Nf3 Nc6 3. Bb5 *');
		const other = opening('1. Nf3 Nc6 2. e4 e5 3. Bc4 (3. d4) *');
		const position = one.lines[0][3].after;
		const moves = cardsIn(position, [one, other]).map((key) => key.split(' ').slice(4).join(' '));
		expect(moves).toEqual(['f1b5', 'f1c4 shown', 'd2d4 shown']);
		expect(cardsIn(one.lines[0][4].after, [one, other])).toEqual([]);
	});
});

describe('lines to study', () => {
	const subject = opening(
		'1. e4 e5 (1... c5 2. Nf3 d6 3. d4 cxd4) (1... e6 2. d4 d5 3. Nc3) 2. Nf3 Nc6 3. Bb5 *'
	);
	const study = (history: History, day: number, includeNew: boolean) =>
		sansOf(linesToStudy(subject, history, day, includeNew));

	it('plays a new opening in full, in the order of the PGN', () => {
		const everything = sansOf(subject.lines);
		expect(everything).toHaveLength(3);
		expect(study({}, TODAY, true)).toEqual(everything);
		expect(study({}, TODAY, false)).toEqual([]);
	});

	it('includes every line where the user has several moves', () => {
		const forked = opening('1. e4 e5 2. Nf3 (2. f4) (2. Nc3) *');
		expect(linesToStudy(forked, {}, TODAY, true)).toHaveLength(3);
	});

	it('covers shared due moves once and stops at the last one', () => {
		const three = grade(subject, ['e4', 'Bb5', 'Nc3'], true);
		expect(study(three, TODAY, false)).toEqual([]);
		expect(study(three, TODAY + 10, false)).toEqual(['e4 e5 Nf3 Nc6 Bb5', 'e4 e6 d4 d5 Nc3']);
		expect(study(grade(subject, ['e4'], true), TODAY + 10, false)).toEqual(['e4']);
	});

	it("keeps the opponent's last reply", () => {
		expect(study(grade(subject, ['d4'], false), TODAY, false)).toContain('e4 c5 Nf3 d6 d4 cxd4');
	});

	it('puts lines with due moves before new ones', () => {
		const lines = study(grade(subject, ['Nc3'], false), TODAY, true);
		expect(lines).toHaveLength(3);
		expect(lines[0]).toBe('e4 e6 d4 d5 Nc3');
	});

	it('has nothing left once every move was played right, until it is forgotten', () => {
		const all = grade(subject, ['e4', 'Nf3', 'Bb5', 'd4', 'Nc3'], true);
		expect(study(all, TODAY, true)).toEqual([]);
		expect(study(forget(all, subject), TODAY, true)).toHaveLength(3);
		expect(forget({ other: [[TODAY, 3]] }, subject)).toHaveProperty('other');
	});
});
