import { toggle } from '../experimentEntry';

// `?hitring=on` (core/audio/hitRing pickHitRing): `view`. Sound only: the rounds land as they did.
export const order = 262;

export default toggle({
	param: 'hitring',
	on: 'on',
	label: 'Hits ring',
	about: 'Your gun rings on a Zentraedi: glassy ticks on its shield, heavy clanks on bare metal',
	issue: 3128
});
