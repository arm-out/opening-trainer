import { between } from 'chessops/attacks';
import type { Position } from 'chessops/chess';
import type { Role } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import type { EngineLine } from '#lib/engine.ts';
import { exchange, pass, valueOf } from '#lib/material.ts';
import { toMoves } from '#lib/moves.ts';
import { type OpeningMove, playMove } from '#lib/opening.ts';
import {
	attacksFrom,
	isBackRankMate,
	type Tactic,
	takenBy,
	type Target,
	type Win,
	winIn,
	WORTH_TAKING
} from '#lib/tactics.ts';

/** A win, and the notation of the moves it takes. */
interface WinningLine {
	win: Win;
	line: string[];
}

/** What a move attacks that it didn't before, or the mate that it threatens. */
export interface Threat {
	label: string;
	targets: Target[];
	mate?: string;
	/** Whether the piece that's attacked has to move. */
	moves: boolean;
}

/** What a move did to let the opponent win something. */
export type Cause =
	/** It was possible before the move too. */
	| { type: 'already-threatened' }
	/** It put the piece where this one can take it. */
	| { type: 'moved-into-attack'; by: Role }
	/** It put the piece where it's part of a fork, for example. */
	| { type: 'moved-into-tactic'; role: Role }
	| { type: 'took-guarded'; target: Target }
	| { type: 'stopped-guarding'; piece: Target; square: string }
	| { type: 'unblocked'; piece: Target };

/** Why a move was bad, as far as that can be told for certain. */
export type Reason =
	/** It lets the opponent force mate. */
	| { type: 'allows-mate'; moves: number; backRank: boolean }
	/** The player had a forced mate and doesn't anymore. */
	| { type: 'misses-mate'; moves: number; backRank: boolean }
	/** The opponent wins something with the best reply. */
	| ({ type: 'loses'; cause?: Cause } & WinningLine)
	/** The best move would have won something. */
	| ({ type: 'misses' } & WinningLine)
	/** The best reply, or the best move, attacks something. */
	| { type: 'allows-threat'; threat: Threat }
	| { type: 'misses-threat'; threat: Threat };

/** What a better move would have done. The pieces are the player's own, unless it says otherwise. */
export type Purpose =
	| { type: 'mates'; moves: number }
	| ({ type: 'wins' } & WinningLine)
	/** It doesn't move the piece that guards or blocks something. */
	| { type: 'keeps-guarding'; piece: Target; square: string }
	| { type: 'keeps-blocking'; piece: Target }
	/** It saves a piece that's under attack. */
	| { type: 'escapes' | 'guards' | 'blocks'; piece: Target }
	| { type: 'takes-attacker'; attacker: Role; piece: Target }
	| { type: 'takes-back'; by: Role }
	| { type: 'threatens'; threat: Threat }
	| { type: 'trades'; gives: Role; takes: Role };

/** Why a move was great or brilliant. */
export type Merit = { gives?: Target } & (
	| { type: 'mates'; moves: number }
	| ({ type: 'wins' } & WinningLine)
	/** The opponent can force mate after any other move. */
	| { type: 'avoids-mate' }
	/** The next best move loses something. */
	| ({ type: 'avoids-loss'; alternative: string } & WinningLine)
	| { type: 'only-move'; keeps: 'winning' | 'level' }
	/** It gives something up without getting worse. */
	| { type: 'sound' }
);

/** A move, and what the engine says about the positions before and after it. */
interface Played {
	before: Position;
	move: OpeningMove;
	best: EngineLine;
	reply: EngineLine;
	/** What the opponent took just before, and where. */
	previous: Target | undefined;
}

/** How much of a win in pieces has to show in the engine's score. */
const AGREEMENT = 0.5;
/** How much of an engine's line to trust. What comes later is often not what would be played. */
export const MAX_LINE = 8;
/** In pawns. A single one only counts if it can be taken right away. */
const WORTH_MENTIONING = 2;

