import type { Game } from '#lib/chesscom.ts';
import type { Evaluation } from '#lib/engine.ts';
import { countPaces } from '#lib/pace.ts';
import { type Digest, findMoments, MAX_DIGESTS } from '#lib/patterns.ts';
import { accuracyOf, type Verdict } from '#lib/review.ts';
import { loadDigests, saveDigests } from '#lib/storage.ts';

/** Keeps what's left of reviewed games, which outlasts the reviews themselves. */
class Digests {
	#digests = $state.raw(loadDigests());

	/** Reads them back from local storage. */
	reload() {
		this.#digests = loadDigests();
	}

	has(url: string) {
		return url in this.#digests;
	}

	get(url: string): Digest | undefined {
		return this.#digests[url];
	}

	/** The games of a player, latest first. */
	of(player: string): [url: string, digest: Digest][] {
		return Object.entries(this.#digests)
			.filter(([, digest]) => digest.player === player.toLowerCase())
			.sort(([, a], [, b]) => b.endedAt - a.endedAt);
	}

	save(
		{ url, player, speed, side, endedAt, opening, clocks }: Game,
		evaluations: (Evaluation | undefined)[],
		verdicts: (Verdict | undefined)[]
	) {
		const { start, lines } = opening;
		const [moves] = lines;
		const earlier = this.#digests[url];
		const digest: Digest = {
			player,
			speed,
			endedAt: endedAt.getTime(),
			accuracy: accuracyOf(side, moves, verdicts),
			...findMoments({ start, moves, evaluations }, verdicts, side),
			paces: clocks && countPaces(clocks, moves, verdicts, side)
		};
		if (earlier) {
			// The longer search is stricter, and not every game gets it. Progress needs the same for all.
			const { accuracy, moveCount, mistakeCount } = earlier;
			digest.progress = earlier.progress ?? { accuracy, moveCount, mistakeCount };
		}
		const others = Object.entries(this.#digests)
			.filter(([other]) => other !== url)
			.sort(([, a], [, b]) => a.endedAt - b.endedAt);
		this.#digests = Object.fromEntries([...others.slice(1 - MAX_DIGESTS), [url, digest]]);
		saveDigests(this.#digests);
	}
}

export const digests = new Digests();
