import { attacks, between } from 'chessops/attacks';
import type { Position } from 'chessops/chess';
import { SquareSet } from 'chessops/squareSet';
import type { Color, Role, Square, SquareName } from 'chessops/types';
import { makeSquare, opposite, squareRank } from 'chessops/util';
import { bestPrize, exchange, pass, valueOf } from '#lib/material.ts';
import type { OpeningMove } from '#lib/opening.ts';

export interface Target {
	role: Role;
	square: SquareName;
}

/** How a move wins something. The targets are the pieces it's aimed at. */
export interface Tactic {
	type:
		| 'takes'
		| 'takes-undefended'
		| 'fork'
		| 'pin'
		| 'attacks-pinned'
		| 'pinned-defender'
		| 'skewer'
		| 'discovered-attack'
		| 'discovered-check'
		| 'trap';
	/** Which move of the line it is. */
	index: number;
	label: string;
	targets: Target[];
}

/** What a side gains in a line, once the captures are over. */
export interface Win {
	/** In pawns, and below zero if it's a loss. */
	gain: number;
	/** What's left after leaving out even trades. */
	won: Role[];
	lost: Role[];
	/** Whether the gain comes from a pawn that became a queen. */
	promotes: boolean;
	/** How many moves it takes. */
	length: number;
	tactic?: Tactic;
}

/** A capture this small at the end of a line doesn't change what it's about. */
const PENDING = 2;

const sum = (roles: Role[]) => roles.reduce((total, role) => total + valueOf(role), 0);

/**
 * Counts what the side to move gets out of a line. What was taken just before can be included, if
 * that's part of the same trade.
 */
export function winIn(
	start: Position,
	line: OpeningMove[],
	{ gained = [], paid = [] }: { gained?: Role[]; paid?: Role[] } = {}
): Win {
	const side = start.turn;
	const won: Role[][] = [];
	const lost: Role[][] = [];
	let promoted = false;
	const gains = line.map((move, index) => {
		const taken = takenBy(line[index - 1]?.after ?? start, move);
		const { promotion } = move.move;
		const own = move.color === side;
		const gets = [...(taken ? [taken] : []), ...(promotion ? [promotion] : [])];
		const gives: Role[] = promotion ? ['pawn'] : [];
		won.push([...(won[index - 1] ?? gained), ...(own ? gets : gives)]);
		lost.push([...(lost[index - 1] ?? paid), ...(own ? gives : gets)]);
		promoted ||= own && promotion !== undefined;
		return sum(won[index]) - sum(lost[index]);
	});

	// A line can stop in the middle of a trade. What comes before that is certain.
	let end = line.length - ((line.length + 1) % 2);
	while (end > 0 && (bestPrize(line[end - 1].after)?.gain ?? 0) >= PENDING) end -= 2;
	if (end <= 0) {
		return {
			gain: sum(gained) - sum(paid),
			...withoutTrades(gained, paid),
			promotes: false,
			length: 0
		};
	}

	const gain = gains[end - 1];
	const settled = gains.findIndex(
		(other, index) => other === gain && index % 2 === 0 && !line[index + 1]?.capture
	);
	const last = settled === -1 || settled >= end ? end - 1 : settled;
	const left = withoutTrades(won[last], lost[last]);
	const length = last + 1;
	return {
		gain,
		...left,
		promotes: promoted && left.won.includes('queen'),
		length,
		tactic:
			gain > 1
				? findTactic(start, line, length)
				: gain === 1 && length === 1 && paid.length === 0
					? freePawn(start, line)
					: undefined
	};
}

/** Takes a pawn and nothing else. */
function freePawn(start: Position, [move]: OpeningMove[]): Tactic | undefined {
	const { to } = move.move;
	if (start.board.getRole(to) !== 'pawn' || exchange(start, to) < 1) return undefined;
	const targets: Target[] = [{ role: 'pawn', square: makeSquare(to) }];
	return { type: takesType(start, to), index: 0, label: move.label, targets };
}

/** Whether a line ends in mate by a rook or queen against a king behind its own pawns. */
export function isBackRankMate(line: OpeningMove[]): boolean {
	const position = line.at(-1)?.after;
	if (!position?.isCheckmate()) return false;
	const side = position.turn;
	const king = position.board.kingOf(side);
	if (king === undefined || squareRank(king) !== (side === 'white' ? 0 : 7)) return false;
	const ahead = [7, 8, 9]
		.map((step) => king + (side === 'white' ? step : -step))
		.filter((square) => Math.abs((square % 8) - (king % 8)) <= 1);
	return (
		ahead.every((square) => position.board[side].has(square)) &&
		[...position.ctx().checkers].some((square) => squareRank(square) === squareRank(king))
	);
}

