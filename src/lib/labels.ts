// From https://www.chess.com/article/view/chess-com-brand-resources
import best from '#lib/assets/move-icons/best.png';
import blunder from '#lib/assets/move-icons/blunder.png';
import brilliant from '#lib/assets/move-icons/brilliant.png';
import excellent from '#lib/assets/move-icons/excellent.png';
import forced from '#lib/assets/move-icons/forced.png';
import good from '#lib/assets/move-icons/good.png';
import great from '#lib/assets/move-icons/great.png';
import inaccuracy from '#lib/assets/move-icons/inaccuracy.png';
import miss from '#lib/assets/move-icons/miss.png';
import mistake from '#lib/assets/move-icons/mistake.png';
import prep from '#lib/assets/move-icons/prep.png';
import type { Label, Reason } from '#lib/review.ts';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Color, SquareName } from 'chessops/types';

interface LabelStyle {
	name: string;
	color: string;
	icon: string;
	/** Whether to mark it on the graph. */
	notable?: boolean;
}

export const LABEL_STYLES: Record<Label, LabelStyle> = {
	prep: { name: 'Prep', color: '#d5a47d', icon: prep },
	forced: { name: 'Forced', color: '#81b64c', icon: forced },
	brilliant: { name: 'Brilliant', color: '#26c2a3', icon: brilliant, notable: true },
	great: { name: 'Great', color: '#749bbf', icon: great, notable: true },
	best: { name: 'Best', color: '#81b64c', icon: best },
	excellent: { name: 'Excellent', color: '#81b64c', icon: excellent },
	good: { name: 'Good', color: '#95b776', icon: good },
	inaccuracy: { name: 'Inaccuracy', color: '#f7c631', icon: inaccuracy, notable: true },
	miss: { name: 'Miss', color: '#ff7769', icon: miss, notable: true },
	mistake: { name: 'Mistake', color: '#ffa459', icon: mistake, notable: true },
	blunder: { name: 'Blunder', color: '#fa412d', icon: blunder, notable: true }
};

/** The icon on a square's top right corner. */
export function iconShape(square: SquareName, label: Label): DrawShape {
	// A square is 100 wide.
	const { icon } = LABEL_STYLES[label];
	const html = `<image href="${icon}" x="72" y="-12" width="42" height="42"/>`;
	return { orig: square, customSvg: { html } };
}

/** Says why a move by this side was bad. */
export function explain(reason: Reason, color: Color): string {
	const other = color === 'white' ? 'Black' : 'White';
	switch (reason.type) {
		case 'allows-mate':
			return `It lets ${other} force mate in ${reason.moves}.`;
		case 'misses-mate':
			return `It misses a forced mate in ${reason.moves}.`;
		case 'loses-piece':
			return `It lets ${other} take the ${reason.role} on ${reason.square}.`;
		case 'misses-piece':
			return `It misses the chance to take the ${reason.role} on ${reason.square}.`;
	}
}
