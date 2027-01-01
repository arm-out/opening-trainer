import { ChessComError, fetchRecentGames, type Game, parseUsername } from '#lib/chesscom.ts';
import { loadUsername, saveUsername } from '#lib/storage.ts';

/** How old the games can get before they're downloaded again, in milliseconds. */
const MAX_AGE = 2 * 60 * 1000;

/** The user's last games on Chess.com. Asks for their username only if it isn't saved yet. */
export class RecentGames {
	/** Whether the dialog that asks for a username is open. */
	asking = $state(false);
	#open = $state(false);
	#games = $state.raw<Game[]>([]);
	#error = $state('');
	#username = $state(loadUsername());
	#request = $state.raw<AbortController>();
	/** Whether the download is one the user didn't ask for. */
	#quiet = $state(false);
	/** When the games were last downloaded, in milliseconds. */
	#updatedAt = 0;
	readonly #onopen: () => void;
	/** What to do once the player is known, instead of listing their last games. */
	#onplayer: (() => void) | undefined;

	/** Calls back when the games are opened or the player changes. */
	constructor(onopen: () => void) {
		this.#onopen = onopen;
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

	/** Reads the username back from local storage. */
	reload() {
		const username = loadUsername();
		if (username === this.#username) return;
		this.cancel();
		this.#username = username;
		this.#games = [];
		this.#updatedAt = 0;
		if (username) void this.refresh();
	}

	get loading() {
		return this.#request !== undefined && !this.#quiet;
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
		this.#onopen();
		if (this.#isOld) void this.refresh();
	}

	/** Keeps the games, so that they're there at once the next time. */
	close() {
		this.#open = false;
		this.#error = '';
	}

	/** Keeps the games up to date while the page is visible. Returns a function that stops it. */
	watch(canDownload: () => boolean): () => void {
		const update = () => {
			if (document.hidden || !this.#username || !this.#isOld || !canDownload()) return;
			void this.#download(true);
		};
		update();
		const timer = setInterval(update, MAX_AGE);
		document.addEventListener('visibilitychange', update);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', update);
		};
	}

	refresh() {
		return this.#download(false);
	}

	/** Makes way for other downloads, because Chess.com may refuse parallel requests. */
	cancel() {
		this.#request?.abort();
		this.#request = undefined;
	}

	get #isOld() {
		// Timers can be a little early.
		return Date.now() - this.#updatedAt > MAX_AGE - 1000;
	}

	async #download(quiet: boolean) {
		if (!quiet) this.#error = '';
		if (this.#request) {
			this.#quiet &&= quiet;
			return;
		}
		const request = new AbortController();
		this.#request = request;
		this.#quiet = quiet;
		try {
			const games = await fetchRecentGames(this.#username, request.signal);
			if (request.signal.aborted) return;
			this.#update(games);
		} catch (cause) {
			if (request.signal.aborted) return;
			if (!(cause instanceof ChessComError)) throw cause;
			if (!this.#quiet) this.#error = cause.message;
		} finally {
			if (this.#request === request) this.#request = undefined;
		}
	}

	#update(games: Game[]) {
		this.#updatedAt = Date.now();
		const isSame =
			games.length === this.#games.length &&
			games.every(({ url }, index) => url === this.#games[index].url);
		if (!isSame) this.#games = games;
	}

	/** Returns what went wrong, if anything. The player only changes once their games are in. */
	async changePlayer(input: string, signal: AbortSignal): Promise<string | undefined> {
		const name = parseUsername(input);
		if (!name) return 'Enter a Chess.com username.';
		try {
			const games = await fetchRecentGames(name, signal);
			if (signal.aborted) return;
			this.cancel();
			this.#username = name;
			this.#update(games);
			saveUsername(name);
			this.#error = '';
			if (this.#onplayer) {
				this.#onplayer();
				return;
			}
			this.#open = true;
			this.#onopen();
		} catch (cause) {
			if (signal.aborted) return;
			if (!(cause instanceof ChessComError)) throw cause;
			return cause.message;
		}
	}
}
