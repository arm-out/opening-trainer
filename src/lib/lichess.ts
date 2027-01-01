import { type Opening, type OpeningMove, toPgn } from '#lib/opening.ts';
import type { Study } from '#lib/repertoire.ts';

/** An import failure with a message that's safe to show to the user. */
export class StudyImportError extends Error {
	/** True when only this study is affected, rather than every request to Lichess. */
	studyOnly: boolean;

	constructor(message: string, options?: ErrorOptions & { studyOnly?: boolean }) {
		super(message, options);
		this.studyOnly = options?.studyOnly ?? false;
	}
}

/**
 * Reads the study ID from a Lichess study link, a chapter link or a bare ID.
 * Chapter links resolve to the whole study.
 */
export function parseStudyId(input: string): string | undefined {
	return input
		.trim()
		.match(
			/^(?:(?:https?:\/\/)?(?:www\.)?lichess\.org\/study\/(?:embed\/)?)?([a-z0-9]{8})(?=$|[/?#.])/i
		)?.[1];
}

/** Downloads a public study and splits it into its chapters. */
export async function fetchStudy(id: string, signal?: AbortSignal): Promise<Study> {
	let response: Response;
	let pgn: string;
	try {
		response = await fetch(`https://lichess.org/api/study/${id}.pgn`, {
			signal,
			cache: 'no-store'
		});
		pgn = await response.text();
	} catch (cause) {
		throw new StudyImportError("Couldn't reach Lichess. Check your connection and try again.", {
			cause
		});
	}

	if (response.status === 429) {
		throw new StudyImportError('Lichess is limiting requests. Wait a minute and try again.');
	}
	if ([401, 403, 404].includes(response.status)) {
		throw new StudyImportError('Study not found. Check the link, and that the study is public.', {
			studyOnly: true
		});
	}
	if (!response.ok) {
		throw new StudyImportError(`Lichess returned an error (${response.status}). Try again later.`);
	}

	const games = splitGames(pgn);
	if (games.length === 0)
		throw new StudyImportError('This study has no chapters to add.', { studyOnly: true });

	return {
		id,
		name: header(games[0], 'StudyName') ?? `Study ${id}`,
		chapters: games.map((game, index) => ({
			id: header(game, 'ChapterURL')?.split('/').at(-1) ?? `${id}-${index + 1}`,
			name: header(game, 'ChapterName') ?? `Chapter ${index + 1}`,
			pgn: game
		}))
	};
}

/**
 * Splits a PGN into one string per game. Header lines and comments are matched whole, so a comment
 * that happens to contain an [Event] line doesn't start a new game.
 */
export function splitGames(pgn: string): string[] {
	const starts = [...pgn.matchAll(/^\[\w+ ".*"\]|\{[^}]*\}/gm)]
		.filter(([token]) => token.startsWith('[Event '))
		.map(({ index }) => index);
	return starts.map((start, i) => pgn.slice(start, starts[i + 1]).trim());
}

function header(pgn: string, name: string): string | undefined {
	return pgn.match(new RegExp(`^\\[${name} "(.*)"\\]`, 'm'))?.[1].replace(/\\(["\\])/g, '$1');
}

/** Opens Lichess's analysis board after these moves, seen from the user's side. */
export function analysisUrl(
	{ start, side }: Pick<Opening, 'start' | 'side'>,
	moves: OpeningMove[]
): string {
	const { fullmoves, turn } = moves.at(-1)?.after ?? start;
	const ply = (fullmoves - 1) * 2 + (turn === 'black' ? 1 : 0);
	const pgn = encodeURIComponent(toPgn(start, moves));
	return `https://lichess.org/analysis/pgn/${pgn}?color=${side}#${ply}`;
}
