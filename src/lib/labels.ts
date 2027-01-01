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
import type { Label } from '#lib/review.ts';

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
