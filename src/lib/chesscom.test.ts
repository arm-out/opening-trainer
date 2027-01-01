import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	fetchMonths,
	fetchPastGames,
	fetchRatings,
	fetchRecentGames,
	latestGames,
	MAX_GAMES,
	parseUsername,
	withPauses
} from '#lib/chesscom.ts';

type ApiGame = Parameters<typeof latestGames>[0][number];

const PGN = '[Event "Live Chess"]\n\n1. e4 {[%clk 0:02:59]} 1... e5 {[%clk 0:02:58.1]} 1-0';

const apiGame = (changes: Partial<ApiGame> = {}): ApiGame => ({
	url: 'https://www.chess.com/game/live/1',
	pgn: PGN,
	rules: 'chess',
	end_time: 1000,
	white: { username: 'Me', result: 'win' },
	black: { username: 'Rival', result: 'resigned' },
	...changes
});

describe('parseUsername', () => {
	it('reads names and profile links', () => {
		for (const input of [' some-Player_1 ', '@some-Player_1', 'chess.com/member/some-Player_1']) {
			expect(parseUsername(input)).toBe('some-Player_1');
		}
		for (const input of ['', 'two words', '../archives', 'https://lichess.org/@/someone']) {
			expect(parseUsername(input)).toBeUndefined();
		}
	});
});

describe('latestGames', () => {
	it('takes the last standard games that have moves, latest first', () => {
		const games = latestGames(
			[
				apiGame({ url: 'old', end_time: 1 }),
				apiGame({ url: 'latest', end_time: 3 }),
				apiGame({ url: 'middle', end_time: 2 }),
				apiGame({ url: 'variant', end_time: 4, rules: 'chess960' }),
				apiGame({ url: 'empty', end_time: 5, pgn: '[Event "x"]\n\n0-1' }),
				apiGame({ url: 'missing', end_time: 6, pgn: undefined })
			],
			'me',
			2
		);
		expect(games.map(({ url }) => url)).toEqual(['latest', 'middle']);
		expect(games[0].opening.lines[0].map(({ san, note }) => san + note.text)).toEqual(['e4', 'e5']);
	});

	it("knows the player's side and result", () => {
		expect(latestGames([apiGame()], 'ME', 1)[0]).toMatchObject({
			side: 'white',
			opponent: 'Rival',
			result: 'won'
		});
		expect(latestGames([apiGame()], 'rival', 1)[0]).toMatchObject({
			side: 'black',
			opponent: 'Me',
			result: 'lost'
		});
		const agreed = { username: 'Me', result: 'agreed' };
		expect(latestGames([apiGame({ white: agreed, black: agreed })], 'me', 1)[0].result).toBe(
			'drew'
		);
	});
});

describe('fetchRatings', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('takes the rating after each rated game of standard chess', async () => {
		const me = { username: 'Me', result: 'win', rating: 1500 };
		const games = [
			apiGame({ rated: true, time_class: 'blitz', white: me }),
			apiGame({
				rated: true,
				time_class: 'rapid',
				black: { ...me, rating: 1600 },
				white: { ...me, username: 'Rival' }
			}),
			apiGame({ rated: false, white: me }),
			apiGame({ rated: true, rules: 'chess960', white: me })
		];
		vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ games })));
		expect(await fetchRatings('month', 'me')).toEqual([
			{ speed: 'blitz', rating: 1500, endedAt: 1_000_000 },
			{ speed: 'rapid', rating: 1600, endedAt: 1_000_000 }
		]);
	});
});

