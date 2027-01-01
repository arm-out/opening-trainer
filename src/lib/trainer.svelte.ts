import type { DrawShape } from '@lichess-org/chessground/draw';
import { chessgroundDests } from 'chessops/compat';
import { makeFen } from 'chessops/fen';
import type { Color, SquareName } from 'chessops/types';
import { makeSquare } from 'chessops/util';
import { analysisUrl } from '#lib/lichess.ts';
import {
	type Note,
	type Opening,
	type OpeningMove,
	positionKey,
	toMoveText
} from '#lib/opening.ts';
import { schedule } from '#lib/schedule.svelte.ts';
import { cardKeys } from '#lib/schedule.ts';
import { playSound } from '#lib/sound.ts';
import {
	attemptMove,
	phaseOf,
	playReply,
	type Progress,
	positionOf,
	resumeTraining,
	startNextLine,
	startTraining,
	toProgress,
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
	/** The color of the last move's squares, if it isn't the usual one. */
	lastMoveColor?: string;
	/** The side the user can move or premove. The board is locked without one. */
	movable?: Color;
	/** The user's legal moves, if it's their turn. */
	dests?: Map<SquareName, SquareName[]>;
	shapes: DrawShape[];
}

export interface Annotation {
	label: string;
	text: string;
}

interface Options {
	/** Where to pick up from. */
	progress?: Progress;
	onprogress?: (progress: Progress) => void;
}

/** Plays through the lines of an opening and schedules the moves for review. */
export class Trainer {
	/** Whether the user has played anything yet. */
	touched = false;
	readonly #opening: Opening;
	readonly #onprogress: Options['onprogress'];
	#training: Training;
	/** How many moves are on the board while the user looks back through the line. */
	#browsedPly = $state<number>();
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(opening: Opening, { progress, onprogress }: Options = {}) {
		this.#opening = opening;
		this.#onprogress = onprogress;
		this.#training = $state.raw(
			progress ? resumeTraining(opening, progress) : startTraining(opening)
		);
		this.#scheduleReply();
	}

	stop() {
		clearTimeout(this.#timer);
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

	get browsing() {
		return this.#browsedPly !== undefined;
	}

	/** Whether an arrow shows the move to play: after enough mistakes, or if there are several. */
	get showingMove() {
		if (this.phase !== 'move' || this.browsing) return false;
		const position = positionOf(this.#opening, this.#training);
		return this.hinting || this.#opening.forks.has(positionKey(position));
	}

	get view(): BoardView {
		const ply = this.#shownPly;
		const position = positionOf(this.#opening, { ...this.#training, ply });
		const last = this.#shownMoves.at(-1);
		const locked = this.browsing || this.#lineOver;
		return {
			fen: makeFen(position.toSetup()),
			orientation: this.#opening.side,
			turn: position.turn,
			check: position.isCheck(),
			lastMove: last && [last.from, last.to],
			movable: locked ? undefined : this.#opening.side,
			dests: !locked && this.phase === 'move' ? chessgroundDests(position) : undefined,
			shapes: this.#shapes(last?.note ?? this.#opening.intro)
		};
	}

	/** The moves that lead to the position on the board. */
	get moveText() {
		return toMoveText(this.#opening.start, this.#shownMoves);
	}

	get analysisUrl() {
		return analysisUrl(this.#opening, this.#shownMoves);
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

	/** Steps through the moves played so far, without changing where the training is. */
	browse(step: -1 | 1) {
		const { ply } = this.#training;
		const shown = Math.min(Math.max(this.#shownPly + step, 0), ply);
		this.#browsedPly = shown === ply ? undefined : shown;
	}

	play(from: SquareName, to: SquareName) {
		this.touched = true;
		const training = attemptMove(this.#opening, this.#training, from, to);
		const { lineIndex, ply, mistakes } = this.#training;
		if (training !== this.#training && mistakes === 0) {
			const key = cardKeys(this.#opening)[lineIndex][ply];
			if (key) schedule.record(key, training.mistakes === 0);
		}
		this.#set(training);
	}

	nextLine() {
		this.#browsedPly = undefined;
		this.#set(startNextLine(this.#opening, this.#training));
	}

	get #line(): OpeningMove[] {
		return this.#opening.lines[this.#training.lineIndex] ?? [];
	}

	get #shownPly() {
		return this.#browsedPly ?? this.#training.ply;
	}

	get #shownMoves() {
		return this.#line.slice(0, this.#shownPly);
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
		this.#onprogress?.(toProgress(this.#opening, training));
		if (training.mistakes > mistakes) void playSound('mistake');
		else if (training.ply > ply) void playSound(this.#played.at(-1)?.capture ? 'capture' : 'move');
		this.#scheduleReply();
	}

	#scheduleReply() {
		clearTimeout(this.#timer);
		if (this.phase !== 'reply') return;
		this.#timer = setTimeout(
			() => this.#set(playReply(this.#opening, this.#training)),
			REPLY_DELAY
		);
	}
}