/** The piece a move takes. */
export function takenBy(before: Position, { move, capture }: OpeningMove): Role | undefined {
	// Taking en passant is the one capture that lands on an empty square.
	return capture ? (before.board.getRole(move.to) ?? 'pawn') : undefined;
}

/** Leaves out pieces of the same worth that both sides lost. */
function withoutTrades(won: Role[], lost: Role[]): { won: Role[]; lost: Role[] } {
	const left = [...won];
	const given: Role[] = [];
	// The same kind goes first, so that it isn't used up by a knight for a bishop.
	const others = lost.filter((role) => {
		const index = left.indexOf(role);
		if (index !== -1) left.splice(index, 1);
		return index === -1;
	});
	for (const role of others) {
		const index = left.findIndex((other) => valueOf(other) === valueOf(role));
		if (index === -1) given.push(role);
		else left.splice(index, 1);
	}
	const byValue = (a: Role, b: Role) => valueOf(b) - valueOf(a);
	return { won: left.sort(byValue), lost: given.sort(byValue) };
}

/** One of a side's moves in a line, with what came before and what it led to. */
interface Step {
	side: Color;
	before: Position;
	move: OpeningMove;
	after: Position;
	reply: OpeningMove | undefined;
	/** The side's next move, if it takes something. */
	next: OpeningMove | undefined;
}

/** Finds the first move that wins something by a known pattern, which the line has to bear out. */
function findTactic(start: Position, line: OpeningMove[], length: number): Tactic | undefined {
	for (let index = 0; index < length; index += 2) {
		const move = line[index];
		const next = index + 2 < length ? line[index + 2] : undefined;
		const step: Step = {
			side: start.turn,
			before: line[index - 1]?.after ?? start,
			move,
			after: move.after,
			reply: line[index + 1],
			next: next?.capture ? next : undefined
		};
		for (const find of [pinnedDefender, takes, fork, skewer, discovery, pin, trap]) {
			const found = find(step, index);
			if (found) {
				const targets = found.squares.flatMap((square) => {
					const role = (found.on ?? step.after).board.getRole(square);
					return role ? [{ role, square: makeSquare(square) }] : [];
				});
				return { type: found.type, index, label: move.label, targets };
			}
		}
	}
	return undefined;
}

type Find = (
	step: Step,
	index: number
) =>
	| {
			type: Tactic['type'];
			squares: Square[];
			/** Where the targets stand, if that isn't the position after the move. */
			on?: Position;
	  }
	| undefined;

/** In pawns. */
export const WORTH_TAKING = 2;

/** Takes a piece that the opponent can't take back for free. Only counts right away. */
const takes: Find = ({ before, move }, index) => {
	const { to } = move.move;
	if (index > 0 || !move.capture || exchange(before, to) < WORTH_TAKING) return undefined;
	return { type: takesType(before, to), squares: [to], on: before };
};

/** Takes a piece that's only guarded by one that is pinned to its king. */
const pinnedDefender: Find = ({ before, move, after, side }) => {
	const { to } = move.move;
	const taken = before.board.getRole(to);
	if (!move.capture || !taken || valueOf(taken) < WORTH_TAKING) return undefined;
	const canTakeBack = [...after.allDests().values()].some((dests) => dests.has(to));
	if (canTakeBack) return undefined;
	const king = after.board.kingOf(after.turn);
	const defenders = [...after.kingAttackers(to, opposite(side), after.board.occupied)].filter(
		(square) => square !== king
	);
	const { blockers, checkers } = after.ctx();
	if (defenders.length === 0 || checkers.nonEmpty()) return undefined;
	if (!defenders.every((square) => blockers.has(square))) return undefined;
	return { type: 'pinned-defender', squares: [defenders[0]] };
};

/** Attacks two or more things with one piece, which then takes one of them. */
const fork: Find = ({ move, after, side, reply, next }) => {
	const at = move.move.to;
	const piece = after.board.get(at);
	if (!piece || piece.role === 'king' || next?.move.from !== at || reply?.move.to === at) {
		return undefined;
	}
	const targets = [...after.board[opposite(side)].intersect(attacksFrom(after, at))].filter(
		(square) => {
			const role = after.board.getRole(square);
			if (!role || role === 'pawn') return false;
			return role === 'king' || valueOf(role) > valueOf(piece.role) || !isDefended(after, square);
		}
	);
	if (targets.length < 2 || !targets.includes(next.move.to)) return undefined;
	const worth = (square: Square) => {
		const role = after.board.getRole(square);
		return !role || role === 'king' ? Infinity : valueOf(role);
	};
	return { type: 'fork', squares: targets.sort((a, b) => worth(b) - worth(a)) };
};

