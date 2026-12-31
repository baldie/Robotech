import { toggle } from '../experimentEntry';

// `?gaspumps=on` (./gasPumps pickGasPumps; net/cityRules): `sim`. The gas stations' pumps blow, and bring them down (#4019).
export const order = 285;

export default toggle({
	param: 'gaspumps',
	on: 'on',
	label: 'Gas pumps blow up',
	about:
		'On Earth the gas stations stand whole, and their pumps can be shot: a few hits, or any blast of yours beside one, sets it off, the other goes a moment later, and the station comes down on whatever is under it',
	issue: 4019,
	tag: 'sim'
});
