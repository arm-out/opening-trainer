import { INITIAL_FEN } from 'chessops/fen';
import { BulkReview } from '#lib/bulk-review.svelte.ts';
import type { Game } from '#lib/chesscom.ts';
import { digests } from '#lib/digests.svelte.ts';
import { comparePaces } from '#lib/pace.ts';
import { countPatterns, type Found } from '#lib/patterns.ts';
import { findTrends } from '#lib/progress.ts';
import { RatingHistory } from '#lib/rating-history.svelte.ts';
import { findRatingTrend } from '#lib/ratings.ts';
import type { Repertoire } from '#lib/repertoire.ts';
import { savedReviews } from '#lib/saved-reviews.svelte.ts';
import type { Annotation, BoardView } from '#lib/trainer.svelte.ts';

/** What the user's last games have in common, and whether they're getting better. */
export class PatternView {
	readonly bulk: BulkReview;
	readonly #ratings = new RatingHistory();
	readonly annotations: Annotation[] = [];
	readonly view: BoardView = {
		fen: INITIAL_FEN,
		orientation: 'white',
		turn: 'white',
		check: false,
		shapes: []
	};
	readonly #games: () => Game[];
	readonly #player: () => string;
	tab = $state<'patterns' | 'progress'>('patterns');
	/** Which pattern shows its moments. */
	#selected = $state<string>();
	/** Only counts games of this speed if it's set. */
	#speed = $state<string>();

	/** Takes the user's last games, latest first. */
	constructor(games: () => Game[], player: () => string, chapters: () => Repertoire[]) {
		this.#games = games;
		this.#player = player;
		this.bulk = new BulkReview(games, chapters);
	}

	get games() {
		return this.#games();
	}

	readonly #history = $derived.by(() => digests.of(this.#player()));

	/** The speeds the user plays, most frequent first. */
	readonly speeds = $derived.by(() => {
		const counts: Record<string, number> = {};
		const unknown = this.#games().filter(({ url }) => !digests.has(url));
		for (const { speed } of [...this.#history.map(([, digest]) => digest), ...unknown]) {
			counts[speed] = (counts[speed] ?? 0) + 1;
		}
		return Object.keys(counts)
			.filter(Boolean)
			.sort((a, b) => counts[b] - counts[a]);
	});

	get speed() {
		return this.#speed !== undefined && this.speeds.includes(this.#speed) ? this.#speed : undefined;
	}

	set speed(speed: string | undefined) {
		this.#speed = speed;
	}

	/** The last games that were reviewed. */
	readonly #recent = $derived.by(() => {
		const urls = this.#games().map(({ url }) => url);
		return this.#history.filter(
			([url, { speed }]) => urls.includes(url) && (!this.speed || speed === this.speed)
		);
	});

	readonly count = $derived(this.#recent.length);

	readonly patterns = $derived(countPatterns(this.#recent));

	/** Whether the user goes wrong more often when they're fast, slow or short of time. */
	readonly paces = $derived(comparePaces(this.#recent.map(([, { paces }]) => paces)));

	/** Games of different speeds don't compare, so this is about the most frequent one. */
	readonly progressSpeed = $derived(this.speed ?? this.speeds.at(0));

	/** Includes games that are too old to be listed. */
	readonly progressCount = $derived(this.#compared.length);

	get #compared() {
		return this.#history
			.map(([, digest]) => digest)
			.filter(({ speed }) => speed === (this.progressSpeed ?? speed));
	}

	readonly progress = $derived.by(() => findTrends(this.#compared));

	/** Missing until the ratings are in, and null if there are none. */
	readonly rating = $derived.by(() => {
		const games = this.#ratings.of(this.#player());
		const ofSpeed = games?.filter(({ speed }) => speed === this.progressSpeed);
		return ofSpeed && (findRatingTrend(ofSpeed) ?? null);
	});

	get ratingError() {
		return this.#ratings.error;
	}

	/** Returns a function that stops it. */
	loadRatings() {
		return this.#ratings.load(this.#player());
	}

	get selected() {
		return this.#selected;
	}

	toggle(id: string) {
		this.#selected = this.#selected === id ? undefined : id;
	}

	/** The moments whose games can still be replayed. */
	replayable(moments: Found[]): Found[] {
		return moments.filter(({ url }) => savedReviews.get(url) !== undefined);
	}

	gameOf({ url }: Found): Game | undefined {
		return this.games.find((game) => game.url === url);
	}

	/** There's nothing on the board. */
	browse() {}
	play() {}
}
