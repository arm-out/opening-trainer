import { ChessComError, fetchRecentGames, type Game, parseUsername } from '#lib/chesscom.ts';
import { loadUsername, saveUsername } from '#lib/storage.ts';

/** The user's last games on Chess.com. Asks for their username only if it isn't saved yet. */
export class RecentGames {
	/** Whether the dialog that asks for a username is open. */
	asking = $state(false);
	#open = $state(false);
	#games = $state.raw<Game[]>([]);
	#error = $state('');
	#username = $state(loadUsername());
	#request = $state.raw<AbortController>();
	readonly #onselect: (game: Game) => void;
	/** What to do once the player is known, instead of listing their last games. */
	#onplayer: (() => void) | undefined;

	/** Selects the latest game by itself when the games are opened or the player changes. */
	constructor(onselect: (game: Game) => void) {
		this.#onselect = onselect;
	}

	/** Whether the games are listed in place of the repertoire. */
	get open() {
		return this.#open;
	}

	get games() {
		return this.#games;
	}

	get error() {
		return this.#error;
	}

	get username() {
		return this.#username;
	}

	get loading() {
		return this.#request !== undefined;
	}

	/** Asks for the username. */
	ask(onplayer?: () => void) {
		this.#onplayer = onplayer;
		this.asking = true;
	}

	show() {
		if (!this.#username) {
			this.ask();
			return;
		}
		this.#open = true;
		void this.refresh();
	}

	close() {
		this.#cancel();
		this.#open = false;
		this.#games = [];
		this.#error = '';
	}

	async refresh() {
		if (this.loading) return;
		const request = new AbortController();
		this.#request = request;
		this.#error = '';
		try {
			const games = await fetchRecentGames(this.#username, request.signal);
			if (request.signal.aborted) return;
			const first = this.#games.length === 0;
			this.#games = games;
			if (first) this.#onselect(games[0]);
		} catch (cause) {
			if (request.signal.aborted) return;
			if (!(cause instanceof ChessComError)) throw cause;
			this.#error = cause.message;
		} finally {
			if (this.#request === request) this.#request = undefined;
		}
	}

	/** Returns what went wrong, if anything. The player only changes once their games are in. */
	async changePlayer(input: string, signal: AbortSignal): Promise<string | undefined> {
		const name = parseUsername(input);
		if (!name) return 'Enter a Chess.com username.';
		try {
			const games = await fetchRecentGames(name, signal);
			if (signal.aborted) return;
			this.#cancel();
			this.#username = name;
			saveUsername(name);
			this.#error = '';
			if (this.#onplayer) {
				this.#onplayer();
				return;
			}
			this.#games = games;
			this.#open = true;
			this.#onselect(games[0]);
		} catch (cause) {
			if (signal.aborted) return;
			if (!(cause instanceof ChessComError)) throw cause;
			return cause.message;
		}
	}

	#cancel() {
		this.#request?.abort();
		this.#request = undefined;
	}
}
