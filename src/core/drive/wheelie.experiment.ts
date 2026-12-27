import { toggle } from '../experimentEntry';

// `?wheelie=on` (core/drive/wheelie pickWheelie; net/cityRules): `sim`. The Cyclone's rider lifts its front wheel, balances it, and is thrown up by Transform (#3378).
export const order = 280;

export default toggle({
	param: 'wheelie',
	on: 'on',
	label: 'Cyclone wheelie',
	about:
		'On Earth, get the Cyclone going fast, keep holding Accelerate and pull down: the front wheel comes up. Ease off, or tap, to balance it there for as long as you like. Hold on too long and it goes over and throws you. Press Transform with the wheel up and it flies up as it changes. Braking hard lifts the back wheel a little',
	issue: 3235
});