describe('fetchRecentGames', () => {
	afterEach(() => vi.unstubAllGlobals());

	/** Answers requests by URL, and with a 404 for the rest. */
	function serve(replies: Record<string, unknown>) {
		const fetch = vi.fn((url: string) =>
			Promise.resolve(
				url in replies ? Response.json(replies[url]) : new Response('', { status: 404 })
			)
		);
		vi.stubGlobal('fetch', fetch);
		return fetch;
	}

	const ARCHIVES = 'https://api.chess.com/pub/player/me/games/archives';

	it('goes back as many months as it takes to find enough games', async () => {
		const fetch = serve({
			[ARCHIVES]: { archives: ['first', 'second', 'third'] },
			first: { games: [apiGame({ url: 'too old' })] },
			second: {
				games: Array.from({ length: 60 }, (_, i) => apiGame({ url: `${i}`, end_time: i }))
			},
			third: { games: [apiGame({ url: 'latest' }), apiGame({ rules: 'chess960' })] }
		});
		const games = await fetchRecentGames('Me');
		expect(games).toHaveLength(MAX_GAMES);
		expect([games[0], games[1], games.at(-1)].map((game) => game?.url)).toEqual([
			'latest',
			'59',
			'11'
		]);
		expect(fetch.mock.calls.map(([url]) => url)).toEqual([ARCHIVES, 'third', 'second']);
	});

	it('reads every standard game of a month, latest first', async () => {
		const castled =
			'[Event "x"]\n\n1. e4 {[%clk 0:02:59]} 1... O-O-O+ 2. a8=Q# {x [e4] e5} 1/2-1/2';
		serve({
			[ARCHIVES]: { archives: ['old', 'new'] },
			new: {
				games: [
					apiGame({ url: 'first', end_time: 1 }),
					apiGame({ url: 'last', end_time: 2, pgn: castled }),
					apiGame({ url: 'variant', rules: 'chess960' }),
					apiGame({ url: 'odds', pgn: `[SetUp "1"]\n[FEN "8/8/8/8/8/8/8/8 w - - 0 1"]\n${PGN}` })
				]
			}
		});
		expect(await fetchMonths('Me')).toEqual(['new', 'old']);
		const games = await fetchPastGames('new', 'ME');
		expect(games.map(({ url, sans }) => [url, ...sans])).toEqual([
			['last', 'e4', 'O-O-O+', 'a8=Q#'],
			['first', 'e4', 'e5']
		]);
		expect(games[1]).toMatchObject({ side: 'white', opponent: 'Rival', result: 'won' });
	});

	it('makes do with fewer games', async () => {
		serve({ [ARCHIVES]: { archives: ['only'] }, only: { games: [apiGame()] } });
		expect(await fetchRecentGames('me')).toHaveLength(1);
	});

	it('waits and tries again when Chess.com turns a request down', async () => {
		vi.useFakeTimers();
		const replies = [
			() => Promise.reject(new TypeError('Failed to fetch')),
			() => Promise.resolve(new Response('', { status: 429 })),
			() => Promise.resolve(Response.json({ archives: ['only'] }))
		];
		const fetch = vi.fn(() => replies[fetch.mock.calls.length - 1]());
		vi.stubGlobal('fetch', fetch);
		const pauses: boolean[] = [];
		const { signal } = new AbortController();
		const months = withPauses(
			() => fetchMonths('me', signal),
			signal,
			(paused) => pauses.push(paused)
		);
		await vi.runAllTimersAsync();
		expect(await months).toEqual(['only']);
		expect(pauses).toEqual([true, false, true, false]);
		vi.useRealTimers();
	});

	it("doesn't wait when that won't help", async () => {
		const fetch = serve({});
		const { signal } = new AbortController();
		const months = withPauses(
			() => fetchMonths('me', signal),
			signal,
			() => {}
		);
		await expect(months).rejects.toThrow('no player with that name');
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('explains what went wrong', async () => {
		serve({});
		await expect(fetchRecentGames('me')).rejects.toThrow('no player with that name');
		serve({ [ARCHIVES]: { archives: [] } });
		await expect(fetchRecentGames('me')).rejects.toThrow("hasn't finished any games");
		vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
		await expect(fetchRecentGames('me')).rejects.toThrow("Couldn't reach Chess.com");
	});
});
