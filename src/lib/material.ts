import type { Position } from 'chessops/chess';
import type { Role, Square } from 'chessops/types';

/** What pieces are worth, in pawns. A king can't be won. */
const VALUES: Record<Role, number> = {
	pawn: 1,
	knight: 3,
	bishop: 3,
	rook: 5,
	queen: 9,
	king: 0
};

/** A piece that the side to move can win. */
export interface Prize {
	square: Square;
	role: Role;
	/** What's won once everything on the square has been traded off. */
	gain: number;
}

/** What the side to move wins by capturing on a square, if both sides only trade when it pays. */
export function exchange(position: Position, square: Square): number {
	const target = position.board.get(square);
	if (!target || target.color === position.turn) return 0;
	const [from] = [...position.allDests()]
		.filter(([, dests]) => dests.has(square))
		.map(([from]) => from)
		.sort((a, b) => valueAt(position, a) - valueAt(position, b));
	if (from === undefined) return 0;
	const after = position.clone();
	after.play({ from, to: square });
	return Math.max(0, VALUES[target.role] - exchange(after, square));
}

/** The most valuable thing the side to move can win with a capture. */
export function bestPrize(position: Position): Prize | undefined {
	let best: Prize | undefined;
	for (const square of position.board[position.turn === 'white' ? 'black' : 'white']) {
		const gain = exchange(position, square);
		const role = position.board.getRole(square);
		if (role && gain > (best?.gain ?? 0)) best = { square, role, gain };
	}
	return best;
}

/** The same position with the other side to move, to see what it threatens. */
export function pass(position: Position): Position {
	const passed = position.clone();
	passed.turn = position.turn === 'white' ? 'black' : 'white';
	passed.epSquare = undefined;
	return passed;
}

function valueAt(position: Position, square: Square): number {
	const role = position.board.getRole(square);
	// The king captures last, because nothing can take it back.
	return role === undefined || role === 'king' ? Infinity : VALUES[role];
}

export const valueOf = (role: Role) => VALUES[role];
