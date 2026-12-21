import { toggle } from '../experimentEntry';

// `?boostwake=on` (core/city/boostWake pickBoostWake): `sim`.
export const order = 232;

export default toggle({
	param: 'boostwake',
	on: 'on',
	label: 'Boost wake',
	about:
		'A low full-boost pass in Fighter, under the roofline, blows out the windows on both sides of the street a beat behind you.',
	issue: 2403
});
