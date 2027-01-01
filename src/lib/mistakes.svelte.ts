import type { Game } from '#lib/chesscom.ts';
import {
	findCards,
	type FoundCard,
	type GameMistakes,
	type MistakeCard,
	pickCards
} from '#lib/mistakes.ts';
import type { Verdict } from '#lib/review.ts';
import type { ReviewEvaluation } from '#lib/saved-reviews.svelte.ts';
import { schedule } from '#lib/schedule.svelte.ts';
import { addReview } from '#lib/schedule.ts';
import { loadMistakes, saveMistakes } from '#lib/storage.ts';

/** How many games to keep the mistakes of. Each mistake takes about a kilobyte. */
const MAX_GAMES = 300;

type CardId = Pick<FoundCard, 'url' | 'ply'>;

/** The mistakes from the user's games, which are reviewed apart from the openings. */
class Mistakes {
	error = $state('');
	#games = $state.raw(loadMistakes());

	/** Reads them back from local storage. */
	reload() {
		this.#games = loadMistakes();
	}

	/** Whether the mistakes of a game are known. */
	has(url: string) {
		return url in this.#games;
	}

	/** What a player has to review today. */
	pick(player: string) {
		const games = Object.entries(this.#games)
			.filter(([, game]) => game.player === player.toLowerCase())
			.sort(([, a], [, b]) => b.endedAt - a.endedAt);
		return pickCards(games, schedule.today);
	}

	/** Takes the mistakes from a game. The ones that were there already keep their reviews. */
	save(game: Game, evaluations: ReviewEvaluation[], verdicts: (Verdict | undefined)[]) {
		const { url, player, speed, side, opponent, result, endedAt } = game;
		const earlier = this.#games[url]?.cards ?? [];
		const cards = findCards(game, evaluations, verdicts).map((card) => ({
			...card,
			reviews: earlier.find(({ ply }) => ply === card.ply)?.reviews ?? []
		}));
		const others = Object.entries(this.#games)
			.filter(([other]) => other !== url)
			.sort(([, a], [, b]) => a.endedAt - b.endedAt);
		this.#save(
			Object.fromEntries([
				...others.slice(1 - MAX_GAMES),
				[url, { player, speed, side, opponent, result, endedAt: endedAt.getTime(), cards }]
			])
		);
	}

	/** Replaces the evaluations with ones from a longer search. */
	recheck(id: CardId, evaluations: ReviewEvaluation[]) {
		this.#change(id, (card) => [{ ...card, evaluations }]);
	}

	remove(id: CardId) {
		this.#change(id, () => []);
	}

	grade(id: CardId, right: boolean) {
		schedule.refresh();
		this.#change(id, (card) => {
			const { reviews } = addReview({ reviews: card.reviews }, 'reviews', schedule.today, right);
			return [{ ...card, reviews }];
		});
	}

	#change({ url, ply }: CardId, change: (card: MistakeCard) => MistakeCard[]) {
		const game = this.#games[url];
		if (!game) return;
		const cards = game.cards.flatMap((card) => (card.ply === ply ? change(card) : [card]));
		this.#save({ ...this.#games, [url]: { ...game, cards } });
	}

	#save(games: Record<string, GameMistakes>) {
		this.#games = games;
		this.error = saveMistakes(games)
			? ''
			: "Couldn't save your mistakes to this browser's storage. They will be lost on reload.";
	}
}

export const mistakes = new Mistakes();
