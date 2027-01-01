import { castlingSide, type Position } from 'chessops/chess';
import { INITIAL_FEN, makeFen } from 'chessops/fen';
import {
	type ChildNode,
	type CommentShape,
	type Node,
	parseComment,
	parsePgn,
	type PgnNodeData,
	startingPosition
} from 'chessops/pgn';
import { makeSan, parseSan } from 'chessops/san';
import type { Color, NormalMove, SquareName } from 'chessops/types';
import { isNormal } from 'chessops/types';
import { kingCastlesTo, makeSquare, makeUci } from 'chessops/util';

/** What the PGN says about a position: its comment, and the arrows and circles drawn on it. */
export interface Note {
	text: string;
	shapes: CommentShape[];
}

export interface OpeningMove {
	color: Color;
	/** For example "4. b4!" or "3... Bc5". */
	label: string;
	/** The bare notation, for example "b4". */
	san: string;
	/** Castling is stored as the king taking its own rook, which is how chessops normalizes it. */
	move: NormalMove;
	/** The squares to show on the board, where castling is the king moving two squares. */
	from: SquareName;
	to: SquareName;
	capture: boolean;
	after: Position;
	note: Note;
}

export interface Opening {
	side: Color;
	start: Position;
	intro: Note;
	/**
	 * Every path from the starting position to the end of a variation, in PGN order: at each fork
	 * the main move comes before its alternatives. Lines share the move objects they have in common.
	 */
	lines: OpeningMove[][];
	/** Positions where the user has several moves, by any move order. See positionKey. */
	forks: Set<string>;
}

const GLYPHS: Record<number, string> = {
	1: '!',
	2: '?',
	3: '!!',
	4: '??',
	5: '!?',
	6: '?!',
	10: ' =',
	13: ' ∞',
	14: ' ⩲',
	15: ' ⩱',
	16: ' ±',
	17: ' ∓',
	18: ' +−',
	19: ' −+'
};

const cache = new Map<string, Opening | undefined>();

export function parseOpening(pgn: string): Opening | undefined {
	if (!cache.has(pgn)) cache.set(pgn, parse(pgn));
	return cache.get(pgn);
}

function parse(pgn: string): Opening | undefined {
	const game = parsePgn(pgn)[0];
	const start =
		game &&
		startingPosition(game.headers).unwrap(
			(position) => position,
			() => undefined
		);
	if (!start) return undefined;

	const side = game.headers.get('Orientation')?.toLowerCase() === 'black' ? 'black' : 'white';
	const lines = findLines([game.moves], start, []).filter((line) =>
		line.some(({ color }) => color === side)
	);
	return {
		side,
		start,
		intro: toNote(game.comments),
		lines,
		forks: findForks(lines, start, side)
	};
}

/** Identifies a position however it was reached, ignoring the move counters. */
export function positionKey(position: Position): string {
	return makeFen(position.toSetup(), { epd: true });
}

/** Writes moves like "1. e4 e5 2. Nf3", numbered from the position they start in. */
export function toMoveText(start: Position, moves: OpeningMove[]): string {
	return moves
		.map(({ color, san }, index) => {
			const { fullmoves } = moves[index - 1]?.after ?? start;
			if (color === 'white') return `${fullmoves}. ${san}`;
			return index === 0 ? `${fullmoves}... ${san}` : san;
		})
		.join(' ');
}

/** The moves as a PGN, which only needs headers if they don't start from the usual position. */
export function toPgn(start: Position, moves: OpeningMove[]): string {
	const fen = makeFen(start.toSetup());
	const headers = fen === INITIAL_FEN ? '' : `[SetUp "1"]\n[FEN "${fen}"]\n\n`;
	return headers + toMoveText(start, moves);
}

function findForks(lines: OpeningMove[][], start: Position, side: Color): Set<string> {
	const moves = new Map<string, Set<string>>();
	for (const line of lines) {
		for (const [ply, { color, move }] of line.entries()) {
			if (color !== side) continue;
			const key = positionKey(line[ply - 1]?.after ?? start);
			moves.set(key, (moves.get(key) ?? new Set()).add(makeUci(move)));
		}
	}
	return new Set([...moves].filter(([, options]) => options.size > 1).map(([key]) => key));
}

/** Takes several nodes because a PGN can list the same move twice at a fork. */
function findLines(
	nodes: Node<PgnNodeData>[],
	position: Position,
	path: OpeningMove[]
): OpeningMove[][] {
	const branches = new Map<string, { move: NormalMove; nodes: ChildNode<PgnNodeData>[] }>();
	for (const child of nodes.flatMap(({ children }) => children)) {
		const move = parseSan(position, child.data.san);
		// The variation stops at a move that isn't legal.
		if (!move || !isNormal(move)) continue;
		const branch = branches.get(makeUci(move));
		if (branch) branch.nodes.push(child);
		else branches.set(makeUci(move), { move, nodes: [child] });
	}

	if (branches.size === 0) return path.length > 0 ? [path] : [];
	return [...branches.values()].flatMap(({ move, nodes }) => {
		const played = playMove(
			position,
			move,
			nodes.map(({ data }) => data)
		);
		return findLines(nodes, played.after, [...path, played]);
	});
}

/** Plays a legal move. The PGN can have comments on it, in one or more places. */
export function playMove(
	position: Position,
	move: NormalMove,
	data: PgnNodeData[] = []
): OpeningMove {
	const castling = castlingSide(position, move);
	const san = makeSan(position, move);
	const after = position.clone();
	after.play(move);
	return {
		color: position.turn,
		label: toLabel(position, san, data),
		san,
		move,
		from: makeSquare(move.from),
		to: makeSquare(castling ? kingCastlesTo(position.turn, castling) : move.to),
		// Read from the notation because en passant captures onto an empty square.
		capture: san.includes('x'),
		after,
		note: toNote(data.flatMap(({ comments }) => comments ?? []))
	};
}

function toLabel(position: Position, san: string, data: PgnNodeData[]): string {
	const dots = position.turn === 'white' ? '.' : '...';
	const glyphs = new Set(data.flatMap(({ nags }) => nags ?? []).map((nag) => GLYPHS[nag] ?? ''));
	return `${position.fullmoves}${dots} ${san}${[...glyphs].join('')}`;
}

function toNote(comments: string[] = []): Note {
	const parsed = comments.map(parseComment);
	return {
		text: parsed
			.map(({ text }) => text.trim())
			.filter(Boolean)
			.join('\n\n'),
		shapes: parsed.flatMap(({ shapes }) => shapes)
	};
}
