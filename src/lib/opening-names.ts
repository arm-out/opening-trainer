import type { Color } from 'chessops/types';
import type { Game } from '#lib/chesscom.ts';
import { type OpeningMove, parseOpening, positionKey } from '#lib/opening.ts';
import type { Repertoire } from '#lib/repertoire.ts';

/** The names of positions, by their key. Like "Italian Game: Two Knights Defense". */
export type OpeningNames = Map<string, string>;

/** An opening that the user plays, by one side. */
export interface OwnOpening {
	side: Color;
	name: string;
	/** How often it comes up, compared with the others. */
	weight: number;
}

let loading: Promise<OpeningNames> | undefined;

/** Loads the names once. They come from github.com/lichess-org/chess-openings. */
export function loadOpeningNames(): Promise<OpeningNames> {
	loading ??= fetch('/opening-names.json')
		.then((response) => {
			if (!response.ok) throw new Error(`Status ${response.status}`);
			return response.json() as Promise<Record<string, string[]>>;
		})
		.then(toNames);
	// Lets the next one try again.
	loading.catch(() => (loading = undefined));
	return loading;
}

export const toNames = (keys: Record<string, string[]>): OpeningNames =>
	new Map(Object.entries(keys).flatMap(([name, own]) => own.map((key) => [key, name])));

/** The most specific name that the moves reach, whatever order they're played in. */
function nameOf(moves: OpeningMove[], names: OpeningNames): string | undefined {
	for (const { after } of moves.toReversed()) {
		const name = names.get(positionKey(after));
		if (name) return name;
	}
	return undefined;
}

export const familyOf = (name: string) => name.split(':')[0];

/** Lichess's ID for an opening, for example "Queens_Gambit_Declined". */
export const toAngle = (name: string) =>
	name
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/\s+/g, '_')
		.replace(/[^\w-]+/g, '');

/** Names the openings in the repertoire. The ones that the user gets in their games weigh more. */
export function findOpenings(
	chapters: Repertoire[],
	games: Pick<Game, 'side' | 'opening'>[],
	names: OpeningNames
): OwnOpening[] {
	const found = new Map<string, OwnOpening>();
	for (const { pgn } of chapters) {
		const opening = parseOpening(pgn);
		for (const line of opening?.lines ?? []) {
			const name = nameOf(line, names);
			if (!name || !opening) continue;
			const { side } = opening;
			found.set(`${side} ${name}`, { side, name, weight: 1 });
		}
	}
	const openings = [...found.values()];
	for (const { side, opening } of games) {
		const name = nameOf(opening.lines[0], names);
		if (!name) continue;
		const related = openings.filter(
			(own) => own.side === side && familyOf(own.name) === familyOf(name)
		);
		const exact = related.filter((own) => own.name === name);
		const matches = exact.length > 0 ? exact : related;
		for (const match of matches) match.weight += 1 / matches.length;
	}
	return openings;
}
