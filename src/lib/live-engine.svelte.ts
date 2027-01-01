import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { Engine, type Evaluation, fullEngine, LITE_ENGINE } from '#lib/engine.ts';
import type { OpeningMove } from '#lib/opening.ts';
import { finalEvaluation } from '#lib/review.ts';

/** Something with a position on the board for the engine to look at. */
export interface Analysis {
	readonly position: Position;
	/** The deepest evaluation there is of the position. */
	readonly evaluation: Evaluation | undefined;
	/** Whether to run the engine. */
	readonly active: boolean;
	/** Takes what the engine found. */
	setLive(position: Position, evaluation: Evaluation): void;
	/** Plays the first of some moves. */
	choose(moves: OpeningMove[]): void;
}

/** Skips positions that are only passed through. */
const DELAY = 150;
const SEARCH = { limit: 'movetime 4000', lines: 3 };

/** Evaluates the position on the board, with the full engine if it's been downloaded. */
export class LiveEngine {
	readonly full: boolean;
	readonly #engine: Engine;
	#evaluation = $state.raw<{ position: Position; result: Evaluation }>();
	#failed = $state(false);

	constructor(fullUrl: string | undefined) {
		this.full = fullUrl !== undefined;
		this.#engine = new Engine(fullUrl ? fullEngine(fullUrl) : LITE_ENGINE);
	}

	get failed() {
		return this.#failed;
	}

	evaluationOf(position: Position): Evaluation | undefined {
		return this.#evaluation?.position === position ? this.#evaluation.result : undefined;
	}

	/** Returns a function that stops it. */
	evaluate(position: Position): () => void {
		const final = finalEvaluation(position);
		if (final) {
			this.#evaluation = { position, result: final };
			return () => {};
		}
		const request = new AbortController();
		const onupdate = (result: Evaluation) => (this.#evaluation = { position, result });
		const timer = setTimeout(() => {
			this.#engine
				.evaluate(makeFen(position.toSetup()), { ...SEARCH, signal: request.signal, onupdate })
				.catch(() => {
					if (!request.signal.aborted) this.#failed = true;
				});
		}, DELAY);
		return () => {
			clearTimeout(timer);
			request.abort();
		};
	}

	quit() {
		this.#engine.quit();
	}
}
