import { toggle } from '../experimentEntry';

// `?tunnelacoustics=on` (core/audio/tunnel pickTunnelAudio): `view`.
// Shift engine, gunfire, footsteps, and car audio into a concrete echo inside Macross City's boulevard tunnel (#2225).
export const order = 155;

export default toggle({
	param: 'tunnelacoustics',
	label: 'Tunnel acoustics',
	about:
		"Shift engine, gunfire, footsteps, and car audio into a concrete echo inside Macross City's boulevard tunnel",
	issue: 2225,
	on: 'on'
});
