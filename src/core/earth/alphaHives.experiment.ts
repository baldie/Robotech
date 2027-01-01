import { toggle } from '../experimentEntry';

// `?alphahives=on` (./alphaHives pickAlphaHives; net/cityRules): `sim`. One switch for every Alpha and hive ticket (#4362, #4365).
export const order = 290;

export default toggle({
	param: 'alphahives',
	on: 'on',
	label: 'Alpha and hives',
	about:
		'On Earth an Invid hive stands in a crater out in the ruins, somewhere else each run. New waves rise out of it. Flowers of Life hide you on the way in, until an engine, a shot or being seen sets off its guards',
	issue: 4365,
	tag: 'sim'
});
