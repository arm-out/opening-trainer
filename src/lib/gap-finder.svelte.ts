import { Chess } from 'chessops/chess';
import type { Color } from 'chessops/types';
import {
	ChessComError,
	fetchMonths,
	fetchPastGames,
	type PastGame,
	withPauses
} from '#lib/chesscom.ts';
import { mergeMoves } from '#lib/explorer.ts';
import { type Gap, GapTally } from '#lib/gaps.ts';
import { parseOpening } from '#lib/opening.ts';
import type { Study } from '#lib/repertoire.ts';

/** How many gaps to list. */
const LIMIT = 100;
/** Chess.com allows about 100 requests at once and then one every 2 seconds, in milliseconds. */
const SLOW_PACE = 2200;

/** Downloads every game the user played and ranks where they leave the repertoire. */
export class GapFinder {
	#open = $state(false);
	#gaps = $state.raw<Gap[]>([]);
	/** How many gaps there are, with the ones that aren't listed. */
	#total = $state(0);
	#gameCount = $state(0);
	#months = $state({ done: 0, total: 0 });
	#error = $state('');
	#paused = $state(false);
	#request = $state.raw<AbortController>();
	#missingSides = $state.raw<Color[]>([]);
	/** Only kept until the page is closed, latest first. */
	#games: PastGame[] = [];
	/** What's left to download. Missing until it's known. */
	#left: string[] | undefined;
	#username = '';
	#studies: Study[] = [];
	#tally: GapTally | undefined;

	/** Whether the gaps are listed in place of the repertoire. */
	get open() {
		return this.#open;
	}

	get gaps() {
		return this.#gaps;
	}

	get total() {
		return this.#total;
	}

	get gameCount() {
		return this.#gameCount;
	}

	get months() {
		return this.#months;
	}

	get error() {
		return this.#error;
	}

	/** Whether the download is waiting for Chess.com to allow more requests. */
	get paused() {
		return this.#paused;
	}

	get loading() {
		return this.#request !== undefined;
	}

	/** The sides without any chapters, whose games aren't counted. */
	get missingSides() {
		return this.#missingSides;
	}

	/**
	 * Picks up where an earlier download stopped, unless it's for someone else. Without a username
	 * there's nothing to download yet.
	 */
	show(username: string, studies: Study[]) {
		this.#open = true;
		if (username !== this.#username) this.#reset(username);
		if (studies !== this.#studies || !this.#tally) this.#compareWith(studies);
		void this.download();
	}

	/** Stops downloading too, because Chess.com may refuse parallel requests. */
	close() {
		this.#stop();
		this.#open = false;
	}

	refresh() {
		this.#stop();
		this.#reset(this.#username);
		this.#compareWith(this.#studies);
		void this.download();
	}

	async download() {
		if (!this.#username || this.loading) return;
		if (this.#missingSides.length === 2 || this.#left?.length === 0) return;
		const request = new AbortController();
		const { signal } = request;
		this.#request = request;
		this.#error = '';
		this.#paused = false;
		let slow = false;
		const patiently = <T>(load: () => Promise<T>) =>
			withPauses(load, signal, (paused) => {
				slow = true;
				if (!signal.aborted) this.#paused = paused;
			});
		try {
			if (!this.#left) {
				const months = await patiently(() => fetchMonths(this.#username, signal));
				if (signal.aborted) return;
				this.#left = months;
				this.#months = { done: 0, total: months.length };
			}
			while (this.#left.length > 0) {
				if (slow) await new Promise((resolve) => setTimeout(resolve, SLOW_PACE));
				if (signal.aborted) return;
				const [month] = this.#left;
				const games = await patiently(() => fetchPastGames(month, this.#username, signal));
				if (signal.aborted) return;
				this.#left = this.#left.slice(1);
				this.#months = { ...this.#months, done: this.#months.done + 1 };
				this.#games.push(...games);
				this.#tally?.add(games);
				this.#update();
			}
		} catch (cause) {
			if (signal.aborted) return;
			if (!(cause instanceof ChessComError)) throw cause;
			this.#error = cause.message;
		} finally {
			if (this.#request === request) this.#request = undefined;
		}
	}

	#stop() {
		this.#request?.abort();
		this.#request = undefined;
	}

	#reset(username: string) {
		this.#stop();
		this.#username = username;
		this.#games = [];
		this.#left = undefined;
		this.#months = { done: 0, total: 0 };
		this.#error = '';
		this.#tally = undefined;
	}

	#compareWith(studies: Study[]) {
		this.#studies = studies;
		const chapters = studies.flatMap(({ chapters }) => chapters);
		const treeFor = (side: Color) =>
			mergeMoves(chapters.filter(({ pgn }) => parseOpening(pgn)?.side === side));
		const trees = { white: treeFor('white'), black: treeFor('black') };
		this.#missingSides = (['white', 'black'] as const).filter((side) => trees[side].size === 0);
		this.#tally = new GapTally(Chess.default(), trees);
		this.#tally.add(this.#games);
		this.#update();
	}

	#update() {
		this.#gaps = this.#tally?.ranked(LIMIT) ?? [];
		this.#total = this.#tally?.size ?? 0;
		this.#gameCount = this.#games.length;
	}
}
