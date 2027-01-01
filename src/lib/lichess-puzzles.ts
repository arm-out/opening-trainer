import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { Color } from 'chessops/types';
import { makeUci } from 'chessops/util';
import { toMoves } from '#lib/moves.ts';
import { positionKey } from '#lib/opening.ts';
import type { Puzzle, Source } from '#lib/puzzle-set.ts';

/** A failure with a message that's safe to show to the user. */
export class LichessError extends Error {
	/** Whether the user has to log in again. */
	readonly loggedOut: boolean;

	constructor(message: string, options?: ErrorOptions & { loggedOut?: boolean }) {
		super(message, options);
		this.loggedOut = options?.loggedOut ?? false;
	}
}

interface ApiPuzzle {
	game: { pgn: string };
	puzzle: { id: string; rating: number; solution: string[]; themes: string[] };
}

interface ApiBatch {
	puzzles?: ApiPuzzle[];
	/** Only there for users that are logged in. */
	glicko?: { rating: number };
	rounds?: { id: string; ratingDiff?: number }[];
}

/** A puzzle with what the game it's from looked like. */
export interface Candidate {
	puzzle: Puzzle;
	/** The side that solves it. */
	side: Color;
	/** The positions that led to it. See positionKey. */
	positions: string[];
}

/** A puzzle's first result, as it's sent. */
export interface Solution {
	id: string;
	angle: string;
	win: boolean;
	rated: boolean;
}

/** Gets puzzles about a theme or an opening. The user hasn't solved them yet if they're logged in. */
export async function fetchPuzzles(
	{ angle, count, level, source }: { angle: string; count: number; level: string; source: Source },
	token: string,
	signal?: AbortSignal
): Promise<{ candidates: Candidate[]; rating?: number }> {
	const query = `nb=${Math.min(count, 50)}&difficulty=${level}`;
	const batch = await request(`/api/puzzle/batch/${angle}?${query}`, token, { signal });
	return {
		candidates: (batch?.puzzles ?? []).flatMap(
			(puzzle) => toCandidate(puzzle, source, angle) ?? []
		),
		rating: batch?.glicko && Math.round(batch.glicko.rating)
	};
}

/** Sends a result, and gets the rating after it. */
export async function sendSolution(
	{ id, angle, win, rated }: Solution,
	token: string
): Promise<{ rating?: number; change?: number }> {
	const batch = await request(`/api/puzzle/batch/${angle}?nb=0`, token, {
		method: 'POST',
		body: JSON.stringify({ solutions: [{ id, win, rated }] }),
		headers: { 'content-type': 'application/json' }
	});
	return {
		rating: batch?.glicko && Math.round(batch.glicko.rating),
		change: batch?.rounds?.find((round) => round.id === id)?.ratingDiff
	};
}

/** Returns nothing if there's nothing about what was asked for. */
async function request(
	path: string,
	token: string,
	options: RequestInit
): Promise<ApiBatch | undefined> {
	const headers = new Headers(options.headers);
	if (token) headers.set('authorization', `Bearer ${token}`);
	let response: Response;
	try {
		response = await fetch(`https://lichess.org${path}`, { ...options, headers });
	} catch (cause) {
		if (options.signal?.aborted) throw cause;
		throw new LichessError("Couldn't reach Lichess. Check your connection and try again.", {
			cause
		});
	}
	if (response.ok) return (await response.json()) as ApiBatch;
	if (response.status === 404) return undefined;
	if (response.status === 401 || response.status === 403) {
		throw new LichessError('Lichess has logged you out. Log in again.', { loggedOut: true });
	}
	throw new LichessError(
		response.status === 429
			? 'Lichess needs a break. Try again in a minute.'
			: `Lichess can't help right now (${response.status}). Try again later.`
	);
}

/** Leaves out puzzles that don't work here. A pawn always becomes a queen on this board. */
export function toCandidate(
	{ game, puzzle }: ApiPuzzle,
	source: Source,
	angle: string
): Candidate | undefined {
	const position = Chess.default();
	const positions: string[] = [];
	let before = position.clone();
	let last: string | undefined;
	for (const san of game.pgn.split(' ')) {
		const move = parseSan(position, san);
		if (!move) return undefined;
		before = position.clone();
		last = makeUci(move);
		position.play(move);
		positions.push(positionKey(position));
	}
	const { id, rating, solution, themes } = puzzle;
	if (!last) return undefined;
	const moves = [last, ...solution];
	const isOwn = (index: number) => index % 2 === 1;
	if (moves.some((uci, index) => isOwn(index) && uci.length === 5 && !uci.endsWith('q'))) {
		return undefined;
	}
	if (toMoves(before, moves).length !== moves.length) return undefined;
	const fen = makeFen(before.toSetup());
	return {
		puzzle: { id, rating, fen, moves, themes, source, angle, attempts: [] },
		side: position.turn,
		positions
	};
}
