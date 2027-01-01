import type { Color } from 'chessops/types';
import { type Opening, parseOpening } from '#lib/opening.ts';
import { type Clocks, parseClocks } from '#lib/pace.ts';

const API = 'https://api.chess.com/pub/player';
/** How many games to get, and to keep the reviews of. */
export const MAX_GAMES = 50;
/** How far back to look for them, in months that have games. */
const MAX_MONTHS = 12;

/** A failure with a message that's safe to show to the user. */
export class ChessComError extends Error {
	/** True when it may work in a while. */
	temporary: boolean;

	constructor(message: string, options?: ErrorOptions & { temporary?: boolean }) {
		super(message, options);
		this.temporary = options?.temporary ?? false;
	}
}

export interface Game {
	url: string;
	/** Whose game it is, in lower case. */
	player: string;
	/** Like "blitz" or "rapid". */
	speed: string;
	/** The moves, as an opening with a single line. */
	opening: Opening;
	/** The side the player had. */
	side: Color;
	opponent: string;
	result: 'won' | 'lost' | 'drew';
	endedAt: Date;
	/** Missing from daily games. */
	clocks?: Clocks;
}

/** A game of which only the opening matters. */
export interface PastGame {
	url: string;
	/** The first moves, as notation. */
	sans: string[];
	side: Color;
	opponent: string;
	result: Game['result'];
	endedAt: Date;
}

/** What a game did to the player's rating. */
export interface RatedGame {
	speed: string;
	/** After the game. */
	rating: number;
	/** In milliseconds. */
	endedAt: number;
}

/** How much of the older games to keep, in moves by either side. */
const MAX_PLIES = 80;

interface ApiPlayer {
	username: string;
	result: string;
	rating?: number;
}

interface ApiGame {
	url: string;
	pgn?: string;
	rules: string;
	rated?: boolean;
	time_class?: string;
	/** Like "180+2", in seconds. */
	time_control?: string;
	/** In seconds. */
	end_time: number;
	white: ApiPlayer;
	black: ApiPlayer;
}

/** Reads a username, or the one in a link to a Chess.com profile. */
export function parseUsername(input: string): string | undefined {
	return input
		.trim()
		.match(/^(?:(?:https?:\/\/)?(?:www\.)?chess\.com\/member\/|@)?([a-z0-9][\w-]{1,24})\/?$/i)?.[1];
}

/** Downloads the last standard games a player finished, latest first. There's always at least one. */
export async function fetchRecentGames(username: string, signal?: AbortSignal): Promise<Game[]> {
	const months = await fetchMonths(username, signal);
	const found: Game[] = [];
	// One at a time, because Chess.com may refuse parallel requests.
	for (const month of months.slice(0, MAX_MONTHS)) {
		const { games } = await request<{ games: ApiGame[] }>(month, signal);
		found.push(...latestGames(games, username, MAX_GAMES - found.length));
		if (found.length === MAX_GAMES) break;
	}
	if (found.length > 0) return found;
	throw new ChessComError(
		months.length > 0
			? 'This player has no recent games of standard chess.'
			: "This player hasn't finished any games yet."
	);
}

/** The addresses of the months in which a player finished games, latest first. */
export async function fetchMonths(username: string, signal?: AbortSignal): Promise<string[]> {
	const { archives } = await request<{ archives: string[] }>(
		`${API}/${username.toLowerCase()}/games/archives`,
		signal
	);
	return archives.toReversed();
}

