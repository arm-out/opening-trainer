import type { Digest } from '#lib/patterns.ts';

interface Metric {
	id: 'accuracy' | 'mistakes' | 'tactics';
	name: string;
	higherIsBetter: boolean;
	/** The smallest range for the graph, so that small changes look small. */
	range: number;
	format: (value: number) => string;
	/** How much a game counts, and its value. Games without any weight don't count. */
	measure: (digest: Digest) => Sample;
}

interface Sample {
	value: number;
	weight: number;
}

export interface TrendPoint {
	value: number;
	/** When the last of its games ended, in milliseconds. */
	endedAt: number;
}

export interface Trend extends Omit<Metric, 'measure'> {
	earlier: number;
	recent: number;
	change: 'better' | 'worse' | 'unclear';
	/** The average of several games in a row, oldest first. */
	points: TrendPoint[];
}

/** How many games are compared with the ones before them. */
const RECENT = 25;
/** How many it takes to compare at all. */
export const MIN_GAMES = 20;
/** How many games go into a point on the graph. */
const WINDOW = 10;
/** A change has to be this many times its standard error, which chance alone rarely gives. */
const CERTAIN = 2;
/** Less than this many chances say too little. */
const MIN_WEIGHT = 10;

const share = (count: number, total: number, scale: number): Sample => ({
	value: total > 0 ? (count / total) * scale : 0,
	weight: total
});

const outcomes = ({ moments }: Digest, ...wanted: string[]) =>
	moments.filter((moment) => 'outcome' in moment && wanted.includes(moment.outcome)).length;

const METRICS: Metric[] = [
	{
		id: 'accuracy',
		name: 'Accuracy',
		higherIsBetter: true,
		range: 20,
		format: (value) => `${value.toFixed(1)}%`,
		measure: ({ progress, ...digest }) => {
			const { accuracy } = progress ?? digest;
			return { value: accuracy ?? 0, weight: accuracy === undefined ? 0 : 1 };
		}
	},
	{
		id: 'mistakes',
		name: 'Mistakes per 40 moves',
		higherIsBetter: false,
		range: 4,
		format: (value) => value.toFixed(1),
		measure: ({ progress, ...digest }) => {
			const { mistakeCount, moveCount } = progress ?? digest;
			return share(mistakeCount, moveCount, 40);
		}
	},
	{
		id: 'tactics',
		name: 'Tactics found',
		higherIsBetter: true,
		range: 50,
		format: (value) => `${value.toFixed(0)}%`,
		measure: (digest) => share(outcomes(digest, 'found'), outcomes(digest, 'found', 'missed'), 100)
	}
];

const sumOf = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);

/** The average, and how far off chance could have put it. */
function average(samples: Sample[]) {
	const total = sumOf(samples.map(({ weight }) => weight));
	const mean = sumOf(samples.map(({ value, weight }) => value * weight)) / total;
	const spread = sumOf(samples.map(({ value, weight }) => (weight * (value - mean)) ** 2));
	const count = samples.length;
	return { mean, total, variance: (spread / total ** 2) * (count / (count - 1)) };
}

/** Compares the last games with all the ones before them. */
export function findTrends(digests: Digest[]) {
	const games = digests.toSorted((a, b) => a.endedAt - b.endedAt);
	if (games.length < MIN_GAMES) return undefined;
	const recentCount = Math.min(RECENT, Math.floor(games.length / 2));
	const earlierCount = games.length - recentCount;
	const trends = METRICS.flatMap(({ measure, ...metric }): Trend[] => {
		const all = games.map((game, index) => ({
			...measure(game),
			endedAt: game.endedAt,
			isRecent: index >= earlierCount
		}));
		const samples = all.filter(({ weight }) => weight > 0);
		const earlier = average(samples.filter(({ isRecent }) => !isRecent));
		const recent = average(samples.filter(({ isRecent }) => isRecent));
		if (!(earlier.total >= MIN_WEIGHT && recent.total >= MIN_WEIGHT)) return [];
		const difference = recent.mean - earlier.mean;
		const isCertain =
			Math.abs(difference) > CERTAIN * Math.sqrt(earlier.variance + recent.variance);
		const isBetter = difference > 0 === metric.higherIsBetter;
		const points = samples.slice(WINDOW - 1).map(({ endedAt }, index) => ({
			value: average(samples.slice(index, index + WINDOW)).mean,
			endedAt
		}));
		return [
			{
				...metric,
				earlier: earlier.mean,
				recent: recent.mean,
				change: !isCertain ? 'unclear' : isBetter ? 'better' : 'worse',
				points
			}
		];
	});
	return { trends, recentCount, earlierCount };
}
