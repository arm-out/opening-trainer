import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { Engine, type Evaluation, LITE_ENGINE } from '#lib/engine.ts';
import { finalEvaluation } from '#lib/review.ts';
import { REVIEW_NODES } from '#lib/saved-reviews.svelte.ts';

interface Options {
	nodes?: number;
	/** Which positions to evaluate, if not all of them. */
	only?: number[];
	/** How many cores to leave for the page and for other engines. */
	spare?: number;
}

/** Evaluates positions with as many small engines as the computer has cores for. */
export async function evaluateGame(
	positions: Position[],
	signal: AbortSignal,
	onevaluation: (index: number, evaluation: Evaluation) => void,
	{ nodes = REVIEW_NODES, only, spare = 1 }: Options = {}
) {
	const waiting: number[] = [];
	for (const [index, position] of positions.entries()) {
		if (only && !only.includes(index)) continue;
		const final = finalEvaluation(position);
		if (final) onevaluation(index, final);
		else waiting.push(index);
	}

	const cores = Math.max(1, (navigator.hardwareConcurrency || 2) - spare);
	const count = Math.min(cores, waiting.length);
	const engines = Array.from({ length: count }, () => new Engine(LITE_ENGINE));
	const quit = () => engines.forEach((engine) => engine.quit());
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
