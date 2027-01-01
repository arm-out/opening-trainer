import { normalizeMove, type Position } from 'chessops/chess';
import { isNormal, type SquareName } from 'chessops/types';
import { parseSquare, parseUci } from 'chessops/util';
import { type OpeningMove, playMove } from '#lib/opening.ts';

/** Reads a move made on the board, if it's legal. A pawn always becomes a queen. */
export function moveBetween(
	position: Position,
	from: SquareName,
	to: SquareName
): OpeningMove | undefined {
	const origin = parseSquare(from);
	const promotes =
		position.board.getRole(origin) === 'pawn' && (to.endsWith('8') || to.endsWith('1'));
	const move = normalizeMove(position, {
		from: origin,
		to: parseSquare(to),
		promotion: promotes ? 'queen' : undefined
	});
	return isNormal(move) && position.isLegal(move) ? playMove(position, move) : undefined;
}

/** Reads an engine's line. It stops at anything that isn't a legal move. */
export function toMoves(start: Position, line: string[]): OpeningMove[] {
	const moves: OpeningMove[] = [];
	for (const uci of line) {
		const position = moves.at(-1)?.after ?? start;
		const parsed = parseUci(uci);
		const move = parsed && normalizeMove(position, parsed);
		if (!move || !isNormal(move) || !position.isLegal(move)) break;
		moves.push(playMove(position, move));
	}
	return moves;
}
