import type { Color } from 'chessops/types';
import { type Opening, parseOpening } from '#lib/opening.ts';

const API = 'https://api.chess.com/pub/player';
/** How many games to get, and to keep the reviews of. */
export const MAX_GAMES = 50;
/** How far back to look for them, in months that have games. */
const MAX_MONTHS = 12;

/** A failure with a message that's safe to show to the user. */
export class ChessComError extends Error {}

export interface Game {
	url: string;
	/** The moves, as an opening with a single line. */
	opening: Opening;
	/** The side the player had. */
	side: Color;
	opponent: string;
	result: 'won' | 'lost' | 'drew';
	endedAt: Date;
}

interface ApiGame {
	url: string;
	pgn?: string;
	rules: string;
	/** In seconds. */
	end_time: number;
	white: { username: string; result: string };
	black: { username: string; result: string };
}

/** Reads a username, or the one in a link to a Chess.com profile. */
export function parseUsername(input: string): string | undefined {
	return input
		.trim()
		.match(/^(?:(?:https?:\/\/)?(?:www\.)?chess\.com\/member\/|@)?([a-z0-9][\w-]{1,24})\/?$/i)?.[1];
}

/** Downloads the last standard games a player finished, latest first. There's always at least one. */
export async function fetchRecentGames(username: string, signal?: AbortSignal): Promise<Game[]> {
	const name = username.toLowerCase();
	const { archives } = await request<{ archives: string[] }>(
		`${API}/${name}/games/archives`,
		signal
	);
	const found: Game[] = [];
	// One at a time, because Chess.com may refuse parallel requests.
	for (const month of archives.slice(-MAX_MONTHS).reverse()) {
		const { games } = await request<{ games: ApiGame[] }>(month, signal);
		found.push(...latestGames(games, name, MAX_GAMES - found.length));
		if (found.length === MAX_GAMES) break;
	}
	if (found.length > 0) return found;
	throw new ChessComError(
		archives.length > 0
			? 'This player has no recent games of standard chess.'
			: "This player hasn't finished any games yet."
	);
}

/** The last games that are standard chess and have moves to look at, latest first. */
export function latestGames(games: ApiGame[], username: string, limit: number): Game[] {
	const found: Game[] = [];
	for (const game of games.toSorted((a, b) => b.end_time - a.end_time)) {
		if (found.length === limit) break;
		if (game.rules !== 'chess' || !game.pgn) continue;
		const opening = parseOpening(game.pgn);
		if (!opening || opening.lines.length === 0) continue;
		const side = game.white.username.toLowerCase() === username.toLowerCase() ? 'white' : 'black';
		const opponent = game[side === 'white' ? 'black' : 'white'];
		found.push({
			url: game.url,
			opening,
			side,
			opponent: opponent.username,
			result: resultOf(game[side].result, opponent.result),
			endedAt: new Date(game.end_time * 1000)
		});
	}
	return found;
}

/** Only the winner's result is "win". The rest say how the game was lost or drawn. */
function resultOf(own: string, opponents: string): Game['result'] {
	if (own === 'win') return 'won';
	return opponents === 'win' ? 'lost' : 'drew';
}

async function request<T>(url: string, signal?: AbortSignal): Promise<T> {
	let response: Response;
	try {
		response = await fetch(url, { signal });
	} catch (cause) {
		throw new ChessComError("Couldn't reach Chess.com. Check your connection and try again.", {
			cause
		});
	}
	if (response.status === 404) {
		throw new ChessComError('Chess.com has no player with that name.');
	}
	if (response.status === 429) {
		throw new ChessComError('Chess.com is limiting requests. Wait a minute and try again.');
	}
	if (!response.ok) {
		throw new ChessComError(`Chess.com returned an error (${response.status}). Try again later.`);
	}
	try {
		return (await response.json()) as T;
	} catch (cause) {
		throw new ChessComError("Chess.com's reply couldn't be read. Try again later.", { cause });
	}
}
