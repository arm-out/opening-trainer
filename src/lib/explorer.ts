import type { Color, SquareName } from 'chessops/types';
import { makeSquare, makeUci } from 'chessops/util';
import { type OpeningMove, parseOpening, positionKey } from '#lib/opening.ts';
import type { Repertoire } from '#lib/repertoire.ts';

/** A move that some chapters play in a position. */
export interface MoveOption {
	uci: string;
	move: OpeningMove;
	chapters: { id: string; name: string; side: Color }[];
	/** What those chapters say about the move. */
	notes: { label: string; text: string }[];
}

/** The moves of every chapter by the position they're played in. See positionKey. */
export type MoveTree = Map<string, MoveOption[]>;

/** Merges chapters by position, so lines that reach it by another move order are joined up too. */
export function mergeMoves(chapters: Repertoire[]): MoveTree {
	const tree: MoveTree = new Map();
	for (const { id, name, pgn } of chapters) {
		const opening = parseOpening(pgn);
		if (!opening) continue;
		// Lines share the moves they have in common.
		const seen = new Set<OpeningMove>();
		for (const line of opening.lines) {
			for (const [ply, move] of line.entries()) {
				if (seen.has(move)) continue;
				seen.add(move);
				const key = positionKey(line[ply - 1]?.after ?? opening.start);
				const option = findOrAdd(tree, key, move);
				if (!option.chapters.some((chapter) => chapter.id === id)) {
					option.chapters.push({ id, name, side: opening.side });
				}
				const { text } = move.note;
				if (text && !option.notes.some((note) => note.text === text)) {
					option.notes.push({ label: name, text });
				}
			}
		}
	}
	// Otherwise they stay in the order of the chapters.
	for (const options of tree.values())
		options.sort((a, b) => b.chapters.length - a.chapters.length);
	return tree;
}

function findOrAdd(tree: MoveTree, key: string, move: OpeningMove): MoveOption {
	const uci = makeUci(move.move);
	const options = tree.get(key) ?? [];
	tree.set(key, options);
	let option = options.find((option) => option.uci === uci);
	if (!option) options.push((option = { uci, move, chapters: [], notes: [] }));
	return option;
}

/** The side the user has in every chapter with this move, or undefined if it's in both colors'. */
export function sideOf({ chapters }: MoveOption): Color | undefined {
	const [{ side }] = chapters;
	return chapters.every((chapter) => chapter.side === side) ? side : undefined;
}

/** Castling can be played onto the rook as well as by moving the king two squares. */
export function targetsOf({ move, to }: OpeningMove): SquareName[] {
	const target = makeSquare(move.to);
	return target === to ? [to] : [to, target];
}

export function destsOf(options: MoveOption[]): Map<SquareName, SquareName[]> {
	const dests = new Map<SquareName, SquareName[]>();
	for (const { move } of options) {
		dests.set(move.from, [...(dests.get(move.from) ?? []), ...targetsOf(move)]);
	}
	return dests;
}
