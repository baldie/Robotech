import { toggle } from '../experimentEntry';

// `?netpipe=worker` (core/net/netpipe pickNetPipe): `sim`. Multiplayer phase 4b (#2432).
export const order = 142;

export default toggle({
	param: 'netpipe',
	label: 'Run the game in the background',
	about:
		'Single player steps on its own thread and your craft answers at once. The first foes may stand still for a moment',
	issue: 2432,
	on: 'worker'
});
