import { toggle } from '../experimentEntry';

// `?alphahives=on` (./alphaHives pickAlphaHives; city/simCity, net/cityRules): `sim`. Shared by the Alpha and hive tickets (#4362, #4365).
export const order = 288;

export default toggle({
	param: 'alphahives',
	on: 'on',
	label: 'Alpha and hives',
	about:
		'On Earth there is a hangar somewhere among the ruins, with something under a cloth in it. Nobody tells you where. Across the town an Invid hive stands in a crater, and new waves rise out of it. Flowers of Life hide you on the way in, until an engine, a shot or being seen sets off its guards',
	issue: 4362,
	tag: 'sim'
});
