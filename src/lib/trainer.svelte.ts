import type { DrawShape } from '@lichess-org/chessground/draw';
import { chessgroundDests } from 'chessops/compat';
import { makeFen } from 'chessops/fen';
import type { Color, SquareName } from 'chessops/types';
import { makeSquare } from 'chessops/util';
import { type Note, type Opening, type OpeningMove, positionKey } from '#lib/opening.ts';
import { playSound } from '#lib/sound.ts';
import {
	attemptMove,
	phaseOf,
	playReply,
	positionOf,
	startNextLine,
	startTraining,
	type Training
} from '#lib/training.ts';

const REPLY_DELAY = 350;
const MISTAKES_BEFORE_HINT = 2;

export interface BoardView {
	fen: string;
	orientation: Color;
	turn: Color;
	check: boolean;
	lastMove?: [SquareName, SquareName];
	dests?: Map<SquareName, SquareName[]>;
	shapes: DrawShape[];
}

export interface Annotation {
	label: string;
	text: string;
}

export class Trainer {
	readonly #opening: Opening;
	#training: Training;
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(opening: Opening) {
		this.#opening = opening;
		this.#training = $state.raw(startTraining(opening));
		this.restart();
	}

	get reviewing() {
		return this.#training.reviewing;
	}

	get results() {
		return this.#training.results;
	}

	get lineIndex() {
		return this.#training.lineIndex;
	}

	get phase() {
		return phaseOf(this.#opening, this.#training);
	}

	get mistakes() {
		return this.#training.mistakes;
	}

	get hinting() {
		return this.#training.mistakes >= MISTAKES_BEFORE_HINT;
	}

	/** Whether an arrow shows the move to play: after enough mistakes, or if there are several. */
	get showingMove() {
		if (this.phase !== 'move') return false;
		const position = positionOf(this.#opening, this.#training);
		return this.hinting || this.#opening.forks.has(positionKey(position));
	}

	get view(): BoardView {
		const position = positionOf(this.#opening, this.#training);
		const last = this.#played.at(-1);
		return {
			fen: makeFen(position.toSetup()),
			orientation: this.#opening.side,
			turn: position.turn,
			check: position.isCheck(),
			lastMove: last && [last.from, last.to],
			dests: this.phase === 'move' ? chessgroundDests(position) : undefined,
			shapes: this.#shapes(last?.note ?? this.#opening.intro)
		};
	}

	/** The whole line's comments at its end, or just the ones about the current move as a hint. */
	get annotations(): Annotation[] {
		const intro = { label: '', note: this.#opening.intro };
		const played = [intro, ...this.#played];
		let shown: { label: string; note: Note }[] = [];
		if (this.#lineOver) shown = played;
		else if (this.hinting) shown = [...played.slice(-1), this.#next];
		return shown
			.map(({ label, note }) => ({ label, text: note.text }))
			.filter(({ text }) => text !== '');
	}

	restart() {
		this.#set(startTraining(this.#opening));
	}

	play(from: SquareName, to: SquareName) {
		this.#set(attemptMove(this.#opening, this.#training, from, to));
	}

	nextLine() {
		this.#set(startNextLine(this.#opening, this.#training));
	}

	get #line(): OpeningMove[] {
		return this.#opening.lines[this.#training.lineIndex] ?? [];
	}

	get #played() {
		return this.#line.slice(0, this.#training.ply);
	}

	get #next() {
		return this.#line[this.#training.ply];
	}

	get #lineOver() {
		return this.phase === 'line-end' || this.phase === 'finished';
	}

	#shapes(note: Note): DrawShape[] {
		const shapes: DrawShape[] = [];
		if (this.#lineOver || this.hinting) {
			for (const { color, from, to } of note.shapes) {
				shapes.push({
					orig: makeSquare(from),
					dest: from === to ? undefined : makeSquare(to),
					brush: color
				});
			}
		}
		if (!this.showingMove) return shapes;
		const { from, to } = this.#next;
		// Wider than the study's own arrows, so the move to play stands out.
		return [...shapes, { orig: from, dest: to, brush: 'green', modifiers: { lineWidth: 15 } }];
	}

	#set(training: Training) {
		const { ply, mistakes } = this.#training;
		this.#training = training;
		if (training.mistakes > mistakes) void playSound('mistake');
		else if (training.ply > ply) void playSound(this.#played.at(-1)?.capture ? 'capture' : 'move');
		clearTimeout(this.#timer);
		if (this.phase !== 'reply') return;
		this.#timer = setTimeout(
			() => this.#set(playReply(this.#opening, this.#training)),
			REPLY_DELAY
		);
	}
}

const trainers = new WeakMap<Opening, Trainer>();

/** Returns the same trainer for the same opening, so switching chapters doesn't lose progress. */
export function trainerFor(opening: Opening): Trainer {
	let trainer = trainers.get(opening);
	if (!trainer) {
		trainer = new Trainer(opening);
		trainers.set(opening, trainer);
	}
	return trainer;
}
