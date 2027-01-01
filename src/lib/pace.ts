import type { Color } from 'chessops/types';
import type { OpeningMove } from '#lib/opening.ts';
import { isMistake, type Verdict } from '#lib/review.ts';

/** The clock in a live game, in seconds. */
export interface Clocks {
	/** What each side started with. */
	base: number;
	/** What each move added. */
	increment: number;
	/** What the player had left after each move, including what it added. */
	left: number[];
}

export const PACES = {
	quick: { name: 'Quick moves', comment: 'Rushed', meaning: 'Under a quarter of the usual time' },
	steady: { name: 'Normal pace', comment: '', meaning: 'Around the time there is for a move' },
	long: { name: 'Long thinks', comment: 'Long think', meaning: 'Over three times the usual time' },
	low: {
		name: 'Low on time',
		comment: 'Low on time',
		meaning: 'Less than a tenth of the clock left'
	}
} as const;

export type Pace = keyof typeof PACES;

/** How long a move took, in seconds. */
export interface MoveTime {
	spent: number;
	/** What was left on the clock before the move. */
	left: number;
	pace: Pace;
}

/** How many moves were played at each pace, and how many of them were mistakes. */
export type PaceCounts = Partial<Record<Pace, { moves: number; mistakes: number }>>;

/** Games usually take about this many moves. */
const USUAL_MOVES = 40;

/** Reads the clock from a PGN. Daily games don't have one that says much. */
export function parseClocks(
	pgn: string,
	timeControl: string | undefined,
	moveCount: number
): Clocks | undefined {
	const match = timeControl?.match(/^(\d+)(?:\+(\d+(?:\.\d+)?))?$/);
	if (!match) return undefined;
	const left = [...pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)].map(
		([, hours, minutes, seconds]) => Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
	);
	if (left.length !== moveCount) return undefined;
	return { base: Number(match[1]), increment: Number(match[2] ?? 0), left };
}

export function timeOf(clocks: Clocks | undefined, ply: number): MoveTime | undefined {
	if (!clocks || ply >= clocks.left.length) return undefined;
	const { base, increment } = clocks;
	const left = clocks.left[ply - 2] ?? base;
	const spent = Math.max(left + increment - clocks.left[ply], 0);
	return { spent, left, pace: paceOf(spent, left, clocks) };
}

function paceOf(spent: number, left: number, { base, increment }: Clocks): Pace {
	if (left < base / 10) return 'low';
	const usual = base / USUAL_MOVES + increment;
	if (spent < usual / 4) return 'quick';
	return spent > usual * 3 ? 'long' : 'steady';
}

/** Counts one side's moves, apart from the ones that took no thought. */
export function countPaces(
	clocks: Clocks,
	moves: OpeningMove[],
	verdicts: (Verdict | undefined)[],
	side: Color
): PaceCounts {
	const counts: PaceCounts = {};
	for (const [ply, { color }] of moves.entries()) {
		const label = verdicts[ply]?.label;
		const time = timeOf(clocks, ply);
		if (color !== side || !time || !label || label === 'prep' || label === 'forced') continue;
		const count = (counts[time.pace] ??= { moves: 0, mistakes: 0 });
		count.moves += 1;
		if (isMistake(label)) count.mistakes += 1;
	}
	return counts;
}

export interface PaceRow {
	pace: Pace;
	moves: number;
	mistakes: number;
	/** Mistakes per 40 moves. */
	rate: number;
}

/** With fewer moves than this at a pace, the rate says too little. */
const MIN_MOVES = 40;

/** Adds up several games. There's nothing to compare with fewer than two rows. */
export function comparePaces(games: (PaceCounts | undefined)[]): PaceRow[] {
	const rows = (Object.keys(PACES) as Pace[])
		.map((pace) => {
			const sum = (key: 'moves' | 'mistakes') =>
				games.reduce((total, counts) => total + (counts?.[pace]?.[key] ?? 0), 0);
			const moves = sum('moves');
			const mistakes = sum('mistakes');
			return { pace, moves, mistakes, rate: (mistakes / moves) * 40 };
		})
		.filter(({ moves }) => moves >= MIN_MOVES);
	return rows.length > 1 ? rows : [];
}

/** For example "2.4 s" or "1 min 5 s". */
function formatSpent(seconds: number): string {
	if (seconds < 9.95) return `${seconds.toFixed(1)} s`;
	const whole = Math.round(seconds);
	if (whole < 60) return `${whole} s`;
	const rest = whole % 60;
	return `${Math.floor(whole / 60)} min${rest > 0 ? ` ${rest} s` : ''}`;
}

/** Like on a clock, for example "4:07". */
function formatLeft(seconds: number): string {
	const whole = Math.floor(seconds);
	const pad = (number: number) => String(number).padStart(2, '0');
	const hours = Math.floor(whole / 3600);
	const minutes = Math.floor(whole / 60) % 60;
	return `${hours > 0 ? `${hours}:${pad(minutes)}` : minutes}:${pad(whole % 60)}`;
}

export const describeTime = ({ spent, left }: MoveTime) =>
	`${formatSpent(spent)}, with ${formatLeft(left)} left`;
