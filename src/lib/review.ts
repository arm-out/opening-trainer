import type { Position } from 'chessops/chess';
import type { Color } from 'chessops/types';
import { makeSquare } from 'chessops/util';
import type { Evaluation, Score } from '#lib/engine.ts';
import { bestPrize, exchange, pass, valueOf } from '#lib/material.ts';
import type { OpeningMove } from '#lib/opening.ts';
import {
	findMerit,
	findPurpose,
	findReason,
	type Merit,
	type Purpose,
	type Reason
} from '#lib/reasons.ts';
import { takenBy, type Target } from '#lib/tactics.ts';

/** From best to worst, apart from the first two, which say nothing about how good the move is. */
export const LABELS = [
	'prep',
	'forced',
	'brilliant',
	'great',
	'best',
	'excellent',
	'good',
	'inaccuracy',
	'miss',
	'mistake',
	'blunder'
] as const;

export type Label = (typeof LABELS)[number];

export interface Verdict {
	label: Label;
	/** How many percentage points of winning chances the move gave away. */
	loss: number;
	/** Why it was bad. */
	reason?: Reason;
	/** What the better move would have done, if the reason doesn't say it. */
	purpose?: Purpose;
	/** Why it was great or brilliant. */
	merit?: Merit;
}

/** Whether a move is worth looking back at. */
export const isMistake = (label: Label | undefined) =>
	label === 'miss' || label === 'mistake' || label === 'blunder';
export const hasBetterMove = (label: Label | undefined) =>
	label === 'inaccuracy' || isMistake(label);

/** The most a move can lose to still get its label, in percentage points of winning chances. */
const EXCELLENT = 2;
export const GOOD = 5;
const INACCURACY = 10;
const MISTAKE = 20;

/** A great move is this much better than any other. */
const ONLY_MOVE = 10;
/** A brilliant move gives up at least this many pawns' worth, without being lost or won anyway. */
const SACRIFICE = 2;
const NOT_LOST = 45;
const ALREADY_WON = 90;
/** The chances of the side to move, from 0 to 100. This is Lichess's formula. */
export function winningChances(score: Score): number {
	// Being mated already is "mate 0".
	if ('mate' in score) return score.mate > 0 ? 100 : 0;
	return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.cp)) - 1);
}

/** White's chances, from a score for the side to move. */
export function whiteChances(score: Score, turn: Color): number {
	return turn === 'white' ? winningChances(score) : 100 - winningChances(score);
}

/** Written from White's side, like "+1.3", "−0.4" or "#−3" for a mate by Black. */
export function formatScore(score: Score, turn: Color): string {
	const side = turn === 'white' ? 1 : -1;
	if ('mate' in score) {
		if (score.mate === 0) return turn === 'white' ? '0–1' : '1–0';
		return `#${score.mate * side < 0 ? '−' : ''}${Math.abs(score.mate)}`;
	}
	const pawns = ((score.cp * side) / 100).toFixed(1);
	if (Number(pawns) === 0) return '0.0';
	return pawns.startsWith('-') ? pawns.replace('-', '−') : `+${pawns}`;
}

/** What the rules say about a finished game, which an engine has nothing to say about. */
export function finalEvaluation(position: Position): Evaluation | undefined {
	if (position.isCheckmate()) return { depth: 0, lines: [{ score: { mate: 0 }, moves: [] }] };
	if (position.isStalemate() || position.isInsufficientMaterial()) {
		return { depth: 0, lines: [{ score: { cp: 0 }, moves: [] }] };
	}
	return undefined;
}

/** The move as an engine writes it. */
export const toUci = ({ from, to, move }: OpeningMove) =>
	from + to + (move.promotion ? (move.promotion === 'knight' ? 'n' : move.promotion[0]) : '');

export interface Context {
	start: Position;
	moves: OpeningMove[];
	/** One for the start and one after each move. They can come in any order. */
	evaluations: (Evaluation | undefined)[];
	/** How many of the moves are in the repertoire. */
	prepLength: number;
}

