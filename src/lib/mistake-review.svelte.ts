import { makeFen } from 'chessops/fen';
import type { SquareName } from 'chessops/types';
import { evaluateGame, startEngines } from '#lib/evaluate-game.ts';
import { mistakes } from '#lib/mistakes.svelte.ts';
import { type FoundCard, toStep } from '#lib/mistakes.ts';
import { Retry, type RetryStep } from '#lib/retry.svelte.ts';
import { RECHECK_NODES } from '#lib/saved-reviews.svelte.ts';
import type { Annotation, BoardView } from '#lib/trainer.svelte.ts';

/** Goes through the mistakes that are due, until the user has found a better move for each. */
export class MistakeReview {
	readonly annotations: Annotation[] = [];
	readonly #first: BoardView | undefined;
	readonly #onclose: () => void;
	readonly #request = new AbortController();
	#retry = $state.raw<Retry>();

	constructor(cards: FoundCard[], onclose: () => void) {
		this.#onclose = onclose;
		const first = cards.length > 0 ? toStep(cards[0]) : undefined;
		this.#first = first && viewOf(first);
		void this.#prepare(cards);
	}

	/** Has to be called when it's put away, or the engines keep going. */
	stop() {
		this.#request.abort();
		this.#retry?.stop();
	}

	/** Missing until the first position has been checked. */
	get retry() {
		return this.#retry;
	}

	get view(): BoardView | undefined {
		return this.#retry?.view ?? this.#first;
	}

	get waiting() {
		return this.#retry?.waiting ?? false;
	}

	advance() {
		this.#retry?.next();
	}

	/** There's nothing to step through. */
	browse() {}

	play(from: SquareName, to: SquareName) {
		this.#retry?.play(from, to);
	}

	/** Checks the positions one by one, while the user is already looking for moves. */
	async #prepare(cards: FoundCard[]) {
		const { signal } = this.#request;
		for (const [index, card] of cards.entries()) {
			const step = toStep(await this.#recheck(card));
			if (signal.aborted) return;
			const expected = cards.length - index - 1;
			if (step) {
				step.ongrade = (right) => mistakes.grade(card, right);
				if (this.#retry) this.#retry.add(step);
				else this.#retry = new Retry([step], 0, this.#onclose);
			} else mistakes.remove(card);
			this.#retry?.expect(expected);
		}
		if (!this.#retry) this.#onclose();
	}

	/** Searches longer, because the first search is often wrong about what's a mistake. */
	async #recheck(card: FoundCard): Promise<FoundCard> {
		const index = card.moves.length - 1;
		const only = [index, index + 1].filter((index) => !card.evaluations[index].rechecked);
		const step = toStep(card);
		if (only.length === 0 || !step) return card;
		const { signal } = this.#request;
		const evaluations = [...card.evaluations];
		const engines = startEngines(2, only.length);
		try {
			await evaluateGame(
				[step.source.game.opening.start, ...step.source.moves.map(({ after }) => after)],
				signal,
				(index, evaluation) => (evaluations[index] = { ...evaluation, rechecked: true }),
				{ nodes: RECHECK_NODES, only, engines }
			);
		} catch {
			// The first search is still good enough.
			return card;
		} finally {
			engines.forEach((engine) => engine.quit());
		}
		if (signal.aborted) return card;
		mistakes.recheck(card, evaluations);
		return { ...card, evaluations };
	}
}

/** The position without a way to move yet. */
function viewOf({ source, ply }: RetryStep): BoardView {
	const position = source.positionAt(ply);
	return {
		fen: makeFen(position.toSetup()),
		orientation: source.game.side,
		turn: position.turn,
		check: position.isCheck(),
		shapes: []
	};
}
