import { toggle } from '../experimentEntry';

// `?barrieraudio=on` (core/audio/barrier pickBarrierAudio): `view`.
// Hear the SDF-1's pinpoint barrier crackle as Zentraedi bolts splash against it over the deck (#2141).
export const order = 150;

export default toggle({
	param: 'barrieraudio',
	label: 'Barrier audio',
	about:
		"Hear the SDF-1's pinpoint barrier crackle as Zentraedi bolts splash against it over the deck",
	issue: 2141,
	on: 'on'
});