/** Attacks a piece that has to move away from a less valuable one behind it. */
const skewer: Find = ({ move, after, reply, next }) => {
	const at = move.move.to;
	if (!isSlider(after, at) || !reply || next?.move.from !== at) return undefined;
	const front = reply.move.from;
	const behind = next.move.to;
	if (!between(at, behind).has(front) || reply.move.to === behind) return undefined;
	const roles = [front, behind].map((square) => after.board.getRole(square));
	const [first, second] = roles;
	if (!first || !second || second === 'pawn') return undefined;
	if (first !== 'king' && valueOf(first) <= valueOf(second)) return undefined;
	return { type: 'skewer', squares: [front, behind] };
};

/** Moves out of the way of another piece's attack. */
const discovery: Find = ({ move, after, side, next }) => {
	if (!next) return undefined;
	const { from, to } = move.move;
	const target = next.move.to;
	const role = after.board.getRole(target);
	if (!role || role === 'pawn' || after.board[side].has(target)) return undefined;
	const { checkers } = after.ctx();
	if (next.move.from === to && checkers.nonEmpty() && !checkers.has(to)) {
		return { type: 'discovered-check', squares: [target] };
	}
	const attacker = next.move.from;
	if (attacker === to || !isSlider(after, attacker)) return undefined;
	if (!between(attacker, target).has(from)) return undefined;
	if (!attacksFrom(after, attacker).has(target)) return undefined;
	return { type: 'discovered-attack', squares: [target] };
};

/** Wins a piece that can't move away, because its king or queen is behind it. */
const pin: Find = ({ before, move, after, side, reply, next }) => {
	if (!next) return undefined;
	// A pinned piece can still take the one that pins it.
	const pinned = reply?.move.to === next.move.to ? reply.move.from : next.move.to;
	if (reply?.move.from === pinned && !after.board[side].has(reply.move.to)) return undefined;
	const role = after.board.getRole(pinned);
	if (!role || role === 'pawn' || !after.board[opposite(side)].has(pinned)) return undefined;
	const behind = pinnedTo(after, pinned, side);
	if (behind === undefined) return undefined;
	if (pinnedTo(before, pinned, side) === undefined)
		return { type: 'pin', squares: [pinned, behind] };
	const attacks = attacksFrom(after, move.move.to).has(pinned);
	return attacks ? { type: 'attacks-pinned', squares: [pinned] } : undefined;
};

/** Attacks a piece that loses out wherever it goes. */
const trap: Find = ({ move, after, side, reply, next }) => {
	if (!next || !reply || after.isCheck()) return undefined;
	const taken = next.move.to;
	const square = reply.move.to === taken ? reply.move.from : taken;
	const role = after.board.getRole(square);
	if (!role || role === 'pawn' || role === 'king' || after.board[side].has(square))
		return undefined;
	if (!attacksFrom(after, move.move.to).has(square)) return undefined;
	if (exchange(pass(after), square) < WORTH_TAKING) return undefined;
	for (const to of after.dests(square)) {
		const moved = after.clone();
		const paid = after.board.getRole(to);
		moved.play({ from: square, to });
		if (exchange(moved, to) - (paid ? valueOf(paid) : 0) < WORTH_TAKING) return undefined;
	}
	return { type: 'trap', squares: [square] };
};

const takesType = (before: Position, square: Square) =>
	isDefended(before, square) ? 'takes' : 'takes-undefended';

const SLIDERS: (Role | undefined)[] = ['bishop', 'rook', 'queen'];

const isSlider = ({ board }: Position, square: Square) => SLIDERS.includes(board.getRole(square));

const isDefended = (position: Position, square: Square) => {
	const color = position.board.getColor(square);
	return color && position.kingAttackers(square, color, position.board.occupied).nonEmpty();
};

/** The squares that the piece on a square attacks or guards. */
export function attacksFrom({ board }: Position, square: Square) {
	const piece = board.get(square);
	return piece ? attacks(piece, square, board.occupied) : SquareSet.empty();
}

/** The king, or a more valuable piece, that a piece would leave open to a side's attack. */
function pinnedTo(position: Position, square: Square, side: Color): Square | undefined {
	const { board } = position;
	const role = board.getRole(square);
	if (!role) return undefined;
	const without = board.occupied.without(square);
	for (const from of board[side]) {
		const piece = board.get(from);
		if (!piece || !isSlider(position, from)) continue;
		if (!attacks(piece, from, board.occupied).has(square)) continue;
		const revealed = attacks(piece, from, without)
			.diff(attacks(piece, from, board.occupied))
			.intersect(board[opposite(side)]);
		for (const behind of revealed) {
			const other = board.getRole(behind);
			if (other === 'king' || (other && valueOf(other) > valueOf(role))) return behind;
		}
	}
	return undefined;
}