export function findReason({ before, move, best, reply, previous }: Played): Reason | undefined {
	const replies = toMoves(move.after, reply.moves.slice(0, MAX_LINE));
	const instead = toMoves(before, best.moves.slice(0, MAX_LINE));
	if ('mate' in reply.score && reply.score.mate > 0) {
		return { type: 'allows-mate', moves: reply.score.mate, backRank: isBackRankMate(replies) };
	}
	if ('mate' in best.score && best.score.mate > 0) {
		return { type: 'misses-mate', moves: best.score.mate, backRank: isBackRankMate(instead) };
	}

	const given = givenFor(move, previous);
	const lost = winIn(move.after, replies, { gained: given, paid: takenIn(before, move) });
	const missed = winIn(before, instead, { paid: given });
	// Something that was lost anyway isn't this move's fault.
	const difference = lost.gain + missed.gain;
	if (difference >= 1 && agrees(best, { score: negate(reply) }, difference)) {
		if (isWorthMentioning(lost)) {
			const cause = findCause(before, move, replies, lost);
			return { type: 'loses', cause, ...winningLine(replies, lost) };
		}
		if (isWorthMentioning(missed)) return { type: 'misses', ...winningLine(instead, missed) };
	}

	const allowed = findThreat(move.after, replies);
	if (allowed) return { type: 'allows-threat', threat: allowed };
	const threat = findThreat(before, instead);
	return threat && { type: 'misses-threat', threat };
}

/** Takes what the next best move was, and what's gone without this one. */
export function findMerit(
	{ before, move, best, reply, previous }: Played,
	second: EngineLine | undefined,
	keeps: 'winning' | 'level' | undefined,
	gives: Target | undefined
): Merit | undefined {
	if ('mate' in reply.score && reply.score.mate <= 0) {
		return { type: 'mates', moves: -reply.score.mate, gives };
	}
	const sound = gives && { type: 'sound' as const, gives };
	if (!second) return sound;
	if ('mate' in second.score && second.score.mate < 0) return { type: 'avoids-mate', gives };

	const given = givenFor(move, previous);
	const line = [move, ...toMoves(move.after, reply.moves.slice(0, MAX_LINE - 1))];
	const win = winIn(before, line, { paid: given });
	const [other, ...others] = toMoves(before, second.moves.slice(0, MAX_LINE));
	const loss = other && winIn(other.after, others, { gained: given, paid: takenIn(before, other) });
	const difference = win.gain + (loss?.gain ?? 0);
	if (difference >= 1 && agrees(best, second, difference)) {
		if (isWorthMentioning(win)) return { type: 'wins', ...winningLine(line, win), gives };
		if (loss && isWorthMentioning(loss)) {
			const { label } = other;
			return { type: 'avoids-loss', alternative: label, ...winningLine(others, loss), gives };
		}
	}
	return keeps ? { type: 'only-move', keeps, gives } : sound;
}

/** What was lost just before, if the move takes back. That's part of the same trade. */
const givenFor = (move: OpeningMove, previous: Target | undefined): Role[] =>
	move.capture && previous?.square === move.to ? [previous.role] : [];

/** Finds out what the best move does that the one that was played doesn't. */
export function findPurpose(
	{ before, best, reply, previous }: Played,
	reason: Reason | undefined
): Purpose | undefined {
	// Those already say it.
	if (reason?.type.startsWith('misses')) return undefined;
	if ('mate' in best.score && best.score.mate > 0) return { type: 'mates', moves: best.score.mate };
	const line = toMoves(before, best.moves.slice(0, MAX_LINE));
	if (line.length === 0) return undefined;
	const [first, answer] = line;

	const win = winIn(before, line, { paid: givenFor(first, previous) });
	if (isWorthMentioning(win) && agrees(best, { score: negate(reply) }, win.gain)) {
		return { type: 'wins', ...winningLine(line, win) };
	}
	const saving = findSaving(before, first, reason?.type === 'loses' ? reason : undefined);
	if (saving) return saving;
	const role = before.board.getRole(first.move.from);
	if (!role) return undefined;
	if (first.capture && previous?.square === first.to) return { type: 'takes-back', by: role };
	const threat = findThreat(before, line);
	if (threat) return { type: 'threatens', threat };
	const taken = takenBy(before, first);
	const isTrade =
		taken !== undefined &&
		taken !== 'pawn' &&
		answer?.capture &&
		answer.to === first.to &&
		valueOf(taken) === valueOf(role);
	return isTrade ? { type: 'trades', gives: role, takes: taken } : undefined;
}

