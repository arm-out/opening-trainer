import type { Color, Role } from 'chessops/types';
import { opposite } from 'chessops/util';
import { valueOf } from '#lib/material.ts';
import type { Cause, Merit, Purpose, Reason, Threat } from '#lib/reasons.ts';
import type { Tactic, Win } from '#lib/tactics.ts';

interface Wording {
	/** Who the user is, to say "your" about their pieces. */
	user?: Color;
	/** Whether to keep the better move to oneself. */
	hint?: boolean;
}

/** Says why a move by this side was bad. */
export function explain(reason: Reason, color: Color, { user, hint }: Wording = {}): string {
	const other = color === 'white' ? 'Black' : 'White';
	if (reason.type === 'allows-mate' || reason.type === 'misses-mate') {
		const where = reason.backRank ? ' on the back rank' : '';
		return reason.type === 'allows-mate'
			? `It lets ${other} force mate${where} in ${reason.moves}.`
			: `It misses a forced mate${where} in ${reason.moves}.`;
	}

	if (reason.type === 'allows-threat') {
		const { threat } = reason;
		const mustMove = threat.moves ? ', which has to move' : '';
		return `${threat.label} ${describeThreat(threat, color === user ? 'your' : 'the')}${mustMove}.`;
	}
	if (reason.type === 'misses-threat') {
		if (hint) return 'It misses a move that makes a threat.';
		const { threat } = reason;
		return `It misses ${threat.label}, which ${describeThreat(threat, opposite(color) === user ? 'your' : 'the')}.`;
	}

	const { win } = reason;
	if (reason.type === 'misses') {
		if (hint) return `It misses a move that ${describeWin(win)}.`;
		const [first] = reason.line;
		const how = describeLine(reason, opposite(color) === user ? 'your' : 'the');
		return win.tactic && win.tactic.index > 0
			? `It misses ${first}. After that, ${win.tactic.label} ${how}.`
			: `It misses ${first}, which ${how}.`;
	}
	const { tactic } = win;
	const whose = color === user ? 'your' : 'the';
	const cause = reason.cause ? ` ${describeCause(reason.cause, color, user)}` : '';
	if (tactic) {
		const first = tactic.index === 0 ? '' : `After ${reason.line[0]}, `;
		return `${first}${tactic.label} ${describeLine(reason, whose)}.${cause}`;
	}
	if (win.promotes) return `It lets ${other} promote a pawn.${cause}`;
	return `It loses ${listWon(win)}${afterLine(reason.line)}.${cause}`;
}

/** Says what the best move does instead of a bad one, if that's known. */
export function describeBest(
	{ reason, purpose }: { reason?: Reason; purpose?: Purpose },
	color: Color,
	wording?: Wording
): string | undefined {
	if (reason?.type === 'misses') {
		return describePurpose({ ...reason, type: 'wins' }, color, wording);
	}
	if (reason?.type === 'misses-threat') {
		return describePurpose({ ...reason, type: 'threatens' }, color, wording);
	}
	if (reason?.type === 'misses-mate') {
		return describePurpose({ ...reason, type: 'mates' }, color, wording);
	}
	return purpose && describePurpose(purpose, color, wording);
}

/** Continues a sentence that starts with the better move. */
export function describePurpose(purpose: Purpose, color: Color, { user }: Wording = {}): string {
	const whose = color === user ? 'your' : 'the';
	const others = opposite(color) === user ? 'your' : 'the';
	switch (purpose.type) {
		case 'mates':
			return `forces mate in ${purpose.moves}`;
		case 'wins': {
			const isFirst = purpose.win.tactic?.index === 0;
			return isFirst ? describeLine(purpose, others) : describeWin(purpose.win);
		}
		case 'keeps-guarding':
			return `keeps ${whose} ${purpose.piece.role} guarding ${purpose.square}`;
		case 'keeps-blocking':
			return `keeps ${whose} ${purpose.piece.role} in the way`;
		case 'escapes':
			return `moves ${whose} ${purpose.piece.role} out of danger`;
		case 'guards':
			return `guards ${whose} ${purpose.piece.role} on ${purpose.piece.square}`;
		case 'blocks':
			return `blocks the attack on ${whose} ${purpose.piece.role}`;
		case 'takes-attacker':
			return `takes the ${purpose.attacker} that attacks ${whose} ${purpose.piece.role}`;
		case 'takes-back':
			return `takes back with the ${purpose.by}`;
		case 'threatens':
			return describeThreat(purpose.threat, others);
		case 'trades':
			return purpose.gives === purpose.takes
				? `trades ${purpose.gives}s`
				: `trades ${whose} ${purpose.gives} for ${others} ${purpose.takes}`;
	}
}

