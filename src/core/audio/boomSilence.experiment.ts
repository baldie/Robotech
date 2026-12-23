import { toggle } from '../experimentEntry';

// `?boomsilence=on` (core/audio/boomSilence pickBoomSilence): `view`.
// Silence before the boom (#2741): a Heavy Rocket's burst, and the first round of
// the Destroid Monster's barrage, take every world sound away for a moment first.
export const order = 233;

export default toggle({
	param: 'boomsilence',
	on: 'on',
	label: 'Silence before the boom',
	about:
		"All sound but the music drops out for a third of a second as your Heavy Rocket or the Destroid Monster's first round bursts, then the boom lands",
	issue: 2741
});
