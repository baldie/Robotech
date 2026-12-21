import { toggle } from '../experimentEntry';

export const order = 192;
export default toggle({
	param: 'grapple',
	on: 'on',
	label: 'Battloid grapple, carry and throw',
	about:
		'In Battloid, Use on a foe in front grabs it; mash Use to overpower it and throw it where you face. Grunts take 5 presses, officers and intruders 10; the boss shoves you off. Use by a car lifts it as a shield; Fire hurls it, Use sets it down.',
	issue: 2313
});
