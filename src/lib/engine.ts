import { BASE, PARTS, partName } from '#lib/stockfish.ts';

export const LITE_ENGINE = `${BASE}/lite.js`;

/** The full engine, which needs the URL of its joined file. See full-engine.svelte.ts. */
export const fullEngine = (wasmUrl: string) => `${BASE}/full.js#${encodeURIComponent(wasmUrl)}`;

export const FULL_ENGINE_PARTS = Array.from(
	{ length: PARTS },
	(_, part) => `${BASE}/${partName(part)}`
);

/** How good a position is for the side to move: in centipawns, or the moves until mate. */
export type Score = { cp: number } | { mate: number };

export interface EngineLine {
	score: Score;
	/** In UCI notation, where castling is the king moving two squares. */
	moves: string[];
}

export interface Evaluation {
	depth: number;
	/** The best moves, best first. Empty if the game is over. */
	lines: EngineLine[];
}

export interface Search {
	/** When to stop, as in "nodes 100000" or "movetime 1000". */
	limit: string;
	/** How many moves to compare. */
	lines: number;
	/** Forgets earlier searches, so that the result doesn't depend on them. */
	fresh?: boolean;
	signal?: AbortSignal;
	onupdate?: (evaluation: Evaluation) => void;
}

/** Runs Stockfish in a worker. Searches wait for the one before them to stop. */
export class Engine {
	readonly #worker: Worker;
	readonly #failed: Promise<never>;
	#previous: Promise<unknown>;
	#onmessage: (message: string) => void = () => {};

	constructor(url: string) {
		this.#worker = new Worker(url);
		this.#failed = new Promise((_, reject) => {
			this.#worker.onerror = (event) => {
				event.preventDefault();
				reject(new Error(event.message || "The engine couldn't start."));
			};
		});
		// It's only an error for the searches, which all race against it.
		this.#failed.catch(() => {});
		this.#worker.onmessage = ({ data }) => this.#onmessage(String(data));
		this.#previous = this.#send('uci', 'uciok');
	}

	async evaluate(fen: string, search: Search): Promise<Evaluation> {
		const previous = this.#previous;
		const current = Promise.race([
			this.#failed,
			previous.then(() => {
				search.signal?.throwIfAborted();
				return this.#search(fen, search);
			})
		]);
		this.#previous = current.catch(() => {});
		return current;
	}

	quit() {
		this.#worker.terminate();
	}

	async #search(fen: string, { limit, lines: count, fresh, signal, onupdate }: Search) {
		const stop = () => this.#worker.postMessage('stop');
		signal?.addEventListener('abort', stop, { once: true });
		let evaluation: Evaluation = { depth: 0, lines: [] };
		if (fresh) this.#worker.postMessage('ucinewgame');
		this.#worker.postMessage(`setoption name MultiPV value ${count}`);
		this.#worker.postMessage(`position fen ${fen}`);
		await this.#send(`go ${limit}`, 'bestmove', (message) => {
			const info = parseInfo(message);
			if (!info) return;
			const { depth, rank, line } = info;
			evaluation = { depth, lines: evaluation.lines.toSpliced(rank - 1, 1, line) };
			if (!signal?.aborted) onupdate?.(evaluation);
		});
		signal?.removeEventListener('abort', stop);
		signal?.throwIfAborted();
		return evaluation;
	}

	#send(command: string, answer: string, onmessage?: (message: string) => void) {
		return new Promise<void>((resolve) => {
			this.#onmessage = (message) => {
				if (message.startsWith(answer)) resolve();
				else onmessage?.(message);
			};
			this.#worker.postMessage(command);
		});
	}
}

/** Reads a line like "info depth 12 multipv 1 score cp 31 nodes 5021 pv e2e4 e7e5". */
export function parseInfo(message: string) {
	const match = message.match(
		/^info depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+) (?!lowerbound|upperbound).*? pv (.+)$/
	);
	if (!match) return undefined;
	const [, depth, rank, unit, value, moves] = match;
	const score: Score = unit === 'cp' ? { cp: Number(value) } : { mate: Number(value) };
	return {
		depth: Number(depth),
		rank: Number(rank),
		line: { score, moves: moves.trim().split(' ') }
	};
}
