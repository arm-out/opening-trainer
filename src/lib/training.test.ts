import type { SquareName } from 'chessops/types';
import { describe, expect, it } from 'vitest';
import { analysisUrl } from '#lib/lichess.ts';
import { type Opening, parseOpening, toMoveText, toPgn } from '#lib/opening.ts';
import {
	attemptMove,
	phaseOf,
	type Progress,
	playReply,
	resumeTraining,
	startNextLine,
	startTraining,
	toProgress,
	type Training
} from '#lib/training.ts';

function opening(moves: string, headers = ''): Opening {
	const parsed = parseOpening(`${headers}\n\n${moves}`);
	if (!parsed) throw new Error('No opening');
	return parsed;
}

const linesOf = ({ lines }: Opening) =>
	lines.map((line) => line.map(({ from, to }) => from + to).join(' '));

function settle(subject: Opening, training: Training): Training {
	while (phaseOf(subject, training) === 'reply') training = playReply(subject, training);
	return training;
}

/** Plays moves like 'e2e4' for the user, starting the next line whenever one ends. */
function play(subject: Opening, moves: string, training = startTraining(subject)): Training {
	training = settle(subject, training);
	for (const move of moves.split(' ')) {
		const [from, to] = [move.slice(0, 2), move.slice(2)] as SquareName[];
		training = settle(subject, startNextLine(subject, training));
		training = settle(subject, attemptMove(subject, training, from, to));
	}
	return training;
}

const BLACK = '[Orientation "black"]';

describe('parseOpening', () => {
	it('finds every variation, main move first', () => {
		const subject = opening(
			'1. e4 e5 (1... c5 2. Nf3 d6 (2... Nc6 3. Bb5) 3. d4) 2. Nf3 (2. f4) *'
		);
		expect(linesOf(subject)).toEqual([
			'e2e4 e7e5 g1f3',
			'e2e4 e7e5 f2f4',
			'e2e4 c7c5 g1f3 d7d6 d2d4',
			'e2e4 c7c5 g1f3 b8c6 f1b5'
		]);
	});

	it('merges a move that is listed twice at a fork', () => {
		expect(linesOf(opening('1. e4 e5 (1... e5 2. f4) 2. Nf3 *'))).toEqual([
			'e2e4 e7e5 g1f3',
			'e2e4 e7e5 f2f4'
		]);
	});

	it('ends a variation at an illegal move', () => {
		expect(linesOf(opening('1. e4 e5 2. Nf6 Nc6 *'))).toEqual(['e2e4 e7e5']);
	});

	it('knows which moves capture, en passant included', () => {
		const [line] = opening('1. e4 d5 2. exd5 e5 3. dxe6 *').lines;
		expect(line.map(({ capture }) => capture)).toEqual([false, false, true, false, true]);
	});

	it('has no lines when there is nothing for the user to play', () => {
		expect(opening('{ Just text } *').lines).toEqual([]);
		expect(opening('1. e4 *', BLACK).lines).toEqual([]);
	});

	it('reads the side and a custom starting position', () => {
		const fen = '[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n[SetUp "1"]';
		expect(opening('1. e4 Ke7 *', `${BLACK}\n${fen}`).side).toBe('black');
		expect(linesOf(opening('1. e4 Ke7 *', fen))).toEqual(['e2e4 e8e7']);
		expect(parseOpening('[FEN "nonsense"]\n\n1. e4 *')).toBeUndefined();
	});
});

describe('forks', () => {
	const forkCount = (moves: string, headers?: string) => opening(moves, headers).forks.size;

	it('finds positions where the user has several moves', () => {
		expect(forkCount('1. e4 e5 2. Nf3 (2. f4) *')).toBe(1);
		expect(forkCount('1. e4 e5 (1... c5) 2. Nf3 *')).toBe(0);
		expect(forkCount('1. e4 e5 (1... c5) 2. Nf3 *', BLACK)).toBe(1);
	});

	it('finds them when different move orders reach the same position', () => {
		const subject = opening('1. Nf3 (1. Nc3 Nc6 2. Nf3 Nf6 3. d4) 1... Nf6 2. Nc3 Nc6 3. e4 *');
		expect(subject.forks.size).toBe(2);
	});
});