/** Says why a move by this side was great or brilliant. */
export function praise(merit: Merit, color: Color, { user }: Wording = {}): string {
	const side = color === 'white' ? 'White' : 'Black';
	const other = color === 'white' ? 'Black' : 'White';
	const { gives } = merit;
	const given = gives && `It gives up the ${gives.role} on ${gives.square}`;
	const before = given ? `${given}. ` : '';
	switch (merit.type) {
		case 'mates':
			if (merit.moves === 0) return `${before}It's checkmate.`;
			return given
				? `${given} to force mate in ${merit.moves}.`
				: `It forces mate in ${merit.moves}.`;
		case 'avoids-mate':
			return `${before}Anything else lets ${other} force mate.`;
		case 'avoids-loss':
			return `${before}The next best move, ${merit.alternative}, loses ${listWon(merit.win)}.`;
		case 'only-move': {
			const keeps = merit.keeps === 'winning' ? `keeps ${side} winning` : 'keeps the game level';
			return given ? `${given}, and only that ${keeps}.` : `It's the only move that ${keeps}.`;
		}
		case 'sound':
			return `${given} without getting worse.`;
		case 'wins': {
			const { tactic } = merit.win;
			const how = describeLine(merit, opposite(color) === user ? 'your' : 'the');
			if (tactic && tactic.index > 0) return `${before}Later, ${tactic.label} ${how}.`;
			return `${before}It ${how}${tactic ? '' : afterLine(merit.line)}.`;
		}
	}
}

const afterLine = (line: string[]) => (line.length > 1 ? ` after ${line.at(-1)}` : '');

const describeLine = ({ win }: { win: Win }, whose: string) =>
	win.tactic ? describe(win, win.tactic, whose) : describeWin(win);

function describeThreat({ targets, mate }: Threat, whose: string): string {
	if (mate) return `threatens mate with ${mate.replace('#', '')}`;
	const [target] = targets;
	if (targets.length > 1) return `attacks ${whose} ${listRoles(targets.map(({ role }) => role))}`;
	return `attacks ${whose} ${target.role} on ${target.square}`;
}

function describeCause(cause: Cause, color: Color, user: Color | undefined): string {
	const sides = { white: 'White', black: 'Black' };
	const player = color === user ? 'You' : sides[color];
	const whose = color === user ? 'Your' : 'The';
	switch (cause.type) {
		case 'already-threatened':
			return `${opposite(color) === user ? 'You were' : `${sides[opposite(color)]} was`} already threatening this.`;
		case 'moved-into-attack':
			return `${player} moved it to a square that the ${cause.by} covers.`;
		case 'moved-into-tactic':
			return `${player} moved the ${cause.role} into it.`;
		case 'took-guarded':
			return `The ${cause.target.role} it took on ${cause.target.square} was guarded.`;
		case 'stopped-guarding':
			return `${whose} ${cause.piece.role} on ${cause.piece.square} was guarding ${cause.square} before it moved.`;
		case 'unblocked':
			return `${whose} ${cause.piece.role} on ${cause.piece.square} was in the way before it moved.`;
	}
}

/** Continues a sentence that starts with the move. */
function describe(win: Win, { type, targets }: Tactic, whose: string): string {
	const [target] = targets;
	const roles = targets.map(({ role }) => role);
	const isAll = win.lost.length === 0 && win.won.length === 1 && win.won[0] === target.role;
	const wins = isAll ? 'wins it' : describeWin(win);
	switch (type) {
		case 'takes':
		case 'takes-undefended': {
			const undefended = type === 'takes-undefended' ? 'undefended ' : '';
			const taken = `takes ${whose} ${undefended}${target.role} on ${target.square}`;
			// A pawn more or less isn't worth a mention.
			const isRest = Math.abs(win.gain - valueOf(target.role)) > 1;
			return isRest ? `${taken} and ${describeWin(win)} in all` : taken;
		}
		case 'fork':
			return `forks ${whose} ${listRoles(roles)} and ${describeWin(win)}`;
		case 'skewer':
			return `skewers ${whose} ${listRoles(roles)} and ${describeWin(win)}`;
		case 'pin':
			return `pins ${whose} ${target.role} to the ${roles[1]} and ${wins}`;
		case 'attacks-pinned':
			return `attacks ${whose} pinned ${target.role} on ${target.square} and ${wins}`;
		case 'pinned-defender':
			return `${describeWin(win)}, because ${whose} ${target.role} on ${target.square} is pinned`;
		case 'discovered-attack':
			return `uncovers an attack on ${whose} ${target.role} and ${wins}`;
		case 'discovered-check':
			return `gives a discovered check and ${describeWin(win)}`;
		case 'trap':
			return `traps ${whose} ${target.role} on ${target.square} and ${wins}`;
	}
}

const describeWin = (win: Win) => (win.promotes ? 'leads to a new queen' : `wins ${listWon(win)}`);

/** Like "a queen for a rook". A rook for a knight or bishop is called the exchange. */
function listWon({ won, lost }: Win): string {
	const isExchange =
		won[0] === 'rook' && lost.length === 1 && (lost[0] === 'knight' || lost[0] === 'bishop');
	if (isExchange)
		return won.length > 1 ? `the exchange and ${countRoles(won.slice(1))}` : 'the exchange';
	return countRoles(won) + (lost.length > 0 ? ` for ${countRoles(lost)}` : '');
}

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const LIST = new Intl.ListFormat('en-GB');

function countRoles(roles: Role[]): string {
	return LIST.format(
		[...new Set(roles)].map((role) => {
			const count = roles.filter((other) => other === role).length;
			if (count > 1) return `${NUMBERS[count]} ${role}s`;
			return role === 'queen' ? 'the queen' : `a ${role}`;
		})
	);
}

/** Like "king and two rooks". */
const listRoles = (roles: Role[]) => countRoles(roles).replaceAll(/\b(a|the) /g, '');
