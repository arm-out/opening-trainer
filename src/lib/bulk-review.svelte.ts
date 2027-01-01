import type { Color } from 'chessops/types';
import type { Game } from '#lib/chesscom.ts';
import { digests } from '#lib/digests.svelte.ts';
import type { Evaluation } from '#lib/engine.ts';
import { evaluateGame, startEngines } from '#lib/evaluate-game.ts';
import { mergeMoves } from '#lib/explorer.ts';
import { parseOpening } from '#lib/opening.ts';
import { checkPrep } from '#lib/prep.ts';
import type { Repertoire } from '#lib/repertoire.ts';
import { accuracyOf, judge } from '#lib/review.ts';
import { savedReviews } from '#lib/saved-reviews.svelte.ts';

/** Reviews all the games that weren't reviewed yet, one after the other. */
export class BulkReview {
	readonly #games: () => Game[];
	readonly #chapters: () => Repertoire[];
	#wanted = $state(false);
	#request = $state.raw<AbortController>();
	/** How much of the current game is done, from 0 to 1. */
	#progress = $state(0);
	#error = $state('');

	constructor(games: () => Game[], chapters: () => Repertoire[]) {
		this.#games = games;
		this.#chapters = chapters;
	}

	get left(): Game[] {
		return this.#games().filter(({ url }) => !digests.has(url));
	}

	get running() {
		return this.#wanted && this.#request !== undefined;
	}

	get progress() {
		return this.#progress;
	}

	get error() {
		return this.#error;
	}

	start() {
		this.#wanted = true;
		this.resume();
	}

	stop() {
		this.#wanted = false;
		this.pause();
	}

	/** Makes way for something else that needs the computer. */
	pause() {
		this.#request?.abort();
		this.#request = undefined;
		this.#progress = 0;
	}

	/** Goes on if it was started before. Games that were reviewed earlier are always included. */
	resume() {
		if (this.#request) return;
		const request = new AbortController();
		this.#request = request;
		this.#error = '';
		void this.#run(request.signal).finally(() => {
			if (this.#request === request) this.#request = undefined;
		});
	}

	async #run(signal: AbortSignal) {
		const chapters = this.#chapters();
		const treeFor = (side: Color) =>
			mergeMoves(chapters.filter(({ pgn }) => parseOpening(pgn)?.side === side));
		const trees = { white: treeFor('white'), black: treeFor('black') };
		const finish = (game: Game, evaluations: Evaluation[]) => {
			const { start, lines } = game.opening;
			const [moves] = lines;
			const prepLength = checkPrep(game.opening, game.side, trees[game.side]).moves.length;
			const context = { start, moves, evaluations, prepLength };
			const verdicts = moves.map((_, ply) => judge(context, ply));
			digests.save(game, evaluations, verdicts);
			return accuracyOf(game.side, moves, verdicts);
		};

		const unknown: Game[] = [];
		for (const game of this.left) {
			// Keeps the page responsive.
			await new Promise((resolve) => setTimeout(resolve));
			if (signal.aborted) return;
			const saved = savedReviews.get(game.url)?.evaluations;
			if (saved?.length === game.opening.lines[0].length + 1) finish(game, saved);
			else unknown.push(game);
		}
		if (!this.#wanted || unknown.length === 0) return;

		const engines = startEngines(2);
		const quit = () => engines.forEach((engine) => engine.quit());
		signal.addEventListener('abort', quit, { once: true });
		try {
			for (const game of unknown) {
				// It may have been opened in the meantime.
				if (digests.has(game.url)) continue;
				const positions = [game.opening.start, ...game.opening.lines[0].map(({ after }) => after)];
				const evaluations: Evaluation[] = [];
				let count = 0;
				this.#progress = 0;
				await evaluateGame(
					positions,
					signal,
					(index, evaluation) => {
						evaluations[index] = evaluation;
						count += 1;
						this.#progress = count / positions.length;
					},
					{ engines }
				);
				if (signal.aborted) return;
				savedReviews.save(game, { evaluations, accuracy: finish(game, evaluations) });
			}
			this.#wanted = false;
		} catch {
			if (signal.aborted) return;
			this.#error = "The engine couldn't review your games.";
			this.#wanted = false;
		} finally {
			signal.removeEventListener('abort', quit);
			quit();
		}
	}
}
