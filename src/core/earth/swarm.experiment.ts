import { choice } from '../experimentEntry';

// `?swarm=a|b|c` (earth/swarmOption pickSwarm; net/cityRules): `sim`. What Earth's ordinary Scouts go by.
export const order = 279.5;

/** Current, and the swarm experiment's three arms to play against it (#3511). The weights' name here is earth/swarmOption `SWARM_TABLE`'s: a test holds them together. */
export default choice({
	param: 'swarm',
	label: 'Invid swarm',
	about:
		'On Earth, how Scouts make up their minds. A: each on its own. B: each also goes by the Scouts it can see. C: as B, and it obeys Soldiers. To compare, Scouts in A and B do not hear a Soldier (or a Royal Command Battloid) at all; with none about, C plays as B. Soldiers come with Bigger Invid. A, B and C share one table of weights, "reference": set by hand, not learned',
	issue: 3511,
	options: [
		{ value: 'current', label: 'Current' },
		{ value: 'a', label: 'A · Independent' },
		{ value: 'b', label: 'B · Neighbors' },
		{ value: 'c', label: 'C · Directed' }
	]
});
