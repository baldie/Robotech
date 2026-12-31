import { toggle } from '../core/experimentEntry';

// `?climbout=on` (./climb pickClimb): `view`.
export const order = 291;

export default toggle({
	param: 'climbout',
	on: 'on',
	label: 'Climb in and out',
	about:
		'You see the pilot jump down from the cockpit as you get out of the jet fighter, and climb back up as you get in',
	issue: 4084,
	tag: 'view'
});
