import { toggle } from '../experimentEntry';

// `?crossfire=on` (core/foes/crossfire pickCrossfire): `sim`. A foe's pulse rounds
// hurt another foe standing in their way (#2742).
export const order = 233;

export default toggle({
	param: 'crossfire',
	label: 'Zentraedi crossfire',
	about:
		"A Zentraedi's gunfire hurts another Zentraedi standing in its way, at half your gun pod's bite. Put one between you and the next",
	issue: 2742,
	on: 'on'
});
