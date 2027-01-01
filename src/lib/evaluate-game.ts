import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { Engine, type Evaluation, LITE_ENGINE } from '#lib/engine.ts';
import { finalEvaluation } from '#lib/review.ts';
import { REVIEW_NODES } from '#lib/saved-reviews.svelte.ts';

/** Starts as many small engines as the computer has cores for, apart from the spare ones. */
export function startEngines(spare: number, limit = Infinity): Engine[] {
	const cores = Math.max(1, (navigator.hardwareConcurrency || 2) - spare);
	return Array.from({ length: Math.min(cores, limit) }, () => new Engine(LITE_ENGINE));
}

interface Options {
	nodes?: number;
	/** Which positions to evaluate, if not all of them. */
	only?: number[];
	/** How many cores to leave for the page and for other engines. */
	spare?: number;
	/** Engines to use instead of new ones. They're left running. */
	engines?: Engine[];
}

/** Evaluates positions with several small engines at once. */
export async function evaluateGame(
	positions: Position[],
	signal: AbortSignal,
	onevaluation: (index: number, evaluation: Evaluation) => void,
	{ nodes = REVIEW_NODES, only, spare = 1, engines: running }: Options = {}
) {
	const waiting: number[] = [];
	for (const [index, position] of positions.entries()) {
		if (only && !only.includes(index)) continue;
		const final = finalEvaluation(position);
		if (final) onevaluation(index, final);
		else waiting.push(index);
	}

	const engines = running ?? startEngines(spare, waiting.length);
	const quit = () => {
		if (!running) engines.forEach((engine) => engine.quit());
	};
	signal.addEventListener('abort', quit, { once: true });
	try {
		await Promise.all(
			engines.map(async (engine) => {
				for (let index = waiting.shift(); index !== undefined; index = waiting.shift()) {
					const evaluation = await engine.evaluate(makeFen(positions[index].toSetup()), {
						limit: `nodes ${nodes}`,
						lines: 2,
						fresh: true
					});
					if (signal.aborted) return;
					onevaluation(index, evaluation);
				}
			})
		);
	} finally {
		signal.removeEventListener('abort', quit);
		quit();
	}
}
