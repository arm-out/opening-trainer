import type { Color } from 'chessops/types';
import type { Evaluation } from '#lib/engine.ts';
import type { PaceCounts } from '#lib/pace.ts';
import { type Chance, findChance, type Reason } from '#lib/reasons.ts';
import {
	type Context,
	GOOD,
	hasBetterMove,
	isMistake,
	takenBefore,
	type Verdict,
	winningChances
} from '#lib/review.ts';

/** What goes wrong, by what was overlooked. */
export const MISTAKES = {
	threat: 'Overlooked a threat',
	danger: 'Moved into danger',
	guard: 'Moved a defender away',
	guarded: 'Took something guarded',
	attacked: 'Let a piece be attacked',
	later: 'Lost something a few moves on',
	attack: 'Missed an attack on a piece',
	win: 'Missed a longer win'
} as const;

export const TACTICS = {
	free: 'Free pieces and pawns',
	fork: 'Forks',
	pin: 'Pins',
	skewer: 'Skewers',
	discovered: 'Discovered attacks',
	trap: 'Trapped pieces',
	mate: 'Forced mates'
} as const;

export type MistakeKind = keyof typeof MISTAKES;
export type TacticKind = keyof typeof TACTICS;

/** One of the player's moves that says something about how they play. */
export type Moment = { ply: number } & (
	| { mistake: MistakeKind }
	/** The player found or missed it, or let the opponent have it. */
	| { tactic: TacticKind; outcome: 'found' | 'missed' | 'allowed' }
);

/** How many games to keep a digest of. Each takes a few hundred bytes. */
export const MAX_DIGESTS = 1000;

/** What's left of a game once it's been reviewed. It's small enough to keep for years. */
export interface Digest {
	player: string;
	speed: string;
	/** In milliseconds. */
	endedAt: number;
	accuracy: number | undefined;
	/** How many moves the player made outside the repertoire, and how many were mistakes. */
	moveCount: number;
	mistakeCount: number;
	/** How many of the mistakes can't be explained. */
	unexplained: number;
	moments: Moment[];
	/** Missing without a clock, and from older reviews. */
	paces?: PaceCounts;
	/** The numbers from the first search, if a longer one has changed them since. */
	progress?: Pick<Digest, 'accuracy' | 'moveCount' | 'mistakeCount'>;
}

const TACTIC_KINDS: Record<Chance['type'], TacticKind> = {
	takes: 'free',
	'takes-undefended': 'free',
	fork: 'fork',
	pin: 'pin',
	'attacks-pinned': 'pin',
	'pinned-defender': 'pin',
	skewer: 'skewer',
	'discovered-attack': 'discovered',
	'discovered-check': 'discovered',
	trap: 'trap',
	mate: 'mate'
};

/** Collects what one side's moves say about how they play. */
export function findMoments(
	context: Pick<Context, 'start' | 'moves' | 'evaluations'>,
	verdicts: (Verdict | undefined)[],
	side: Color
): Pick<Digest, 'moveCount' | 'mistakeCount' | 'unexplained' | 'moments'> {
	const moments: Moment[] = [];
	let moveCount = 0;
	let mistakeCount = 0;
	let unexplained = 0;
	/** What was missed on the move before, which is often still there. */
	let earlier: Chance | undefined;
	for (const [ply, { color }] of context.moves.entries()) {
		const verdict = verdicts[ply];
		if (color !== side || !verdict || verdict.label === 'prep' || verdict.label === 'forced') {
			continue;
		}
		moveCount += 1;
		const isMissed = hasBetterMove(verdict.label);
		const chance = chanceAt(context, ply);
		if (chance && !(earlier && isSame(earlier, chance))) {
			const outcome = isMissed ? 'missed' : 'found';
			moments.push({ ply, tactic: TACTIC_KINDS[chance.type], outcome });
		}
		earlier = isMissed ? chance : undefined;

		if (!isMistake(verdict.label)) continue;
		mistakeCount += 1;
		const allowed = allowedBy(verdict.reason);
		const mistake = mistakeIn(verdict.reason, chance !== undefined);
		if (allowed) moments.push({ ply, tactic: allowed, outcome: 'allowed' });
		if (mistake) moments.push({ ply, mistake });
		if (!allowed && !mistake && !chance) unexplained += 1;
	}
	return { moveCount, mistakeCount, unexplained, moments };
}

/**
 * A tactic that was there before a move. It only counts if no other move is nearly as good, which
 * doesn't depend on what was played. Otherwise the share that's found would be off.
 */
