import { toggle } from '../experimentEntry';

// `?hullecho=on` (core/audio/hullEcho pickHullEcho): `view`. Sound only: the blasts themselves are as they were.
export const order = 264;

export default toggle({
	param: 'hullecho',
	on: 'on',
	label: 'Hull echo',
	about:
		"In Macross City, the biggest blasts come back seconds later off the SDF-1's hull, low and dull",
	issue: 3129
});
