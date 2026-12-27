import { toggle } from '../experimentEntry';

// `?searchingeye=on` (earth/peek pickSearchEye): `sim`. It narrows what a peeking Scout sees to its light.
export const order = 274;

export default toggle({
	param: 'searchingeye',
	on: 'on',
	label: 'Searching eye',
	about:
		'On Earth, an Invid that has lost you peeks into houses with a cone of red light. While it is out, that cone is all it sees by: keep out of it',
	issue: 3237
});
