import { toggle } from '../experimentEntry';

// `?mpworld=on` (core/net/mpWorld pickMpWorld): `sim`. Multiplayer phase 4b (#2434).
export const order = 143;

export default toggle({
	param: 'mpworld',
	label: 'Multiplayer: shared world',
	about:
		'The title lists worlds the server runs itself: one city for everybody in it, its cars and buildings the same for all',
	issue: 2434,
	on: 'on'
});
