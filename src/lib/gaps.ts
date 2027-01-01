import type { Position } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { type Color, isNormal } from 'chessops/types';
import { makeUci } from 'chessops/util';
import type { PastGame } from '#lib/chesscom.ts';
import type { MoveOption, MoveTree } from '#lib/explorer.ts';
import { toMoves } from '#lib/moves.ts';
import { type OpeningMove, positionKey } from '#lib/opening.ts';

export interface Results {
	won: number;
	drew: number;
	lost: number;
}

/** A move that took games out of the repertoire. */
export interface Gap {
	id: string;
	/** The side the user had. */
	side: Color;
	start: Position;
	/** How the latest of the games got there. */
	line: OpeningMove[];
	move: OpeningMove;
	/** What the repertoire has instead. Empty where its line ends. */
	expected: MoveOption[];
	results: Results;
	count: number;
	/** The latest games with the move, latest first. */
	games: PastGame[];
}

/** How many games to keep for each gap. */
const MAX_LISTED = 5;
/** A game can get back to the repertoire with a few more moves than the repertoire took. */
const EXTRA_PLIES = 4;

interface Node {
	position: Position;
	key: string;
	/** Whether the repertoire gets here. */
	known: boolean;
	/** The moves that led here. */
	path: string[];
	/** Shared by the games that come through here. */
	children: Map<string, Node | undefined>;
}

interface Repertoire {
	tree: MoveTree;
	known: Set<string>;
	root: Node;
	/** How far to follow a game. */
	depth: number;
}

/** Counts the moves that take games out of the repertoire, for both sides. */
export class GapTally {
	readonly #gaps = new Map<string, Gap>();
	readonly #repertoires: Record<Color, Repertoire | undefined>;

	/** Takes the moves of the chapters for each side. */
	constructor(start: Position, trees: Record<Color, MoveTree>) {
		this.#repertoires = {
			white: toRepertoire(start, trees.white),
			black: toRepertoire(start, trees.black)
		};
	}

	/** Has to get the latest games first. */
	add(games: PastGame[]) {
		for (const game of games) this.#add(game);
	}

	/** The gaps that came up most, and then the ones with the worst results. */
	ranked(limit: number): Gap[] {
		return [...this.#gaps.values()]
			.sort((a, b) => b.count - a.count || b.results.lost - a.results.lost)
			.slice(0, limit)
			.map((gap) => ({ ...gap, results: { ...gap.results }, games: [...gap.games] }));
	}

	get size() {
		return this.#gaps.size;
	}

	#add(game: PastGame) {
		const repertoire = this.#repertoires[game.side];
		if (!repertoire) return;
		const last = lastKnown(repertoire, game.sans);
		const san = game.sans.at(last.path.length);
		const departure = san && childOf(repertoire, last, san);
		if (!departure) return;

		const uci = departure.path[departure.path.length - 1];
		const id = `${game.side} ${last.key} ${uci}`;
		let gap = this.#gaps.get(id);
		if (!gap) {
			const { position: start } = repertoire.root;
			const moves = toMoves(start, departure.path);
			gap = {
				id,
				side: game.side,
				start,
				line: moves.slice(0, -1),
				move: moves[moves.length - 1],
				expected: repertoire.tree.get(last.key) ?? [],
				results: { won: 0, drew: 0, lost: 0 },
				count: 0,
				games: []
			};
			this.#gaps.set(id, gap);
		}
		gap.count += 1;
		gap.results[game.result] += 1;
		if (gap.games.length < MAX_LISTED) gap.games.push(game);
	}
}

function toRepertoire(start: Position, tree: MoveTree): Repertoire | undefined {
	if (tree.size === 0) return undefined;
	const known = new Set(tree.keys());
	let depth = 0;
	for (const { move } of [...tree.values()].flat()) {
		known.add(positionKey(move.after));
		const { fullmoves, turn } = move.after;
		depth = Math.max(depth, fullmoves * 2 - (turn === 'white' ? 2 : 1));
	}
	const root = {
		position: start,
		key: positionKey(start),
		known: true,
		path: [],
		children: new Map()
	};
	return { tree, known, root, depth: depth + EXTRA_PLIES };
}

/** Where a game was last in the repertoire, by any move order. See checkPrep. */
function lastKnown(repertoire: Repertoire, sans: string[]): Node {
	let last = repertoire.root;
	let node: Node | undefined = last;
	for (const san of sans.slice(0, repertoire.depth)) {
		node = childOf(repertoire, node, san);
		if (!node) break;
		if (node.known) last = node;
	}
	return last;
}

function childOf({ known }: Repertoire, parent: Node, san: string): Node | undefined {
	if (parent.children.has(san)) return parent.children.get(san);
	const child = play(parent, san, known);
	// Outside the repertoire hardly any games share their moves, so those aren't worth keeping.
	if (parent.known) parent.children.set(san, child);
	return child;
}

function play(parent: Node, san: string, known: Set<string>): Node | undefined {
	const move = parseSan(parent.position, san);
	if (!move || !isNormal(move)) return undefined;
	const position = parent.position.clone();
	position.play(move);
	const key = positionKey(position);
	return {
		position,
		key,
		known: known.has(key),
		path: [...parent.path, makeUci(move)],
		children: new Map()
	};
}
