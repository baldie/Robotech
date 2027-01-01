import { toggle } from '../experimentEntry';

// `?regis=on` (./regis pickRegis; net/cityRules): `sim`. The Regis takes over one Invid at a time (#3916).
export const order = 282;

export default toggle({
	param: 'regis',
	on: 'on',
	label: 'The Regis takes over',
	about:
		'On Earth, now and then the Invid Regis takes over one of the Invid, most often a Soldier: it stops, turns and gestures while she speaks through it, a light over its head, and it does not attack. On “Rise from below!” every buried Shock Trooper comes up. Her 71 lines are heard from it, all other sound dipping under them; the first of a run played alone is shown, on her and on the Invid that hear it',
	issue: 3916,
	tag: 'sim'
});