/** Downloads all the standard games of a month, latest first. */
export async function fetchPastGames(
	month: string,
	username: string,
	signal?: AbortSignal
): Promise<PastGame[]> {
	const { games } = await request<{ games: ApiGame[] }>(month, signal);
	return games
		.toSorted((a, b) => b.end_time - a.end_time)
		.flatMap((game) => {
			// Some games start from another position, which has nothing to do with openings.
			if (game.rules !== 'chess' || !game.pgn || /^\[FEN /m.test(game.pgn)) return [];
			return [{ ...summarize(game, username), sans: sansOf(game.pgn) }];
		});
}

/** Downloads the ratings that a player had in a month. Variants have ratings of their own. */
export async function fetchRatings(
	month: string,
	username: string,
	signal?: AbortSignal
): Promise<RatedGame[]> {
	const { games } = await request<{ games: ApiGame[] }>(month, signal);
	return games.flatMap((game) => {
		const { rating } = game[sideOf(game, username)];
		if (game.rules !== 'chess' || !game.rated || rating === undefined) return [];
		return [{ speed: game.time_class ?? '', rating, endedAt: game.end_time * 1000 }];
	});
}

const sideOf = ({ white }: ApiGame, username: string): Color =>
	white.username.toLowerCase() === username.toLowerCase() ? 'white' : 'black';

/** Reads just the notation, which is a lot faster than parsing thousands of games. */
function sansOf(pgn: string): string[] {
	return pgn
		.replace(/^\[.*\]$/gm, '')
		.replace(/\{[^}]*\}/g, ' ')
		.split(/\s+/)
		.filter((token) => /^[a-hKQRBNO]/.test(token))
		.slice(0, MAX_PLIES);
}

/** The last games that are standard chess and have moves to look at, latest first. */
export function latestGames(games: ApiGame[], username: string, limit: number): Game[] {
	const found: Game[] = [];
	for (const game of games.toSorted((a, b) => b.end_time - a.end_time)) {
		if (found.length === limit) break;
		if (game.rules !== 'chess' || !game.pgn) continue;
		const opening = parseOpening(game.pgn);
		if (!opening || opening.lines.length === 0) continue;
		const clocks = parseClocks(game.pgn, game.time_control, opening.lines[0].length);
		found.push({ ...summarize(game, username), opening, clocks });
	}
	return found;
}

/** What a game was from the player's side. */
function summarize(game: ApiGame, username: string): Omit<Game, 'opening' | 'clocks'> {
	const side = sideOf(game, username);
	const opponent = game[side === 'white' ? 'black' : 'white'];
	return {
		url: game.url,
		player: username.toLowerCase(),
		speed: game.time_class ?? '',
		side,
		opponent: opponent.username,
		result: resultOf(game[side].result, opponent.result),
		endedAt: new Date(game.end_time * 1000)
	};
}

/** Only the winner's result is "win". The rest say how the game was lost or drawn. */
function resultOf(own: string, opponents: string): Game['result'] {
	if (own === 'win') return 'won';
	return opponents === 'win' ? 'lost' : 'drew';
}

/** How long to wait before trying again, in seconds. */
const PAUSES = [5, 15, 30];

/**
 * Tries again after a pause, a few times. Chess.com turns requests down for a moment after a lot of
 * them, often with a reply that a page can't read, which looks just like a lost connection.
 */
export async function withPauses<T>(
	load: () => Promise<T>,
	signal: AbortSignal,
	onpause: (paused: boolean) => void
): Promise<T> {
	for (const pause of PAUSES) {
		try {
			return await load();
		} catch (cause) {
			if (signal.aborted || !(cause instanceof ChessComError && cause.temporary)) throw cause;
		}
		onpause(true);
		await new Promise((resolve) => setTimeout(resolve, pause * 1000));
		onpause(false);
		signal.throwIfAborted();
	}
	return load();
}

async function request<T>(url: string, signal?: AbortSignal): Promise<T> {
	let response: Response;
	try {
		response = await fetch(url, { signal });
	} catch (cause) {
		throw new ChessComError("Couldn't reach Chess.com. Check your connection and try again.", {
			cause,
			temporary: true
		});
	}
	if (response.status === 404) {
		throw new ChessComError('Chess.com has no player with that name.');
	}
	if (response.status === 429) {
		throw new ChessComError('Chess.com is limiting requests. Wait a minute and try again.', {
			temporary: true
		});
	}
	if (!response.ok) {
		throw new ChessComError(`Chess.com returned an error (${response.status}). Try again later.`, {
			temporary: response.status >= 500
		});
	}
	try {
		return (await response.json()) as T;
	} catch (cause) {
		throw new ChessComError("Chess.com's reply couldn't be read. Try again later.", { cause });
	}
}
