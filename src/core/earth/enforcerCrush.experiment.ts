import { toggle } from '../experimentEntry';

// `?enforcercrush=on` (./enforcerCrush pickCrush; net/cityRules): `sim`. A killed Enforcer's body hurts whatever it lands on (#4461).
export const order = 289;

export default toggle({
	param: 'enforcercrush',
	on: 'on',
	label: 'Falling Enforcers crush',
	about:
		'On Earth, an Enforcer you kill falls on its face and crushes whatever is under it: Scouts, parked cars, or you. It falls the way it is facing, and you have about two seconds to get clear',
	issue: 4461,
	tag: 'sim'
});
