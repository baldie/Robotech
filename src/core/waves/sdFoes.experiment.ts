import { choice } from '../experimentEntry';

// `?sdfoes=off` (core/waves pickSdFoes, withSuits): `sim`. The Male Power Armor (#2047),
// the SD Macross Collection's green battle suit, worn by some tactical battle pods from
// wave 2, their hits and minds kept. On by default; Off is the kill switch.
export const order = 130;

export default choice({
	param: 'sdfoes',
	label: 'SD foes',
	about:
		'Some battle pods from wave 2 on come as the Zentraedi Male Power Armor, a green battle suit with a gun',
	issue: 2047,
	options: [
		{ value: 'on', label: 'On' },
		{ value: 'off', label: 'Off' }
	]
});
