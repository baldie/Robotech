import { toggle } from '../experimentEntry';

// `?aiedit=on` (core/ai/behaviourEdit aiEditEnabled, ui/aiEditor/panel): an AI button
// and the I key open the intruder's behaviour table over play.
export const order = 50;

export default toggle({
	param: 'aiedit',
	on: 'on',
	label: 'AI behaviour editor',
	about:
		'An AI button (or I) opens the five intruder rules over play: edit them, watch its scores, export',
	issue: 286
});
