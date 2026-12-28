import { choice } from '../experimentEntry';

// `?bigger=waves|soldier|trooper|enforcer|pink|green` (earth/soldier pickBigger; net/cityRules): `sim`. Who comes in Earth's waves.
export const order = 279;

/** One switch for every Invid stronger than a Scout (#3424, #3425, #3426, #3432): each that is built adds its own "Meet one now". */
export default choice({
	param: 'bigger',
	label: 'Bigger Invid',
	about:
		'On Earth, from wave 4 a Soldier walks behind the Scouts and points them at you, and comes into a house after you. From wave 7 Shock Troopers burrow under the grass and sand and come up near where they last felt you run. From wave 10 an Enforcer walks the streets: you feel its steps, three lights come on in its guns, and its beam goes through a house. In wave 13, and every third from wave 19, a pink Royal Command Battloid flies in, finds you and points the others at you, but never shoots unless you do. From wave 16 a green one sees poorly, shoots on sight and brings houses down to find you. "Meet one now" puts one in the first wave, with a few Scouts',
	issue: 3424,
	options: [
		{ value: 'off', label: 'Off' },
		{ value: 'waves', label: 'In their waves' },
		{ value: 'soldier', label: 'Meet one now: Soldier' },
		{ value: 'trooper', label: 'Meet one now: Shock Trooper' },
		{ value: 'enforcer', label: 'Meet one now: Enforcer' },
		{ value: 'pink', label: 'Meet one now: Royal Command Battloid (pink)' },
		{ value: 'green', label: 'Meet one now: Royal Command Battloid (green)' }
	]
});
