import type { DrawShape } from '@lichess-org/chessground/draw';
import { makeUci } from 'chessops/util';
import type { MoveOption, MoveTree } from '#lib/explorer.ts';
import { type Opening, type OpeningMove, positionKey } from '#lib/opening.ts';
import type { Color } from 'chessops/types';

/** Why a game stopped following the repertoire. */
export type Outcome =
	/** The player had a move for the position and played another one. */
	| 'mistake'
	/** The opponent played something the repertoire has no answer to. */
	| 'surprise'
	/** The repertoire has nothing more for the position. */
	| 'line-end'
	| 'game-end'
	/** There's nothing in the repertoire for this side. */
	| 'no-openings';

export interface PrepCheck {
	/** The moves of the game up to where it left the repertoire. */
	moves: OpeningMove[];
	outcome: Outcome;
	/** The move that left it. */
	departure: OpeningMove | undefined;
	/** What the repertoire has in that position. */
	expected: MoveOption[];
}

/**
 * Follows a game for as long as its positions are in the repertoire. Positions are what counts, so
 * a game that comes back to the repertoire by another move order hasn't left it.
 */
export function checkPrep({ start, lines }: Opening, side: Color, tree: MoveTree): PrepCheck {
	const game = lines[0] ?? [];
	if (tree.size === 0) {
		return { moves: [], outcome: 'no-openings', departure: undefined, expected: [] };
	}

	const known = new Set(tree.keys());
	for (const { move } of [...tree.values()].flat()) known.add(positionKey(move.after));
	const length = game.findLastIndex(({ after }) => known.has(positionKey(after))) + 1;

	const moves = game.slice(0, length);
	const departure = game.at(length);
	const expected = tree.get(positionKey(moves.at(-1)?.after ?? start)) ?? [];
	return { moves, outcome: outcomeOf(departure, expected, side), departure, expected };
}

function outcomeOf(
	departure: OpeningMove | undefined,
	expected: MoveOption[],
	side: Color
): Outcome {
	if (!departure) return 'game-end';
	if (expected.length === 0) return 'line-end';
	return departure.color === side ? 'mistake' : 'surprise';
}

/** Arrows for a move that left the repertoire, next to the moves that are in it. */
export function departureShapes(
	expected: MoveOption[],
	departure: OpeningMove | undefined,
	side: Color
): DrawShape[] {
	const shapes: DrawShape[] = expected.map(({ move: { from, to } }) => ({
		orig: from,
		dest: to,
		brush: 'blue'
	}));
	if (departure) {
		const isMistake = expected.length > 0 && departure.color === side;
		const brush = isMistake ? 'red' : 'yellow';
		shapes.push({ orig: departure.from, dest: departure.to, brush });
	}
	return shapes;
}

/** The option for a move in the position it was played from, if the repertoire has it. */
export function optionFor(
	tree: MoveTree,
	position: OpeningMove['after'],
	{ move }: OpeningMove
): MoveOption | undefined {
	const uci = makeUci(move);
	return tree.get(positionKey(position))?.find((option) => option.uci === uci);
}
