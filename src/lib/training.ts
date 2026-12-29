import { normalizeMove, type Position } from 'chessops/chess';
import type { SquareName } from 'chessops/types';
import { isNormal } from 'chessops/types';
import { parseSquare } from 'chessops/util';
import type { Opening, OpeningMove } from '#lib/opening.ts';

export type LineResult = 'untrained' | 'right' | 'wrong';

export interface Training {
	results: LineResult[];
	lineIndex: number;
	ply: number;
	/** Wrong attempts at the current move. */
	mistakes: number;
	/** Whether this run of the line has had a mistake. Its result may be from an earlier run. */
	failed: boolean;
	/** Whether this is another go at a line that was wrong. */
	reviewing: boolean;
}

export type Phase = 'move' | 'reply' | 'line-end' | 'finished';

export function startTraining({ lines }: Opening): Training {
	return {
		results: lines.map(() => 'untrained'),
		lineIndex: 0,
		ply: 0,
		mistakes: 0,
		failed: false,
		reviewing: false
	};
}

export function phaseOf({ lines, side }: Opening, training: Training): Phase {
	const move = lines[training.lineIndex]?.[training.ply];
	if (move) return move.color === side ? 'move' : 'reply';
	return nextLineIndex(training) === -1 ? 'finished' : 'line-end';
}

/** Every line once in order, then the wrong ones round and round until they're all right. */
function nextLineIndex({ results, lineIndex }: Training): number {
	const untrained = results.indexOf('untrained');
	if (untrained !== -1) return untrained;
	const laterWrong = results.indexOf('wrong', lineIndex + 1);
	return laterWrong !== -1 ? laterWrong : results.indexOf('wrong');
}

export function positionOf({ lines, start }: Opening, { lineIndex, ply }: Training): Position {
	return lines[lineIndex]?.[ply - 1]?.after ?? start;
}

/**
 * Plays the user's move. Anything but the line's next move makes the whole line wrong, and the
 * line then waits for the correct move.
 */
export function attemptMove(
	opening: Opening,
	training: Training,
	from: SquareName,
	to: SquareName
): Training {
	if (phaseOf(opening, training) !== 'move') return training;
	const expected = opening.lines[training.lineIndex][training.ply];
	if (matches(expected, positionOf(opening, training), from, to)) return step(opening, training);
	return {
		...training,
		results: withResult(training, 'wrong'),
		mistakes: training.mistakes + 1,
		failed: true
	};
}

export function playReply(opening: Opening, training: Training): Training {
	return phaseOf(opening, training) === 'reply' ? step(opening, training) : training;
}

export function startNextLine(opening: Opening, training: Training): Training {
	if (phaseOf(opening, training) !== 'line-end') return training;
	return startLine(training, nextLineIndex(training));
}

function startLine(training: Training, lineIndex: number): Training {
	return {
		...training,
		lineIndex,
		ply: 0,
		mistakes: 0,
		failed: false,
		reviewing: training.results[lineIndex] === 'wrong'
	};
}

function step(opening: Opening, training: Training): Training {
	const ply = training.ply + 1;
	const complete = ply === opening.lines[training.lineIndex].length;
	return {
		...training,
		ply,
		mistakes: 0,
		results: complete && !training.failed ? withResult(training, 'right') : training.results
	};
}

/** Compares squares only, so the user isn't asked what to promote to. */
function matches(expected: OpeningMove, position: Position, from: SquareName, to: SquareName) {
	const move = normalizeMove(position, { from: parseSquare(from), to: parseSquare(to) });
	return isNormal(move) && move.from === expected.move.from && move.to === expected.move.to;
}

function withResult({ results, lineIndex }: Training, result: LineResult): LineResult[] {
	return results.with(lineIndex, result);
}