/** Judges a move, once the positions before and after it have been evaluated. */
export function judge(context: Context, ply: number): Verdict | undefined {
	const { start, moves, evaluations, prepLength } = context;
	const [best, second] = evaluations[ply]?.lines ?? [];
	const [reply] = evaluations[ply + 1]?.lines ?? [];
	if (!best || !reply) return undefined;

	const move = moves[ply];
	const before = moves[ply - 1]?.after ?? start;
	const isBest = best.moves[0] === toUci(move);
	const chances = winningChances(best.score);
	const chancesAfter = 100 - winningChances(reply.score);
	const loss = isBest ? 0 : Math.max(0, chances - chancesAfter);

	if (ply < prepLength) return { label: 'prep', loss };
	if (!hasChoice(before)) return { label: 'forced', loss: 0 };

	if (loss >= GOOD) {
		const played = { before, move, best, reply, previous: takenBefore(context, ply) };
		const reason = findReason(played);
		const purpose = findPurpose(played, reason);
		if (loss >= INACCURACY && isMiss(context, ply, chancesAfter)) {
			return { label: 'miss', loss, reason, purpose };
		}
		const label = loss < INACCURACY ? 'inaccuracy' : loss < MISTAKE ? 'mistake' : 'blunder';
		return { label, loss, reason, purpose };
	}

	const secondChances = second && winningChances(second.score);
	const merit = (gives?: Target) => {
		const line = { before, move, best, reply, previous: takenBefore(context, ply) };
		const only = second && onlyMoveFor(chancesAfter, winningChances(second.score));
		return findMerit(line, second, only, gives);
	};
	const wonAnyway = secondChances !== undefined && secondChances >= ALREADY_WON;
	if (isBest) {
		if (chancesAfter >= NOT_LOST && !wonAnyway && sacrificed(before, move) >= SACRIFICE) {
			const prize = bestPrize(move.after);
			const gives = prize && { role: prize.role, square: makeSquare(prize.square) };
			return { label: 'brilliant', loss, merit: merit(gives) };
		}
		const onlyMove = secondChances !== undefined && chances - secondChances >= ONLY_MOVE;
		// Taking something that's hanging or taking back is often the only good move, but easy to find.
		const previous = moves[ply - 1];
		const easy =
			exchange(before, move.move.to) > 0 ||
			(previous?.capture && previous.move.to === move.move.to);
		if (onlyMove && !easy) return { label: 'great', loss, merit: merit() };
		return { label: 'best', loss };
	}
	return { label: loss < EXCELLENT ? 'excellent' : 'good', loss };
}

/** A side is winning above this, and losing below the opposite. It's about 1.7 pawns. */
const WINNING = 65;

/** What's gone with any other move, from the chances with this one and with the next best. */
function onlyMoveFor(chances: number, otherwise: number) {
	if (chances > WINNING && otherwise <= WINNING) return 'winning';
	if (chances >= 100 - WINNING && otherwise < 100 - WINNING) return 'level';
	return undefined;
}

/** A game rarely has more turns than this that are worth a look. */
const MAX_MOMENTS = 5;

/** The mistakes by either side that turned the game, in order. Keeps the biggest ones. */
export function keyMoments(
	moves: OpeningMove[],
	evaluations: (Evaluation | undefined)[],
	verdicts: (Verdict | undefined)[]
): number[] {
	const standing = (index: number, turn: Color) => {
		const line = evaluations[index]?.lines[0];
		if (!line) return undefined;
		const chances = whiteChances(line.score, turn);
		return chances > WINNING ? 'white' : chances < 100 - WINNING ? 'black' : 'even';
	};
	return moves
		.map(({ color, after }, index) => ({
			index,
			loss: verdicts[index]?.loss ?? 0,
			turned:
				isMistake(verdicts[index]?.label) &&
				standing(index, color) !== standing(index + 1, after.turn)
		}))
		.filter(({ turned }) => turned)
		.sort((a, b) => b.loss - a.loss)
		.slice(0, MAX_MOMENTS)
		.map(({ index }) => index)
		.sort((a, b) => a - b);
}

/** Whether the opponent had just gone wrong, and the move only gave that back. */
function isMiss({ evaluations }: Context, ply: number, chancesAfter: number): boolean {
	const earlier = evaluations[ply - 1]?.lines[0];
	const current = evaluations[ply]?.lines[0];
	if (!earlier || !current) return false;
	const chancesEarlier = 100 - winningChances(earlier.score);
	return (
		winningChances(current.score) - chancesEarlier >= INACCURACY &&
		chancesAfter >= chancesEarlier - GOOD
	);
}

/** How much more the opponent can win after a move than before it, less what the move took. */
function sacrificed(before: Position, move: OpeningMove): number {
	if (before.isCheck()) return 0;
	const gainOf = (position: Position) => bestPrize(position)?.gain ?? 0;
	return gainOf(move.after) - gainOf(pass(before)) - captured(before, move);
}

function captured(before: Position, { move }: OpeningMove): number {
	const piece = before.board.get(move.to);
	return piece && piece.color !== before.turn ? valueOf(piece.role) : 0;
}

/** What the opponent took just before, and where. */
export function takenBefore(
	{ start, moves }: Pick<Context, 'start' | 'moves'>,
	ply: number
): Target | undefined {
	const previous = moves[ply - 1];
	const role = previous && takenBy(moves[ply - 2]?.after ?? start, previous);
	return role && { role, square: previous.to };
}

function hasChoice(position: Position): boolean {
	let count = 0;
	for (const dests of position.allDests().values()) count += dests.size();
	return count > 1;
}

/** How precisely a side played, from 0 to 100, after Lichess's formula. */
export function accuracyOf(
	side: Color,
	moves: OpeningMove[],
	verdicts: (Verdict | undefined)[]
): number | undefined {
	const scores = verdicts
		.filter((verdict, ply) => verdict && moves[ply].color === side)
		.map((verdict) => {
			const score = 103.1668 * Math.exp(-0.04354 * (verdict?.loss ?? 0)) - 3.1669 + 1;
			return Math.min(Math.max(score, 0), 100);
		});
	if (scores.length === 0) return undefined;
	const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
	// The harmonic mean makes a few very bad moves count for more.
	const harmonic = scores.length / scores.reduce((sum, score) => sum + 1 / Math.max(score, 1), 0);
	return (mean + harmonic) / 2;
}
