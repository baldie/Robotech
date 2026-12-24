import { toggle } from '../experimentEntry';

// `?slideroll=on` (core/input/touch pickSlideRoll; render/devices/flightInput): `view`.
// Tilt steering's roll (#2845): the finger on the glass slides sideways to roll the
// fighter. It changes what the fingers say in the input record, never the rules.
export const order = 236;

export default toggle({
	param: 'slideroll',
	on: 'on',
	label: 'Slide to roll',
	about: 'Steering by tilt, slide the boost finger left or right to roll the fighter',
	issue: 2845
});
