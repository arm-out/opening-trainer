import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchRecentGames, MAX_GAMES, latestGames, parseUsername } from '#lib/chesscom.ts';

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

	it('makes do with fewer games', async () => {
		serve({ [ARCHIVES]: { archives: ['only'] }, only: { games: [apiGame()] } });
		expect(await fetchRecentGames('me')).toHaveLength(1);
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
