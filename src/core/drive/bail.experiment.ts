import { toggle } from '../experimentEntry';

// `?bail=on` (./bail pickBail; net/cityRules): `sim`. Get off the Cyclone at any speed, and it rolls on as bait (#3816).
export const order = 281;

export default toggle({
	param: 'bail',
	on: 'on',
	label: 'Jump off at speed',
	about:
		'On Earth, Get off works on the Cyclone however fast you are going: you land on your feet and it rolls on by itself, its engine drawing the Invid after it until it stops. Then you have to go and get it',
	issue: 3816
});
