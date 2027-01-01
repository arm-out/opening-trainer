import { LichessError, sendSolution, type Solution } from '#lib/lichess-puzzles.ts';
import { loadAccount, saveAccount } from '#lib/storage.ts';

const LICHESS = 'https://lichess.org';
const SCOPES = 'puzzle:read puzzle:write';
const ATTEMPT_KEY = 'opening-trainer:login';

/** The user's account on Lichess, as it's saved on this device. */
export interface Account {
	token: string;
	username: string;
	/** For puzzles. Missing until Lichess has said it. */
	rating?: number;
	/** Results that couldn't be sent yet, oldest first. */
	unsent: Solution[];
}

/** Logs in to Lichess to send results of puzzles. It isn't synced, so every device logs in itself. */
class LichessAccount {
	#account = $state.raw<Account | undefined>(loadAccount());
	#error = $state('');
	#sending: Promise<void> | undefined;
	/** How much the last puzzles changed the rating, by their ID. */
	#changes = $state.raw<Record<string, number>>({});

	get username() {
		return this.#account?.username;
	}

	get token() {
		return this.#account?.token ?? '';
	}

	get rating() {
		return this.#account?.rating;
	}

	get error() {
		return this.#error;
	}

	/** Reads it back from local storage. */
	reload() {
		this.#account = loadAccount();
	}

	changeFrom(id: string): number | undefined {
		return this.#changes[id];
	}

	setRating(rating: number | undefined) {
		if (rating !== undefined && this.#account) this.#save({ ...this.#account, rating });
	}

	/** Goes to Lichess, which sends the user back here. See finishLogin. */
	async login() {
		if (!isSecureContext) {
			this.#error = 'Logging in only works over https.';
			return;
		}
		const verifier = randomText();
		const state = randomText();
		sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify({ verifier, state }));
		const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
		const query = new URLSearchParams({
			response_type: 'code',
			client_id: location.host,
			redirect_uri: `${location.origin}/`,
			code_challenge_method: 'S256',
			code_challenge: toBase64Url(new Uint8Array(hash)),
			scope: SCOPES,
			state
		});
		location.assign(`${LICHESS}/oauth?${query}`);
	}

	/** Takes what Lichess added to the address. Returns whether it was about logging in. */
	async finishLogin(query: URLSearchParams): Promise<boolean> {
		const attempt = readAttempt();
		if (!attempt || query.get('state') !== attempt.state) return false;
		sessionStorage.removeItem(ATTEMPT_KEY);
		const code = query.get('code');
		if (!code) {
			this.#error = 'You cancelled logging in to Lichess.';
			return true;
		}
		try {
			const response = await fetch(`${LICHESS}/api/token`, {
				method: 'POST',
				body: new URLSearchParams({
					grant_type: 'authorization_code',
					code,
					code_verifier: attempt.verifier,
					redirect_uri: `${location.origin}/`,
					client_id: location.host
				})
			});
			if (!response.ok) throw new Error(`Status ${response.status}`);
			const { access_token: token } = (await response.json()) as { access_token: string };
			const account = await fetch(`${LICHESS}/api/account`, {
				headers: { authorization: `Bearer ${token}` }
			});
			if (!account.ok) throw new Error(`Status ${account.status}`);
			const { username, perfs } = (await account.json()) as {
				username: string;
				perfs?: { puzzle?: { rating: number } };
			};
			// What's left from before is only for the same user.
			const unsent = this.username === username ? (this.#account?.unsent ?? []) : [];
			this.#error = '';
			this.#save({ token, username, rating: perfs?.puzzle?.rating, unsent });
			void this.sendUnsent();
		} catch {
			this.#error = "Logging in to Lichess didn't work. Try again.";
		}
		return true;
	}

	async logout() {
		const { token } = this;
		this.#save(undefined);
		this.#error = '';
		try {
			await fetch(`${LICHESS}/api/token`, {
				method: 'DELETE',
				headers: { authorization: `Bearer ${token}` }
			});
		} catch {
			// It's gone from this device anyway.
		}
	}

	/** Sends the result of a puzzle, or keeps it until Lichess can be reached. */
	send(solution: Solution) {
		if (!this.#account) return;
		this.#save({ ...this.#account, unsent: [...this.#account.unsent, solution] });
		void this.sendUnsent();
	}

	/** Tries again to send what could not be sent before. */
	sendUnsent(): Promise<void> {
		this.#sending ??= this.#sendAll().finally(() => (this.#sending = undefined));
		return this.#sending;
	}

	async #sendAll() {
		try {
			for (let next = this.#account?.unsent[0]; next; next = this.#account?.unsent[0]) {
				const { token } = this;
				if (!token) return;
				const { rating, change } = await sendSolution(next, token);
				if (!this.#account || this.token !== token) return;
				this.#error = '';
				if (change !== undefined && next.rated) {
					this.#changes = { ...this.#changes, [next.id]: change };
				}
				this.#save({
					...this.#account,
					rating: rating ?? this.#account.rating,
					unsent: this.#account.unsent.slice(1)
				});
			}
		} catch (cause) {
			if (!(cause instanceof LichessError)) throw cause;
			this.fail(cause);
		}
	}

	/** Shows an error. If the login has ended, the results are kept for the next one. */
	fail(cause: LichessError) {
		this.#error = cause.message;
		if (cause.loggedOut && this.#account) this.#save({ ...this.#account, token: '' });
	}

	#save(account: Account | undefined) {
		this.#account = account;
		saveAccount(account);
	}
}

export const lichess = new LichessAccount();

function readAttempt(): { verifier: string; state: string } | undefined {
	try {
		const saved = JSON.parse(sessionStorage.getItem(ATTEMPT_KEY) ?? 'null') as {
			verifier: string;
			state: string;
		} | null;
		return saved ?? undefined;
	} catch {
		return undefined;
	}
}

const randomText = () => toBase64Url(crypto.getRandomValues(new Uint8Array(48)));

const toBase64Url = (bytes: Uint8Array) =>
	btoa(String.fromCharCode(...bytes))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replaceAll('=', '');