/** A mate that takes longer than this is found by playing well, not by spotting it. */
const MAX_MATE = 4;

export type Chance = Pick<Tactic, 'targets'> & { type: Tactic['type'] | 'mate' };

/** The tactic that the best move starts right away, if it wins something by one. */
export function findChance(
	before: Position,
	best: EngineLine,
	previous: Target | undefined
): Chance | undefined {
	if ('mate' in best.score && best.score.mate > 0) {
		return best.score.mate <= MAX_MATE ? { type: 'mate', targets: [] } : undefined;
	}
	const line = toMoves(before, best.moves.slice(0, MAX_LINE));
	const [first] = line;
	// Taking back is hardly a tactic.
	if (!first || givenFor(first, previous).length > 0) return undefined;
	const win = winIn(before, line);
	return isWorthMentioning(win) && win.tactic?.index === 0 ? win.tactic : undefined;
}

/** How a move saves a piece, preferably the one that was lost instead. */
function findSaving(
	before: Position,
	first: OpeningMove,
	lost: Extract<Reason, { type: 'loses' }> | undefined
): Purpose | undefined {
	const targets = lost?.win.tactic?.index === 0 ? lost.win.tactic.targets : [];
	const isSafe = ({ role, square }: Target) =>
		first.from !== square &&
		exchange(first.after, parseSquare(square)) < (role === 'pawn' ? 1 : WORTH_TAKING);

	const cause = lost?.cause;
	if (cause?.type === 'stopped-guarding' || cause?.type === 'unblocked') {
		const { piece } = cause;
		if (first.from === piece.square || !targets.every(isSafe)) return undefined;
		return cause.type === 'unblocked'
			? { type: 'keeps-blocking', piece }
			: { type: 'keeps-guarding', piece, square: cause.square };
	}

	if (before.isCheck()) return undefined;
	const threatened = pass(before);
	const others = [...before.board[before.turn]].flatMap((square) => {
		const role = before.board.getRole(square);
		return role && role !== 'pawn' ? [{ role, square: makeSquare(square) }] : [];
	});
	for (const piece of [...targets, ...others]) {
		const square = parseSquare(piece.square);
		const worth = piece.role === 'pawn' ? 1 : WORTH_TAKING;
		const isOwn = before.board[before.turn].has(square);
		if (!isOwn || exchange(threatened, square) < worth) continue;
		if (first.move.from === square) {
			if (exchange(first.after, first.move.to) < worth) return { type: 'escapes', piece };
			continue;
		}
		if (!isSafe(piece)) continue;
		const attackers = before.kingAttackers(square, threatened.turn, before.board.occupied);
		const to = first.move.to;
		const attacker = before.board.getRole(to);
		if (attacker && attackers.has(to)) return { type: 'takes-attacker', attacker, piece };
		if ([...attackers].some((from) => between(from, square).has(to))) {
			return { type: 'blocks', piece };
		}
		if (attacksFrom(first.after, to).has(square)) return { type: 'guards', piece };
	}
	return undefined;
}

const takenIn = (before: Position, move: OpeningMove): Role[] => {
	const taken = takenBy(before, move);
	return taken ? [taken] : [];
};

const winningLine = (moves: OpeningMove[], win: Win): WinningLine => ({
	win,
	line: moves.slice(0, win.length).map(({ label }) => label)
});

function isWorthMentioning({ gain, won, lost, tactic }: Win): boolean {
	const isPiece = won[0] !== 'pawn' && lost.every((role) => role === 'pawn');
	return gain >= WORTH_MENTIONING || (gain === 1 && (isPiece || tactic !== undefined));
}

const negate = ({ score }: EngineLine) =>
	'cp' in score ? { cp: -score.cp } : { mate: -score.mate };

