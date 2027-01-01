import { toggle } from '../experimentEntry';

// `?alphahives=on` (./alphaHives pickAlphaHives; city/simCity, net/cityRules): `sim`. Shared by the Alpha and hive tickets (#4362, #4365).
export const order = 288;

export default toggle({
	param: 'alphahives',
	on: 'on',
	label: 'Alpha and hives',
	about:
		'On Earth there is a hangar somewhere among the ruins, with something under a cloth in it. Nobody tells you where',
	issue: 4362,
	tag: 'sim'
});
