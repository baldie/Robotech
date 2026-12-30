import { toggle } from '../experimentEntry';

// `?regis=on` (./regis pickRegis; net/cityRules): `sim`. The Regis takes over one Invid at a time (#3916).
export const order = 282;

export default toggle({
	param: 'regis',
	on: 'on',
	label: 'The Regis takes over',
	about:
		'On Earth, now and then the Invid Regis takes over one of the Invid, most often a Soldier: it stops, turns and gestures while she speaks through it, a light over its head, and it does not attack. Her 71 lines are heard from it',
	issue: 3916
});
