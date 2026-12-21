import { toggle } from '../experimentEntry';

export const order = 192;
export default toggle({
	param: 'grapple',
	on: 'on',
	label: 'Battloid grapple, carry and throw',
	about:
		'In Battloid, Use on a foe in front grabs it; mash Use to fill the ring round the key as the foe drains it, and throw it where you face; let it drain and it breaks free and shoves you out of reach. Grunts take 5 presses, officers and intruders 10; the boss shoves you off. Use by a car lifts it as a shield; Fire hurls it, Use sets it down.',
	issue: 2313
});
