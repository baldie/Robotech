import { toggle } from '../experimentEntry';

// `?flowershelter=on` (core/earth/flowers pickFlowerShelter; net/cityRules): `sim`. No Invid but the green Royal Command Battloid shoots at somebody in or behind a Flower of Life (#3586).
export const order = 283;

export default toggle({
	param: 'flowershelter',
	on: 'on',
	label: 'Flower shelter',
	about:
		'On Earth, hide in a Flower of Life or behind one and the Invid will not shoot you: they come round for a clear line, and their Scouts come in after you. Pull its pod off and it hides you no more until it starts to flower again. The green Royal Command Battloid shoots all the same. Turn on Bigger Invid too: Scouts never shoot',
	issue: 3586
});
