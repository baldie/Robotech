import { toggle } from '../experimentEntry';

// `?liftdeckaudio=on` (core/audio/liftDeck pickLiftDeckAudio): `view`.
// Hear the heavy hydraulic groan, latch release, and stop thud as the spare Veritech bay or U.N. Spacy hangar lift moves (#2228).
export const order = 160;

export default toggle({
	param: 'liftdeckaudio',
	label: 'Hangar lift sound',
	about:
		'Hear the heavy hydraulic groan, latch release, and stop thud as the spare Veritech bay or U.N. Spacy hangar lift moves',
	issue: 2228,
	on: 'on'
});