function chanceAt(
	context: Pick<Context, 'start' | 'moves' | 'evaluations'>,
	ply: number
): Chance | undefined {
	const [best, second]: Partial<Evaluation['lines']> = context.evaluations[ply]?.lines ?? [];
	if (!best || !second) return undefined;
	if (winningChances(best.score) - winningChances(second.score) < GOOD) return undefined;
	const before = context.moves[ply - 1]?.after ?? context.start;
	return findChance(before, best, takenBefore(context, ply));
}

const squaresOf = ({ targets }: Chance) => targets.map(({ square }) => square).join();

const isSame = (a: Chance, b: Chance) => a.type === b.type && squaresOf(a) === squaresOf(b);

function allowedBy(reason: Reason | undefined): TacticKind | undefined {
	if (reason?.type === 'allows-mate') return 'mate';
	const tactic = reason?.type === 'loses' ? reason.win.tactic : undefined;
	return tactic?.index === 0 ? TACTIC_KINDS[tactic.type] : undefined;
}

function mistakeIn(reason: Reason | undefined, hadChance: boolean): MistakeKind | undefined {
	switch (reason?.type) {
		case 'loses':
			switch (reason.cause?.type) {
				case 'already-threatened':
					return 'threat';
				case 'moved-into-attack':
				case 'moved-into-tactic':
					return 'danger';
				case 'took-guarded':
					return 'guarded';
				case 'stopped-guarding':
				case 'unblocked':
					return 'guard';
			}
			return reason.win.tactic?.index === 0 ? undefined : 'later';
		case 'allows-threat':
			return 'attacked';
		case 'misses-threat':
			return 'attack';
		case 'misses':
		case 'misses-mate':
			// It's among the tactics otherwise.
			return hadChance ? undefined : 'win';
	}
	return undefined;
}

/** A moment, and the game that it's from. */
export type Found = Moment & { url: string };

interface Row {
	name: string;
	/** What went wrong, latest game first. */
	moments: Found[];
}

export type MistakeRow = Row & { id: MistakeKind };

/** The kinds that came up too rarely to have a row of their own share one. */
export type TacticRow = Row & {
	id: TacticKind | 'other';
	found: number;
	missed: number;
	allowed: number;
};

/** With fewer examples than this it's a coincidence rather than a pattern. */
export const MIN_EXAMPLES = 3;

/** Adds up the games, most frequent first. Takes them latest first. */
export function countPatterns(games: [url: string, digest: Digest][]) {
	const all = games.flatMap(([url, { moments }]) => moments.map((moment) => ({ ...moment, url })));
	const mistakes = (Object.keys(MISTAKES) as MistakeKind[])
		.map((id): MistakeRow => ({
			id,
			name: MISTAKES[id],
			moments: all.filter((moment) => 'mistake' in moment && moment.mistake === id)
		}))
		.filter(({ moments }) => moments.length >= MIN_EXAMPLES)
		.sort((a, b) => b.moments.length - a.moments.length);
	const tacticRow = (id: TacticRow['id'], name: string, kinds: TacticKind[]): TacticRow => {
		const own = all.flatMap((moment) =>
			'tactic' in moment && kinds.includes(moment.tactic) ? [moment] : []
		);
		const count = (wanted: string) => own.filter(({ outcome }) => outcome === wanted).length;
		return {
			id,
			name,
			moments: own.filter(({ outcome }) => outcome !== 'found'),
			found: count('found'),
			missed: count('missed'),
			allowed: count('allowed')
		};
	};
	const isPattern = ({ found, missed, allowed }: TacticRow) =>
		found + missed + allowed >= MIN_EXAMPLES;
	const kinds = Object.keys(TACTICS) as TacticKind[];
	const isCommon = (kind: TacticKind) => isPattern(tacticRow(kind, '', [kind]));
	const rare = kinds.filter((kind) => !isCommon(kind));
	const tactics = [
		...kinds
			.filter(isCommon)
			.map((kind) => tacticRow(kind, TACTICS[kind], [kind]))
			.sort((a, b) => b.moments.length - a.moments.length),
		tacticRow('other', rare.length < kinds.length ? 'Other tactics' : 'Tactics of all kinds', rare)
	].filter(isPattern);
	const sum = (key: 'mistakeCount' | 'unexplained') =>
		games.reduce((total, [, digest]) => total + digest[key], 0);
	return {
		mistakes,
		tactics,
		mistakeCount: sum('mistakeCount'),
		unexplained: sum('unexplained')
	};
}
