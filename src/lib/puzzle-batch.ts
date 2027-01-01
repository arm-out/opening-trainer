import type { Game } from '#lib/chesscom.ts';
import { mergeMoves } from '#lib/explorer.ts';
import { type Candidate, fetchPuzzles } from '#lib/lichess-puzzles.ts';
import { familyOf, findOpenings, loadOpeningNames, toAngle } from '#lib/opening-names.ts';
import type { Digest } from '#lib/patterns.ts';
import {
	draw,
	findWeakSpots,
	LEVELS,
	nextLevel,
	nextShares,
	type Puzzle,
	type PuzzleSet,
	type Source,
	split,
	THEMES
} from '#lib/puzzle-set.ts';
import type { Repertoire } from '#lib/repertoire.ts';

/** What's known about the user. */
export interface Profile {
	/** Their reviewed games, latest first. */
	digests: Digest[];
	games: Game[];
	chapters: Repertoire[];
}

/** How many kinds of tactics to ask for at once. */
const KINDS = 3;
/** Asks for a few more, because some may be in the set already. */
const SPARE = 5;

/** Gets the next puzzles for a set. Mixed ones take the place of what can't be found. */
export async function fetchBatch(
	set: PuzzleSet,
	{ digests, games, chapters }: Profile,
	token: string,
	signal: AbortSignal
): Promise<{ puzzles: Puzzle[]; level: number; rating?: number }> {
	const level = nextLevel(set);
	const shares = nextShares(set);
	const puzzles: Puzzle[] = [];
	let rating: number | undefined;

	// One request at a time, as Lichess asks for.
	const add = async (
		source: Source,
		angle: string,
		count: number,
		asked = count + SPARE,
		pick = (candidates: Candidate[]) => candidates
	) => {
		const batch = await fetchPuzzles(
			{ angle, count: asked, level: LEVELS[level], source },
			token,
			signal
		);
		rating = batch.rating ?? rating;
		const fresh = pick(batch.candidates)
			.map(({ puzzle }) => puzzle)
			.filter(({ id }) => !(id in set.puzzles) && !puzzles.some((puzzle) => puzzle.id === id))
			.slice(0, count);
		puzzles.push(...fresh);
		return count - fresh.length;
	};

	const spots = shares.weak > 0 ? draw(findWeakSpots(digests), KINDS) : [];
	for (const [index, count] of split(shares.weak, spots.length).entries()) {
		if (count > 0) await add('weak', THEMES[spots[index].kind], count);
	}

	if (shares.opening > 0 && chapters.length > 0) {
		// Without the names there are just more mixed puzzles.
		const names = await loadOpeningNames().catch(() => undefined);
		const [opening] = names ? draw(findOpenings(chapters, games, names), 1) : [];
		if (opening) {
			const known = mergeMoves(chapters);
			const overlap = ({ positions }: Candidate) => {
				const left = positions.findIndex((position) => !known.has(position));
				return left === -1 ? positions.length : left;
			};
			const pick = (candidates: Candidate[]) =>
				candidates
					.filter(({ side }) => side === opening.side)
					.sort((a, b) => overlap(b) - overlap(a));
			const family = familyOf(opening.name);
			const missing = await add('opening', toAngle(opening.name), shares.opening, 30, pick);
			if (missing > 0 && family !== opening.name) {
				await add('opening', toAngle(family), missing, 30, pick);
			}
		}
	}

	const size = shares.weak + shares.opening + shares.mixed;
	if (puzzles.length < size) await add('mixed', 'mix', size - puzzles.length);
	return { puzzles, level, rating };
}