describe('notes', () => {
	const subject = opening(
		'{ Intro } 1. e4! { Best [%cal Ge2e4,Rd1h5][%csl Ye5] } e5 { [%eval 0.2] } 2. Nf3 $16 (2. f4?! { Risky }) *'
	);

	it('keeps comments, arrows and circles apart', () => {
		const [e4, e5] = subject.lines[0];
		expect(subject.intro.text).toBe('Intro');
		expect(e4.note.text).toBe('Best');
		expect(e4.note.shapes.map(({ color }) => color).sort()).toEqual(['green', 'red', 'yellow']);
		expect(e5.note).toEqual({ text: '', shapes: [] });
	});

	it('labels moves with their number and glyphs', () => {
		expect(subject.lines.map((line) => line.map(({ label }) => label))).toEqual([
			['1. e4!', '1... e5', '2. Nf3 ±'],
			['1. e4!', '1... e5', '2. f4?!']
		]);
	});
});

describe('analysing moves', () => {
	it('writes plain moves from the usual starting position', () => {
		const { start, lines } = opening('1. e4! { Best } e5 2. Nf3 Nc6 3. Bc4 Nf6 4. O-O $16 *');
		expect(toPgn(start, lines[0])).toBe('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. O-O');
		expect(toPgn(start, lines[0].slice(0, 2))).toBe('1. e4 e5');
		expect(toPgn(start, [])).toBe('');
	});

	it('includes a custom starting position, which can have Black to move', () => {
		const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 7';
		const { start, lines } = opening('7... Ke7 8. e4 Kd6 *', `${BLACK}\n[FEN "${fen}"]`);
		expect(toMoveText(start, lines[0])).toBe('7... Ke7 8. e4 Kd6');

		const reread = parseOpening(toPgn(start, lines[0]));
		expect(reread && linesOf(reread)).toEqual(['e8e7 e2e4 e7d6']);
	});

	it('links to the last move on Lichess, from the side being trained', () => {
		const white = opening('1. e4 e5 2. Nf3 *');
		expect(analysisUrl(white, white.lines[0])).toBe(
			'https://lichess.org/analysis/pgn/1.%20e4%20e5%202.%20Nf3?color=white#3'
		);
		const black = opening('7... Ke7 8. e4 *', `${BLACK}\n[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 7"]`);
		expect(analysisUrl(black, black.lines[0])).toMatch(/\?color=black#15$/);
	});
});

describe('training', () => {
	const forks = opening('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 (2. f4) *');

	it('marks a line right once every move matches', () => {
		const training = play(forks, 'e2e4 g1f3');
		expect(training.results).toEqual(['right', 'untrained', 'untrained']);
	});

	it('visits every line, each from the start', () => {
		const training = play(forks, 'e2e4 g1f3 e2e4 f2f4 e2e4 g1f3');
		expect(training.results).toEqual(['right', 'right', 'right']);
		expect(phaseOf(forks, training)).toBe('finished');
	});

	it('marks a line wrong straight away and keeps it wrong after the correction', () => {
		const missed = play(forks, 'd2d4');
		expect(missed).toMatchObject({ results: ['wrong', 'untrained', 'untrained'], ply: 0 });
		expect(play(forks, 'e2e4 g1f3', missed)).toMatchObject({
			results: ['wrong', 'untrained', 'untrained'],
			mistakes: 0
		});
	});

	it('repeats the wrong lines until they are all right', () => {
		const firstRun = play(forks, 'd2d4 e2e4 g1f3 e2e4 f2f4 d2d4 e2e4 g1f3');
		expect(firstRun.results).toEqual(['wrong', 'right', 'wrong']);
		expect(phaseOf(forks, firstRun)).toBe('line-end');

		const missedAgain = play(forks, 'd2d4 e2e4 g1f3', firstRun);
		expect(missedAgain).toMatchObject({ results: ['wrong', 'right', 'wrong'], reviewing: true });

		const oneLeft = play(forks, 'e2e4 g1f3', missedAgain);
		expect(oneLeft).toMatchObject({ results: ['wrong', 'right', 'right'], lineIndex: 2 });

		const done = play(forks, 'e2e4 g1f3', oneLeft);
		expect(done.results).toEqual(['right', 'right', 'right']);
		expect(phaseOf(forks, done)).toBe('finished');
	});

	it('repeats a wrong line even when it is the only one', () => {
		const subject = opening('1. e4 *');
		const missed = play(subject, 'd2d4 e2e4');
		expect(phaseOf(subject, missed)).toBe('line-end');
		expect(play(subject, 'e2e4', missed).results).toEqual(['right']);
	});

	it('counts mistakes per move', () => {
		expect(play(forks, 'd2d4').mistakes).toBe(1);
		expect(play(forks, 'd2d4 c2c4').mistakes).toBe(2);
		expect(play(forks, 'd2d4 c2c4 e2e4').mistakes).toBe(0);
	});

	it('waits at the end of a line until the next one is started', () => {
		const ended = play(forks, 'e2e4 g1f3');
		expect(phaseOf(forks, ended)).toBe('line-end');
		expect(attemptMove(forks, ended, 'f1', 'c4')).toBe(ended);
		expect(startNextLine(forks, ended)).toMatchObject({ lineIndex: 1, ply: 0 });
		const unfinished = play(forks, 'e2e4');
		expect(startNextLine(forks, unfinished)).toBe(unfinished);
	});

	it('counts another variation of the PGN as wrong when it is out of order', () => {
		expect(play(forks, 'e2e4 f2f4').results[0]).toBe('wrong');
	});

	it('lets the opponent start when the user plays black', () => {
		const subject = opening('1. e4 e5 (1... c5) *', BLACK);
		expect(phaseOf(subject, startTraining(subject))).toBe('reply');
		expect(play(subject, 'e7e5 c7c5').results).toEqual(['right', 'right']);
	});

	it('accepts castling onto either square, and any promotion', () => {
		const castle = opening('1. O-O *', '[FEN "4k3/8/8/8/8/8/8/4K2R w K - 0 1"]\n[SetUp "1"]');
		expect(linesOf(castle)).toEqual(['e1g1']);
		expect(play(castle, 'e1g1').results).toEqual(['right']);
		expect(play(castle, 'e1h1').results).toEqual(['right']);
		const promote = opening('1. a8=N *', '[FEN "4k3/P7/8/8/8/8/8/4K3 w - - 0 1"]\n[SetUp "1"]');
		expect(play(promote, 'a7a8').results).toEqual(['right']);
	});
});

describe('saved progress', () => {
	const FORK = '1. e4 e5 (1... c5 2. Nf3) 2. Nf3 (2. f4) *';

	/** Saves a training and resumes it, by default with the same moves. */
	function reload(subject: Opening, training: Training, updated = subject): Training {
		const saved = JSON.stringify(toProgress(subject, training));
		return resumeTraining(updated, JSON.parse(saved) as Progress);
	}

	it('resumes exactly where it stopped', () => {
		const subject = opening(FORK);
		for (const moves of ['e2e4', 'e2e4 d2d4', 'e2e4 g1f3', 'e2e4 d2d4 g1f3 e2e4']) {
			const training = play(subject, moves);
			expect(reload(subject, training)).toEqual(training);
		}
	});

	it('resumes a repeat of the wrong lines, and a finished opening', () => {
		const subject = opening('1. e4 (1. d4) *');
		const reviewing = play(subject, 'a2a3 e2e4 d2d4 e2e4', startTraining(subject));
		expect(phaseOf(subject, reviewing)).toBe('finished');
		expect(phaseOf(subject, reload(subject, reviewing))).toBe('finished');
		const repeat = startNextLine(subject, play(subject, 'a2a3 e2e4 d2d4'));
		expect(repeat.reviewing).toBe(true);
		expect(reload(subject, repeat)).toEqual(repeat);
	});

	it('keeps results by line when the study changes', () => {
		const before = opening(FORK);
		const training = play(before, 'e2e4 g1f3 e2e4 d2d4 f2f4');
		expect(training.results).toEqual(['right', 'wrong', 'untrained']);

		const after = opening('1. e4 e5 (1... c5 2. Nf3) 2. d4 (2. f4) (2. Nf3) *');
		const resumed = reload(before, training, after);
		expect(resumed.results).toEqual(['untrained', 'wrong', 'right', 'untrained']);
		expect(resumed.lineIndex).toBe(1);
	});

	it('moves on when the line in progress was removed', () => {
		const before = opening(FORK);
		const training = play(before, 'e2e4 g1f3 e2e4');
		const remaining = reload(before, training, opening('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *'));
		expect(remaining).toMatchObject({ lineIndex: 1, ply: 0, results: ['right', 'untrained'] });

		const finished = opening('1. e4 e5 2. Nf3 *');
		expect(phaseOf(finished, reload(before, training, finished))).toBe('finished');
	});
});
