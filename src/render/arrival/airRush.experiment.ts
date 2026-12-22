import { toggle } from '../../core/experimentEntry';

// `?airrush=on` (core/waves/airRush pickAirRush; ./airRushView, render/boom, main.ts): `view`.
// Air rushes out of raid holes (#2583): smoke, dust and paper stream out
// through a raid's hole, howling, until its shutter slams.
export const order = 237;

export default toggle({
	param: 'airrush',
	on: 'on',
	label: 'Air rushes out of raid holes',
	about: 'Smoke, dust and loose paper stream out into space until the shutter slams',
	issue: 2583
});
