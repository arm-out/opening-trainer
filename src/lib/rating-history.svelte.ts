import { ChessComError, fetchMonths, fetchRatings, type RatedGame } from '#lib/chesscom.ts';

/** How far back to go, in months that have games. */
const MAX_MONTHS = 12;

/** The user's ratings on Chess.com in the last year or so. */
export class RatingHistory {
	#games = $state.raw<RatedGame[]>([]);
	/** Whose ratings they are, once they're in. */
	#player = $state('');
	#error = $state('');
	#request: AbortController | undefined;
	/** Months that are over don't change, so they're only downloaded once. */
	readonly #finished: Record<string, RatedGame[]> = {};

	/** The rated games of a player, in any order. Missing until they're known. */
	of(player: string): RatedGame[] | undefined {
		return player === this.#player ? this.#games : undefined;
	}

	get error() {
		return this.#error;
	}

	/** Returns a function that stops it. What was there before stays until the new games are in. */
	load(player: string): () => void {
		const request = new AbortController();
		this.#request?.abort();
		this.#request = request;
		this.#error = '';
		void this.#load(player, request.signal);
		return () => request.abort();
	}

	async #load(player: string, signal: AbortSignal) {
		try {
			const months = (await fetchMonths(player, signal)).slice(0, MAX_MONTHS);
			const games: RatedGame[] = [];
			// One at a time, because Chess.com may refuse parallel requests.
			for (const [index, month] of months.entries()) {
				const found = this.#finished[month] ?? (await fetchRatings(month, player, signal));
				if (index > 0) this.#finished[month] = found;
				games.push(...found);
			}
			if (signal.aborted) return;
			this.#games = games;
			this.#player = player;
		} catch (cause) {
			if (signal.aborted) return;
			if (!(cause instanceof ChessComError)) throw cause;
			this.#error = cause.message;
		}
	}
}