/** Whether the engine's scores differ about as much as the pieces do. It sees further than those. */
function agrees(
	{ score }: Pick<EngineLine, 'score'>,
	{ score: other }: Pick<EngineLine, 'score'>,
	difference: number
): boolean {
	if (!('cp' in score && 'cp' in other)) return true;
	return (score.cp - other.cp) / 100 >= difference * AGREEMENT;
}

/** Finds what a line's first move newly attacks, if the line then does something about it. */
function findThreat(start: Position, [move, answer]: OpeningMove[]): Threat | undefined {
	// A check has to be answered, whatever else it attacks.
	if (!move || !answer || move.after.isCheck() || answer.move.to === move.move.to) {
		return undefined;
	}
	const { label, after } = move;
	const passed = pass(after);
	const mate = findMate(passed);
	if (mate) return { label, targets: [], mate, moves: false };

	const attacked = [...after.board[after.turn]].filter((square) => {
		const role = after.board.getRole(square);
		if (!role || role === 'pawn') return false;
		return (
			exchange(passed, square) >= WORTH_TAKING &&
			exchange(start, square) < WORTH_TAKING &&
			exchange(answer.after, square) < WORTH_TAKING
		);
	});
	const moves = attacked.includes(answer.move.from);
	// If one of them moves, that's the one that was in danger.
	const targets = (moves ? [answer.move.from] : attacked).flatMap((square) => {
		const role = after.board.getRole(square);
		return role ? [{ role, square: makeSquare(square) }] : [];
	});
	return targets.length > 0 ? { label, targets, moves } : undefined;
}

/** A move that mates right away. */
function findMate(position: Position): string | undefined {
	for (const [from, dests] of position.allDests()) {
		for (const to of dests) {
			const after = position.clone();
			after.play({ from, to });
			if (after.isCheckmate()) return playMove(position, { from, to }).san;
		}
	}
	return undefined;
}

/** Finds out what it was about a move that let the opponent win something. */
function findCause(
	before: Position,
	move: OpeningMove,
	replies: OpeningMove[],
	{ tactic, gain, length }: Win
): Cause | undefined {
	const [reply] = replies;
	const role = before.board.getRole(move.move.from);
	if (!role) return undefined;
	// Further on, too much depends on how the player answers.
	if (tactic?.index !== 0) return undefined;
	if (reply.to === move.to) {
		const taken = takenBy(before, move);
		if (taken) return { type: 'took-guarded', target: { role: taken, square: move.to } };
		const by = move.after.board.getRole(reply.move.from);
		return by && { type: 'moved-into-attack', by };
	}
	const isTaking = tactic.type === 'takes' || tactic.type === 'takes-undefended';
	const wasThere =
		!before.isCheck() &&
		(isTaking
			? exchange(pass(before), reply.move.to) >= Math.min(gain, WORTH_TAKING)
			: wasPossible(before, replies.slice(0, length), gain));
	if (wasThere) return { type: 'already-threatened' };
	if (tactic.targets.some(({ square }) => square === move.to)) {
		return { type: 'moved-into-tactic', role };
	}

	const { from } = move.move;
	const piece = { role, square: makeSquare(from) };
	const guards = (position: Position, square: number) =>
		attacksFrom(position, square).has(reply.move.to);
	if (guards(before, from) && !guards(move.after, parseSquare(move.to))) {
		return { type: 'stopped-guarding', piece, square: reply.to };
	}
	const lines = [
		between(reply.move.from, reply.move.to),
		...tactic.targets.map(({ square }) => between(reply.move.to, parseSquare(square)))
	];
	if (lines.some((line) => line.has(from))) return { type: 'unblocked', piece };
	return undefined;
}

/** Whether the opponent could have won as much with the same moves if it had been their turn. */
function wasPossible(before: Position, line: OpeningMove[], gain: number): boolean {
	const start = pass(before);
	const moves: OpeningMove[] = [];
	for (const { move } of line) {
		const position = moves.at(-1)?.after ?? start;
		if (!position.isLegal(move)) return false;
		moves.push(playMove(position, move));
	}
	return winIn(start, moves).gain >= Math.min(gain, WORTH_MENTIONING);
}
