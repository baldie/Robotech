import { toggle } from '../experimentEntry';

// `?nearmiss=on` (core/audio/nearMiss pickNearMiss): `view`. Sound only: the rounds fly as they did.
export const order = 260;

export default toggle({
	param: 'nearmiss',
	on: 'on',
	label: 'Near misses',
	about: 'An enemy round that just misses you cracks past your ear, on the side it went by',
	issue: 3130
});
