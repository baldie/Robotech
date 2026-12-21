import { toggle } from '../experimentEntry';

// `?signals=on` (core/city/signals pickSignalsRunning; render/city/breakablesView, propShader): `view`.
// Signals still running (#2406): the city's traffic signals cycle red, amber and
// green for empty streets, blink amber when knocked over, and die in a blackout.
export const order = 232;

export default toggle({
	param: 'signals',
	on: 'on',
	label: 'Signals still running',
	about:
		'Traffic signals still cycle for the empty streets, blink amber when knocked down, and go dark when their block loses power',
	issue: 2406
});
