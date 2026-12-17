import { toggle } from '../experimentEntry';

// `?mphost=on` (core/net/host pickMpHost, render/mp/tabs): a `sim` switch. Multiplayer
// phase 1b (#1799): with the two-tabs tracer on, its room is the server's
// (`npm run mp:server`), so two machines see each other; offline says so and changes nothing else.
export const order = 35;

export default toggle({
	param: 'mphost',
	on: 'on',
	label: 'Multiplayer tracer: through the server',
	about:
		'With Multiplayer tracer: two tabs on, the room is the multiplayer server (npm run mp:server) instead of this browser, so two machines see each other. Offline when it is not running',
	issue: 1799
});
