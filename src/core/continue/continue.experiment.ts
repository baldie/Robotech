import { toggle } from '../experimentEntry';

// `?toearth=on` (core/continue pickContinue): `view`. (`earth=` is the planet's look, #153.)
export const order = 246;

export default toggle({
	param: 'toearth',
	on: 'on',
	label: 'Earth',
	about: 'Beat the last wave in City Section 2, then Continue to next level takes you to Earth',
	issue: 2907,
	tag: 'view'
});
