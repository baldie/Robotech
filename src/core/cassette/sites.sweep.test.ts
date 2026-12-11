// The exhaustive case behind cassette.test.ts's few seeds (#472, #655): in
// city after city, Minmei's disc is in a RECORDS or MUSIC shop, the stereo in
// a RADIO or ELECTRONICS one, each on a desktop,
// and the held Zentraedi have ground to stand on before the stereo (#786).
import { describe, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { cassetteSites } from './sites';
import { checkHoldSpots, checkSites } from './sites.checks';

describe("Minmei's disc and the stereo in every city (#655)", () => {
	it('finds both shops by their signs, never the fallback, each item on a desktop', () => {
		for (let seed = 100; seed < 130; seed++) {
			const layout = macrossCity(seed);
			const s = cassetteSites(layout);
			if (!s) throw new Error(`seed ${seed}: no cassette sites`);
			checkSites(layout, s, `seed ${seed}`);
			checkHoldSpots(layout, s, `seed ${seed}`);
		}
	}, 600_000);
});
