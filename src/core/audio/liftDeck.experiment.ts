import { toggle } from '../experimentEntry';

// `?liftdeckaudio=on` (core/audio/liftDeck pickLiftDeckAudio): `view`.
// Hear the heavy hydraulic groan, latch release, and stop thud as the spare Veritech's street bay moves (#2228).
// The U.N. Spacy hangar lift plays David's recording instead, always (#2419, core/audio/hangarLift).
export const order = 160;

export default toggle({
	param: 'liftdeckaudio',
	label: 'Spare bay lift sound',
	about:
		'Hear the heavy hydraulic groan, latch release, and stop thud as the spare Veritech street bay moves',
	issue: 2228,
	on: 'on'
});
