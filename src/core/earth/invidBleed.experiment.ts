import { toggle } from '../experimentEntry';

// `?invidbleed=on` (earth/bleed pickInvidBleed; net/cityRules): `sim`. A badly hurt Scout goes slower.
export const order = 278;

export default toggle({
	param: 'invidbleed',
	on: 'on',
	label: 'Invid bleed green',
	about:
		'On Earth, an Invid you hit splashes neon green. A badly hurt one limps, slower, and leaves a trail of drips to follow; a dead one lies in a pool',
	issue: 3236
});
