import { toggle } from '../experimentEntry';

// `?windowdolls=on` (core/city/windowDolls pickWindowDolls, core/guardian/windowCut): a `sim`
// switch. One or two protoculture dolls a run stand just behind a second-floor window and glint
// through it to the Veritech; Battloid punches in for one in a short cut from inside (#1483).
export const order = 100;

export default toggle({
	param: 'windowdolls',
	on: 'on',
	label: 'Window dolls',
	about:
		'One or two protoculture dolls a run sit just behind a second-floor window and glint through the glass while you are in the Veritech. In Battloid, Use punches through the window and grabs one, in a short cut from inside the room; any button skips it',
	issue: 1483
});
